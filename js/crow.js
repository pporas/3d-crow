// 3D 크로우: ID 카드의 턴어라운드(정면/후면/측면/3/4뷰)를 충실히 재현한 절차적 모델.
// 둥근 숯빛 머리·볼록한 배·비대칭 새 실루엣, 물결 가슴털, 통통한 회색 부리(입 안 혀 포함),
// 반짝이는 까만 눈, 4깃털 층진 날개, 3엽 위로 솟은 꼬리, 통통한 세 발가락 회색 발.
import * as THREE from 'three';
import { CAM_PITCH } from './world.js';

const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const PALETTE = {
  feather: 0x353841,
  featherDark: 0x282b33,
  featherLight: 0x434752,
  outline: 0x13151b,
  beak: 0x7e828c,
  beakDark: 0x61656f,
  feet: 0x676b76,
  mouth: 0x361e25,
  tongue: 0xc2707a,
};

function stdMat(color, rough = 0.78, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, ...extra });
}

// 부드러운 외곽선(인버티드 헐): 캐릭터 시트의 깔끔한 숯빛 윤곽선을 3D로 재현
function makeOutlineMat(color = PALETTE.outline) {
  return new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
}

function addOutline(mesh, thickness = 0.022, mat = null) {
  const g = mesh.geometry.clone();
  g.computeVertexNormals();
  const pos = g.attributes.position;
  const nrm = g.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      pos.getX(i) + nrm.getX(i) * thickness,
      pos.getY(i) + nrm.getY(i) * thickness,
      pos.getZ(i) + nrm.getZ(i) * thickness
    );
  }
  const out = new THREE.Mesh(g, mat || makeOutlineMat());
  out.renderOrder = -1;
  mesh.add(out);
  return out;
}

// 구간 스플라인 샘플러
function makeSampler(points) {
  const curve = new THREE.CatmullRomCurve3(
    points.map(([y, v]) => new THREE.Vector3(v, y, 0)),
    false,
    'centripetal',
    0.5
  );
  const samples = curve.getPoints(96);
  return (y) => {
    if (y <= samples[0].y) return Math.max(0, samples[0].x);
    const last = samples[samples.length - 1];
    if (y >= last.y) return Math.max(0, last.x);
    for (let i = 1; i < samples.length; i++) {
      if (samples[i].y >= y) {
        const a = samples[i - 1], b = samples[i];
        const t = (y - a.y) / Math.max(1e-6, b.y - a.y);
        return Math.max(0, lerp(a.x, b.x, t));
      }
    }
    return 0;
  };
}

// ── 몸통 프로파일 (레퍼런스 정면·측면 실루엣 정밀 계측 기반, 높이 y=0.07..1.85) ──
const RX_PTS = [
  [0.07, 0.00], [0.09, 0.35], [0.15, 0.56], [0.26, 0.70], [0.42, 0.79],
  [0.58, 0.81], [0.76, 0.78], [0.95, 0.72], [1.10, 0.675], [1.24, 0.655],
  [1.38, 0.62], [1.52, 0.55], [1.64, 0.455], [1.74, 0.335], [1.81, 0.19], [1.85, 0.00],
];
const ZF_PTS = [
  [0.07, 0.00], [0.09, 0.31], [0.15, 0.47], [0.26, 0.60], [0.42, 0.69],
  [0.60, 0.73], [0.78, 0.72], [0.96, 0.665], [1.12, 0.64], [1.26, 0.635],
  [1.40, 0.595], [1.54, 0.52], [1.66, 0.42], [1.75, 0.30], [1.81, 0.17], [1.85, 0.00],
];
const ZB_PTS = [
  [0.07, 0.00], [0.09, 0.35], [0.15, 0.57], [0.26, 0.78], [0.42, 0.90],
  [0.58, 0.91], [0.76, 0.85], [0.95, 0.76], [1.12, 0.69], [1.26, 0.645],
  [1.40, 0.595], [1.54, 0.525], [1.66, 0.425], [1.75, 0.305], [1.81, 0.17], [1.85, 0.00],
];

const rxAt = makeSampler(RX_PTS);
const zfAt = makeSampler(ZF_PTS);
const zbAt = makeSampler(ZB_PTS);

const Y_MIN = 0.07;
const Y_MAX = 1.85;

// 몸통 표면 점 계산 (a=0: 정면 +Z, a=±π/2: 좌우 ±X, a=π: 후면 -Z)
function bodyPoint(y, a, out = 0) {
  const rx = rxAt(y);
  const c = Math.cos(a);
  const s = Math.sin(a);
  const rz = c >= 0 ? zfAt(y) : zbAt(y);
  const x = s * rx;
  const z = c * rz;
  if (out === 0) return new THREE.Vector3(x, y, z);
  const n = bodyNormal(y, a);
  return new THREE.Vector3(x + n.x * out, y + n.y * out, z + n.z * out);
}

// 외향 법선: ta(+X at front) × ty(+Y) = +Z (바깥쪽!)
function bodyNormal(y, a) {
  const dy = 0.015, da = 0.02;
  const y0 = clamp(y - dy, Y_MIN + 0.005, Y_MAX - 0.005);
  const y1 = clamp(y + dy, Y_MIN + 0.005, Y_MAX - 0.005);
  const p0 = bodyPoint(y0, a, 0), p1 = bodyPoint(y1, a, 0);
  const pa = bodyPoint(y, a - da, 0), pb = bodyPoint(y, a + da, 0);
  const ty = p1.sub(p0);
  const ta = pb.sub(pa);
  return new THREE.Vector3().crossVectors(ta, ty).normalize();
}

// 비대칭 새 몸통 메시 생성
function buildBodyGeometry(segsU = 72, segsV = 52) {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iv = 0; iv <= segsV; iv++) {
    const v = iv / segsV;
    const t = 0.5 - 0.5 * Math.cos(v * Math.PI);
    const y = lerp(Y_MIN, Y_MAX, t);
    const rx = rxAt(y);
    const zf = zfAt(y);
    const zb = zbAt(y);

    for (let iu = 0; iu <= segsU; iu++) {
      const u = iu / segsU;
      const a = (u - 0.5) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const rz = c >= 0 ? zf : zb;
      positions.push(s * rx, y, c * rz);
      uvs.push(u, t);
    }
  }

  const stride = segsU + 1;
  for (let iv = 0; iv < segsV; iv++) {
    for (let iu = 0; iu < segsU; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = (iv + 1) * stride + iu;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// 몸통 캔버스 텍스처: 정수리 밝은 숯빛 광택, 배 아래 음영, 가슴 물결 깃털 아래 크리즈
function makeBodyTexture() {
  const W = 512, H = 512;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');

  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0.00, '#4c505a');
  grad.addColorStop(0.20, '#3f434d');
  grad.addColorStop(0.45, '#353942');
  grad.addColorStop(0.74, '#2d3039');
  grad.addColorStop(0.91, '#252830');
  grad.addColorStop(1.00, '#1f222a');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);

  // 정수리 부드러운 하이라이트
  const crown = g.createRadialGradient(W * 0.47, H * 0.14, 8, W * 0.49, H * 0.17, 118);
  crown.addColorStop(0, 'rgba(128, 134, 148, 0.28)');
  crown.addColorStop(0.55, 'rgba(98, 104, 118, 0.10)');
  crown.addColorStop(1, 'rgba(98, 104, 118, 0)');
  g.fillStyle = crown;
  g.fillRect(0, 0, W, H * 0.46);

  // 부리 아래 소프트 음영
  const underBeak = g.createRadialGradient(W * 0.5, H * 0.40, 4, W * 0.5, H * 0.41, 44);
  underBeak.addColorStop(0, 'rgba(24, 27, 34, 0.30)');
  underBeak.addColorStop(1, 'rgba(24, 27, 34, 0)');
  g.fillStyle = underBeak;
  g.fillRect(W * 0.35, H * 0.28, W * 0.3, H * 0.25);

  // 가슴털 물결 끝선 아래 은은한 그림자 크리즈
  g.save();
  g.strokeStyle = 'rgba(22, 25, 32, 0.46)';
  g.lineWidth = 4.5;
  g.lineCap = 'round';
  g.filter = 'blur(2.2px)';
  const tufts = [
    [-0.078, 0.548, 0.029],
    [-0.041, 0.576, 0.033],
    [ 0.000, 0.592, 0.036],
    [ 0.041, 0.576, 0.033],
    [ 0.078, 0.548, 0.029],
  ];
  for (const [du, cy, r] of tufts) {
    g.beginPath();
    g.arc((0.5 + du) * W, cy * H, r * W * 0.72, 0.15 * Math.PI, 0.85 * Math.PI);
    g.stroke();
  }
  g.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// 윗부리 텍스처
function makeBeakTexture() {
  const W = 256, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0.00, '#787c86');
  grad.addColorStop(0.25, '#9ea2ac'); // 상단 중앙 능선 밝은 회색
  grad.addColorStop(0.50, '#787c86');
  grad.addColorStop(0.75, '#585c66');
  grad.addColorStop(1.00, '#787c86');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);

  const tipGrad = g.createLinearGradient(0, 0, 0, H);
  tipGrad.addColorStop(0.0, 'rgba(38, 41, 48, 0.22)');
  tipGrad.addColorStop(0.45, 'rgba(38, 41, 48, 0.0)');
  tipGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.08)');
  g.fillStyle = tipGrad;
  g.fillRect(0, 0, W, H);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ── 가슴 보송보송 물결 깃털 1가닥 (위쪽은 매끄럽게 몸에 스며들고 아래만 통통한 물방울 팁) ──
function buildChestTuftGeometry(width = 0.14, height = 0.20, depth = 0.045) {
  const g = new THREE.SphereGeometry(1, 20, 16);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const v = (y + 1) * 0.5; // 0=아래 끝, 1=위쪽 몸통 합류
    const wCurve = Math.sin(Math.pow(v, 0.72) * Math.PI);
    x *= width * (0.40 + 0.60 * (0.28 + 0.72 * wCurve));
    y = (v - 0.5) * height;
    // 위쪽(v→1)은 z를 납작하게 눌러 경계 단차 제거, 아래 30%만 부드럽게 돌출
    const bulge = Math.sin(Math.pow(1 - v, 1.3) * Math.PI);
    z = z > 0 ? z * depth * (0.08 + 0.92 * bulge) : z * depth * 0.25;
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

// ── 윗부리: 정면에서 통통한 둥근 마름모/방패 모양, 측면에서 짧고 통통한 귀여운 새 부리 ──
function buildUpperBeakGeometry() {
  const segsU = 40, segsV = 26;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iv = 0; iv <= segsV; iv++) {
    const f = iv / segsV;
    const profile = Math.pow(Math.max(0, 1 - Math.pow(f, 1.75)), 0.56);
    const halfW = 0.255 * profile;
    const topH = 0.165 * Math.pow(Math.max(0, 1 - Math.pow(f, 1.55)), 0.56);
    // 매처럼 심하게 꺾이지 않고 부드럽고 통통하게 앞으로 뻗어 끝만 살짝 내려옴
    const droop = -0.048 * f * f - 0.012 * f;
    const z = lerp(-0.07, 0.305, f);

    for (let iu = 0; iu <= segsU; iu++) {
      const u = iu / segsU;
      const a = u * Math.PI * 2;
      const cx = Math.cos(a);
      const sy = Math.sin(a);
      const x = cx * halfW;
      let y;
      if (sy >= 0) {
        const ridge = Math.pow(sy, 0.84);
        y = droop + ridge * topH;
      } else {
        // 정면에서 귀여운 V자 미소선을 만드는 아랫선
        const vDrop = (1 - cx * cx) * (-0.044 * (1 - f * 0.25));
        y = droop + vDrop + sy * (0.022 * profile);
      }
      positions.push(x, y, z);
      uvs.push(u, 1 - f);
    }
  }

  const stride = segsU + 1;
  for (let iv = 0; iv < segsV; iv++) {
    for (let iu = 0; iu < segsU; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = (iv + 1) * stride + iu;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// ── 아랫부리: 측면·정면 모두 윗부리 아래에 통통하게 받쳐주는 U자 턱 (벌리면 분홍 입안!) ──
function buildLowerBeakGeometry() {
  const segsU = 36, segsV = 22;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iv = 0; iv <= segsV; iv++) {
    const f = iv / segsV;
    const profile = Math.pow(Math.max(0, 1 - Math.pow(f, 1.65)), 0.56);
    const halfW = 0.228 * profile;
    const botH = 0.105 * Math.pow(Math.max(0, 1 - Math.pow(f, 1.45)), 0.56);
    const z = lerp(-0.05, 0.275, f);
    const droop = -0.010 * f * f;

    for (let iu = 0; iu <= segsU; iu++) {
      const u = iu / segsU;
      const a = u * Math.PI * 2;
      const cx = Math.cos(a);
      const sy = Math.sin(a);
      const x = cx * halfW;
      let y;
      if (sy <= 0) {
        y = droop + sy * botH;
      } else {
        // 안쪽 오목면
        y = droop + sy * 0.010 * profile - (1 - cx * cx) * 0.024 * (1 - f * 0.45);
      }
      positions.push(x, y, z);
      uvs.push(u, 1 - f);
    }
  }

  const stride = segsU + 1;
  for (let iv = 0; iv < segsV; iv++) {
    for (let iu = 0; iu < segsU; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = (iv + 1) * stride + iu;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// ── 통통한 둥근 깃털 1가닥 (피벗 y=0에서 아래 y=-len 방향으로 뻗음, 와인딩 보존) ──
function buildFeatherGeometry(len, widX, widZ, curveX = 0, curveZ = 0) {
  const g = new THREE.SphereGeometry(1, 22, 16);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const t = (1 - y) * 0.5; // 0=뿌리, 1=깃털 끝 (d(ny)/dy > 0)
    const wProf = 0.30 + 0.70 * Math.sin(Math.pow(t, 0.68) * Math.PI);
    const tProf = 0.35 + 0.65 * Math.sin(Math.pow(t, 0.65) * Math.PI);
    const nx = x * widX * wProf + curveX * t * t;
    const ny = -t * len;
    const nz = z * widZ * tProf + curveZ * t * t;
    p.setXYZ(i, nx, ny, nz);
  }
  g.computeVertexNormals();
  return g;
}

// ── 날개 조립: 측면에서 매끈하게 뒤·아래로 흐르는 물방울 날개 + 4가닥 둥근 끝깃털 ──
// rx > 0 회전이 -Y 깃털을 뒤쪽(-Z)으로 매끄럽게 넘겨준다!
function buildWing(sx, M, outlineMat) {
  const pivot = new THREE.Group();
  const w = new THREE.Group();
  pivot.add(w);

  // 메인 날개 덮깃: 위는 어깨에 쏙 붙고, 아래·뒤로 사선으로 흐르는 통통한 새 날개
  const mainGeo = new THREE.SphereGeometry(1, 32, 24);
  const mp = mainGeo.attributes.position;
  for (let i = 0; i < mp.count; i++) {
    let x = mp.getX(i), y = mp.getY(i), z = mp.getZ(i);
    const t = (1 - y) * 0.5; // 0=어깨, 1=날개 아래끝
    // 측면에서 앞쪽은 매끈한 곡선, 뒤·아래로 갈수록 부드럽게 흐르는 날개 폭
    const chord = 0.16 + 0.16 * Math.sin(Math.pow(t, 0.8) * Math.PI);
    const thick = 0.115 * (0.45 + 0.55 * Math.sin(Math.pow(t, 0.72) * Math.PI));
    const cup = -sx * 0.035 * (1 - z * z * 0.5) * Math.sin(t * Math.PI);
    // 뒤쪽(-Z)으로 자연스럽게 사선 스윕!
    const sweepBack = -0.34 * t * t - 0.12 * t;
    // 정면에서 어깨는 자연스럽게 붙고 아래쪽이 통통하게 벌어짐
    const flareOut = sx * (0.105 * Math.sin(t * Math.PI * 0.85) + 0.082 * t);
    mp.setXYZ(
      i,
      x * thick + flareOut + cup,
      -t * 0.62 + 0.02,
      z * chord + sweepBack
    );
  }
  mainGeo.computeVertexNormals();
  const mainMesh = new THREE.Mesh(mainGeo, M.wing);
  addOutline(mainMesh, 0.020, outlineMat);
  w.add(mainMesh);

  // 4개의 둥근 끝깃털: 모두 +rx로 뒤쪽(-Z)을 향해 부채꼴로 우아하게 펼쳐짐!
  // 접었을 땐 측면·후면의 귀여운 계단식 깃털 물결, 들었을 땐 3/4뷰의 4가닥 손가락 깃털!
  const tips = [
    // [len, thickX, widZ, px, py, pz, rx(+가 뒤쪽!), rz]
    [0.42, 0.075, 0.115, sx * 0.145, -0.38, -0.05,  0.14, sx * 0.08], // 1번 앞·가장 긴 주날개
    [0.40, 0.072, 0.112, sx * 0.138, -0.38, -0.15,  0.46, sx * 0.10], // 2번
    [0.36, 0.068, 0.106, sx * 0.122, -0.35, -0.24,  0.76, sx * 0.11], // 3번
    [0.30, 0.062, 0.096, sx * 0.102, -0.29, -0.31,  1.06, sx * 0.10], // 4번 뒤·가장 위쪽
  ];
  for (const [len, thickX, widZ, px, py, pz, rx, rz] of tips) {
    const fg = buildFeatherGeometry(len, thickX, widZ, sx * 0.02, -0.03);
    const fm = new THREE.Mesh(fg, M.wingDark);
    fm.position.set(px, py, pz);
    fm.rotation.set(rx, -sx * 0.08, rz);
    addOutline(fm, 0.017, outlineMat);
    w.add(fm);
  }

  // 측면 중앙의 은은한 2층 덮깃 물결 (역시 +rx로 뒤쪽을 향함!)
  const coverts = [
    [0.24, 0.044, 0.100, sx * 0.172, -0.24, -0.03,  0.30, sx * 0.05],
    [0.23, 0.042, 0.096, sx * 0.165, -0.24, -0.14,  0.60, sx * 0.06],
    [0.20, 0.040, 0.088, sx * 0.145, -0.21, -0.24,  0.88, sx * 0.06],
  ];
  for (const [len, thickX, widZ, px, py, pz, rx, rz] of coverts) {
    const fg = buildFeatherGeometry(len, thickX, widZ, 0, -0.015);
    const fm = new THREE.Mesh(fg, M.wingLight);
    fm.position.set(px, py, pz);
    fm.rotation.set(rx, -sx * 0.06, rz);
    w.add(fm);
  }

  pivot.userData.side = sx;
  return pivot;
}

// ── 꼬리: 뒤에서 보면 넓은 3엽 클로버 부채꼴, 옆에서 보면 위로 쫑긋 들린 통통한 꼬리 ──
const TAIL_UP = 0.62;
function buildTail(M, outlineMat) {
  const tail = new THREE.Group();
  const lobes = [
    // [angY(+가 -Z를 왼쪽(-X)으로 펼침!), tiltX, len, widX, thickZ, ox, oy, oz]
    [ 0.00,  0.14, 0.54, 0.195, 0.108,  0.00,  0.055,  0.00],
    [ 0.54,  0.00, 0.48, 0.172, 0.098, -0.11, -0.015,  0.03],
    [-0.54,  0.00, 0.48, 0.172, 0.098,  0.11, -0.015,  0.03],
  ];
  for (const [ay, tx, len, widX, thickZ, ox, oy, oz] of lobes) {
    const fg = buildFeatherGeometry(len, widX, thickZ, 0, 0.04);
    const fm = new THREE.Mesh(fg, M.wingDark);
    const holder = new THREE.Group();
    holder.position.set(ox, oy, oz);
    holder.rotation.y = ay;
    fm.rotation.x = Math.PI / 2 + tx;
    addOutline(fm, 0.020, outlineMat);
    holder.add(fm);
    tail.add(holder);
  }
  return tail;
}

// ── 발: 통통하고 동글동글한 회색 세 발가락 + 뒤꿈치 ──
function buildFoot(sx, M, outlineMat) {
  const g = new THREE.Group();

  const ankle = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.078, 0.18, 12), M.feet);
  ankle.position.set(0, 0.11, -0.02);
  g.add(ankle);

  const toes = [
    [-0.44, 0.145, 0.062],
    [ 0.00, 0.165, 0.065],
    [ 0.44, 0.145, 0.062],
  ];
  for (const [ang, len, rad] of toes) {
    const holder = new THREE.Group();
    holder.rotation.y = ang;
    const toeGeo = new THREE.CapsuleGeometry(rad, len, 8, 14);
    const toe = new THREE.Mesh(toeGeo, M.feet);
    toe.rotation.x = Math.PI / 2;
    toe.scale.set(1.06, 1.0, 0.76);
    toe.position.set(0, 0, len * 0.5 + 0.04);
    addOutline(toe, 0.015, outlineMat);
    holder.add(toe);
    g.add(holder);
  }

  const heel = new THREE.Mesh(new THREE.CapsuleGeometry(0.054, 0.10, 6, 12), M.feet);
  heel.rotation.x = Math.PI / 2;
  heel.scale.set(1.05, 1.0, 0.76);
  heel.position.set(0, 0, -0.075);
  addOutline(heel, 0.015, outlineMat);
  g.add(heel);

  g.rotation.y = sx * 0.16;
  return g;
}

export class Crow {
  constructor() {
    this.root = new THREE.Group();
    this.pose = new THREE.Group();
    this.squashG = new THREE.Group();
    this.tiltG = new THREE.Group();
    this.root.add(this.pose);
    this.pose.add(this.squashG);
    this.squashG.add(this.tiltG);

    const bodyTex = makeBodyTexture();
    const beakTex = makeBeakTexture();
    const outlineMat = makeOutlineMat(PALETTE.outline);

    const M = {
      body: new THREE.MeshStandardMaterial({ map: bodyTex, roughness: 0.80, metalness: 0.02 }),
      chest: stdMat(0x373b44, 0.85),
      wing: stdMat(0x31353e, 0.80),
      wingLight: stdMat(0x393d47, 0.82),
      wingDark: stdMat(0x282b34, 0.82),
      beak: new THREE.MeshStandardMaterial({ map: beakTex, roughness: 0.44, metalness: 0.03 }),
      beakLower: stdMat(0x6c707b, 0.50),
      nostril: stdMat(0x2b2e36, 0.82),
      feet: stdMat(PALETTE.feet, 0.58),
      eye: new THREE.MeshStandardMaterial({ color: 0x07080b, roughness: 0.06, metalness: 0.12 }),
      eyeRim: stdMat(0x16181f, 0.78),
      shine: new THREE.MeshBasicMaterial({ color: 0xffffff }),
      mouth: stdMat(PALETTE.mouth, 0.90),
      tongue: stdMat(PALETTE.tongue, 0.55),
      blush: new THREE.MeshBasicMaterial({ color: 0xff8fa3, transparent: true, opacity: 0 }),
    };
    this.M = M;
    const T = this.tiltG;

    // 1. 비대칭 새 몸통 + 숯빛 외곽선
    const bodyGeo = buildBodyGeometry(72, 52);
    this.bodyMesh = new THREE.Mesh(bodyGeo, M.body);
    addOutline(this.bodyMesh, 0.024, outlineMat);
    T.add(this.bodyMesh);

    const placeOnBody = (obj, y, a, out = 0) => {
      const p = bodyPoint(y, a, out);
      const n = bodyNormal(y, a);
      obj.position.copy(p);
      obj.lookAt(p.clone().add(n));
      return obj;
    };

    // 2. 가슴 보송한 물결 깃털 (이제 바깥 법선 방향으로 매끈하게 밀착!)
    const chestTufts = [
      // [y, angle, width, height, depth, out]
      [0.86,  0.00, 0.145, 0.21, 0.044, -0.008],
      [0.89, -0.22, 0.135, 0.20, 0.040, -0.010],
      [0.89,  0.22, 0.135, 0.20, 0.040, -0.010],
      [0.94, -0.42, 0.115, 0.17, 0.034, -0.012],
      [0.94,  0.42, 0.115, 0.17, 0.034, -0.012],
    ];
    for (const [cy, ca, cw, ch, cd, cout] of chestTufts) {
      const tg = buildChestTuftGeometry(cw, ch, cd);
      const tm = new THREE.Mesh(tg, M.chest);
      placeOnBody(tm, cy, ca, cout);
      T.add(tm);
    }

    // 3. 얼굴 (반짝이는 까만 눈 + 또렷한 흰색 하이라이트 + 볼터치 + 통통한 회색 부리)
    this.face = new THREE.Group();
    T.add(this.face);

    this.eyes = [];
    for (const sx of [-1, 1]) {
      const g = new THREE.Group();
      placeOnBody(g, 1.29, sx * 0.51, -0.018);
      // 부드러운 눈테
      const rim = new THREE.Mesh(new THREE.SphereGeometry(0.102, 20, 16), M.eyeRim);
      rim.scale.set(0.95, 1.16, 0.45);
      rim.position.z = -0.008;
      g.add(rim);
      // 반짝이는 까만 구슬 눈
      const eyeBall = new THREE.Mesh(new THREE.SphereGeometry(0.093, 24, 18), M.eye);
      eyeBall.scale.set(0.94, 1.15, 0.64);
      g.add(eyeBall);
      // 레퍼런스처럼 또렷하고 동그란 흰색 하이라이트 1점 (이제 +Z가 정확히 바깥쪽!)
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.027, 14, 10), M.shine);
      shine.scale.set(1.0, 1.0, 0.55);
      shine.position.set(sx < 0 ? 0.022 : -0.022, 0.038, 0.056);
      g.add(shine);
      this.face.add(g);
      this.eyes.push(g);

      const blush = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 10), M.blush);
      blush.scale.set(1.25, 0.68, 0.25);
      placeOnBody(blush, 1.11, sx * 0.68, 0.004);
      this.face.add(blush);
    }

    // 부리 피벗
    this.beakPivot = new THREE.Group();
    this.beakPivot.position.copy(bodyPoint(1.21, 0, -0.02));
    this.beakPivot.rotation.x = 0.02;
    this.face.add(this.beakPivot);

    // 윗부리 그룹 (입 크게 벌릴 때 아주 살짝 들림)
    this.upperBeakG = new THREE.Group();
    this.beakPivot.add(this.upperBeakG);

    const upperGeo = buildUpperBeakGeometry();
    const upperBeak = new THREE.Mesh(upperGeo, M.beak);
    addOutline(upperBeak, 0.015, outlineMat);
    this.upperBeakG.add(upperBeak);

    // 윗부리 작은 콧구멍 2개 (ID 카드 디테일!)
    for (const sx of [-1, 1]) {
      const nos = new THREE.Mesh(new THREE.SphereGeometry(0.013, 10, 8), M.nostril);
      nos.scale.set(0.85, 1.25, 0.55);
      nos.position.set(sx * 0.058, 0.088, 0.125);
      this.upperBeakG.add(nos);
    }

    // 입 안쪽 어두운 공간 (입을 벌리면 또렷이 보이는 안쪽 어둠)
    const mouthCavity = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), M.mouth);
    mouthCavity.scale.set(1.26, 0.68, 0.92);
    mouthCavity.position.set(0, -0.038, 0.065);
    this.beakPivot.add(mouthCavity);

    // 아랫부리 + 통통한 분홍 혀
    this.lowerBeak = new THREE.Group();
    this.lowerBeak.position.set(0, -0.034, 0.005);
    this.beakPivot.add(this.lowerBeak);

    const lowerGeo = buildLowerBeakGeometry();
    const lowerMesh = new THREE.Mesh(lowerGeo, M.beakLower);
    addOutline(lowerMesh, 0.014, outlineMat);
    this.lowerBeak.add(lowerMesh);

    const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.105, 16, 12), M.tongue);
    tongue.scale.set(1.26, 0.40, 1.15);
    tongue.position.set(0, 0.008, 0.095);
    this.lowerBeak.add(tongue);

    // 소품(물뿌리개, 책, 동전)을 무는 기준점
    this.beakTip = new THREE.Object3D();
    this.beakTip.position.set(0, -0.055, 0.33);
    this.beakPivot.add(this.beakTip);

    // 4. 양쪽 날개 (어깨에 자연스럽게 밀착)
    this.wings = [];
    for (const sx of [-1, 1]) {
      const wing = buildWing(sx, M, outlineMat);
      wing.position.set(sx * 0.66, 1.04, -0.02);
      T.add(wing);
      this.wings.push(wing);
    }

    // 5. 꼬리 (뒤쪽 아래 엉덩이에서 위로 쫑긋)
    this.tail = buildTail(M, outlineMat);
    this.tail.position.set(0, 0.43, -0.80);
    this.tail.rotation.x = TAIL_UP;
    T.add(this.tail);

    // 6. 통통한 세 발가락 회색 발
    this.feet = [];
    for (const sx of [-1, 1]) {
      const foot = buildFoot(sx, M, outlineMat);
      foot.position.set(sx * 0.31, 0.058, 0.27);
      this.pose.add(foot);
      this.feet.push(foot);
    }

    // 누운 자세: 베개에 등을 기대듯 뒤로 약 55° 젖힌다
    this.lieQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.98);
    this.center = new THREE.Vector3(0, 0.92, 0);
    // 매 프레임 GC 할당 방지용 재사용 임시 객체
    this._idQ = new THREE.Quaternion();
    this._tmpQ = new THREE.Quaternion();
    this._tmpV = new THREE.Vector3();

    const base = {
      lie: 0, sit: 0, flap: 0, walk: 0, tiltX: 0, roll: 0, squash: 1,
      wingL: 0, wingR: 0, beak: 0, eye: 1, look: 0, lookUp: 0,
      blanket: 0, blush: 0, hop: 0, feetUp: 0,
    };
    this.p = { ...base };
    this.t = { ...base };
    this.rates = {
      lie: 3, sit: 6, flap: 8, walk: 8, tiltX: 7, roll: 7, squash: 14,
      wingL: 10, wingR: 10, beak: 18, eye: 22, look: 4, lookUp: 4,
      blanket: 2.5, blush: 3, hop: 20, feetUp: 8,
    };
    this.heading = Math.PI / 4;
    this.time = 0;
    this.walkPhase = 0;
    this.walkSpeed = 0;
    this.nextBlink = 2;
    this.blinkT = -1;
    this.sleeping = false;
    this.overrides = {};
    this.talk = 0;
    this.happyEyes = false;
  }

  set(vals) { Object.assign(this.t, vals); }
  snap(vals) { Object.assign(this.t, vals); Object.assign(this.p, vals); }

  update(dt) {
    this.time += dt;
    const p = this.p, t = this.t;
    for (const k in t) p[k] = damp(p[k], t[k], this.rates[k] ?? 8, dt);

    // 걷기 주기
    this.walkPhase += dt * (5 + this.walkSpeed * 3.2) * (p.walk > 0.05 ? 1 : 0);
    const wp = this.walkPhase;
    const w = p.walk;
    const bounce = Math.abs(Math.sin(wp)) * 0.1 * w;

    // 깜빡임
    let eye = p.eye;
    if (!this.sleeping) {
      this.nextBlink -= dt;
      if (this.nextBlink <= 0) { this.blinkT = 0; this.nextBlink = 1.8 + Math.random() * 3.5; }
      if (this.blinkT >= 0) {
        this.blinkT += dt;
        const b = this.blinkT / 0.16;
        if (b >= 1) this.blinkT = -1; else eye = Math.min(eye, Math.abs(1 - 2 * b));
      }
    }
    for (const e of this.eyes) e.scale.y = Math.max(0.08, eye);
    this.M.blush.opacity = p.blush * 0.55;

    // 숨쉬기 + 스쿼시 (비행 중에는 위아래로 뭉개지지 않도록 정상 비율 유지)
    const breath = Math.sin(this.time * (this.sleeping ? 1.3 : 2.4)) * (this.sleeping ? 0.025 : 0.014);
    const sq = lerp(p.squash + breath, 1 + breath * 0.4, clamp(p.flap * 1.4, 0, 1));
    this.squashG.scale.set(1 + (1 - sq) * 0.55, sq, 1 + (1 - sq) * 0.55);
    this.squashG.position.y = bounce - p.sit * 0.07;

    // 기울기(뒤뚱 걸음 + 자세)
    this.tiltG.rotation.set(p.tiltX + p.lookUp, p.look, p.roll + Math.sin(wp) * 0.13 * w);

    // 날개: 양수(+sx) 회전이 바깥·위쪽으로 펼쳐짐!
    const flapA = Math.sin(this.time * 24) * p.flap;
    for (const wg of this.wings) {
      const sx = wg.userData.side;
      const extra = sx < 0 ? p.wingL : p.wingR;
      const lift = clamp(Math.max(0, flapA) * 1.15 + p.flap * 0.55 + extra * 1.25 + Math.sin(wp) * 0.06 * w, -0.1, 2.38);
      wg.rotation.z = sx * (0.05 + lift);
      // 날개를 들 때 바깥·앞쪽으로 자연스럽게 펴서 양쪽 모두 4개 끝깃털이 부채처럼 드러나게
      wg.rotation.y = -sx * Math.min(1, lift * 0.5) * 0.20;
      wg.rotation.x = -flapA * 0.25 - Math.min(1, lift * 0.45) * 0.14;
    }
    this.tail.rotation.x = TAIL_UP + Math.sin(wp * 2) * 0.06 * w + p.flap * 0.22;

    // 부리: 아랫부리가 시원하게 열리고 윗부리도 살짝 들려 귀여운 분홍 입안이 보임
    const talkOpen = this.talk > 0 ? (0.5 + 0.5 * Math.sin(this.time * 26)) * this.talk : 0;
    const openAmt = Math.max(p.beak, talkOpen);
    this.upperBeakG.rotation.x = -openAmt * 0.16;
    this.lowerBeak.rotation.x = openAmt * 0.88;
    this.lowerBeak.position.y = -0.034 - openAmt * 0.028;

    // 발: 걸을 때 번갈아 들기
    for (let i = 0; i < this.feet.length; i++) {
      const f = this.feet[i];
      const ph = Math.sin(wp + i * Math.PI);
      f.position.y = 0.058 + Math.max(0, ph) * 0.11 * w + p.feetUp * 0.25;
      f.position.z = 0.27 + ph * 0.09 * w;
      f.visible = p.sit < 0.6;
      f.rotation.x = -p.feetUp * 0.8;
    }

    // 눕기: 몸 중심을 축으로 회전 (임시 객체 재사용으로 프레임당 메모리 할당 0)
    this._tmpQ.copy(this._idQ).slerp(this.lieQ, p.lie);
    this.pose.quaternion.copy(this._tmpQ);
    this._tmpV.copy(this.center).applyQuaternion(this._tmpQ);
    this.pose.position.set(
      this.center.x - this._tmpV.x,
      this.center.y - this._tmpV.y - 0.3 * p.lie + p.hop,
      this.center.z - this._tmpV.z - 0.15 * p.lie
    );

    this.root.rotation.y = this.heading;
  }
}

// ── 소품 ─────────────────────────────────────────────────
export function makeWateringCan() {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x2f8796, roughness: 0.35, metalness: 0.35 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xc9a25a, roughness: 0.3, metalness: 0.7 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.23, 0.34, 24), metal);
  body.position.y = -0.38;
  g.add(body);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.025, 8, 24), brass);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = -0.21;
  g.add(rim);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.028, 8, 20, Math.PI), metal);
  handle.position.y = -0.2;
  g.add(handle);
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 0.46, 10), metal);
  spout.position.set(0, -0.34, 0.33);
  spout.rotation.x = 0.95;
  g.add(spout);
  const rose = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.035, 0.08, 12), brass);
  rose.position.set(0, -0.2, 0.52);
  rose.rotation.x = 0.95;
  g.add(rose);
  g.userData.tip = new THREE.Object3D();
  g.userData.tip.position.set(0, -0.17, 0.56);
  g.add(g.userData.tip);
  g.scale.setScalar(1.1);
  return g;
}

export function makeBook(color = 0x1f6b73) {
  const g = new THREE.Group();
  const cover = new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
  const paper = new THREE.MeshStandardMaterial({ color: 0xf4eee0, roughness: 0.95 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xd2a94f, roughness: 0.35, metalness: 0.6 });
  const W = 0.46, D = 0.64, T = 0.05;
  const half = (side) => {
    const h = new THREE.Group();
    const c = new THREE.Mesh(new THREE.BoxGeometry(W, 0.025, D), cover);
    c.position.set(side * W / 2, 0, 0);
    h.add(c);
    const pg = new THREE.Mesh(new THREE.BoxGeometry(W - 0.04, T, D - 0.05), paper);
    pg.position.set(side * (W / 2 - 0.01), 0.035, 0);
    h.add(pg);
    const band = new THREE.Mesh(new THREE.BoxGeometry(W * 0.98, 0.028, 0.05), gold);
    band.position.set(side * W / 2, -0.002, D * 0.28);
    h.add(band);
    return h;
  };
  g.userData.L = half(-1);
  g.userData.R = half(1);
  g.add(g.userData.L, g.userData.R);
  g.userData.setOpen = (o) => {
    g.userData.L.rotation.z = -0.12 * o;
    g.userData.R.rotation.z = Math.PI * (1 - o) + 0.12 * o;
    g.userData.R.position.y = (1 - o) * 0.1;
  };
  g.userData.setOpen(0);
  return g;
}

export function makeCoin() {
  const m = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.16, 0.04, 24),
    new THREE.MeshStandardMaterial({ color: 0xf2c94c, roughness: 0.25, metalness: 0.85, emissive: 0x3a2a00 })
  );
  m.rotation.x = Math.PI / 2;
  const g = new THREE.Group();
  g.add(m);
  return g;
}

// ── 크로우 전용 렌더러 ────────────────────────────────────
export class CrowView {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.scene = new THREE.Scene();
    this.FR = { l: -3, r: 3, t: 4.8, b: -1.2 };
    this.camera = new THREE.OrthographicCamera(this.FR.l, this.FR.r, this.FR.t, this.FR.b, 0.1, 100);
    const d = 30;
    this.camera.position.set(
      Math.sin(Math.PI / 4) * Math.cos(CAM_PITCH) * d,
      Math.sin(CAM_PITCH) * d,
      Math.cos(Math.PI / 4) * Math.cos(CAM_PITCH) * d
    );
    this.camera.lookAt(0, 0, 0);

    this.hemi = new THREE.HemisphereLight(0xe4e9f2, 0x454954, 1.35);
    this.scene.add(this.hemi);
    this.key = new THREE.DirectionalLight(0xfcfaf5, 2.2);
    this.key.position.set(-3, 6.5, 4.5);
    this.scene.add(this.key);
    this.fill = new THREE.DirectionalLight(0xd4dce8, 0.95);
    this.fill.position.set(6, 3.5, 6);
    this.scene.add(this.fill);
    this.rim = new THREE.DirectionalLight(0xffffff, 1.3);
    this.rim.position.set(-4, 4, -6);
    this.scene.add(this.rim);
    this.lamp = new THREE.PointLight(0xfff1d6, 0, 8, 1.5);
    this.lamp.position.set(-1, 3.5, -2.5);
    this.scene.add(this.lamp);
    this.size = 0;
    this._ray = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();
    this._projV = new THREE.Vector3();
  }

  setSize(px) {
    // 최대 512px로 제한해 고해상도 화면에서도 선명하면서 GPU 픽셀 부하를 크게 절감
    px = Math.max(96, Math.min(512, Math.round(px / 32) * 32));
    if (Math.abs(px - this.size) < 32) return;
    this.size = px;
    this.renderer.setSize(px, px, false);
  }

  render() { this.renderer.render(this.scene, this.camera); }

  projectRel(v3) {
    this._projV.copy(v3).project(this.camera);
    return [(this._projV.x + 1) / 2, (1 - this._projV.y) / 2];
  }

  hit(rx, ry, objects) {
    this._ndc.set(rx * 2 - 1, 1 - ry * 2);
    this._ray.setFromCamera(this._ndc, this.camera);
    return this._ray.intersectObjects(objects, true)[0] || null;
  }
}

export { THREE };
