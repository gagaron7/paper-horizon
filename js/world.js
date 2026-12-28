import * as THREE from "./three.module.min.js";
import { BIOMES } from "./state.js";

// Deterministický lehký šum pro terén (rychlý a přesný pro kolizi se zemí)
export function getGroundHeight(x, z) {
  // Letíme směrem k -Z, vzdálenost d = Math.max(0, -z)
  const d = Math.max(0, -z);
  const absX = Math.abs(x);
  // Údolí ve středu (x v [-22, 22]), dramatické origami hřebeny po stranách
  const ridgeFactor = Math.max(0, (absX - 18) / 28);
  const valleyWave = Math.sin(z * 0.022) * 1.8 + Math.cos(x * 0.07 + z * 0.015) * 1.1;
  const sideHills =
    Math.pow(ridgeFactor, 1.45) *
    (16 + 10 * Math.sin(z * 0.031 + x * 0.05) + 6 * Math.cos(z * 0.017 - x * 0.04));
  // V Oblačných věžích (800-1400m) je terén hlouběji pod mraky
  const cloudDrop = d > 760 && d < 1420 ? -6 * Math.sin(((d - 760) / 660) * Math.PI) : 0;
  return -2 + valleyWave + sideHills + cloudDrop;
}

export class World3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(BIOMES[0].fog, 0.0044);

    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.2, 460);
    this.camera.position.set(0, 17, 10);

    // Světla
    this.hemiLight = new THREE.HemisphereLight(BIOMES[0].ambient, 0x8C735B, 1.05);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(BIOMES[0].sunColor, 1.45);
    this.sunLight.position.set(35, 65, -40);
    this.scene.add(this.sunLight);

    // Barvy pro plynulou interpolaci biomů
    this._colTop = new THREE.Color(BIOMES[0].skyTop);
    this._colHor = new THREE.Color(BIOMES[0].skyHorizon);
    this._colFog = new THREE.Color(BIOMES[0].fog);
    this._colTerA = new THREE.Color(BIOMES[0].terrainA);
    this._colTerB = new THREE.Color(BIOMES[0].terrainB);
    this._colSun = new THREE.Color(BIOMES[0].sunColor);
    this._colAmb = new THREE.Color(BIOMES[0].ambient);
    this._tmpColor = new THREE.Color();

    this._buildSky();
    this._buildRamp();
    this._buildTerrainChunks();
    this._buildClouds();

    // Vlaštovka + stuhy
    this.planeGroup = new THREE.Group();
    this.planeMeshGroup = new THREE.Group();
    this.leftWing = new THREE.Group();
    this.rightWing = new THREE.Group();
    this.planeMeshGroup.add(this.leftWing, this.rightWing);
    this.planeGroup.add(this.planeMeshGroup);
    this.wingFlex = 0;
    this.scene.add(this.planeGroup);
    this.currentTier = -1;
    this.setPlaneTier(0);

    this._buildTrails();
    this._buildParticles();

    // Dynamické entity ve světě
    this.obstacles = [];
    this.thermals = [];
    this.rings = [];
    this.draftGates = [];
    this.crystals = [];
    this.slipstreams = [];
    this.pillows = [];
    this.landmarks = [];
    this.stoneArches = [];
    this.recordBanner = null;
    this._rng = Math.random;
    this.trailIntensity = 0.28;
    this.currentSkin = "ivory";
    this.nextSpawnZ = -48;

    // Sdílené geometrie pro 60fps výkon
    this._sharedGeo = {
      crystal: new THREE.OctahedronGeometry(0.68, 0),
      ring: new THREE.TorusGeometry(2.55, 0.22, 10, 28),
      ringGlow: new THREE.TorusGeometry(2.55, 0.45, 8, 20),
      thermalCol: new THREE.CylinderGeometry(2.6, 3.4, 28, 12, 1, true),
      thermalRing: new THREE.TorusGeometry(2.4, 0.08, 6, 18),
      pillar: new THREE.CylinderGeometry(1.15, 1.85, 24, 6),
      balloonTop: new THREE.DodecahedronGeometry(2.7, 0),
      balloonBasket: new THREE.BoxGeometry(1.1, 0.9, 1.1),
      blade: new THREE.BoxGeometry(0.45, 6.2, 0.14),
    };

    this._sharedMat = {
      crystal: new THREE.MeshStandardMaterial({
        color: 0xF5B942,
        emissive: 0xB86B11,
        emissiveIntensity: 0.35,
        roughness: 0.22,
        metalness: 0.3,
        flatShading: true,
      }),
      ring: new THREE.MeshStandardMaterial({
        color: 0xF5BE4F,
        emissive: 0xD96B43,
        emissiveIntensity: 0.42,
        roughness: 0.25,
        metalness: 0.35,
      }),
      ringGlow: new THREE.MeshBasicMaterial({
        color: 0xFFF3CC,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
      }),
      thermalCol: new THREE.MeshBasicMaterial({
        color: 0xE6FAFF,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      thermalRing: new THREE.MeshBasicMaterial({
        color: 0xFFFDF5,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      }),
      stone: new THREE.MeshStandardMaterial({
        color: 0xEFE6D5,
        roughness: 0.85,
        flatShading: true,
      }),
      terra: new THREE.MeshStandardMaterial({
        color: 0xD96B43,
        roughness: 0.72,
        flatShading: true,
      }),
      darkInk: new THREE.MeshStandardMaterial({
        color: 0x2B3448,
        roughness: 0.65,
        flatShading: true,
      }),
      aero: new THREE.MeshStandardMaterial({
        color: 0x2F86A6,
        roughness: 0.55,
        flatShading: true,
      }),
    };

    this.resize = this.resize.bind(this);
    window.addEventListener("resize", this.resize);
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  setRng(fn) {
    this._rng = typeof fn === "function" ? fn : Math.random;
  }

  _rand() {
    return this._rng();
  }

  _buildSky() {
    const skyGeo = new THREE.SphereGeometry(390, 24, 16);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(BIOMES[0].skyTop) },
        horizonColor: { value: new THREE.Color(BIOMES[0].skyHorizon) },
        sunDir: { value: new THREE.Vector3(...BIOMES[0].sunDir).normalize() },
        sunColor: { value: new THREE.Color(BIOMES[0].sunColor) },
        starAmount: { value: 0 },
        timeSec: { value: 0 },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 sunDir;
        uniform vec3 sunColor;
        uniform float starAmount;
        uniform float timeSec;
        varying vec3 vWorldDir;
        float hash31(vec3 p) {
          p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }
        void main() {
          vec3 d = normalize(vWorldDir);
          float h = clamp(d.y * 1.35 + 0.12, 0.0, 1.0);
          vec3 col = mix(horizonColor, topColor, pow(h, 0.72));
          float sunDot = max(dot(d, sunDir), 0.0);
          col += sunColor * pow(sunDot, 16.0) * 0.35;
          col += sunColor * smoothstep(0.994, 0.9985, sunDot) * 0.95;
          if (starAmount > 0.01 && d.y > -0.02) {
            vec3 cell = floor(d * 78.0);
            float n = hash31(cell);
            vec3 f = fract(d * 78.0) - 0.5;
            float spark = smoothstep(0.978, 0.997, n) * smoothstep(0.38, 0.06, length(f));
            float twinkle = 0.72 + 0.28 * sin(timeSec * 2.4 + n * 40.0);
            float fade = smoothstep(-0.02, 0.22, d.y);
            col += vec3(1.0, 0.95, 0.82) * spark * twinkle * starAmount * fade * 1.35;
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, this.skyMat);
    this.scene.add(this.skyMesh);
  }

  _buildRamp() {
    this.rampGroup = new THREE.Group();
    const deckGeo = new THREE.BoxGeometry(6.4, 0.8, 18);
    const deckMat = new THREE.MeshStandardMaterial({
      color: 0x3A455C,
      roughness: 0.74,
      flatShading: true,
    });
    const deck = new THREE.Mesh(deckGeo, deckMat);
    deck.position.set(0, 12.2, 2);
    deck.rotation.x = 0.08;
    this.rampGroup.add(deck);

    // Terakotová odpalová čára
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.85, 16.5),
      new THREE.MeshStandardMaterial({ color: 0xD96B43, roughness: 0.6 })
    );
    stripe.position.set(0, 12.24, 2);
    stripe.rotation.x = 0.08;
    this.rampGroup.add(stripe);

    // Dva pilíře pod rampou
    const legGeo = new THREE.CylinderGeometry(0.5, 0.85, 18, 6);
    const legMat = new THREE.MeshStandardMaterial({ color: 0xD6C7B2, roughness: 0.85, flatShading: true });
    [-2.4, 2.4].forEach((lx) => {
      const leg = new THREE.Mesh(legGeo, legMat);
      leg.position.set(lx, 3.5, -4);
      this.rampGroup.add(leg);
    });

    this.scene.add(this.rampGroup);
  }

  _buildTerrainChunks() {
    this.terrainChunkLen = 110;
    this.terrainChunks = [];
    this.terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.02,
      flatShading: true,
    });

    for (let i = 0; i < 5; i++) {
      const geo = new THREE.PlaneGeometry(240, this.terrainChunkLen, 34, 18);
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, this.terrainMat);
      const centerZ = 30 - i * this.terrainChunkLen;
      mesh.userData.centerZ = centerZ;
      this._updateTerrainGeometry(mesh, centerZ, BIOMES[0].terrainA, BIOMES[0].terrainB);
      this.scene.add(mesh);
      this.terrainChunks.push(mesh);
    }
  }

  _updateTerrainGeometry(mesh, centerZ, colAHex, colBHex) {
    mesh.position.z = centerZ;
    mesh.userData.centerZ = centerZ;
    const pos = mesh.geometry.attributes.position;
    let colors = mesh.geometry.attributes.color;
    if (!colors) {
      colors = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
      mesh.geometry.setAttribute("color", colors);
    }
    const cA = new THREE.Color(colAHex);
    const cB = new THREE.Color(colBHex);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const localZ = pos.getZ(i);
      const worldZ = centerZ + localZ;
      const y = getGroundHeight(x, worldZ);
      pos.setY(i, y);

      const t = Math.max(0, Math.min(1, (y + 4) / 22));
      tmp.copy(cA).lerp(cB, t);
      colors.setXYZ(i, tmp.r, tmp.g, tmp.b);
    }
    pos.needsUpdate = true;
    colors.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
  }

  _buildClouds() {
    this.clouds = [];
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xFFFDF8,
      emissive: 0xFFF2DC,
      emissiveIntensity: 0.38,
      roughness: 0.9,
      flatShading: true,
      transparent: true,
      opacity: 0.92,
    });
    const puffGeo = new THREE.IcosahedronGeometry(1, 0);

    for (let i = 0; i < 22; i++) {
      const g = new THREE.Group();
      const parts = 3 + (i % 3);
      for (let p = 0; p < parts; p++) {
        const m = new THREE.Mesh(puffGeo, cloudMat);
        const s = 2.6 + Math.random() * 2.8;
        m.scale.set(s * 1.4, s * 0.65, s * 0.9);
        m.position.set((p - 1) * 3.1, Math.random() * 1.1, (Math.random() - 0.5) * 1.8);
        g.add(m);
      }
      g.position.set(
        (Math.random() - 0.5) * 165,
        28 + Math.random() * 34,
        -Math.random() * 360
      );
      this.scene.add(g);
      this.clouds.push(g);
    }
  }

  setPlaneTier(tierIndex, skin) {
    const skinId = skin && skin.id ? skin.id : this.currentSkin || "ivory";
    if (this.currentTier === tierIndex && this.currentSkin === skinId && this.planeMeshGroup.children.length > 0) return;
    this.currentTier = tierIndex;
    this.currentSkin = skinId;

    while (this.planeMeshGroup.children.length > 0) {
      this.planeMeshGroup.remove(this.planeMeshGroup.children[0]);
    }
    this.leftWing = new THREE.Group();
    this.rightWing = new THREE.Group();
    this.planeMeshGroup.add(this.leftWing, this.rightWing);

    // Barevná paleta podle evolučního tieru
    const palettes = [
      { wing: 0xFFFDF8, shade: 0xE6DAC3, trim: 0xD96B43, trail: 0xFFFDF8 },
      { wing: 0xFFFDF8, shade: 0xE4D1B9, trim: 0xD96B43, trail: 0xF2A679 },
      { wing: 0xFFFBF0, shade: 0xDFC79A, trim: 0xE8A838, trail: 0xF6C85F },
      { wing: 0xF4FBFF, shade: 0xB8D8E6, trim: 0x2F86A6, trail: 0x7AD7F0 },
      { wing: 0xFFF8E1, shade: 0xE8B954, trim: 0x1E2638, trail: 0xFFD966 },
    ];
    const tierPal = palettes[Math.min(palettes.length - 1, tierIndex)];
    const pal = skin && skin.id && skin.id !== "ivory"
      ? { wing: skin.wing, shade: skin.shade, trim: skin.trim, trail: skin.trail }
      : tierPal;

    const wingMat = new THREE.MeshStandardMaterial({
      color: pal.wing,
      roughness: 0.45,
      metalness: tierIndex >= 4 ? 0.25 : 0.04,
      side: THREE.DoubleSide,
      flatShading: true,
    });
    const shadeMat = new THREE.MeshStandardMaterial({
      color: pal.shade,
      roughness: 0.58,
      side: THREE.DoubleSide,
      flatShading: true,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: pal.trim,
      roughness: 0.35,
      metalness: 0.22,
      side: THREE.DoubleSide,
      flatShading: true,
    });

    // Nos míří k -Z (vpřed)
    // Hlavní levé a pravé křídlo (origami trojúhelníky)
    const span = 1.45 + tierIndex * 0.08;
    const len = 2.65;

    const makeTri = (a, b, c, mat) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute([...a, ...b, ...c], 3));
      geo.computeVertexNormals();
      return new THREE.Mesh(geo, mat);
    };

    const nose = [0, 0.05, -len * 0.58];
    const tailMid = [0, -0.02, len * 0.42];
    const keelBot = [0, -0.42, len * 0.35];
    const leftInner = [-0.22, 0.03, len * 0.38];
    const rightInner = [0.22, 0.03, len * 0.38];
    const leftTip = [-span, 0.14, len * 0.44];
    const rightTip = [span, 0.14, len * 0.44];

    // Horní plochy křídel
    this.leftWing.add(makeTri(nose, leftTip, leftInner, wingMat));
    this.rightWing.add(makeTri(nose, rightInner, rightTip, wingMat));

    // Středový záhyb (kýl)
    this.planeMeshGroup.add(makeTri(nose, leftInner, keelBot, shadeMat));
    this.planeMeshGroup.add(makeTri(nose, keelBot, rightInner, shadeMat));
    this.planeMeshGroup.add(makeTri(tailMid, leftInner, keelBot, shadeMat));
    this.planeMeshGroup.add(makeTri(tailMid, keelBot, rightInner, shadeMat));

    // Tier 1+: barevné špičky / proužek podél hřbetu
    if (tierIndex >= 1) {
      this.planeMeshGroup.add(
        makeTri(
          [0, 0.07, -len * 0.56],
          [-span * 0.35, 0.08, len * 0.4],
          [span * 0.35, 0.08, len * 0.4],
          trimMat
        )
      );
    }

    // Tier 2+: zvednuté origami winglety na špičkách křídel
    if (tierIndex >= 2) {
      this.leftWing.add(
        makeTri(
          [-span * 0.78, 0.11, len * 0.1],
          leftTip,
          [-span * 1.12, 0.48, len * 0.5],
          trimMat
        )
      );
      this.rightWing.add(
        makeTri(
          [span * 0.78, 0.11, len * 0.1],
          [span * 1.12, 0.48, len * 0.5],
          rightTip,
          trimMat
        )
      );
    }

    // Tier 3+: zadní stabilizační ocasní plochy
    if (tierIndex >= 3) {
      this.planeMeshGroup.add(
        makeTri([0, 0.02, len * 0.18], [0, 0.46, len * 0.55], [0, -0.05, len * 0.48], trimMat)
      );
    }

    // Jemná obrysová linie záhybů (origami skica)
    const edgePts = new Float32Array([
      ...nose, ...leftTip,
      ...nose, ...rightTip,
      ...nose, ...keelBot,
      ...leftTip, ...leftInner,
      ...rightTip, ...rightInner,
    ]);
    const edgeGeo = new THREE.BufferGeometry();
    edgeGeo.setAttribute("position", new THREE.BufferAttribute(edgePts, 3));
    const edgeMat = new THREE.LineBasicMaterial({ color: 0x2B3448, transparent: true, opacity: 0.42 });
    this.planeMeshGroup.add(new THREE.LineSegments(edgeGeo, edgeMat));

    if (skinId === "blueprint") {
      const gridMat = new THREE.LineBasicMaterial({ color: 0xE7F6FF, transparent: true, opacity: 0.55 });
      const gridPts = [];
      for (let i = 1; i <= 3; i++) {
        const t = i / 4;
        gridPts.push(-span * t, 0.09, -len * 0.2 + t * 0.4, -span * t * 0.35, 0.09, len * 0.36);
        gridPts.push(span * t, 0.09, -len * 0.2 + t * 0.4, span * t * 0.35, 0.09, len * 0.36);
      }
      const gridGeo = new THREE.BufferGeometry();
      gridGeo.setAttribute("position", new THREE.Float32BufferAttribute(gridPts, 3));
      this.planeMeshGroup.add(new THREE.LineSegments(gridGeo, gridMat));
    } else if (skinId === "indigo") {
      const starMat = new THREE.MeshBasicMaterial({ color: 0xF4F1FF });
      const starGeo = new THREE.OctahedronGeometry(0.07, 0);
      [[-0.55, 0.1, 0.15], [0.62, 0.1, 0.28], [-0.28, 0.1, 0.55], [0.34, 0.1, -0.15], [0.0, 0.12, 0.42]].forEach((pt) => {
        const star = new THREE.Mesh(starGeo, starMat);
        star.position.set(pt[0], pt[1], pt[2]);
        this.planeMeshGroup.add(star);
      });
    } else if (skinId === "crimson" || skinId === "gold") {
      const bandMat = new THREE.MeshBasicMaterial({
        color: skinId === "gold" ? 0xFFF6D2 : 0xF8E2C4,
        transparent: true,
        opacity: 0.7,
        side: THREE.DoubleSide,
      });
      const band = new THREE.Mesh(new THREE.PlaneGeometry(span * 1.15, 0.12), bandMat);
      band.rotation.x = -Math.PI / 2;
      band.position.set(0, 0.1, len * 0.12);
      this.planeMeshGroup.add(band);
    }

    this.wingSpan = span;
    if (this.trails) {
      for (const t of this.trails) t.mat.color.setHex(pal.trail);
    }
  }

  _buildTrails() {
    this.trailCount = 30;
    this.trails = [];
    const specs = [
      { side: -1, lift: 0.16 },
      { side: -1, lift: -0.05 },
      { side: 1, lift: 0.16 },
      { side: 1, lift: -0.05 },
    ];
    for (const spec of specs) {
      const count = this.trailCount;
      const positions = new Float32Array(count * 2 * 3);
      const centers = new Float32Array(count * 3);
      const indices = [];
      for (let i = 0; i < count - 1; i++) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geo.setIndex(indices);
      const mat = new THREE.MeshBasicMaterial({
        color: 0xFFFDF8,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.trails.push({ mesh, mat, positions, centers, side: spec.side, lift: spec.lift });
    }
  }

  resetTrails(pos) {
    for (const t of this.trails) {
      for (let i = 0; i < this.trailCount; i++) {
        t.centers[i * 3] = pos.x + t.side * 1.3;
        t.centers[i * 3 + 1] = pos.y + t.lift;
        t.centers[i * 3 + 2] = pos.z + 1.1;
      }
      this._writeRibbon(t, 0.08);
    }
  }

  _writeRibbon(t, width) {
    const count = this.trailCount;
    for (let i = 0; i < count; i++) {
      const ix = i * 3;
      const px = t.centers[ix];
      const py = t.centers[ix + 1];
      const pz = t.centers[ix + 2];
      const j = Math.min(count - 1, i + 1);
      const k = Math.max(0, i - 1);
      let dx = t.centers[j * 3] - t.centers[k * 3];
      let dy = t.centers[j * 3 + 1] - t.centers[k * 3 + 1];
      let dz = t.centers[j * 3 + 2] - t.centers[k * 3 + 2];
      const len = Math.hypot(dx, dy, dz) || 1;
      dx /= len; dy /= len; dz /= len;
      // Vertical ribbon so the chase camera reads a thin air trail, not a ground sheet.
      let sx = dy * dz;
      let sy = -(dx * dx + dz * dz);
      let sz = dy * dx;
      const sl = Math.hypot(sx, sy, sz) || 1;
      sx /= sl; sy /= sl; sz /= sl;
      if (sy > 0) { sx = -sx; sy = -sy; sz = -sz; }
      const taper = 1 - i / count;
      const w = width * (0.45 + 0.55 * taper);
      const vi = i * 6;
      t.positions[vi] = px - sx * w;
      t.positions[vi + 1] = py - sy * w;
      t.positions[vi + 2] = pz - sz * w;
      t.positions[vi + 3] = px + sx * w;
      t.positions[vi + 4] = py + sy * w;
      t.positions[vi + 5] = pz + sz * w;
    }
    t.mesh.geometry.attributes.position.needsUpdate = true;
  }

  updateTrails(intensity = 0.3) {
    this.trailIntensity = intensity;
    const span = (this.wingSpan || 1.45) * 0.96;
    this.planeGroup.updateMatrixWorld(true);
    const width = 0.07 + intensity * 0.13;
    for (const t of this.trails) {
      const off = new THREE.Vector3(t.side * span, 0.12 + t.lift, 1.12);
      const worldPt = off.applyMatrix4(this.planeGroup.matrixWorld);
      for (let i = this.trailCount - 1; i > 0; i--) {
        t.centers[i * 3] = t.centers[(i - 1) * 3];
        t.centers[i * 3 + 1] = t.centers[(i - 1) * 3 + 1];
        t.centers[i * 3 + 2] = t.centers[(i - 1) * 3 + 2];
      }
      t.centers[0] = worldPt.x;
      t.centers[1] = worldPt.y;
      t.centers[2] = worldPt.z;
      this._writeRibbon(t, width);
      t.mat.opacity = 0.28 + intensity * 0.62;
      t.mesh.visible = intensity > 0.04;
    }
  }

  _buildParticles() {
    this.bursts = [];
    this._burstGeo = new THREE.OctahedronGeometry(0.24, 0);
  }

  spawnBurst(pos, colorHex = 0xF5BE4F, count = 10) {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this._burstGeo, mat);
      mesh.position.copy(pos);
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.2) * 11,
        (Math.random() - 0.5) * 14
      );
      this.scene.add(mesh);
      this.bursts.push({ mesh, vel, life: 0.55 + Math.random() * 0.25 });
    }
  }

  updateBursts(dt) {
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.scene.remove(b.mesh);
        this.bursts.splice(i, 1);
        continue;
      }
      b.mesh.position.addScaledVector(b.vel, dt);
      b.vel.y -= 16 * dt;
      const s = Math.max(0.05, b.life * 1.4);
      b.mesh.scale.setScalar(s);
      b.mesh.rotation.x += dt * 7;
      b.mesh.rotation.y += dt * 9;
    }
  }

  clearDynamicWorld() {
    const removeAll = (arr) => {
      for (const item of arr) this.scene.remove(item.mesh);
      arr.length = 0;
    };
    removeAll(this.obstacles);
    removeAll(this.thermals);
    removeAll(this.rings);
    removeAll(this.draftGates);
    removeAll(this.crystals);
    removeAll(this.slipstreams);
    removeAll(this.pillows);
    removeAll(this.landmarks);
    removeAll(this.stoneArches);
    if (this.recordBanner) {
      this.scene.remove(this.recordBanner);
      this.recordBanner = null;
    }
    this.nextSpawnZ = -48;

    // Reset terénních bloků na start
    for (let i = 0; i < this.terrainChunks.length; i++) {
      const centerZ = 30 - i * this.terrainChunkLen;
      this._updateTerrainGeometry(this.terrainChunks[i], centerZ, BIOMES[0].terrainA, BIOMES[0].terrainB);
    }
  }

  setRecordBanner(bestDist) {
    if (this.recordBanner) {
      this.scene.remove(this.recordBanner);
      this.recordBanner = null;
    }
    if (!bestDist || bestDist < 25) return;
    const z = -bestDist;
    const g = new THREE.Group();
    const poleMat = this._sharedMat.ring;
    const bannerMat = new THREE.MeshBasicMaterial({
      color: 0xF5BE4F,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });
    const flagMat = new THREE.MeshStandardMaterial({
      color: 0xD96B43,
      roughness: 0.45,
      side: THREE.DoubleSide,
      flatShading: true,
    });

    const halfW = 14;
    const poleH = 26;
    const poleGeo = new THREE.CylinderGeometry(0.28, 0.36, poleH, 6);
    [-halfW, halfW].forEach((px, idx) => {
      const gy = getGroundHeight(px, z);
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(px, gy + poleH * 0.5, 0);
      g.add(pole);

      // Origami praporek na vrcholu žerdi
      const flag = new THREE.Mesh(new THREE.ConeGeometry(1.5, 3.6, 3), flagMat);
      flag.rotation.z = idx === 0 ? -Math.PI / 2 : Math.PI / 2;
      flag.position.set(px + (idx === 0 ? 1.8 : -1.8), gy + poleH - 1.2, 0);
      g.add(flag);
    });

    // Zlatá stuha mezi žerděmi nad dráhou
    const midY = Math.max(getGroundHeight(-halfW, z), getGroundHeight(halfW, z)) + poleH - 2.2;
    const ribbon = new THREE.Mesh(new THREE.PlaneGeometry(halfW * 2, 1.35), bannerMat);
    ribbon.position.set(0, midY, 0);
    g.add(ribbon);

    g.position.set(0, 0, z);
    this.scene.add(g);
    this.recordBanner = g;
  }

  _spawnDraftGate(z) {
    const x = (this._rand() - 0.5) * 16;
    const gy = getGroundHeight(x, z);
    const halfGap = 4.3;
    const gateH = 24;
    const g = new THREE.Group();

    const pillarGeo = new THREE.CylinderGeometry(0.32, 0.55, gateH, 6);
    const left = new THREE.Mesh(pillarGeo, this._sharedMat.ring);
    left.position.set(-halfGap, gateH * 0.5, 0);
    const right = new THREE.Mesh(pillarGeo, this._sharedMat.ring);
    right.position.set(halfGap, gateH * 0.5, 0);
    g.add(left, right);

    // Jemné zlaté proudnice mezi pilíři
    const bandMat = new THREE.MeshBasicMaterial({
      color: 0xFFF3CC,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    for (let i = 0; i < 3; i++) {
      const band = new THREE.Mesh(new THREE.PlaneGeometry(halfGap * 2, 0.35), bandMat);
      band.position.set(0, 6 + i * 6.5, 0);
      g.add(band);
    }

    g.position.set(x, gy, z);
    this.scene.add(g);
    this.draftGates.push({
      mesh: g,
      x,
      z,
      baseY: gy,
      halfGap,
      height: gateH,
      cleared: false,
    });
  }

  ensureSpawnedAhead(planeZ, ringChance) {
    const horizonZ = planeZ - 260;
    while (this.nextSpawnZ > horizonZ) {
      this._spawnWave(this.nextSpawnZ, ringChance);
      const dist = Math.max(0, -this.nextSpawnZ);
      // Mírné zhušťování v pozdějších biomech
      const gap = Math.max(34, 48 - dist * 0.006) + this._rand() * 12;
      this.nextSpawnZ -= gap;
    }
  }

  _spawnSlipstream(z) {
    const x = (this._rand() - 0.5) * 16;
    const groundY = getGroundHeight(x, z);
    const y = Math.max(groundY + 8.5, 11 + this._rand() * 12);
    const length = 34 + this._rand() * 10;
    const width = 4.6;
    const segs = 22;
    const positions = new Float32Array((segs + 1) * 2 * 3);
    const indices = [];
    for (let i = 0; i < segs; i++) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setIndex(indices);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xF4FBFF,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.position.set(x, y, z);
    this.scene.add(mesh);
    const ribbon = {
      mesh,
      positions,
      segs,
      x,
      y,
      z,
      length,
      width,
      phase: this._rand() * Math.PI * 2,
      rewarded: false,
      inside: false,
    };
    this._shapeSlipstream(ribbon, 0);
    this.slipstreams.push(ribbon);
  }

  _shapeSlipstream(r, timeSec) {
    const half = r.width * 0.5;
    for (let i = 0; i <= r.segs; i++) {
      const t = i / r.segs;
      const zz = -t * r.length;
      const wave = Math.sin(t * Math.PI * 3.2 + timeSec * 2.6 + r.phase) * 0.55;
      const lift = Math.sin(t * Math.PI * 2.1 + timeSec * 1.8 + r.phase) * 0.42;
      const taper = 0.55 + 0.45 * Math.sin(t * Math.PI);
      const vi = i * 6;
      r.positions[vi] = -half * taper + wave;
      r.positions[vi + 1] = lift + 0.18;
      r.positions[vi + 2] = zz;
      r.positions[vi + 3] = half * taper + wave;
      r.positions[vi + 4] = lift - 0.18;
      r.positions[vi + 5] = zz;
    }
    r.mesh.geometry.attributes.position.needsUpdate = true;
  }

  _spawnPillow(z) {
    const x = (this._rand() - 0.5) * 18;
    const groundY = getGroundHeight(x, z);
    const y = Math.max(groundY + 10, 14 + this._rand() * 10);
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: 0xFFFDF8,
      emissive: 0xEAF6FF,
      emissiveIntensity: 0.28,
      roughness: 0.92,
      flatShading: true,
      transparent: true,
      opacity: 0.94,
    });
    const puff = new THREE.IcosahedronGeometry(1, 0);
    const parts = [
      [0, 0, 0, 3.4, 1.35, 2.6],
      [-2.3, -0.15, 0.3, 2.2, 1.05, 1.8],
      [2.4, -0.1, -0.2, 2.3, 1.1, 1.9],
      [0.2, 0.55, 0.1, 2.1, 1.15, 1.7],
    ];
    for (const [px, py, pz, sx, sy, sz] of parts) {
      const m = new THREE.Mesh(puff, mat);
      m.position.set(px, py, pz);
      m.scale.set(sx, sy, sz);
      g.add(m);
    }
    g.position.set(x, y, z);
    this.scene.add(g);
    this.pillows.push({
      mesh: g,
      x,
      y,
      z,
      baseY: y,
      radius: 4.6,
      top: 1.55,
      cool: 0,
      phase: this._rand() * Math.PI * 2,
      squash: 0,
    });
  }

  _spawnHillsideWindmill(z) {
    const side = this._rand() < 0.5 ? -1 : 1;
    const x = side * (22 + this._rand() * 9);
    const groundY = getGroundHeight(x, z);
    const g = new THREE.Group();

    const tower = new THREE.Mesh(
      new THREE.CylinderGeometry(1.05, 1.85, 13.5, 6),
      this._sharedMat.stone
    );
    tower.position.y = 6.75;
    g.add(tower);

    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(1.45, 2.8, 6),
      this._sharedMat.terra
    );
    roof.position.y = 14.8;
    g.add(roof);

    const rotor = new THREE.Group();
    rotor.position.set(0, 12.1, 1.35);
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.45, 0.5, 8),
      this._sharedMat.darkInk
    );
    hub.rotation.x = Math.PI / 2;
    rotor.add(hub);

    const sailMat = new THREE.MeshStandardMaterial({
      color: 0xFFFDF8,
      roughness: 0.55,
      flatShading: true,
      side: THREE.DoubleSide,
    });
    for (let b = 0; b < 4; b++) {
      const arm = new THREE.Group();
      arm.rotation.z = (b * Math.PI) / 2;
      const spar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 5.2, 0.12), this._sharedMat.terra);
      spar.position.y = 2.6;
      const sail = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 3.8), sailMat);
      sail.position.set(0.55, 3.1, 0.04);
      arm.add(spar, sail);
      rotor.add(arm);
    }
    g.add(rotor);

    g.position.set(x, groundY - 0.8, z);
    g.rotation.y = side > 0 ? -0.35 : 0.35;
    this.scene.add(g);
    this.landmarks.push({
      kind: "windmill",
      mesh: g,
      rotor,
      z,
      speed: 1.15 + this._rand() * 0.55,
    });
  }

  _spawnStoneArch(z) {
    const x = (this._rand() - 0.5) * 12;
    const groundY = getGroundHeight(x, z);
    const halfGap = 6.2;
    const archHeight = 18.5;
    const g = new THREE.Group();

    const sandstoneMat = new THREE.MeshStandardMaterial({
      color: 0xC46542,
      roughness: 0.82,
      flatShading: true,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xE6A168,
      roughness: 0.72,
      flatShading: true,
    });

    const pillarGeo = new THREE.CylinderGeometry(1.45, 2.35, archHeight, 6);
    const left = new THREE.Mesh(pillarGeo, sandstoneMat);
    left.position.set(-halfGap, archHeight * 0.5, 0);
    const right = new THREE.Mesh(pillarGeo, sandstoneMat);
    right.position.set(halfGap, archHeight * 0.5, 0);
    g.add(left, right);

    // Curved sandstone vault: 7 voussoirs along a semicircle.
    // Inner curve springs from the pillar tops and crowns near archHeight + 1.
    const segments = 7;
    const innerR = halfGap - 0.15;
    const outerR = halfGap + 2.15;
    const midR = (innerR + outerR) * 0.5;
    const thickness = outerR - innerR;
    const springY = archHeight - innerR + 1.0;
    const segLen = (Math.PI * midR) / segments + 0.35;
    for (let i = 0; i < segments; i++) {
      const a = Math.PI - ((i + 0.5) / segments) * Math.PI;
      const block = new THREE.Mesh(
        new THREE.BoxGeometry(segLen, thickness, 3.1),
        i === 3 ? trimMat : sandstoneMat
      );
      block.position.set(Math.cos(a) * midR, springY + Math.sin(a) * midR, 0);
      block.rotation.z = a - Math.PI / 2;
      g.add(block);
    }
    // Slightly proud keystone at the crown
    const keystone = new THREE.Mesh(new THREE.BoxGeometry(1.5, thickness + 0.7, 3.4), trimMat);
    keystone.position.set(0, springY + midR + 0.25, 0);
    g.add(keystone);

    // Subtle warm wind shimmer inside arch opening
    const shimmer = new THREE.Mesh(
      new THREE.PlaneGeometry(halfGap * 1.65, 0.32),
      new THREE.MeshBasicMaterial({
        color: 0xFFE6B0,
        transparent: true,
        opacity: 0.26,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    shimmer.position.set(0, archHeight * 0.62, 0);
    g.add(shimmer);

    g.position.set(x, groundY - 0.5, z);
    this.scene.add(g);
    this.stoneArches.push({
      mesh: g,
      x,
      z,
      baseY: groundY - 0.5,
      halfGap,
      archHeight,
      threaded: false,
    });
  }

  _spawnPaperLanterns(z) {
    const count = 3;
    const shellMat = new THREE.MeshStandardMaterial({
      color: 0xFFF4D6,
      emissive: 0xF5AE42,
      emissiveIntensity: 0.72,
      roughness: 0.45,
      flatShading: true,
      transparent: true,
      opacity: 0.92,
    });
    const capMat = this._sharedMat.terra;
    const bodyGeo = new THREE.OctahedronGeometry(0.95, 0);
    const capGeo = new THREE.CylinderGeometry(0.38, 0.5, 0.25, 6);

    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const lx = side * (9 + this._rand() * 14);
      const lz = z - i * 9 - this._rand() * 4;
      const ly = Math.max(getGroundHeight(lx, lz) + 11, 14 + this._rand() * 15);
      const g = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, shellMat);
      body.scale.set(0.9, 1.35, 0.9);
      const topCap = new THREE.Mesh(capGeo, capMat);
      topCap.position.y = 1.25;
      const botCap = new THREE.Mesh(capGeo, capMat);
      botCap.position.y = -1.25;
      g.add(body, topCap, botCap);
      g.position.set(lx, ly, lz);
      this.scene.add(g);
      this.landmarks.push({
        kind: "lantern",
        mesh: g,
        baseY: ly,
        z: lz,
        phase: this._rand() * Math.PI * 2,
      });
    }
  }

  _spawnAuroraRibbon(z) {
    const x = (this._rand() - 0.5) * 34;
    const y = 39 + this._rand() * 12;
    const length = 74 + this._rand() * 28;
    const height = 7.5 + this._rand() * 3.5;
    const segs = 20;
    const positions = new Float32Array((segs + 1) * 2 * 3);
    const indices = [];
    for (let i = 0; i < segs; i++) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setIndex(indices);
    const colors = [0x58F2C6, 0x8C7BFF, 0xF5C469];
    const color = colors[Math.floor(this._rand() * colors.length)];
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.position.set(x, y, z);
    this.scene.add(mesh);
    const aurora = {
      kind: "aurora",
      mesh,
      positions,
      segs,
      z,
      length,
      height,
      phase: this._rand() * Math.PI * 2,
    };
    this._shapeAurora(aurora, 0);
    this.landmarks.push(aurora);
  }

  _shapeAurora(a, timeSec) {
    for (let i = 0; i <= a.segs; i++) {
      const t = i / a.segs;
      const zz = -t * a.length;
      const sway = Math.sin(t * Math.PI * 2.4 + timeSec * 0.9 + a.phase) * 4.2;
      const lift = Math.cos(t * Math.PI * 1.8 + timeSec * 0.65 + a.phase) * 1.8;
      const taper = Math.sin(t * Math.PI);
      const h = a.height * (0.35 + 0.65 * taper);
      const vi = i * 6;
      a.positions[vi] = sway;
      a.positions[vi + 1] = lift;
      a.positions[vi + 2] = zz;
      a.positions[vi + 3] = sway + Math.sin(t * 4 + timeSec) * 1.1;
      a.positions[vi + 4] = lift + h;
      a.positions[vi + 5] = zz;
    }
    a.mesh.geometry.attributes.position.needsUpdate = true;
  }

  _spawnWave(z, ringChance) {
    const dist = Math.max(0, -z);
    const biomeIdx = dist < 350 ? 0 : dist < 800 ? 1 : dist < 1400 ? 2 : 3;

    // 1. Překážka až od 90 m dál (první úsek je uvítací s prstencem, termikou a krystaly!)
    if (dist >= 90) {
      const roll = this._rand();
      if (roll < 0.38) {
        this._spawnArch(z, biomeIdx);
      } else if (roll < 0.74) {
        this._spawnPillarOrMill(z, biomeIdx);
      } else {
        this._spawnBalloon(z, biomeIdx);
      }
    }

    // 2. Termický proud (~44 % šance)
    if (this._rand() < 0.46) {
      const tx = (this._rand() - 0.5) * 26;
      const groundY = getGroundHeight(tx, z - 12);
      const g = new THREE.Group();
      const col = new THREE.Mesh(this._sharedGeo.thermalCol, this._sharedMat.thermalCol);
      col.position.y = 14;
      g.add(col);
      const rings = [];
      for (let r = 0; r < 4; r++) {
        const rm = new THREE.Mesh(this._sharedGeo.thermalRing, this._sharedMat.thermalRing);
        rm.rotation.x = Math.PI / 2;
        rm.position.y = 3 + r * 6.5;
        g.add(rm);
        rings.push(rm);
      }
      g.position.set(tx, groundY, z - 12);
      this.scene.add(g);
      this.thermals.push({
        mesh: g,
        rings,
        x: tx,
        z: z - 12,
        baseY: groundY,
        radius: 4.1,
        height: 29,
      });
    }

    // 2b. Golden Draft Gate (od 110 m dál)
    if (dist >= 110 && this._rand() < 0.32) {
      this._spawnDraftGate(z - 26);
    }

    // 3. Rychlostní prstenec (na uvítací vlně garantovaný poblíž středu)
    if (dist < 70 || this._rand() < ringChance) {
      const rx = dist < 70 ? (this._rand() - 0.5) * 6 : (this._rand() - 0.5) * 22;
      const ry = Math.max(getGroundHeight(rx, z - 20) + 7.5, 9 + this._rand() * 14);
      const g = new THREE.Group();
      g.add(new THREE.Mesh(this._sharedGeo.ring, this._sharedMat.ring));
      g.add(new THREE.Mesh(this._sharedGeo.ringGlow, this._sharedMat.ringGlow));
      g.position.set(rx, ry, z - 20);
      this.scene.add(g);
      this.rings.push({ mesh: g, x: rx, y: ry, z: z - 20, hit: false });
    }

    // Slipstream ribbons, from the opening stretch onward
    if (dist >= 55 && this._rand() < 0.42) {
      this._spawnSlipstream(z - 32);
    }

    // Iconic 3D biome landmarks
    if (biomeIdx === 0 && (dist < 70 || this._rand() < 0.62)) {
      this._spawnHillsideWindmill(z - 10);
    } else if (biomeIdx === 1 && this._rand() < 0.68) {
      this._spawnStoneArch(z - 18);
    } else if (biomeIdx === 2 && this._rand() < 0.72) {
      this._spawnPaperLanterns(z - 10);
    } else if (biomeIdx === 3 && this._rand() < 0.75) {
      this._spawnAuroraRibbon(z - 14);
    }

    // Bouncy cloud pillows in Cloud Spires and above
    if (dist >= 760 && this._rand() < 0.62) {
      this._spawnPillow(z - 16);
    }

    // 4. Řada 4 větrných krystalů v ladném oblouku
    const cx = (this._rand() - 0.5) * 20;
    const baseCy = Math.max(getGroundHeight(cx, z - 8) + 6, 8 + this._rand() * 13);
    for (let k = 0; k < 4; k++) {
      const cz = z - 4 - k * 5.2;
      const cy = baseCy + Math.sin((k / 3) * Math.PI) * 2.2;
      const m = new THREE.Mesh(this._sharedGeo.crystal, this._sharedMat.crystal);
      m.position.set(cx + Math.sin(k * 0.7) * 1.1, cy, cz);
      this.scene.add(m);
      this.crystals.push({ mesh: m, collected: false });
    }
  }

  _spawnArch(z, biomeIdx) {
    const x = (this._rand() - 0.5) * 14;
    const groundY = getGroundHeight(x, z);
    const halfGap = 5.4;
    const archHeight = 16.5;
    const g = new THREE.Group();
    const mat = biomeIdx === 1 ? this._sharedMat.terra : biomeIdx === 2 ? this._sharedMat.aero : this._sharedMat.stone;

    const colGeo = new THREE.BoxGeometry(2.1, archHeight, 2.4);
    const left = new THREE.Mesh(colGeo, mat);
    left.position.set(-halfGap, archHeight * 0.5, 0);
    const right = new THREE.Mesh(colGeo, mat);
    right.position.set(halfGap, archHeight * 0.5, 0);
    const top = new THREE.Mesh(new THREE.BoxGeometry(halfGap * 2 + 3.2, 2.2, 2.8), this._sharedMat.terra);
    top.position.set(0, archHeight + 0.6, 0);
    g.add(left, right, top);
    g.position.set(x, groundY, z);
    this.scene.add(g);

    this.obstacles.push({
      type: "arch",
      mesh: g,
      x,
      z,
      baseY: groundY,
      halfGap,
      archHeight,
      nearMissed: false,
      gateCleared: false,
    });
  }

  _spawnPillarOrMill(z, biomeIdx) {
    const count = biomeIdx >= 1 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const x = count === 2
        ? (i === 0 ? -9 - this._rand() * 6 : 9 + this._rand() * 6)
        : (this._rand() - 0.5) * 20;
      const groundY = getGroundHeight(x, z - i * 8);
      const isMill = biomeIdx === 0 || biomeIdx === 2;
      const g = new THREE.Group();
      const towerMat = biomeIdx === 1 ? this._sharedMat.terra : this._sharedMat.stone;
      const tower = new THREE.Mesh(this._sharedGeo.pillar, towerMat);
      tower.position.y = 12;
      g.add(tower);

      let rotor = null;
      if (isMill) {
        // Kuželová stříška větrného mlýna
        const cap = new THREE.Mesh(
          new THREE.ConeGeometry(1.55, 2.6, 6),
          this._sharedMat.terra
        );
        cap.position.y = 25.1;
        g.add(cap);

        rotor = new THREE.Group();
        rotor.position.set(0, 21.8, 1.45);
        const hub = new THREE.Mesh(
          new THREE.CylinderGeometry(0.55, 0.55, 0.6, 8),
          this._sharedMat.darkInk
        );
        hub.rotation.x = Math.PI / 2;
        rotor.add(hub);

        for (let b = 0; b < 3; b++) {
          const arm = new THREE.Group();
          arm.rotation.z = (b * Math.PI * 2) / 3;
          const blade = new THREE.Mesh(this._sharedGeo.blade, this._sharedMat.terra);
          blade.position.y = 3.1;
          arm.add(blade);
          rotor.add(arm);
        }
        g.add(rotor);
      }

      g.position.set(x, groundY, z - i * 8);
      this.scene.add(g);
      this.obstacles.push({
        type: "pillar",
        mesh: g,
        rotor,
        x,
        z: z - i * 8,
        baseY: groundY,
        radius: 1.9,
        height: 24,
        nearMissed: false,
      });
    }
  }

  _spawnBalloon(z, biomeIdx) {
    const x = (this._rand() - 0.5) * 22;
    const y = Math.max(getGroundHeight(x, z) + 9, 12 + this._rand() * 14);
    const g = new THREE.Group();
    const topMat = biomeIdx === 2 ? this._sharedMat.aero : this._sharedMat.terra;
    const top = new THREE.Mesh(this._sharedGeo.balloonTop, topMat);
    const basket = new THREE.Mesh(this._sharedGeo.balloonBasket, this._sharedMat.darkInk);
    basket.position.y = -3.8;
    g.add(top, basket);
    g.position.set(x, y, z);
    this.scene.add(g);

    const moving = biomeIdx === 1 || biomeIdx === 2;
    this.obstacles.push({
      type: "balloon",
      mesh: g,
      x,
      baseX: x,
      y,
      baseY: y,
      z,
      radius: 2.75,
      phase: this._rand() * Math.PI * 2,
      driftAmp: moving ? 4.5 + this._rand() * 3.5 : 0,
      driftSpeed: moving ? 0.75 + this._rand() * 0.45 : 0,
      nearMissed: false,
    });
  }

  updateEnvironment(planePos, dt, timeSec) {
    const dist = Math.max(0, -planePos.z);

    // 1. Plynulá interpolace biomů
    let bA = BIOMES[0];
    let bB = BIOMES[0];
    let blend = 0;
    for (let i = 0; i < BIOMES.length - 1; i++) {
      const next = BIOMES[i + 1];
      if (dist >= next.startDist - 90 && dist < next.startDist + 90) {
        bA = BIOMES[i];
        bB = next;
        blend = (dist - (next.startDist - 90)) / 180;
        break;
      } else if (dist >= next.startDist + 90) {
        bA = next;
        bB = next;
        blend = 0;
      }
    }

    this._colTop.setHex(bA.skyTop).lerp(this._tmpColor.setHex(bB.skyTop), blend);
    this._colHor.setHex(bA.skyHorizon).lerp(this._tmpColor.setHex(bB.skyHorizon), blend);
    this._colFog.setHex(bA.fog).lerp(this._tmpColor.setHex(bB.fog), blend);
    this._colSun.setHex(bA.sunColor).lerp(this._tmpColor.setHex(bB.sunColor), blend);
    this._colAmb.setHex(bA.ambient).lerp(this._tmpColor.setHex(bB.ambient), blend);
    this._colTerA.setHex(bA.terrainA).lerp(this._tmpColor.setHex(bB.terrainA), blend);
    this._colTerB.setHex(bA.terrainB).lerp(this._tmpColor.setHex(bB.terrainB), blend);

    this.skyMat.uniforms.topColor.value.copy(this._colTop);
    this.skyMat.uniforms.horizonColor.value.copy(this._colHor);
    this.skyMat.uniforms.sunColor.value.copy(this._colSun);
    this.scene.fog.color.copy(this._colFog);
    this.sunLight.color.copy(this._colSun);
    this.hemiLight.color.copy(this._colAmb);

    const dirA = bA.sunDir || [0.38, 0.58, -0.72];
    const dirB = bB.sunDir || dirA;
    this.skyMat.uniforms.sunDir.value.set(
      dirA[0] + (dirB[0] - dirA[0]) * blend,
      dirA[1] + (dirB[1] - dirA[1]) * blend,
      dirA[2] + (dirB[2] - dirA[2]) * blend
    ).normalize();
    const sd = this.skyMat.uniforms.sunDir.value;
    this.sunLight.position.set(sd.x * 90, Math.max(8, sd.y * 90), sd.z * 90);
    this.sunLight.intensity = (bA.sunIntensity ?? 1.45) + ((bB.sunIntensity ?? 1.45) - (bA.sunIntensity ?? 1.45)) * blend;
    this.hemiLight.intensity = (bA.hemiIntensity ?? 1.05) + ((bB.hemiIntensity ?? 1.05) - (bA.hemiIntensity ?? 1.05)) * blend;
    const starsA = bA.stars ?? 0;
    const starsB = bB.stars ?? 0;
    this.skyMat.uniforms.starAmount.value = starsA + (starsB - starsA) * blend;
    this.skyMat.uniforms.timeSec.value = timeSec;

    // Sky dome sleduje kameru
    this.skyMesh.position.copy(this.camera.position);

    // 2. Recyklace terénních pruhů
    for (const chunk of this.terrainChunks) {
      if (chunk.userData.centerZ - planePos.z > this.terrainChunkLen * 0.9) {
        let minZ = Infinity;
        for (const other of this.terrainChunks) {
          if (other.userData.centerZ < minZ) minZ = other.userData.centerZ;
        }
        const newZ = minZ - this.terrainChunkLen;
        this._updateTerrainGeometry(chunk, newZ, this._colTerA.getHex(), this._colTerB.getHex());
      }
    }

    // 3. Recyklace mraků
    for (const c of this.clouds) {
      if (c.position.z - planePos.z > 40) {
        c.position.z = planePos.z - 280 - Math.random() * 140;
        c.position.x = planePos.x + (Math.random() - 0.5) * 160;
      }
    }

    // 4. Animace entit a úklid za kamerou
    const cullZ = planePos.z + 28;
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const o = this.obstacles[i];
      if (o.rotor) o.rotor.rotation.z -= dt * 1.9;
      if (o.type === "balloon") {
        o.y = o.baseY + Math.sin(timeSec * 1.2 + o.phase) * 1.6;
        if (o.driftAmp > 0) {
          o.x = o.baseX + Math.sin(timeSec * o.driftSpeed + o.phase) * o.driftAmp;
        }
        o.mesh.position.set(o.x, o.y, o.z);
      }
      if (o.z > cullZ) {
        this.scene.remove(o.mesh);
        this.obstacles.splice(i, 1);
      }
    }

    for (let i = this.thermals.length - 1; i >= 0; i--) {
      const t = this.thermals[i];
      for (const r of t.rings) {
        r.position.y += dt * 7.5;
        if (r.position.y > t.height) r.position.y = 1.5;
        const s = 0.8 + (r.position.y / t.height) * 0.45;
        r.scale.setScalar(s);
      }
      if (t.z > cullZ) {
        this.scene.remove(t.mesh);
        this.thermals.splice(i, 1);
      }
    }

    for (let i = this.draftGates.length - 1; i >= 0; i--) {
      const dg = this.draftGates[i];
      if (dg.z > cullZ) {
        this.scene.remove(dg.mesh);
        this.draftGates.splice(i, 1);
      }
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.mesh.rotation.z += dt * 1.1;
      if (r.z > cullZ) {
        this.scene.remove(r.mesh);
        this.rings.splice(i, 1);
      }
    }

    for (let i = this.crystals.length - 1; i >= 0; i--) {
      const c = this.crystals[i];
      c.mesh.rotation.y += dt * 2.4;
      if (c.mesh.position.z > cullZ) {
        this.scene.remove(c.mesh);
        this.crystals.splice(i, 1);
      }
    }

    for (let i = this.slipstreams.length - 1; i >= 0; i--) {
      const sl = this.slipstreams[i];
      this._shapeSlipstream(sl, timeSec);
      if (sl.z - sl.length > cullZ) {
        this.scene.remove(sl.mesh);
        this.slipstreams.splice(i, 1);
      }
    }

    for (let i = this.pillows.length - 1; i >= 0; i--) {
      const p = this.pillows[i];
      p.cool = Math.max(0, p.cool - dt);
      p.squash = Math.max(0, p.squash - dt * 2.4);
      p.y = p.baseY + Math.sin(timeSec * 1.15 + p.phase) * 0.55;
      p.mesh.position.y = p.y;
      const sq = 1 - p.squash * 0.22;
      p.mesh.scale.set(1 + p.squash * 0.12, sq, 1 + p.squash * 0.08);
      if (p.z > cullZ) {
        this.scene.remove(p.mesh);
        this.pillows.splice(i, 1);
      }
    }

    for (let i = this.landmarks.length - 1; i >= 0; i--) {
      const lm = this.landmarks[i];
      if (lm.kind === "windmill" && lm.rotor) {
        lm.rotor.rotation.z -= dt * lm.speed;
      } else if (lm.kind === "lantern") {
        lm.mesh.position.y = lm.baseY + Math.sin(timeSec * 1.4 + lm.phase) * 0.9;
        lm.mesh.rotation.y += dt * 0.7;
      } else if (lm.kind === "aurora") {
        this._shapeAurora(lm, timeSec);
      }
      const tailZ = lm.kind === "aurora" ? lm.z - lm.length : lm.z;
      if (tailZ > cullZ) {
        this.scene.remove(lm.mesh);
        this.landmarks.splice(i, 1);
      }
    }

    for (let i = this.stoneArches.length - 1; i >= 0; i--) {
      const sa = this.stoneArches[i];
      if (sa.z > cullZ) {
        this.scene.remove(sa.mesh);
        this.stoneArches.splice(i, 1);
      }
    }

    this.updateBursts(dt);
  }


  setWingFlex(amount) {
    const target = Math.max(0, Math.min(1, amount));
    this.wingFlex += (target - this.wingFlex) * 0.18;
    const bend = this.wingFlex * 0.22;
    if (this.leftWing) this.leftWing.rotation.z = -bend;
    if (this.rightWing) this.rightWing.rotation.z = bend;
  }

  _buildGustStreaks() {
    this.gustStreaks = [];
    const mat = new THREE.LineBasicMaterial({ color: 0xF4FBFF, transparent: true, opacity: 0 });
    for (let i = 0; i < 18; i++) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
      const line = new THREE.Line(geo, mat.clone());
      line.frustumCulled = false;
      line.visible = false;
      this.scene.add(line);
      this.gustStreaks.push({ line, ox: 0, oy: 0, oz: 0, seeded: false });
    }
  }

  updateGustStreaks(active, planePos, dt) {
    if (!this.gustStreaks) this._buildGustStreaks();
    for (const st of this.gustStreaks) {
      if (!active) {
        st.line.visible = false;
        st.seeded = false;
        continue;
      }
      if (!st.seeded) {
        st.ox = (Math.random() - 0.5) * 16;
        st.oy = (Math.random() - 0.35) * 8;
        st.oz = -4 - Math.random() * 18;
        st.seeded = true;
      }
      st.oz += dt * 28;
      if (st.oz > 8) {
        st.oz = -16 - Math.random() * 8;
        st.ox = (Math.random() - 0.5) * 16;
        st.oy = (Math.random() - 0.35) * 8;
      }
      const x = planePos.x + st.ox;
      const y = planePos.y + st.oy;
      const z = planePos.z + st.oz;
      const pos = st.line.geometry.attributes.position.array;
      pos[0] = x; pos[1] = y; pos[2] = z;
      pos[3] = x + 0.55; pos[4] = y - 0.35; pos[5] = z + 2.4;
      st.line.geometry.attributes.position.needsUpdate = true;
      st.line.material.opacity = 0.55;
      st.line.visible = true;
    }
  }

  spawnLandingPuff(pos) {
    this.spawnBurst(pos, 0xFFF6E4, 12);
    this.spawnBurst(pos, 0xE7D3B0, 8);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
