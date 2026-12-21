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
    this.planeGroup.add(this.planeMeshGroup);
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
    this.recordBanner = null;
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

  _buildSky() {
    const skyGeo = new THREE.SphereGeometry(390, 24, 16);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(BIOMES[0].skyTop) },
        horizonColor: { value: new THREE.Color(BIOMES[0].skyHorizon) },
        sunDir: { value: new THREE.Vector3(0.24, 0.34, -0.91).normalize() },
        sunColor: { value: new THREE.Color(0xFFF6D9) },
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
        varying vec3 vWorldDir;
        void main() {
          vec3 d = normalize(vWorldDir);
          float h = clamp(d.y * 1.35 + 0.12, 0.0, 1.0);
          vec3 col = mix(horizonColor, topColor, pow(h, 0.72));
          float sunDot = max(dot(d, sunDir), 0.0);
          col += sunColor * pow(sunDot, 16.0) * 0.35;
          col += sunColor * smoothstep(0.994, 0.9985, sunDot) * 0.95;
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

  setPlaneTier(tierIndex) {
    if (this.currentTier === tierIndex) return;
    this.currentTier = tierIndex;

    while (this.planeMeshGroup.children.length > 0) {
      this.planeMeshGroup.remove(this.planeMeshGroup.children[0]);
    }

    // Barevná paleta podle evolučního tieru
    const palettes = [
      { wing: 0xFFFDF8, shade: 0xE6DAC3, trim: 0xD96B43, trail: 0xFFFDF8 },
      { wing: 0xFFFDF8, shade: 0xE4D1B9, trim: 0xD96B43, trail: 0xF2A679 },
      { wing: 0xFFFBF0, shade: 0xDFC79A, trim: 0xE8A838, trail: 0xF6C85F },
      { wing: 0xF4FBFF, shade: 0xB8D8E6, trim: 0x2F86A6, trail: 0x7AD7F0 },
      { wing: 0xFFF8E1, shade: 0xE8B954, trim: 0x1E2638, trail: 0xFFD966 },
    ];
    const pal = palettes[Math.min(palettes.length - 1, tierIndex)];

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
    this.planeMeshGroup.add(makeTri(nose, leftTip, leftInner, wingMat));
    this.planeMeshGroup.add(makeTri(nose, rightInner, rightTip, wingMat));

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
      this.planeMeshGroup.add(
        makeTri(
          [-span * 0.78, 0.11, len * 0.1],
          leftTip,
          [-span * 1.12, 0.48, len * 0.5],
          trimMat
        )
      );
      this.planeMeshGroup.add(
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

    this.wingSpan = span;
    if (this.trailMat) {
      this.trailMat.color.setHex(pal.trail);
    }
  }

  _buildTrails() {
    this.trailCount = 34;
    this.trailMat = new THREE.LineBasicMaterial({
      color: 0xFFFDF8,
      transparent: true,
      opacity: 0.65,
    });
    this.trails = [0, 1].map(() => {
      const positions = new Float32Array(this.trailCount * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      const line = new THREE.Line(geo, this.trailMat);
      line.frustumCulled = false;
      this.scene.add(line);
      return { line, positions, initialized: false };
    });
  }

  resetTrails(pos) {
    for (const t of this.trails) {
      for (let i = 0; i < this.trailCount; i++) {
        t.positions[i * 3] = pos.x;
        t.positions[i * 3 + 1] = pos.y;
        t.positions[i * 3 + 2] = pos.z;
      }
      t.line.geometry.attributes.position.needsUpdate = true;
      t.initialized = true;
    }
  }

  updateTrails() {
    const span = (this.wingSpan || 1.45) * 0.94;
    const offsets = [
      new THREE.Vector3(-span, 0.14, 1.15),
      new THREE.Vector3(span, 0.14, 1.15),
    ];
    this.planeGroup.updateMatrixWorld(true);
    offsets.forEach((off, idx) => {
      const worldPt = off.applyMatrix4(this.planeGroup.matrixWorld);
      const t = this.trails[idx];
      // Posun bodů dozadu
      for (let i = this.trailCount - 1; i > 0; i--) {
        t.positions[i * 3] = t.positions[(i - 1) * 3];
        t.positions[i * 3 + 1] = t.positions[(i - 1) * 3 + 1];
        t.positions[i * 3 + 2] = t.positions[(i - 1) * 3 + 2];
      }
      t.positions[0] = worldPt.x;
      t.positions[1] = worldPt.y;
      t.positions[2] = worldPt.z;
      t.line.geometry.attributes.position.needsUpdate = true;
    });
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
    const x = (Math.random() - 0.5) * 16;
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
      const gap = Math.max(34, 48 - dist * 0.006) + Math.random() * 12;
      this.nextSpawnZ -= gap;
    }
  }

  _spawnWave(z, ringChance) {
    const dist = Math.max(0, -z);
    const biomeIdx = dist < 350 ? 0 : dist < 800 ? 1 : dist < 1400 ? 2 : 3;

    // 1. Překážka až od 90 m dál (první úsek je uvítací s prstencem, termikou a krystaly!)
    if (dist >= 90) {
      const roll = Math.random();
      if (roll < 0.38) {
        this._spawnArch(z, biomeIdx);
      } else if (roll < 0.74) {
        this._spawnPillarOrMill(z, biomeIdx);
      } else {
        this._spawnBalloon(z, biomeIdx);
      }
    }

    // 2. Termický proud (~44 % šance)
    if (Math.random() < 0.46) {
      const tx = (Math.random() - 0.5) * 26;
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
    if (dist >= 110 && Math.random() < 0.32) {
      this._spawnDraftGate(z - 26);
    }

    // 3. Rychlostní prstenec (na uvítací vlně garantovaný poblíž středu)
    if (dist < 70 || Math.random() < ringChance) {
      const rx = dist < 70 ? (Math.random() - 0.5) * 6 : (Math.random() - 0.5) * 22;
      const ry = Math.max(getGroundHeight(rx, z - 20) + 7.5, 9 + Math.random() * 14);
      const g = new THREE.Group();
      g.add(new THREE.Mesh(this._sharedGeo.ring, this._sharedMat.ring));
      g.add(new THREE.Mesh(this._sharedGeo.ringGlow, this._sharedMat.ringGlow));
      g.position.set(rx, ry, z - 20);
      this.scene.add(g);
      this.rings.push({ mesh: g, x: rx, y: ry, z: z - 20, hit: false });
    }

    // 4. Řada 4 větrných krystalů v ladném oblouku
    const cx = (Math.random() - 0.5) * 20;
    const baseCy = Math.max(getGroundHeight(cx, z - 8) + 6, 8 + Math.random() * 13);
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
    const x = (Math.random() - 0.5) * 14;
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
        ? (i === 0 ? -9 - Math.random() * 6 : 9 + Math.random() * 6)
        : (Math.random() - 0.5) * 20;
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
    const x = (Math.random() - 0.5) * 22;
    const y = Math.max(getGroundHeight(x, z) + 9, 12 + Math.random() * 14);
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
      phase: Math.random() * Math.PI * 2,
      driftAmp: moving ? 4.5 + Math.random() * 3.5 : 0,
      driftSpeed: moving ? 0.75 + Math.random() * 0.45 : 0,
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
    this.scene.fog.color.copy(this._colFog);
    this.sunLight.color.copy(this._colSun);
    this.hemiLight.color.copy(this._colAmb);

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

    this.updateBursts(dt);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
