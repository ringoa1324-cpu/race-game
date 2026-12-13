import * as THREE from 'three';

/* ============================================================
   VELOCITY RUSH — a 3D arcade racer
   Closed Catmull-Rom circuit, 3 AI rivals, drift physics,
   lap timing, minimap, WebAudio engine sound.
   ============================================================ */

window.addEventListener('error', (e) => {
  const el = document.getElementById('err');
  if (el) { el.textContent = 'Error: ' + e.message; el.classList.remove('hidden'); }
});

const LAPS = 3;
const N = 900;
const ROAD_HALF = 7;
const BARRIER_LIM = ROAD_HALF + 12;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const rand = (a, b) => a + Math.random() * (b - a);

/* ---------------- renderer / scene ---------------- */

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8ec9ec);
scene.fog = new THREE.Fog(0x8ec9ec, 260, 950);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 2200);

const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x3e7a3e, 0.85);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff1d6, 1.7);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -70;
sun.shadow.camera.right = 70;
sun.shadow.camera.top = 70;
sun.shadow.camera.bottom = -70;
sun.shadow.camera.near = 10;
sun.shadow.camera.far = 400;
sun.shadow.bias = -0.0004;
scene.add(sun);
scene.add(sun.target);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(1800, 1800),
  new THREE.MeshStandardMaterial({ color: 0x4d9c4a, roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

/* ---------------- track ---------------- */

const CTRL = [
  [-40, -210], [120, -215], [215, -160], [235, -60], [180, 10], [195, 95],
  [130, 170], [30, 185], [-40, 120], [-90, 180], [-170, 175], [-215, 90],
  [-185, 0], [-215, -85], [-140, -150], [-60, -120], [-70, -190]
].map(([x, z]) => new THREE.Vector3(x, 0, z));

const curve = new THREE.CatmullRomCurve3(CTRL, true, 'catmullrom', 0.5);
const trackLength = curve.getLength();
const spacing = trackLength / N;

const S = curve.getSpacedPoints(N);
S.pop();
const TAN = [];
const NR = [];
const TAN_ANGLE = [];
for (let i = 0; i < N; i++) {
  const a = S[(i + 1) % N], b = S[(i - 1 + N) % N];
  const t = new THREE.Vector3().subVectors(a, b).normalize();
  TAN.push(t);
  NR.push(new THREE.Vector3(-t.z, 0, t.x));
  TAN_ANGLE.push(Math.atan2(t.x, t.z));
}

function buildRibbon(offA, offB, y, colorFn) {
  const pos = [], col = [], idx = [];
  for (let i = 0; i < N; i++) {
    const c = S[i], n = NR[i];
    pos.push(c.x + n.x * offA, y, c.z + n.z * offA, c.x + n.x * offB, y, c.z + n.z * offB);
    const cc = colorFn(i);
    col.push(cc.r, cc.g, cc.b, cc.r, cc.g, cc.b);
    const i2 = (i + 1) % N, A = i * 2, B = i * 2 + 1, C = i2 * 2, D = i2 * 2 + 1;
    idx.push(A, C, B, B, C, D);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.92, side: THREE.DoubleSide
  }));
  mesh.receiveShadow = true;
  return mesh;
}

const ROAD_COL = new THREE.Color(0x3b3d45);
scene.add(buildRibbon(-ROAD_HALF, ROAD_HALF, 0.05, () => ROAD_COL));
scene.add(buildRibbon(ROAD_HALF, ROAD_HALF + 1.6, 0.09, (i) =>
  (Math.floor(i / 3) % 2 ? new THREE.Color(0xd8d2c4) : new THREE.Color(0xc23a2e))));
scene.add(buildRibbon(-ROAD_HALF - 1.6, -ROAD_HALF, 0.09, (i) =>
  (Math.floor(i / 3) % 2 ? new THREE.Color(0xd8d2c4) : new THREE.Color(0xc23a2e))));
scene.add(buildRibbon(-0.28, 0.28, 0.12, (i) =>
  (i % 10 < 4 ? new THREE.Color(0xe8e6df) : ROAD_COL)));

function distToTrack(x, z) {
  let m = Infinity;
  for (let i = 0; i < N; i += 6) {
    const dx = x - S[i].x, dz = z - S[i].z;
    const d = dx * dx + dz * dz;
    if (d < m) m = d;
  }
  return Math.sqrt(m);
}

/* start line (checker) */
function checkerTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 32;
  const g = c.getContext('2d');
  for (let x = 0; x < 16; x++) for (let y = 0; y < 2; y++) {
    g.fillStyle = (x + y) % 2 ? '#111' : '#f2f2f2';
    g.fillRect(x * 16, y * 16, 16, 16);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const startLine = new THREE.Mesh(
  new THREE.PlaneGeometry(ROAD_HALF * 2, 3.2),
  new THREE.MeshBasicMaterial({ map: checkerTexture() })
);
startLine.rotation.x = -Math.PI / 2;
startLine.rotation.z = -TAN_ANGLE[0];
startLine.position.set(S[0].x, 0.15, S[0].z);
scene.add(startLine);

/* start gantry + banner */
function textTexture(text, bg, fg) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, 512, 64);
  g.fillStyle = fg;
  g.font = 'bold 40px sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 256, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
{
  const dark = new THREE.MeshStandardMaterial({ color: 0x23262c, roughness: 0.7 });
  const p0 = S[0], n0 = NR[0];
  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(1, 9, 1), dark);
    post.position.set(p0.x + n0.x * (ROAD_HALF + 2.6) * s, 4.5, p0.z + n0.z * (ROAD_HALF + 2.6) * s);
    post.castShadow = true;
    scene.add(post);
  }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(ROAD_HALF * 2 + 7.5, 1.4, 1), dark);
  bar.position.set(p0.x, 9, p0.z);
  bar.rotation.y = Math.atan2(-TAN[0].z, TAN[0].x);
  bar.castShadow = true;
  scene.add(bar);
  const banner = new THREE.Mesh(
    new THREE.PlaneGeometry(ROAD_HALF * 2 + 5, 2.2),
    new THREE.MeshBasicMaterial({ map: textTexture('START / FINISH', '#171a1f', '#f4f4f4'), side: THREE.DoubleSide })
  );
  banner.position.set(p0.x, 9, p0.z).addScaledVector(TAN[0], 0.55);
  banner.rotation.y = Math.atan2(-TAN[0].z, TAN[0].x);
  scene.add(banner);
}

/* barriers (instanced, red/white) */
{
  const count = Math.floor(N / 6) * 2;
  const inst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(3.6, 1.0, 0.5),
    new THREE.MeshStandardMaterial({ roughness: 0.8 }),
    count
  );
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1);
  const up = new THREE.Vector3(0, 1, 0);
  let k = 0;
  for (let i = 0; i < N; i += 6) {
    for (const s of [-1, 1]) {
      const p = S[i], n = NR[i];
      q.setFromAxisAngle(up, TAN_ANGLE[i]);
      m.compose(new THREE.Vector3(p.x + n.x * (ROAD_HALF + 2.6) * s, 0.5, p.z + n.z * (ROAD_HALF + 2.6) * s), q, sc);
      inst.setMatrixAt(k, m);
      inst.setColorAt(k, new THREE.Color(Math.floor(i / 6) % 2 ? 0xd8d2c4 : 0xc23a2e));
      k++;
    }
  }
  inst.castShadow = true;
  scene.add(inst);
}

/* trees (instanced) */
{
  const spots = [];
  let guard = 0;
  while (spots.length < 90 && guard++ < 4000) {
    const x = rand(-380, 380), z = rand(-380, 380);
    const d = distToTrack(x, z);
    if (d > 18 && d < 340) spots.push([x, z, rand(0.7, 1.5)]);
  }
  const trunk = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.5, 0.6, 2.6, 6),
    new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 1 }),
    spots.length
  );
  const leaves = new THREE.InstancedMesh(
    new THREE.ConeGeometry(3, 8, 7),
    new THREE.MeshStandardMaterial({ roughness: 1 }),
    spots.length
  );
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  spots.forEach(([x, z, s], i) => {
    q.setFromAxisAngle(up, rand(0, Math.PI * 2));
    m.compose(new THREE.Vector3(x, 1.3 * s, z), q, new THREE.Vector3(s, s, s));
    trunk.setMatrixAt(i, m);
    m.compose(new THREE.Vector3(x, 5.8 * s, z), q, new THREE.Vector3(s, s, s));
    leaves.setMatrixAt(i, m);
    leaves.setColorAt(i, new THREE.Color().setHSL(0.32, 0.45, rand(0.24, 0.38)));
  });
  trunk.castShadow = leaves.castShadow = true;
  scene.add(trunk, leaves);
}

/* grandstand */
{
  const i = 12, p = S[i], n = NR[i], t = TAN[i];
  const grp = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(44, 7, 9),
    new THREE.MeshStandardMaterial({ color: 0xd7dade, roughness: 0.9 })
  );
  base.position.y = 3.5;
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(46, 0.9, 11),
    new THREE.MeshStandardMaterial({ color: 0x2f5fc4, roughness: 0.6 })
  );
  roof.position.y = 7.6;
  grp.add(base, roof);
  grp.position.set(p.x + n.x * (ROAD_HALF + 15), 0, p.z + n.z * (ROAD_HALF + 15));
  grp.rotation.y = Math.atan2(-t.z, t.x);
  grp.traverse((o) => { o.castShadow = true; });
  scene.add(grp);
}

/* ---------------- cars ---------------- */

const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.36, 14);
wheelGeo.rotateZ(Math.PI / 2);
const wheelMat = new THREE.MeshStandardMaterial({ color: 0x16171b, roughness: 0.85 });
const glassMat = new THREE.MeshStandardMaterial({ color: 0x14161c, roughness: 0.3, metalness: 0.4 });

function buildCarMesh(color) {
  const group = new THREE.Group();
  const chassis = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.25 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.55, 4.3), paint);
  body.position.y = 0.55;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.52, 2.0), glassMat);
  cabin.position.set(0, 1.05, -0.25);
  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.1, 0.5), paint);
  spoiler.position.set(0, 1.05, -2.0);
  chassis.add(body, cabin, spoiler);
  group.add(chassis);
  const wheels = [], steers = [];
  for (const [x, z, front] of [[-0.98, 1.45, 1], [0.98, 1.45, 1], [-0.98, -1.45, 0], [0.98, -1.45, 0]]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.castShadow = true;
    if (front) {
      const pivot = new THREE.Group();
      pivot.position.set(x, 0.42, z);
      pivot.add(w);
      group.add(pivot);
      steers.push(pivot);
    } else {
      w.position.set(x, 0.42, z);
      group.add(w);
    }
    wheels.push(w);
  }
  group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return { group, chassis, wheels, steers };
}

const ROAD = { accel: 40, brake: 70, rev: 25, max: 52, maxRev: 14, drag: 0.01, roll: 4, grip: 8, steer: 2.3 };
const GRASS = { accel: 16, brake: 40, rev: 20, max: 20, maxRev: 10, drag: 0.05, roll: 9, grip: 3.5, steer: 1.5 };

const AI_DEFS = [
  { name: 'Blaze', color: 0x2f7de1, skill: 0.94 },
  { name: 'Viper', color: 0xf0a72e, skill: 0.90 },
  { name: 'Nova',  color: 0x35a852, skill: 0.86 }
];

function makeCar(name, color, isPlayer, skill, gridRow, gridLat) {
  const mesh = buildCarMesh(color);
  scene.add(mesh.group);
  const gi = (N - 12 - gridRow * 9 + N) % N;
  const car = {
    name, color: new THREE.Color(color), isPlayer, skill,
    px: 0, pz: 0, vx: 0, vz: 0, heading: 0, fwd: 0, slip: 0,
    ci: gi, prevP: gi / N, s: 0, onTrack: true,
    crossings: 0, lapStartT: 0, lastLap: null, bestLap: null,
    finished: false, finishTime: null, stuckT: 0,
    lineOffset: gridLat, mesh
  };
  placeCarAt(car, gi, gridLat);
  return car;
}

function placeCarAt(car, i, lat) {
  car.px = S[i].x + NR[i].x * lat;
  car.pz = S[i].z + NR[i].z * lat;
  car.heading = TAN_ANGLE[i];
  car.vx = car.vz = 0;
  car.ci = i;
  car.prevP = i / N;
  car.s = lat;
  syncMesh(car);
}

let cars = [];
let player = null;

function setupCars() {
  if (player) {
    for (const c of cars) scene.remove(c.mesh.group);
  }
  cars = [];
  cars.push(makeCar('Blaze', AI_DEFS[0].color, false, AI_DEFS[0].skill, 0, -2.6));
  cars.push(makeCar('Viper', AI_DEFS[1].color, false, AI_DEFS[1].skill, 0, 2.6));
  cars.push(makeCar('Nova',  AI_DEFS[2].color, false, AI_DEFS[2].skill, 1, -2.6));
  player = makeCar('You', 0xe5482e, true, 1, 1, 2.6);
  cars.push(player);
}

function syncMesh(car) {
  const m = car.mesh;
  m.group.position.set(car.px, 0, car.pz);
  m.group.rotation.y = car.heading;
  m.chassis.rotation.z = clamp(-car.slip * 0.012, -0.16, 0.16);
  for (const w of m.wheels) w.rotation.x += (car.fwd / 0.42) * lastDt;
  const steerVis = car.mesh.steerVis || 0;
  for (const p of m.steers) p.rotation.y = steerVis;
}

/* ---------------- physics ---------------- */

function stepCar(car, inp, dt) {
  const surf = car.onTrack ? ROAD : GRASS;
  const dx = Math.sin(car.heading), dz = Math.cos(car.heading);
  let fwd = car.vx * dx + car.vz * dz;

  let a = 0;
  if (inp.throttle) a += inp.throttle * surf.accel;
  if (inp.brake) {
    if (fwd > 0.5) a -= inp.brake * surf.brake;
    else a -= inp.brake * surf.rev;
  }
  fwd += a * dt;
  fwd -= fwd * surf.drag * dt;
  fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), surf.roll * dt);
  const cap = surf.max * car.maxFactorTmp;
  fwd = clamp(fwd, -surf.maxRev, cap);

  const sr = Math.min(Math.abs(fwd) / surf.max, 1);
  let turn = inp.steer * surf.steer * (1 - 0.42 * sr) * clamp(fwd / 7, -1, 1);
  if (inp.handbrake) turn *= 1.5;
  car.heading += turn * dt;

  const lat1 = car.vx * dz - car.vz * dx;
  car.vx = dx * fwd + dz * lat1;
  car.vz = dz * fwd - dx * lat1;

  const dx2 = Math.sin(car.heading), dz2 = Math.cos(car.heading);
  let fwd2 = car.vx * dx2 + car.vz * dz2;
  let lat2 = car.vx * dz2 - car.vz * dx2;
  lat2 *= Math.exp(-surf.grip * (inp.handbrake ? 0.28 : 1) * dt);
  car.vx = dx2 * fwd2 + dz2 * lat2;
  car.vz = dz2 * fwd2 - dx2 * lat2;

  car.px += car.vx * dt;
  car.pz += car.vz * dt;
  car.fwd = fwd2;
  car.slip = lat2;
  car.mesh.steerVis = inp.steer * 0.45;
}

function updateTrackInfo(car) {
  let best = car.ci, bd = Infinity;
  for (let k = -40; k <= 40; k++) {
    const i = (car.ci + k + N) % N;
    const dx = car.px - S[i].x, dz = car.pz - S[i].z;
    const d = dx * dx + dz * dz;
    if (d < bd) { bd = d; best = i; }
  }
  car.ci = best;
  const n = NR[best];
  let s = (car.px - S[best].x) * n.x + (car.pz - S[best].z) * n.z;
  car.onTrack = Math.abs(s) <= ROAD_HALF + 1.6;

  if (Math.abs(s) > BARRIER_LIM) {
    const sgn = Math.sign(s);
    car.px = S[best].x + n.x * BARRIER_LIM * sgn;
    car.pz = S[best].z + n.z * BARRIER_LIM * sgn;
    const vn = car.vx * n.x + car.vz * n.z;
    if (vn * sgn > 0) {
      car.vx -= n.x * vn * 1.5; car.vz -= n.z * vn * 1.5;
      car.vx *= 0.85; car.vz *= 0.85;
    }
    s = BARRIER_LIM * sgn;
  }
  car.s = s;
}

function updateLaps(car, raceT) {
  const p = car.ci / N;
  if (car.prevP > 0.8 && p < 0.2) {
    car.crossings++;
    if (car.crossings >= 2) {
      const lt = raceT - car.lapStartT;
      car.lastLap = lt;
      if (car.bestLap === null || lt < car.bestLap) car.bestLap = lt;
    }
    car.lapStartT = raceT;
    if (!car.finished && car.crossings >= LAPS + 1) {
      car.finished = true;
      car.finishTime = raceT;
    }
  } else if (car.prevP < 0.2 && p > 0.8) {
    car.crossings--;
  }
  car.prevP = p;
}

function resolveCollisions() {
  const R = 3.4;
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const A = cars[i], B = cars[j];
      let dx = B.px - A.px, dz = B.pz - A.pz;
      const d2 = dx * dx + dz * dz;
      if (d2 > R * R || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d, nz = dz / d;
      const push = (R - d) / 2;
      A.px -= nx * push; A.pz -= nz * push;
      B.px += nx * push; B.pz += nz * push;
      const rv = (B.vx - A.vx) * nx + (B.vz - A.vz) * nz;
      if (rv < 0) {
        const imp = rv * 0.4;
        A.vx += nx * imp; A.vz += nz * imp;
        B.vx -= nx * imp; B.vz -= nz * imp;
      }
    }
  }
}

function respawn(car) {
  car.px = S[car.ci].x; car.pz = S[car.ci].z;
  car.heading = TAN_ANGLE[car.ci];
  car.vx = car.vz = 0;
}

/* ---------------- AI ---------------- */

function aiInput(car, raceT) {
  const lookU = 10 + Math.abs(car.fwd) * 0.55 / spacing;
  const j = (car.ci + Math.max(6, Math.floor(lookU))) % N;
  const off = car.lineOffset + Math.sin(raceT * 0.4 + car.name.length * 2) * 1.1;
  const tx = S[j].x + NR[j].x * off - car.px;
  const tz = S[j].z + NR[j].z * off - car.pz;
  const desired = Math.atan2(tx, tz);
  const steer = clamp(wrapAngle(desired - car.heading) * 2.4, -1, 1);

  let maxCurv = 0.0004;
  for (let d = 8; d <= 48; d += 10) {
    const k = (car.ci + d) % N;
    const c = Math.abs(wrapAngle(TAN_ANGLE[k] - TAN_ANGLE[car.ci])) / (spacing * d);
    if (c > maxCurv) maxCurv = c;
  }
  const vTarget = Math.min(Math.sqrt(34 / maxCurv), ROAD.max * car.skill);
  return {
    steer,
    throttle: car.fwd < vTarget - 1 ? 1 : 0,
    brake: car.fwd > vTarget + 3 ? 1 : 0,
    handbrake: false
  };
}

/* ---------------- input ---------------- */

const keys = {};
const handled = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'KeyW', 'KeyA', 'KeyS', 'KeyD']);
window.addEventListener('keydown', (e) => {
  if (handled.has(e.key) || handled.has(e.code)) e.preventDefault();
  keys[e.code] = true;
  if (state === 'menu') startRace();
  if (e.code === 'KeyR') {
    if (state === 'finished') restart();
    else if (state === 'racing') respawn(player);
  }
  if (e.code === 'KeyM') toggleMute();
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
window.addEventListener('pointerdown', () => { if (state === 'menu') startRace(); });

function playerInput() {
  if (state === 'finished') return { steer: 0, throttle: 0, brake: 0.4, handbrake: false };
  return {
    steer: (keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0),
    throttle: keys.KeyW || keys.ArrowUp ? 1 : 0,
    brake: keys.KeyS || keys.ArrowDown ? 1 : 0,
    handbrake: !!keys.Space
  };
}

/* ---------------- audio ---------------- */

let audio = null, master = null, engGain = null, engOsc = null, engOsc2 = null, muted = false;

function initAudio() {
  if (audio) return;
  try {
    audio = new (window.AudioContext || window.webkitAudioContext)();
    master = audio.createGain();
    master.gain.value = 0.5;
    master.connect(audio.destination);
    const lp = audio.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    engGain = audio.createGain();
    engGain.gain.value = 0;
    engOsc = audio.createOscillator();
    engOsc.type = 'sawtooth';
    engOsc2 = audio.createOscillator();
    engOsc2.type = 'square';
    engOsc.connect(engGain);
    engOsc2.connect(engGain);
    engGain.connect(lp);
    lp.connect(master);
    engOsc.start();
    engOsc2.start();
  } catch (e) { audio = null; }
}

function updateAudio(dt) {
  if (!audio) return;
  const sp = Math.abs(player.fwd);
  const inp = playerInput();
  const target = state === 'menu' || muted ? 0
    : 0.035 + sp * 0.0011 + (inp.throttle ? 0.02 : 0);
  engGain.gain.value += (target - engGain.gain.value) * Math.min(1, dt * 8);
  const f = 62 + sp * 3 + (inp.throttle ? 16 : 0);
  engOsc.frequency.value = f;
  engOsc2.frequency.value = f * 1.5 + 3;
}

function beep(freq, dur) {
  if (!audio || muted) return;
  const o = audio.createOscillator(), g = audio.createGain();
  o.type = 'sine';
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.25, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
  o.connect(g); g.connect(master);
  o.start(); o.stop(audio.currentTime + dur);
}

function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
}

/* ---------------- HUD ---------------- */

const el = {
  lap: document.getElementById('lap'),
  pos: document.getElementById('pos'),
  time: document.getElementById('time'),
  last: document.getElementById('last'),
  best: document.getElementById('best'),
  speedNum: document.getElementById('speedNum'),
  center: document.getElementById('center'),
  menu: document.getElementById('menu'),
  results: document.getElementById('results'),
  resSub: document.getElementById('resSub'),
  resBody: document.getElementById('resBody')
};

function fmt(t) {
  if (t === null || t === undefined) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  const ms = Math.floor((t % 1) * 1000);
  return m + ':' + String(s).padStart(2, '0') + '.' + String(ms).padStart(3, '0');
}

function standings() {
  return cars.slice().sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return (b.crossings + b.ci / N) - (a.crossings + a.ci / N);
  });
}

function updateHUD(raceT) {
  el.lap.textContent = 'LAP ' + clamp(player.crossings, 1, LAPS) + '/' + LAPS;
  const order = standings();
  el.pos.textContent = 'P' + (order.indexOf(player) + 1);
  el.time.textContent = fmt(state === 'finished' ? player.finishTime : raceT);
  el.last.textContent = fmt(player.lastLap);
  el.best.textContent = fmt(player.bestLap);
  el.speedNum.textContent = Math.round(Math.abs(player.fwd) * 3.6);
}

/* minimap */
const mmCanvas = document.getElementById('minimap');
const mmCtx = mmCanvas.getContext('2d');
let mmBounds = null;
{
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of S) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
  }
  const pad = 25;
  minX -= pad; maxX += pad; minZ -= pad; maxZ += pad;
  const size = 170;
  const sc = size / Math.max(maxX - minX, maxZ - minZ);
  mmBounds = {
    minX, minZ, sc,
    offX: (size - (maxX - minX) * sc) / 2,
    offZ: (size - (maxZ - minZ) * sc) / 2
  };
}
function mmPt(x, z) {
  return [mmBounds.offX + (x - mmBounds.minX) * mmBounds.sc,
          mmBounds.offZ + (z - mmBounds.minZ) * mmBounds.sc];
}
function drawMinimap() {
  mmCtx.clearRect(0, 0, 170, 170);
  mmCtx.beginPath();
  for (let i = 0; i <= N; i += 4) {
    const [x, y] = mmPt(S[i % N].x, S[i % N].z);
    if (i === 0) mmCtx.moveTo(x, y); else mmCtx.lineTo(x, y);
  }
  mmCtx.closePath();
  mmCtx.strokeStyle = '#2b2f36';
  mmCtx.lineWidth = 8;
  mmCtx.lineJoin = 'round';
  mmCtx.stroke();
  const [sx, sy] = mmPt(S[0].x, S[0].z);
  mmCtx.fillStyle = '#fff';
  mmCtx.fillRect(sx - 2, sy - 2, 4, 4);
  for (const c of cars) {
    const [x, y] = mmPt(c.px, c.pz);
    mmCtx.beginPath();
    mmCtx.arc(x, y, c.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
    mmCtx.fillStyle = '#' + c.color.getHexString();
    mmCtx.fill();
    if (c.isPlayer) {
      mmCtx.strokeStyle = '#fff';
      mmCtx.lineWidth = 2;
      mmCtx.stroke();
    }
  }
}

/* ---------------- camera ---------------- */

const camPos = new THREE.Vector3(0, 30, -240);
const camLook = new THREE.Vector3();
let camFov = 62;

function updateCamera(dt) {
  const dx = Math.sin(player.heading), dz = Math.cos(player.heading);
  const desired = new THREE.Vector3(
    player.px - dx * 8.5, 4.3 + Math.abs(player.fwd) * 0.02, player.pz - dz * 8.5
  );
  camPos.lerp(desired, 1 - Math.exp(-6 * dt));
  const shake = player.onTrack ? 0 : 0.12;
  camLook.set(
    player.px + dx * 6 + rand(-shake, shake),
    1.4 + rand(-shake, shake),
    player.pz + dz * 6 + rand(-shake, shake)
  );
  camera.position.copy(camPos);
  camera.lookAt(camLook);
  const targetFov = 60 + Math.min(Math.abs(player.fwd) / ROAD.max, 1) * 14;
  camFov += (targetFov - camFov) * Math.min(1, dt * 4);
  camera.fov = camFov;
  camera.updateProjectionMatrix();

  sun.position.set(player.px + 60, 95, player.pz + 35);
  sun.target.position.set(player.px, 0, player.pz);
  sun.target.updateMatrixWorld();
}

/* ---------------- race flow ---------------- */

let state = 'menu';       // menu | countdown | racing | finished
let countdownT = 0;
let raceT = 0;
let lastCount = 4;

function startRace() {
  initAudio();
  el.menu.classList.add('hidden');
  state = 'countdown';
  countdownT = 3.99;
  lastCount = 4;
  el.center.textContent = '';
}

function beginRacing() {
  state = 'racing';
  raceT = 0;
  for (const c of cars) { c.lapStartT = 0; }
  el.center.textContent = 'GO!';
  el.center.classList.add('go');
  beep(880, 0.4);
  setTimeout(() => { el.center.textContent = ''; el.center.classList.remove('go'); }, 900);
}

function restart() {
  setupCars();
  el.results.classList.add('hidden');
  el.center.textContent = '';
  state = 'countdown';
  countdownT = 3.99;
  lastCount = 4;
}

let lastDt = 1 / 60;

function updateCars(dt) {
  const pInp = playerInput();
  for (const car of cars) {
    let inp;
    if (car.isPlayer) {
      inp = pInp;
    } else if (state === 'racing' && !car.finished) {
      inp = aiInput(car, raceT);
      const playerP = player.crossings + player.ci / N;
      const aiP = car.crossings + car.ci / N;
      car.maxFactorTmp = car.skill * (1 + clamp((playerP - aiP) * 0.12, -0.07, 0.1));
      if (Math.abs(car.fwd) < 2.5) {
        car.stuckT += dt;
        if (car.stuckT > 2.5) { respawn(car); car.stuckT = 0; }
      } else car.stuckT = 0;
    } else {
      inp = { steer: 0, throttle: 0, brake: 0.5, handbrake: false };
    }
    if (state === 'racing' || state === 'finished') {
      car.maxFactorTmp = car.isPlayer ? 1 : car.maxFactorTmp || car.skill;
      stepCar(car, inp, dt);
      updateTrackInfo(car);
      updateLaps(car, raceT);
    }
    syncMesh(car);
  }
  resolveCollisions();
  if (player.finished && state === 'racing') showResults();
}

function showResults() {
  state = 'finished';
  const order = standings();
  const p = order.indexOf(player) + 1;
  el.resSub.textContent = p === 1 ? 'You WON!' : 'You finished P' + p;
  el.resBody.innerHTML = '';
  order.forEach((c, i) => {
    const tr = document.createElement('tr');
    if (c.isPlayer) tr.className = 'me';
    const pos = document.createElement('td');
    pos.textContent = i + 1;
    const nm = document.createElement('td');
    nm.textContent = c.name;
    const tm = document.createElement('td');
    tm.textContent = c.finished ? fmt(c.finishTime) : 'still racing';
    tr.append(pos, nm, tm);
    el.resBody.appendChild(tr);
  });
  el.results.classList.remove('hidden');
}

/* ---------------- main loop ---------------- */

const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 1 / 30);
  lastDt = dt;

  if (state === 'countdown') {
    countdownT -= dt;
    const n = Math.ceil(countdownT);
    if (n !== lastCount) {
      lastCount = n;
      if (n > 0) {
        el.center.textContent = String(n);
        el.center.classList.remove('go');
        beep(440, 0.18);
      }
    }
    if (countdownT <= 0) beginRacing();
  }

  if (state === 'racing' || state === 'finished') {
    raceT += dt;
    updateCars(dt);
  }

  if (state !== 'menu') updateCamera(dt);
  else {
    const t = clock.elapsedTime * 0.15;
    camera.position.set(Math.sin(t) * 30, 12, -230 + Math.cos(t) * 10);
    camera.lookAt(0, 2, -210);
  }

  updateAudio(dt);
  updateHUD(raceT);
  drawMinimap();
  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

setupCars();
animate();
