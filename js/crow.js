// 3D 크로우: ID 카드의 턴어라운드(정면/후면/측면/3/4뷰)를 참고한 절차적 모델.
// 동그란 숯빛 몸통 하나에 회색 부리, 반짝이는 눈, 접힌 날개, 부채꼴 꼬리, 작은 회색 발.
import * as THREE from 'three';
import { CAM_PITCH } from './world.js';

const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));

function mat(color, rough = 0.85, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, ...extra });
}

function blob(r, sx, sy, sz, material, seg = 32) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.round(seg * 0.7)), material);
  m.scale.set(sx, sy, sz);
  return m;
}

// 앞쪽이 가늘어지고 살짝 아래로 굽은 부리
function beakGeometry(len, wid, hgt, hook) {
  const g = new THREE.SphereGeometry(1, 28, 18);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const f = Math.max(0, z);
    const taper = 1 - f * 0.78;
    x *= wid * taper;
    y = y * hgt * (1 - f * 0.55) - f * f * hook;
    z = z > 0 ? z * len : z * len * 0.25;
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

export const PALETTE = {
  feather: 0x3a3e47,
  featherDark: 0x2d3038,
  featherLight: 0x4b505b,
  beak: 0x7d828c,
  feet: 0x6c717a,
  mouth: 0xc9707a,
  blanket: 0x2a6886,
  sheet: 0xe8ecef,
};

export class Crow {
  constructor() {
    this.root = new THREE.Group();
    this.pose = new THREE.Group();
    this.squashG = new THREE.Group();
    this.tiltG = new THREE.Group();
    this.root.add(this.pose);
    this.pose.add(this.squashG);
    this.squashG.add(this.tiltG);

    const M = {
      feather: mat(PALETTE.feather, 0.88),
      dark: mat(PALETTE.featherDark, 0.9),
      light: mat(0x40444d, 0.95),
      beak: mat(PALETTE.beak, 0.45),
      beakDark: mat(0x5f646d, 0.5),
      feet: mat(PALETTE.feet, 0.6),
      eye: new THREE.MeshStandardMaterial({ color: 0x0b0c10, roughness: 0.12, metalness: 0.1 }),
      shine: new THREE.MeshBasicMaterial({ color: 0xffffff }),
      mouth: mat(PALETTE.mouth, 0.6),
      blush: new THREE.MeshBasicMaterial({ color: 0xff8fa3, transparent: true, opacity: 0 }),
    };
    this.M = M;
    const T = this.tiltG;

    // 몸통: 아래가 살짝 넓은 달걀형
    const bodyGeo = new THREE.SphereGeometry(1, 48, 36);
    const bp = bodyGeo.attributes.position;
    for (let i = 0; i < bp.count; i++) {
      const y = bp.getY(i);
      const k = 1 + (-y) * 0.06 + (y > 0.6 ? -(y - 0.6) * 0.05 : 0);
      bp.setXYZ(i, bp.getX(i) * k * 0.94, y * 0.9, bp.getZ(i) * k * 0.9);
    }
    bodyGeo.computeVertexNormals();
    this.bodyMesh = new THREE.Mesh(bodyGeo, M.feather);
    this.bodyMesh.position.y = 0.96;
    T.add(this.bodyMesh);

    // 가슴 깃털 뭉치
    for (const [x, y, s] of [[-0.18, 0.56, 0.19], [0.18, 0.56, 0.19], [0, 0.46, 0.21], [-0.34, 0.44, 0.14], [0.34, 0.44, 0.14]]) {
      const t = blob(s, 1, 0.8, 0.42, M.light, 18);
      const z = Math.sqrt(Math.max(0, 1 - ((y - 0.96) / 0.9) ** 2 - (x / 0.94) ** 2)) * 0.9;
      t.position.set(x, y, z - 0.03);
      T.add(t);
    }
    // 정수리 깃털 몇 가닥
    for (const [x, rz] of [[-0.06, 0.35], [0.06, -0.3]]) {
      const f = blob(0.12, 0.45, 1, 0.5, M.feather, 14);
      f.position.set(x, 1.86, 0.05);
      f.rotation.z = rz;
      T.add(f);
    }

    // 얼굴: 눈 + 부리
    this.face = new THREE.Group();
    T.add(this.face);
    this.eyes = [];
    for (const sx of [-1, 1]) {
      const g = new THREE.Group();
      g.position.set(sx * 0.33, 1.2, 0.76);
      g.rotation.y = sx * 0.38;
      const e = blob(0.115, 1, 1.12, 0.55, M.eye, 20);
      g.add(e);
      const s1 = blob(0.036, 1, 1, 0.5, M.shine, 10);
      s1.position.set(sx * 0.02 + 0.03, 0.045, 0.06);
      g.add(s1);
      const s2 = blob(0.017, 1, 1, 0.5, M.shine, 8);
      s2.position.set(-0.03, -0.04, 0.06);
      g.add(s2);
      this.face.add(g);
      this.eyes.push(g);
      const blush = blob(0.1, 1.3, 0.7, 0.3, M.blush, 12);
      blush.position.set(sx * 0.5, 0.98, 0.7);
      blush.rotation.y = sx * 0.6;
      this.face.add(blush);
    }
    this.beakPivot = new THREE.Group();
    this.beakPivot.position.set(0, 1.0, 0.8);
    this.beakPivot.rotation.x = 0.12;
    this.face.add(this.beakPivot);
    const upper = new THREE.Mesh(beakGeometry(0.42, 0.21, 0.13, 0.07), M.beak);
    upper.position.set(0, 0.02, 0);
    this.beakPivot.add(upper);
    const mouth = blob(0.11, 1.3, 0.5, 1, M.mouth, 14);
    mouth.position.set(0, -0.03, 0.02);
    this.beakPivot.add(mouth);
    this.lowerBeak = new THREE.Group();
    this.lowerBeak.position.set(0, -0.04, -0.02);
    this.beakPivot.add(this.lowerBeak);
    const lower = new THREE.Mesh(beakGeometry(0.3, 0.16, 0.07, 0.0), M.beakDark);
    lower.position.set(0, -0.02, 0.02);
    this.lowerBeak.add(lower);
    // 소품을 무는 지점
    this.beakTip = new THREE.Object3D();
    this.beakTip.position.set(0, -0.06, 0.36);
    this.beakPivot.add(this.beakTip);

    // 날개
    this.wings = [];
    for (const sx of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(sx * 0.8, 1.18, -0.05);
      const w = new THREE.Group();
      pivot.add(w);
      const main = blob(1, 0.17, 0.52, 0.5, M.dark, 24);
      main.position.set(sx * 0.05, -0.33, -0.02);
      main.rotation.z = sx * 0.12;
      w.add(main);
      for (let k = 0; k < 3; k++) {
        const f = blob(1, 0.11, 0.3, 0.14, M.dark, 14);
        f.position.set(sx * (0.08 + k * 0.01), -0.62 - k * 0.05, -0.28 - k * 0.14);
        f.rotation.x = -0.5 - k * 0.15;
        f.rotation.z = sx * 0.1;
        w.add(f);
      }
      pivot.userData.side = sx;
      T.add(pivot);
      this.wings.push(pivot);
    }

    // 꼬리: 뒤쪽 아래 부채꼴
    this.tail = new THREE.Group();
    this.tail.position.set(0, 0.42, -0.72);
    this.tail.rotation.x = 0.55;
    for (const a of [-0.5, -0.17, 0.17, 0.5]) {
      const f = blob(1, 0.17, 0.07, 0.42, M.dark, 16);
      f.position.set(Math.sin(a) * 0.28, 0, -Math.cos(a) * 0.28 - 0.05);
      f.rotation.y = a;
      this.tail.add(f);
    }
    T.add(this.tail);

    // 발
    this.feet = [];
    for (const sx of [-1, 1]) {
      const g = new THREE.Group();
      g.position.set(sx * 0.32, 0.05, 0.18);
      for (const a of [-0.45, 0, 0.45]) {
        const toe = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.17, 4, 8), M.feet);
        toe.rotation.x = Math.PI / 2;
        const holder = new THREE.Group();
        holder.rotation.y = a;
        toe.position.set(0, 0, 0.12);
        holder.add(toe);
        g.add(holder);
      }
      const back = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.08, 4, 8), M.feet);
      back.rotation.x = Math.PI / 2;
      back.position.set(0, 0, -0.08);
      g.add(back);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.2, 8), M.feet);
      leg.position.set(0, 0.1, -0.01);
      g.add(leg);
      this.pose.add(g);
      this.feet.push(g);
    }

    // 침대용 이불 (루트 기준: 크로우가 바라보는 +z 쪽으로 덮인다)
    this.blanket = new THREE.Group();
    const quilt = blob(1, 1.3, 0.5, 1.5, mat(PALETTE.blanket, 0.95), 40);
    quilt.position.set(0, 0.22, 0.95);
    this.blanket.add(quilt);
    const hem = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 1.7, 6, 16), mat(PALETTE.sheet, 0.9));
    hem.rotation.z = Math.PI / 2;
    hem.position.set(0, 0.62, 0.42);
    hem.rotation.x = 0.5;
    hem.scale.set(1, 1, 0.8);
    this.blanket.add(hem);
    this.blanket.visible = false;
    this.root.add(this.blanket);

    // 누운 자세: 베개에 등을 기대듯 뒤로 약 55° 젖힌다
    this.lieQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.98);
    this.center = new THREE.Vector3(0, 0.96, 0);

    // 현재값(p)과 목표값(t)
    const base = { lie: 0, sit: 0, flap: 0, walk: 0, tiltX: 0, roll: 0, squash: 1, wingL: 0, wingR: 0, beak: 0, eye: 1, look: 0, lookUp: 0, blanket: 0, blush: 0, hop: 0, feetUp: 0 };
    this.p = { ...base };
    this.t = { ...base };
    this.rates = { lie: 3, sit: 6, flap: 8, walk: 8, tiltX: 7, roll: 7, squash: 14, wingL: 10, wingR: 10, beak: 18, eye: 22, look: 4, lookUp: 4, blanket: 2.5, blush: 3, hop: 20, feetUp: 8 };
    this.heading = Math.PI / 4;
    this.time = 0;
    this.walkPhase = 0;
    this.walkSpeed = 0;
    this.nextBlink = 2;
    this.blinkT = -1;
    this.sleeping = false;
    this.overrides = {}; // 액션이 직접 쥐는 값
    this.talk = 0;       // 말할 때 부리 진폭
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

    // 숨쉬기 + 스쿼시
    const breath = Math.sin(this.time * (this.sleeping ? 1.3 : 2.4)) * (this.sleeping ? 0.025 : 0.014);
    const sq = p.squash + breath;
    this.squashG.scale.set(1 + (1 - sq) * 0.6, sq, 1 + (1 - sq) * 0.6);
    this.squashG.position.y = bounce - p.sit * 0.08;

    // 기울기(뒤뚱 걸음 + 자세)
    this.tiltG.rotation.set(p.tiltX + p.lookUp, p.look, p.roll + Math.sin(wp) * 0.13 * w);

    // 날개
    const flapA = Math.sin(this.time * 24) * p.flap;
    for (const wg of this.wings) {
      const sx = wg.userData.side;
      const extra = sx < 0 ? p.wingL : p.wingR;
      wg.rotation.z = -sx * (Math.max(0, flapA) * 1.1 + p.flap * 0.5 + extra + Math.sin(wp) * 0.05 * w);
      wg.rotation.x = -flapA * 0.25;
    }
    this.tail.rotation.x = 0.55 + Math.sin(wp * 2) * 0.06 * w + p.flap * 0.2;

    // 부리
    const talkOpen = this.talk > 0 ? (0.5 + 0.5 * Math.sin(this.time * 26)) * this.talk : 0;
    this.lowerBeak.rotation.x = Math.max(p.beak, talkOpen) * 0.55;

    // 발: 걸을 때 번갈아 들기
    this.feet.forEach((f, i) => {
      const ph = Math.sin(wp + i * Math.PI);
      f.position.y = 0.05 + Math.max(0, ph) * 0.12 * w + p.feetUp * 0.25;
      f.position.z = 0.18 + ph * 0.08 * w;
      f.visible = p.sit < 0.6;
      f.rotation.x = -p.feetUp * 0.8;
    });

    // 눕기: 몸 중심을 축으로 회전
    const q = new THREE.Quaternion().slerp(this.lieQ, p.lie);
    this.pose.quaternion.copy(q);
    const c = this.center.clone().applyQuaternion(q);
    this.pose.position.copy(this.center).sub(c).add(new THREE.Vector3(0, -0.3 * p.lie + p.hop, -0.15 * p.lie)); // 깡충: 몸과 발이 함께 뜬다

    this.blanket.visible = p.blanket > 0.02;
    this.blanket.scale.set(1, 1, Math.max(0.01, p.blanket));
    this.blanket.position.z = (1 - p.blanket) * 1.4;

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
  // 책등(z축)을 경첩으로 두 쪽이 펼쳐지는 책. open=0 덮힘, 1 활짝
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
    // 덮인 상태: 오른쪽 반이 왼쪽 위로 접힘. 펼치면 살짝 V자.
    g.userData.L.rotation.z = -0.12 * o;
    g.userData.R.rotation.z = Math.PI * (1 - o) + 0.12 * o;
    g.userData.R.position.y = (1 - o) * 0.1;
  };
  g.userData.setOpen(0);
  return g;
}

export function makeCoin() {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 24),
    new THREE.MeshStandardMaterial({ color: 0xf2c94c, roughness: 0.25, metalness: 0.85, emissive: 0x3a2a00 }));
  m.rotation.x = Math.PI / 2;
  const g = new THREE.Group();
  g.add(m);
  return g;
}

// ── 크로우 전용 렌더러 ────────────────────────────────────
// 작은 투명 캔버스에 크로우만 그려, 스테이지 위에서 바닥 위치를 따라 움직인다.
export class CrowView {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.scene = new THREE.Scene();
    // 프러스텀: 가로 6유닛, 발 기준점은 아래에서 20% 지점
    this.FR = { l: -3, r: 3, t: 4.8, b: -1.2 };
    this.camera = new THREE.OrthographicCamera(this.FR.l, this.FR.r, this.FR.t, this.FR.b, 0.1, 100);
    const d = 30;
    this.camera.position.set(Math.sin(Math.PI / 4) * Math.cos(CAM_PITCH) * d, Math.sin(CAM_PITCH) * d, Math.cos(Math.PI / 4) * Math.cos(CAM_PITCH) * d);
    this.camera.lookAt(0, 0, 0);

    this.hemi = new THREE.HemisphereLight(0xc6ccff, 0x6b4630, 1.25);
    this.scene.add(this.hemi);
    this.key = new THREE.DirectionalLight(0xffe2bd, 2.2);   // 왼쪽 벽 전구/창문 쪽 따뜻한 빛
    this.key.position.set(-3, 6, 4);
    this.scene.add(this.key);
    this.fill = new THREE.DirectionalLight(0x9fb4ff, 0.7);  // 카메라 쪽 푸른 보조광
    this.fill.position.set(6, 3, 6);
    this.scene.add(this.fill);
    this.rim = new THREE.DirectionalLight(0xffffff, 1.2);   // 실루엣 림
    this.rim.position.set(-4, 4, -6);
    this.scene.add(this.rim);
    this.lamp = new THREE.PointLight(0xffc77a, 0, 8, 1.5);  // 책상 스탠드
    this.lamp.position.set(-1, 3.5, -2.5);
    this.scene.add(this.lamp);
    this.size = 0;
  }

  setSize(px) {
    px = Math.max(96, Math.min(1024, Math.round(px / 32) * 32));
    if (Math.abs(px - this.size) < 32) return;
    this.size = px;
    this.renderer.setSize(px, px, false);
  }

  render() { this.renderer.render(this.scene, this.camera); }

  // 크로우 로컬 공간의 점 → 캔버스 비율 좌표 (0..1, 위가 0)
  projectRel(v3) {
    const v = v3.clone().project(this.camera);
    return [(v.x + 1) / 2, (1 - v.y) / 2];
  }

  // 캔버스 픽셀 → 크로우 메시 맞았는지
  hit(rx, ry, objects) {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(rx * 2 - 1, 1 - ry * 2), this.camera);
    return ray.intersectObjects(objects, true)[0] || null;
  }
}

export { THREE };
