import { World, FURNITURE, STAGE_W, STAGE_H } from './world.js';
import { Crow, CrowView, makeWateringCan, makeBook, makeCoin, THREE } from './crow.js';
import { FX } from './fx.js';
import { Sound } from './audio.js';
import { pickQuote } from './quotes.js';
import { ICONS } from './icons.js';

const $ = (s, r = document) => r.querySelector(s);
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const headingTo = (dx, dz) => Math.atan2(dx, dz);
const FACE_CAMERA = Math.PI / 4;

const layout = await (await fetch('assets/layout.json')).json();
const world = new World(layout);
const viewport = $('#viewport');
const stage = $('#stage');
const sound = new Sound();

// ── 스테이지 구성: 가구 레이어(뒤→앞) ────────────────────────
const layerEls = {};
FURNITURE.forEach((f, i) => {
  const L = layout.layers[f.id];
  const img = document.createElement('img');
  img.src = `assets/${f.id}.webp`;
  img.className = `layer ${f.id}`;
  img.alt = '';
  img.draggable = false;
  Object.assign(img.style, { left: L.x + 'px', top: L.y + 'px', width: L.w + 'px', height: L.h + 'px', zIndex: (i + 1) * 10 });
  stage.insertBefore(img, $('#night'));
  layerEls[f.id] = img;
});
// 가구 그림의 알파 맵: 크로우가 가구 뒤에 완전히 가려지는 자리를 피하는 데 쓴다
const alphaMaps = {};
function buildAlphaMaps() {
  for (const f of FURNITURE) {
    const img = layerEls[f.id], L = layout.layers[f.id];
    const w = Math.ceil(L.w / 4), h = Math.ceil(L.h / 4);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, w, h);
    alphaMaps[f.id] = { L, w, h, data: g.getImageData(0, 0, w, h).data };
  }
}
function covered(id, u, v) {
  const m = alphaMaps[id]; if (!m) return false;
  const i = Math.floor((u - m.L.x) / 4), j = Math.floor((v - m.L.y) / 4);
  if (i < 0 || j < 0 || i >= m.w || j >= m.h) return false;
  return m.data[(j * m.w + i) * 4 + 3] > 100;
}
// (x,z)에 선 크로우의 몸통이 앞쪽 가구에 가려지는가
function hiddenAt(x, z) {
  const c = { x, z, y: 0 };
  const pts = [world.toStage(x, z, 0.9), world.toStage(x, z, 1.7)];
  return FURNITURE.some(f => !world.inFront(c, f) && pts.some(([u, v]) => covered(f.id, u, v)));
}
function visibleSpot(minDist = 0) {
  for (let t = 0; t < 300; t++) {
    const [x, z] = world.randomSpot(S.surface === 'floor' ? S.x : OPEN_SPOT[0], S.surface === 'floor' ? S.z : OPEN_SPOT[1]);
    if (Math.hypot(x - S.x, z - S.z) < minDist) continue;
    if (!hiddenAt(x, z)) return [x, z];
  }
  return OPEN_SPOT;
}

const shadowEl = document.createElement('div');
shadowEl.id = 'crowShadow';
const crowCanvas = document.createElement('canvas');
crowCanvas.id = 'crowCanvas';
stage.insertBefore(shadowEl, $('#night'));
stage.insertBefore(crowCanvas, $('#night'));

// 조명 효과 위치(배경 그림 속 전구/창문/스탠드)
const BULBS = [[1235, 102], [1183, 181], [1088, 274], [952, 331], [868, 424], [748, 369], [680, 528], [651, 653]];
const LAMP = [1836, 664];
const WINDOW = [1160, 413];
const PLANT_TOP = [1330, 528];
const lights = $('#lights');
BULBS.forEach(([x, y], i) => {
  const el = document.createElement('i');
  Object.assign(el.style, { left: x + 'px', top: y + 'px', animationDelay: `${-i * 0.7}s` });
  lights.appendChild(el);
});
const winEl = document.createElement('i'); winEl.className = 'window';
Object.assign(winEl.style, { left: WINDOW[0] + 'px', top: WINDOW[1] + 'px' });
const lampEl = document.createElement('i'); lampEl.className = 'lamp';
Object.assign(lampEl.style, { left: LAMP[0] + 'px', top: LAMP[1] + 'px' });
lights.append(winEl, lampEl);

const fx = new FX($('#fx'));
let view;
try {
  view = new CrowView(crowCanvas);
} catch (e) {
  const ld = $('#loading');
  ld.classList.add('error');
  ld.querySelector('p').textContent = '이 브라우저에서는 3D(WebGL)를 쓸 수 없어요. 하드웨어 가속을 켜거나 다른 브라우저로 열어 주세요.';
  throw e;
}
const crow = new Crow();
view.scene.add(crow.root);
crow.root.scale.setScalar(1.12);

// ── 저장되는 상태 ─────────────────────────────────────────
let saved = {};
try { saved = JSON.parse(localStorage.getItem('crow-room') || '{}') || {}; } catch { saved = {}; }
const stats = { mood: saved.mood ?? 70, energy: saved.energy ?? 80, plant: saved.plant ?? 2, coins: saved.coins ?? 0 };
const saveStats = () => { try { localStorage.setItem('crow-room', JSON.stringify(stats)); } catch { /* 저장 불가: 이번 방문 동안만 유지 */ } };
function bump(k, d) { stats[k] = clamp(stats[k] + d, 0, k === 'plant' ? 10 : k === 'coins' ? 9999 : 100); saveStats(); }

// 크로우 월드 상태
const S = { x: 8.6, z: 6.4, y: 0, surface: 'floor', heading: FACE_CAMERA, forceLayer: null, mode: 'idle' };
crow.heading = S.heading;

// ── 코루틴(액션) 시스템 ────────────────────────────────────
class Interrupt extends Error {}
let token = 0;
const tasks = new Set();
function addTask(tok, step) {
  return new Promise((res, rej) => {
    if (tok !== token) return rej(new Interrupt());
    tasks.add({ tok, step, res, rej });
  });
}
function cancelAll() {
  token++;
  for (const t of tasks) t.rej(new Interrupt());
  tasks.clear();
}
function runTasks(dt) {
  for (const t of [...tasks]) {
    if (t.tok !== token) { tasks.delete(t); t.rej(new Interrupt()); continue; }
    let done = false;
    try { done = t.step(dt); } catch (e) { tasks.delete(t); t.rej(e); continue; }
    if (done) { tasks.delete(t); t.res(); }
  }
}

function makeCtx(tok) {
  const ctx = {
    tok,
    alive: () => tok === token,
    check() { if (tok !== token) throw new Interrupt(); },
    wait(sec) { let t = sec; return addTask(tok, dt => (t -= dt) <= 0); },
    tween(dur, fn, easing = ease) {
      let t = 0;
      return addTask(tok, dt => { t = Math.min(dur, t + dt); fn(easing(t / dur), t); return t >= dur; });
    },
    turnTo(h, rate = 9) {
      return addTask(tok, dt => {
        const d = wrapAngle(h - S.heading);
        S.heading += d * (1 - Math.exp(-rate * dt));
        if (Math.abs(d) < 0.04) { S.heading = h; return true; }
        return false;
      });
    },
    async walkTo(x, z, speed = 2.3, direct = false) {
      const path = direct ? [[x, z]] : world.findPath(S.x, S.z, x, z);
      crow.walkSpeed = speed / 2.3;
      crow.set({ walk: 1 });
      try {
        for (const [px, pz] of path) {
          await addTask(tok, dt => {
            const dx = px - S.x, dz = pz - S.z, d = Math.hypot(dx, dz);
            if (d < 0.03) { S.x = px; S.z = pz; return true; }
            const want = headingTo(dx, dz);
            const diff = wrapAngle(want - S.heading);
            S.heading += diff * (1 - Math.exp(-10 * dt));
            if (Math.abs(diff) > 1.1) return false; // 크게 돌 때는 제자리에서 먼저 돈다
            const step = Math.min(d, speed * dt * (1 - Math.abs(diff) * 0.4));
            S.x += dx / d * step; S.z += dz / d * step;
            return false;
          });
        }
      } finally { crow.set({ walk: 0 }); }
    },
    // 포물선 깡충. y1: 도착 높이
    async hopTo(x, z, y1, { h = 0.9, dur = 0.55, face = true, layer = null } = {}) {
      if (face && (Math.abs(x - S.x) + Math.abs(z - S.z) > 0.05)) await ctx.turnTo(headingTo(x - S.x, z - S.z), 14);
      crow.set({ squash: 0.8 }); await ctx.wait(0.12);
      sound.boing();
      const x0 = S.x, z0 = S.z, y0 = S.y;
      S.forceLayer = layer;
      S.surface = 'air';
      crow.set({ squash: 1.12, wingL: 0.5, wingR: 0.5 });
      const yAt = world.flightProfile(x0, z0, y0, x, z, y1, h);
      await ctx.tween(dur, (k, t) => {
        const u = t / dur;
        S.x = lerp(x0, x, u); S.z = lerp(z0, z, u);
        S.y = yAt(u);
      }, k => k);
      S.forceLayer = null;
      S.y = y1;
      crow.set({ squash: 0.84, wingL: 0, wingR: 0 }); await ctx.wait(0.1);
      crow.set({ squash: 1 });
    },
    async flyTo(x, z, y1, { dur = 1.2, arc = 0.6, layer = null } = {}) {
      const x0 = S.x, z0 = S.z, y0 = S.y;
      crow.set({ flap: 1, tiltX: 0.18 });
      S.forceLayer = layer;
      S.surface = 'air';
      let flapT = 0;
      const yAt = world.flightProfile(x0, z0, y0, x, z, y1, arc);
      await ctx.tween(dur, (k, t) => {
        S.x = lerp(x0, x, k); S.z = lerp(z0, z, k);
        S.y = yAt(k, t / dur);
        if (Math.hypot(x - x0, z - z0) > 0.2 && k < 0.85) S.heading += wrapAngle(headingTo(x - x0, z - z0) - S.heading) * 0.12;
        if ((flapT += 1 / 60) > 0.22) { flapT = 0; sound.flap(); }
      });
      S.forceLayer = null;
      S.y = y1;
      crow.set({ flap: 0, tiltX: 0 });
    },
    say: (text, sec) => say(text, sec),
  };
  return ctx;
}

let current = null;     // 현재 액션 이름
let lastUserAction = 0;
async function act(name, fn, { mood = 'idle', status = '', keepBed = false } = {}) {
  cancelAll();
  const ctx = makeCtx(token);
  current = name;
  S.mode = name;
  lastUserAction = performance.now();
  setMood(mood);
  if (status) setStatus(status);
  markButtons();
  if (!name.startsWith('idle') && name !== 'poke') bubble.classList.remove('show');
  try {
    await recover(ctx, keepBed);
    if (S.surface === 'air' && IN_PLACE.has(name)) await land(ctx);
    await fn(ctx);
  } catch (e) {
    if (!(e instanceof Interrupt)) console.error(e);
    return;
  }
  if (ctx.alive()) {
    current = null; S.mode = 'idle';
    markButtons();
    setMood(stats.energy < 25 ? 'sleep' : 'idle', false);
    setStatus(idleStatus());
    idleTimer = rand(4, 7);
  }
}

// 자세·소품만 정리한다. 자리는 그대로 두고, 다음 행동이 지금 있는 곳에서 바로 출발한다.
async function recover(ctx, keepBed) {
  dropProps();
  crow.sleeping = false; crow.talk = 0;
  $('#listenMeter').hidden = true;
  crow.set({ sit: 0, flap: 0, walk: 0, tiltX: 0, roll: 0, squash: 1, wingL: 0, wingR: 0, beak: 0, eye: 1, look: 0, lookUp: 0, feetUp: 0, hop: 0 });
  document.body.classList.remove('lamp');
  if (!keepBed) {
    document.body.classList.remove('night');
    await standUp(ctx);
  }
  if (S.surface === 'air' && S.y < 0.05) { S.y = 0; S.surface = 'floor'; }
}

// 날다가 끊겼을 때: 바로 아래 가구 윗면이나 가까운 바닥에 내려앉기
const IN_PLACE = new Set(['wave', 'talk', 'poke', 'idle-move', 'wake']);
async function land(ctx) {
  let below = null;
  for (const f of FURNITURE) {
    if (f.top == null || f.id === 'chair' || f.top > S.y + 0.05) continue;
    if (S.x >= f.x0 && S.x <= f.x1 && S.z >= f.z0 && S.z <= f.z1 && (!below || f.top > below.top)) below = f;
  }
  if (below) {
    await ctx.flyTo(S.x, S.z, below.top, { dur: 0.5, arc: 0.05 });
    S.surface = below.id;
  } else {
    const [nx, nz] = world.nearestWalkable(S.x, S.z, MAIN_COMP());
    await flyDirect(ctx, nx, nz, 0);
    S.surface = 'floor';
  }
}

// 침대에 누워 있었다면 이불을 걷고 일어나 앉는다
async function standUp(ctx) {
  if (crow.t.lie > 0 || crow.p.lie > 0.05) {
    crow.set({ lie: 0, blanket: 0 });
    await ctx.wait(0.6);
  }
}

const MAIN_COMP = () => world.compAt(...OPEN_SPOT);
const onFloor = () => S.surface === 'floor' && S.y < 0.05;

// 지금 있는 곳(바닥·가구 위·공중 어디든)에서 목적지로 곧장 날아간다
async function flyDirect(ctx, x, z, y) {
  const d = Math.hypot(x - S.x, z - S.z), dy = Math.abs(y - S.y);
  if (d + dy < 0.05) return;
  if (d > 0.3) await ctx.turnTo(headingTo(x - S.x, z - S.z), 12);
  crow.set({ squash: 0.82 }); await ctx.wait(0.1);
  sound.flap();
  await ctx.flyTo(x, z, y, { dur: clamp(0.75 + d * 0.2 + dy * 0.08, 0.8, 2.1), arc: clamp(0.25 + d * 0.1, 0.3, 1.0) });
  crow.set({ squash: 0.86 }); await ctx.wait(0.1); crow.set({ squash: 1 });
}

// 목적지(바닥 또는 가구 윗면)로 이동. 처음 위치로 돌아가지 않고 지금 자리에서 바로 출발한다.
async function travel(ctx, x, z, y = 0, surface = 'floor') {
  await standUp(ctx);
  if (surface === 'floor') {
    [x, z] = world.nearestWalkable(x, z, MAIN_COMP());
    if (onFloor()) return ctx.walkTo(x, z);
    if (S.surface === 'bed' && Math.hypot(x - BED_FOOT[0], z - BED_FOOT[1]) < 3.5) {
      // 침대 발치 쪽이면 걸어 나와서 폴짝
      await ctx.walkTo(6.3, clamp(S.z, 6.2, 8.6), 2.3, true);
      await ctx.hopTo(BED_FOOT[0], clamp(S.z, 6.2, 8.6), 0, { h: 0.9 });
      S.surface = 'floor';
      return ctx.walkTo(x, z);
    }
    await flyDirect(ctx, x, z, 0);
    S.surface = 'floor';
    return;
  }
  // 이미 같은 가구 위: 그 위에서 걸어서 자리만 옮김
  if (S.surface === surface && Math.abs(S.y - y) < 0.1) {
    if (Math.hypot(x - S.x, z - S.z) > 0.05) await ctx.walkTo(x, z, 1.8, true);
    return;
  }
  if (onFloor() && surface === 'desk' && Math.hypot(S.x - 7.85, S.z - 3.9) < 3.2) {
    // 가까우면 의자를 밟고 책상으로
    await ctx.walkTo(7.85, 3.9);
    await ctx.hopTo(6.5, 3.75, 1.3, { h: 0.7, dur: 0.5, layer: 5 });
    S.surface = 'chair';
    await ctx.wait(0.15);
    await ctx.hopTo(x, z, y, { h: 0.7, dur: 0.5, layer: 5 });
    S.surface = surface;
    return;
  }
  if (onFloor() && surface === 'bed' && Math.hypot(S.x - BED_FOOT[0], S.z - BED_FOOT[1]) < 3.2) {
    await ctx.walkTo(...BED_FOOT);
    await ctx.hopTo(6.3, 7.38, BED_TOP, { h: 1.1, dur: 0.6 });
    S.surface = 'bed';
    await ctx.walkTo(x, z, 1.6, true);
    return;
  }
  await flyDirect(ctx, x, z, y);
  S.surface = surface;
}

// ── 소품 ───────────────────────────────────────────────
const props = new Set();
function attach(obj, parent, pos, rot) {
  parent.add(obj);
  obj.position.set(...pos);
  if (rot) obj.rotation.set(...rot);
  props.add(obj);
  return obj;
}
function dropProps() {
  for (const p of props) {
    p.parent?.remove(p);
  }
  props.clear();
  for (const c of document.querySelectorAll('.coin2d')) c.remove();
}

// ── 말풍선 ─────────────────────────────────────────────
const bubble = $('#bubble');
let bubbleTimer = 0;
function say(text, sec = 2.6) {
  bubble.firstElementChild.textContent = text;
  bubble.classList.add('show');
  bubbleTimer = sec;
}

// ── UI 상태 ────────────────────────────────────────────
function setMood(m, now = true) {
  document.body.dataset.mood = m;
}
function setStatus(t) { $('#status').textContent = t; }
function idleStatus() {
  if (stats.energy < 25) return '졸려서 꾸벅꾸벅';
  return wander ? '방 안을 산책 중' : '가만히 쉬는 중';
}
function markButtons() {
  const on = { lying: 'lie', sleeping: 'sleep', wake: 'wake', desk: 'desk', water: 'water', book: 'book', wave: 'wave', coin: 'coin', talk: 'talk' }[current];
  document.querySelectorAll('.act[data-act]').forEach(b => {
    if (b.dataset.act !== 'wander') b.classList.toggle('on', b.dataset.act === on);
  });
}
function renderStats() {
  $('#barMood').style.width = stats.mood + '%';
  $('#barEnergy').style.width = stats.energy + '%';
  $('#barPlant').style.width = stats.plant * 10 + '%';
  $('#coinCount').textContent = stats.coins;
  const grow = 1 + stats.plant * 0.012;
  layerEls.plant.style.setProperty('--grow', grow);
  layerEls.plant.style.scale = `${grow}`;
}
renderStats();

// ── 액션들 ─────────────────────────────────────────────
const BED_FOOT = [7.85, 7.4];
const BED_REST = [2.35, 7.35];
const OPEN_SPOT = [8.1, 4.7]; // 방 앞쪽, 가구에 가리지 않는 빈 바닥
const DESK_SPOT = [6.0, 1.95], DESK_TOP = FURNITURE.find(f => f.id === 'desk').top;
const DRAWER_SPOT = [2.45, 0.85], DRAWER_TOP = FURNITURE.find(f => f.id === 'drawer').top;
const SHELF_HOVER = [7.05, 1.25]; // 선반 앞 (책상 위 공중)
const LIE_HEADING = Math.PI * 0.4;
const BED_TOP = FURNITURE.find(f => f.id === 'bed').top;

async function goLieDown(ctx) {
  if (crow.t.lie < 0.9) {
    await travel(ctx, BED_REST[0] + 0.6, BED_REST[1], BED_TOP, 'bed');
    await ctx.turnTo(LIE_HEADING, 6); // 발치(카메라 쪽)를 보고 돌아서서 베개에 기대 눕는다
    S.heading = LIE_HEADING;
    await ctx.tween(0.9, k => { S.x = lerp(BED_REST[0] + 0.6, BED_REST[0], k); });
    crow.set({ lie: 1, squash: 1 });
    await ctx.wait(0.5);
    crow.set({ blanket: 1 });
    sound.flip();
    await ctx.wait(0.8);
  }
}

const actions = {
  async lie() {
    await act('lying', async ctx => {
      document.body.classList.remove('night');
      await goLieDown(ctx);
      say(pick(['푹신푹신하다~', '이불 속 최고야', '조금만 누워 있을게']));
      setStatus('침대에 누워 뒹굴뒹굴');
      bump('mood', 4);
      // 누워서 꼼지락
      for (;;) {
        await ctx.wait(rand(2.5, 5));
        const r = Math.random();
        if (r < 0.4) { crow.set({ look: rand(-0.5, 0.5) }); }
        else if (r < 0.7) { crow.set({ feetUp: 1 }); await ctx.wait(0.6); crow.set({ feetUp: 0 }); }
        else { sound.chirp(); crow.set({ beak: 0.6 }); await ctx.wait(0.25); crow.set({ beak: 0 }); }
        bump('energy', 1);
      }
    }, { mood: 'sleep', status: '침대로 가는 중', keepBed: true });
  },

  async sleep() {
    await act('sleeping', async ctx => {
      await goLieDown(ctx);
      setStatus('쿨쿨 자는 중');
      say('잘 자… Zzz', 2);
      sound.yawn();
      crow.set({ beak: 0.8 }); await ctx.wait(0.9); crow.set({ beak: 0, look: 0 });
      crow.sleeping = true;
      crow.set({ eye: 0.08 });
      document.body.classList.add('night');
      let n = 0;
      for (;;) {
        await ctx.wait(1.1);
        const [hx, hy] = headStage(0.4);
        fx.zzz(hx + 30, hy);
        if (++n % 3 === 0) sound.snore();
        bump('energy', 3);
        renderStats();
      }
    }, { mood: 'sleep', status: '침대로 가는 중', keepBed: true });
  },

  async wake() {
    const onBed = S.surface === 'bed';
    await act('wake', async ctx => {
      if (!onBed) {
        say('난 이미 말똥말똥해!');
        await bounce(ctx, 2);
        return;
      }
      crow.sleeping = false;
      crow.set({ eye: 1 });
      document.body.classList.remove('night');
      await ctx.wait(0.4);
      crow.set({ blanket: 0 });
      await ctx.wait(0.5);
      crow.set({ lie: 0 });
      await ctx.wait(0.7);
      await ctx.turnTo(FACE_CAMERA, 5);
      // 기지개 + 하품
      sound.yawn();
      crow.set({ wingL: 1.5, wingR: 1.5, beak: 0.9, squash: 1.12, eye: 0.3 });
      await ctx.wait(1.1);
      crow.set({ wingL: 0, wingR: 0, beak: 0, squash: 1, eye: 1 });
      await ctx.wait(0.3);
      say(stats.energy > 70 ? '잘 잤다! 개운해!' : '음냐… 조금 더 잘 걸 그랬나');
      await ctx.walkTo(6.3, 7.35, 2.3, true);
      await ctx.hopTo(...BED_FOOT, 0, { h: 0.9, layer: 6 });
      S.surface = 'floor';
      await ctx.turnTo(FACE_CAMERA);
      sound.caw(1);
      crow.set({ beak: 0.7 }); await ctx.wait(0.25); crow.set({ beak: 0 });
      await ctx.wait(0.6);
    }, { mood: 'idle', status: '일어나는 중', keepBed: onBed });
  },

  async desk() {
    await act('desk', async ctx => {
      await travel(ctx, ...DESK_SPOT, DESK_TOP, 'desk'); // 바닥이면 의자를 밟고, 다른 데서는 곧장 날아온다
      document.body.classList.add('lamp');
      view.lamp.intensity = 6;
      sound.pop();
      await ctx.turnTo(Math.PI * 0.62, 6);
      crow.set({ sit: 1, squash: 0.96 });
      setStatus('책상에서 일기 쓰는 중');
      say(pick(['오늘 일기 써야지!', '스탠드 켜니까 집중 잘 된다', '음… 뭐부터 쓸까?']));
      const lines = ['끄적끄적…', '오늘은 동전을 두 개나 봤어', '화분이 조금 자란 것 같아', '내일은 어디로 날아가 볼까', '다 썼다!'];
      let i = 0;
      for (;;) {
        // 부리로 콕콕 쓰기
        for (let k = 0; k < 6; k++) {
          crow.set({ tiltX: 0.32 }); await ctx.wait(0.16);
          crow.set({ tiltX: 0.18 }); await ctx.wait(0.16);
          if (k % 2) sound.step();
        }
        crow.set({ tiltX: -0.05, look: 0.35 });
        await ctx.wait(rand(0.8, 1.5));
        say(lines[i++ % lines.length], 2.2);
        if (Math.random() < 0.4) fx.note(...headStage(0.3));
        crow.set({ look: 0 });
        bump('mood', 1); renderStats();
        await ctx.wait(rand(1.2, 2.2));
      }
    }, { mood: 'desk', status: '책상으로 가는 중' });
  },

  async water() {
    await act('water', async ctx => {
      await standUp(ctx);
      if (S.surface !== 'drawer') await ctx.turnTo(FACE_CAMERA, 9);
      const can = makeWateringCan();
      attach(can, crow.beakTip, [0, 0.04, 0.02], [0, 0, 0]);
      sound.pop();
      say('물뿌리개 준비 완료!', 1.6);
      fx.sparkles(...headStage(-0.3), 6, 80);
      await ctx.wait(0.7);
      // 지금 자리에서 서랍 위, 화분 오른쪽으로 곧장
      if (S.surface !== 'drawer') say('화분아 기다려~', 1.4);
      await travel(ctx, ...DRAWER_SPOT, DRAWER_TOP, 'drawer');
      await ctx.turnTo(-1.15, 7);
      setStatus('화분에 물 주는 중');
      // 기울여 붓기
      sound.water();
      crow.set({ tiltX: 0.35 });
      await ctx.tween(0.5, k => { can.rotation.x = k * 0.85; });
      const tip = new THREE.Vector3();
      for (let t = 0; t < 2.2; t += 0.12) {
        can.userData.tip.getWorldPosition(tip);
        const [sx, sy] = crowLocalToStage(tip);
        fx.drops(sx, sy, PLANT_TOP[0] + rand(-25, 25), PLANT_TOP[1] + rand(-8, 8), 2);
        await ctx.wait(0.12);
      }
      await ctx.tween(0.4, k => { can.rotation.x = (1 - k) * 0.85; });
      crow.set({ tiltX: 0 });
      // 화분이 쑥
      bump('plant', 1); bump('mood', 6);
      renderStats();
      const pl = layerEls.plant;
      pl.classList.remove('happy'); void pl.offsetWidth; pl.classList.add('happy');
      fx.sparkles(PLANT_TOP[0], PLANT_TOP[1] - 40, 12, 160, '#d8ffb0');
      sound.chime();
      await ctx.turnTo(FACE_CAMERA, 6);
      say(stats.plant >= 10 ? '화분이 이렇게 컸어! 고마워!' : pick(['쑥쑥 자라라~', '목 말랐지? 시원하지?', '잎이 반짝반짝해졌어!']));
      crow.set({ blush: 1 });
      await ctx.wait(1.4);
      crow.set({ blush: 0 });
      can.parent?.remove(can); props.delete(can);
      fx.sparkles(...headStage(-0.3), 5, 60);
      // 서랍 위에 그대로 머문다 (다음 행동은 여기서 바로 출발)
    }, { mood: 'water', status: '물뿌리개 가지러 가는 중' });
  },

  async book(again = false) {
    await act('book', async ctx => {
      const q = pickQuote(seenQuotes);
      seenQuotes.add(q.index);
      if (seenQuotes.size > 18) seenQuotes.clear();
      hideQuote();
      await standUp(ctx);
      if (S.surface !== 'desk' && S.surface !== 'air') {
        await ctx.turnTo(headingTo(SHELF_HOVER[0] - S.x, SHELF_HOVER[1] - S.z), 8);
        say(pick(['어떤 책을 볼까?', '선반에 좋은 책이 있어', '오늘의 한 줄을 찾아 줄게!']), 1.8);
        await ctx.wait(0.4);
      }
      // 지금 자리에서 선반 앞으로 곧장 날아오르기
      const [hx, hz] = SHELF_HOVER;
      const hy = world.heightFor(hx, hz, 700);
      await flyDirect(ctx, hx, hz, hy);
      await ctx.turnTo(headingTo(-0.2, -1), 10);
      crow.set({ flap: 0.55, tiltX: 0.25 });
      setStatus('책을 고르는 중');
      await ctx.wait(0.7);
      crow.set({ tiltX: 0.45 }); await ctx.wait(0.25);
      const book = makeBook(q.book.color);
      book.scale.setScalar(1.3);
      attach(book, crow.beakTip, [0, -0.33, 0.06], [Math.PI / 2, 0, 0]);
      sound.pop();
      crow.set({ tiltX: 0.1 });
      await ctx.wait(0.3);
      // 책을 물고 바로 아래 책상에 내려앉아 읽기
      await ctx.flyTo(...DESK_SPOT, DESK_TOP, { dur: 0.9, arc: 0.25 });
      S.surface = 'desk';
      await ctx.turnTo(FACE_CAMERA + 0.25, 8);
      // 앞에 내려놓고 펼치기
      book.parent.remove(book);
      attach(book, crow.root, [0, 0.03, 0.8], [0, 0, 0]);
      book.rotation.set(0, 0, 0);
      sound.flip();
      setStatus('문구를 고르는 중');
      await ctx.tween(0.6, k => book.userData.setOpen(k));
      crow.set({ tiltX: 0.32, lookUp: 0.05 });
      for (let k = 0; k < 2; k++) {
        await ctx.wait(0.7);
        sound.flip();
        crow.set({ look: k ? -0.15 : 0.15 });
      }
      await ctx.wait(0.6);
      crow.set({ tiltX: -0.05, look: 0, beak: 0.6 });
      sound.chirp();
      fx.sparkles(...headStage(0), 8, 120, '#c9fbff');
      say('이 문구 어때?', 2.2);
      showQuote(q);
      bump('mood', 5); renderStats();
      await ctx.wait(0.4);
      crow.set({ beak: 0 });
      // 다 읽은 책은 다시 꽂아 두고 책상으로
      await ctx.wait(3.2);
      await ctx.tween(0.5, k => book.userData.setOpen(1 - k));
      book.parent.remove(book);
      attach(book, crow.beakTip, [0, -0.33, 0.06], [Math.PI / 2, 0, 0]);
      await flyDirect(ctx, hx, hz, hy);
      await ctx.turnTo(headingTo(-0.2, -1), 10);
      crow.set({ flap: 0.55, tiltX: 0.45 });
      await ctx.wait(0.35);
      book.parent?.remove(book); props.delete(book);
      sound.pop();
      crow.set({ tiltX: 0.1 });
      await ctx.wait(0.3);
      await ctx.flyTo(...DESK_SPOT, DESK_TOP, { dur: 0.9, arc: 0.25 });
      S.surface = 'desk';
      await ctx.turnTo(FACE_CAMERA);
    }, { mood: 'book', status: '선반으로 가는 중' });
  },

  async wave() {
    await act('wave', async ctx => {
      await ctx.turnTo(FACE_CAMERA, 8);
      sound.caw(2, 1.1);
      say(pick(['안녕! 나는 크로우야!', '반가워~!', '오늘도 와 줬구나!']));
      crow.set({ beak: 0.8, blush: 1 });
      bump('mood', 4); renderStats();
      for (let i = 0; i < 6; i++) {
        crow.set({ wingR: 2.1, wingL: 0.3, roll: -0.08 }); await ctx.wait(0.18);
        crow.set({ wingR: 1.4, roll: 0.04 }); await ctx.wait(0.18);
        if (i === 1) crow.set({ beak: 0.3 });
      }
      fx.hearts(...headStage(0.2), 3);
      crow.set({ wingR: 0, wingL: 0, roll: 0, beak: 0, blush: 0 });
      await bounce(ctx, 1);
    }, { mood: 'play', status: '인사하는 중' });
  },

  async coin() {
    await act('coin', async ctx => {
      const [cx, cz] = visibleSpot(1.8);
      const el = document.createElement('div');
      el.className = 'coin2d';
      stage.insertBefore(el, $('#night'));
      const [ux, uy] = world.toStage(cx, cz);
      const coinZ = (world.crowLayer({ x: cx, z: cz, y: 0 }) + 1) * 10 - 2;
      el.style.zIndex = coinZ;
      sound.coin();
      await ctx.turnTo(headingTo(cx - S.x, cz - S.z), 10);
      crow.set({ lookUp: -0.25, eye: 1.2 });
      say('앗, 반짝이!', 1.4);
      await ctx.tween(0.7, (k) => {
        const yy = lerp(-700, 0, k) + (k > 0.85 ? -Math.sin((k - 0.85) / 0.15 * Math.PI) * 30 : 0);
        el.style.transform = `translate(${ux - 17}px, ${uy - 26 + yy}px)`;
      }, k => k * k);
      fx.sparkles(ux, uy - 20, 6, 60, '#ffe680');
      crow.set({ lookUp: 0, eye: 1 });
      { // 동전 바로 앞에서 멈춘다
        const d = Math.hypot(cx - S.x, cz - S.z) || 1;
        const [gx, gz] = world.nearestWalkable(cx - (cx - S.x) / d * 0.85, cz - (cz - S.z) / d * 0.85, MAIN_COMP());
        if (onFloor()) await ctx.walkTo(gx, gz, 3.4); else await travel(ctx, gx, gz);
        await ctx.turnTo(headingTo(cx - S.x, cz - S.z), 12);
      }
      // 근처에서 멈추고 줍기
      crow.set({ tiltX: 0.5 }); await ctx.wait(0.2);
      el.remove();
      const coin = makeCoin();
      attach(coin, crow.beakTip, [0, -0.02, 0.05]);
      crow.set({ tiltX: -0.1 });
      sound.coin();
      bump('coins', 1); bump('mood', 8); renderStats();
      await ctx.turnTo(FACE_CAMERA, 8);
      fx.sparkles(...headStage(-0.2), 10, 120, '#ffe680');
      say(pick(['반짝반짝! 고마워!', '내 보물 상자에 넣어야지', `동전 ${stats.coins}개째!`]));
      crow.set({ blush: 1 });
      await bounce(ctx, 2);
      await ctx.wait(0.5);
      coin.parent?.remove(coin); props.delete(coin);
      crow.set({ blush: 0 });
    }, { mood: 'play', status: '동전 줍는 중' });
  },

  async talk() {
    if (current === 'talk' && sound.stopRecording) { sound.stopRecording(); return; }
    await act('talk', async ctx => {
      await ctx.turnTo(FACE_CAMERA, 8);
      say('말해 봐! 따라 할게', 30);
      setStatus('귀 기울이는 중');
      crow.set({ look: 0.25, roll: 0.15 });
      const meter = $('#listenMeter');
      meter.hidden = false;
      const bars = [...meter.children];
      let buf;
      try {
        buf = await Promise.race([
          sound.record(5, lvl => bars.forEach((b, i) => { b.style.height = 6 + lvl * (20 + i % 3 * 10) * (0.6 + Math.random() * 0.8) + 'px'; })),
          new Promise((_, rej) => addTask(ctx.tok, () => false).catch(rej)), // 중간에 다른 버튼 → 중단
        ]);
      } catch (e) {
        meter.hidden = true;
        if (e instanceof Interrupt) { sound.stopRecording?.(); throw e; }
        crow.set({ look: 0, roll: 0 });
        say('마이크를 쓸 수 없어서\n내 목소리로 대답할게!', 2.6);
        sound.caw(2, 1.2);
        crow.talk = 1; await ctx.wait(0.6); crow.talk = 0;
        return;
      }
      meter.hidden = true;
      ctx.check();
      bubble.classList.remove('show');
      crow.set({ look: 0, roll: 0, blush: 0.6 });
      setStatus('따라 말하는 중');
      await sound.playback(buf, lvl => { crow.talk = lvl; });
      ctx.check();
      crow.talk = 0;
      crow.set({ blush: 0 });
      fx.note(...headStage(0.3));
      bump('mood', 5); renderStats();
      await bounce(ctx, 1);
    }, { mood: 'listen', status: '듣는 중' });
  },
};
const seenQuotes = new Set();

async function bounce(ctx, n = 1) {
  for (let i = 0; i < n; i++) {
    crow.set({ squash: 0.82 }); await ctx.wait(0.1);
    crow.set({ squash: 1.1, hop: 0.5, wingL: 0.6, wingR: 0.6 }); await ctx.wait(0.18);
    crow.set({ hop: 0 }); await ctx.wait(0.16);
    crow.set({ squash: 0.88, wingL: 0, wingR: 0 }); await ctx.wait(0.1);
    crow.set({ squash: 1 });
  }
}

// ── 문구 카드 ─────────────────────────────────────────
const quoteCard = $('#quoteCard');
let shownQuote = null;
function showQuote(q) {
  shownQuote = q;
  quoteCard.querySelector('.qc-tag').textContent = '#' + q.tag;
  quoteCard.querySelector('.qc-book').textContent = `『${q.book.title}』 ${q.page}쪽`;
  quoteCard.querySelector('.qc-text').textContent = q.text;
  quoteCard.hidden = false;
  quoteCard.style.animation = 'none'; void quoteCard.offsetWidth; quoteCard.style.animation = '';
}
function hideQuote() { quoteCard.hidden = true; }
quoteCard.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.q === 'close') hideQuote();
  if (b.dataset.q === 'again') actions.book(true);
  if (b.dataset.q === 'copy' && shownQuote) {
    navigator.clipboard?.writeText(`${shownQuote.text} — 『${shownQuote.book.title}』`).then(() => { b.textContent = '복사됨!'; setTimeout(() => (b.textContent = '복사'), 1400); }, () => {});
  }
});

// ── 대기 중 자연스러운 행동 ─────────────────────────────
let wander = true;
let idleTimer = 2.5;
async function idleBehaviour() {
  await act('idle-move', async ctx => {
    const r = Math.random();
    if (stats.energy < 25 && Math.random() < 0.5) {
      await ctx.turnTo(FACE_CAMERA, 5);
      sound.yawn();
      crow.set({ beak: 0.9, eye: 0.3, wingL: 0.8, wingR: 0.8 });
      await ctx.wait(1);
      crow.set({ beak: 0, eye: 1, wingL: 0, wingR: 0 });
      say('졸려… 재워 줄래?', 2.4);
      return;
    }
    if (wander && r < 0.55) {
      const [x, z] = visibleSpot(1.2);
      if (onFloor()) await ctx.walkTo(x, z, rand(1.6, 2.6)); else await travel(ctx, x, z);
      if (Math.random() < 0.6) await ctx.turnTo(FACE_CAMERA + rand(-0.5, 0.5), 5);
      return;
    }
    if (r < 0.7) { // 두리번
      crow.set({ look: 0.6 }); await ctx.wait(0.7);
      crow.set({ look: -0.6 }); await ctx.wait(0.8);
      crow.set({ look: 0 });
    } else if (r < 0.82) { // 깃털 고르기
      crow.set({ look: 0.9, tiltX: 0.25, roll: 0.25, wingR: 0.4 });
      for (let i = 0; i < 4; i++) { crow.set({ tiltX: 0.35 }); await ctx.wait(0.14); crow.set({ tiltX: 0.2 }); await ctx.wait(0.14); }
      crow.set({ look: 0, tiltX: 0, roll: 0, wingR: 0 });
    } else if (r < 0.92) { // 날개 털기
      crow.set({ flap: 0.7 }); sound.flap(); await ctx.wait(0.5); crow.set({ flap: 0 });
    } else {
      await ctx.turnTo(FACE_CAMERA, 6);
      sound.hum(); fx.note(...headStage(0.3));
      say(pick(['흥얼흥얼~', '♪ 까악까악 ♪', '오늘 기분 좋다!']), 2);
      crow.set({ roll: 0.12 }); await ctx.wait(0.4); crow.set({ roll: -0.12 }); await ctx.wait(0.4); crow.set({ roll: 0 });
    }
  }, { mood: document.body.dataset.mood === 'sleep' && stats.energy < 25 ? 'sleep' : 'idle', status: idleStatus() });
}

// ── 콕 찌르기 / 바닥 클릭 ─────────────────────────────
let pokes = [];
async function poke(hitY) {
  const now = performance.now();
  pokes = pokes.filter(t => now - t < 3000);
  pokes.push(now);
  bump('mood', 2); renderStats();
  const [hx, hy] = headStage(0);
  // 긴 행동 중에는 끊지 않고 살짝 반응만
  if (current && !['idle-move', 'poke'].includes(current)) {
    if (crow.sleeping) { say('음냐… 5분만…', 1.6); crow.set({ eye: 0.35 }); setTimeout(() => crow.sleeping && crow.set({ eye: 0.08 }), 900); return; }
    crow.set({ blush: 1, squash: 0.88 }); setTimeout(() => crow.set({ blush: 0, squash: 1 }), 400);
    fx.hearts(hx, hy, 2); sound.chirp();
    return;
  }
  if (pokes.length >= 5) {
    pokes = [];
    await act('poke', async ctx => {
      say('어지러워~ 그만 찔러!', 2);
      sound.boing();
      fx.stars(hx, hy - 20);
      const h0 = S.heading;
      await ctx.tween(1.2, k => { S.heading = h0 + k * Math.PI * 4; crow.set({ roll: Math.sin(k * 20) * 0.25 }); });
      crow.set({ roll: 0, eye: 0.4 });
      await ctx.wait(0.8);
      crow.set({ eye: 1 });
    }, { mood: 'play', status: '빙글빙글 어지러운 중' });
    return;
  }
  await act('poke', async ctx => {
    await ctx.turnTo(FACE_CAMERA, 14);
    if (hitY > 1.25) {
      sound.caw(1, 1.15);
      crow.set({ eye: 0.1, squash: 0.85, beak: 0.9 });
      say(pick(['까악! 머리는 안 돼~', '깜짝이야!', '헤헤, 간지러워']), 1.6);
      await ctx.wait(0.35);
      crow.set({ eye: 1, squash: 1, beak: 0 });
    } else {
      sound.giggle();
      crow.set({ blush: 1, beak: 0.5 });
      say(pick(['키득키득', '배는 간지럽단 말이야~', '히히히']), 1.6);
      for (let i = 0; i < 5; i++) { crow.set({ roll: i % 2 ? 0.14 : -0.14 }); await ctx.wait(0.09); }
      crow.set({ roll: 0, beak: 0 });
      fx.hearts(hx, hy, 3);
      await ctx.wait(0.5);
      crow.set({ blush: 0 });
    }
  }, { mood: 'play', status: '장난치는 중' });
}

function stageFromEvent(e) {
  const r = viewport.getBoundingClientRect();
  return [(e.clientX - r.left - cam.tx) / cam.s, (e.clientY - r.top - cam.ty) / cam.s];
}
viewport.addEventListener('pointerdown', e => {
  if (e.target.closest('#quoteCard')) return;
  sound.ensure();
  $('#hint').classList.add('gone');
  const [u, v] = stageFromEvent(e);
  // 크로우를 눌렀나?
  const rx = (u - crowRect.x) / crowRect.size, ry = (v - crowRect.y) / crowRect.size;
  if (rx > 0 && rx < 1 && ry > 0 && ry < 1) {
    const hit = view.hit(rx, ry, [crow.tiltG, crow.pose]);
    if (hit) {
      const local = crow.root.worldToLocal(hit.point.clone());
      poke(local.y);
      return;
    }
  }
  // 바닥을 눌렀나?
  const [x, z] = world.toFloor(u, v);
  if (x > 0 && z > 0 && x < 10 && z < 10) {
    const from = S.surface === 'floor' ? [S.x, S.z] : OPEN_SPOT;
    const [nx, nz] = world.nearestWalkable(x, z, world.compAt(...world.nearestWalkable(...from)));
    const [ru, rv] = world.toStage(nx, nz);
    const rp = document.createElement('div');
    rp.className = 'ripple';
    rp.style.setProperty('--pos', `translate(${ru}px, ${rv}px)`);
    rp.style.zIndex = 99;
    stage.insertBefore(rp, $('#fx'));
    setTimeout(() => rp.remove(), 800);
    act('goto', async ctx => {
      if (onFloor()) await ctx.walkTo(nx, nz, 2.6); else await travel(ctx, nx, nz);
      if (Math.random() < 0.5) await ctx.turnTo(FACE_CAMERA, 6);
    }, { mood: 'idle', status: '그쪽으로 가는 중' });
  }
});

// ── 버튼 ─────────────────────────────────────────────
document.querySelectorAll('.ic[data-ic]').forEach(el => { el.innerHTML = ICONS[el.dataset.ic] || ''; });
document.querySelectorAll('.act[data-act]').forEach(b => b.addEventListener('click', () => {
  sound.ensure();
  $('#hint').classList.add('gone');
  const a = b.dataset.act;
  if (a === 'wander') {
    wander = !wander;
    b.setAttribute('aria-pressed', wander);
    say(wander ? '산책 다녀올게!' : '여기서 얌전히 있을게', 1.6);
    if (!current) setStatus(idleStatus());
    return;
  }
  actions[a]?.();
}));
$('#mute').addEventListener('click', e => {
  sound.muted = !sound.muted;
  e.currentTarget.setAttribute('aria-pressed', sound.muted);
  e.currentTarget.textContent = sound.muted ? '소리 꺼짐' : '소리 켜짐';
});
$('#openCard').addEventListener('click', () => $('#cardDialog').showModal());
$('#cardDialog').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close(); });
addEventListener('keydown', e => {
  if (e.target.closest('input,textarea') || e.repeat) return;
  const keys = { '1': 'lie', '2': 'sleep', '3': 'wake', '4': 'desk', '5': 'water', '6': 'book', '7': 'wave', '8': 'coin', '9': 'talk' };
  if (keys[e.key]) { sound.ensure(); actions[keys[e.key]](); }
});

// ── 좌표 변환 도우미 ──────────────────────────────────
const crowRect = { x: 0, y: 0, size: 600 };
function crowLocalToStage(v3) {
  const [rx, ry] = view.projectRel(v3);
  return [crowRect.x + rx * crowRect.size, crowRect.y + ry * crowRect.size];
}
function headStage(dy = 0) {
  const lying = crow.p.lie > 0.5;
  return world.toStage(S.x - (lying ? 0.8 : 0), S.z, S.y + (lying ? 1.5 : 2.0) + dy);
}

// ── 카메라(스테이지 확대/이동) ────────────────────────
const ROOM_CENTER = [1370, 770];
const cam = { fx: ROOM_CENTER[0], fy: ROOM_CENTER[1], zoom: 1, s: 1, tx: 0, ty: 0 };
let vw = 1, vh = 1;
new ResizeObserver(() => { vw = viewport.clientWidth; vh = viewport.clientHeight; }).observe(viewport);
function updateCamera(dt) {
  const base = Math.min(vw / 1760, vh / 1480);
  const focusAct = current && !['idle-move', 'goto', 'poke'].includes(current);
  const [cx, cy] = world.toStage(S.x, S.z, S.y + 1);
  const wantZoom = focusAct ? (vw < 700 ? 1.7 : 1.4) : (vw < 700 ? 1.25 : 1);
  const mix = focusAct ? 0.72 : 0.25;
  const wx = lerp(ROOM_CENTER[0], cx, mix), wy = lerp(ROOM_CENTER[1], cy, mix);
  const k = 1 - Math.exp(-1.8 * dt);
  cam.fx = lerp(cam.fx, wx, k); cam.fy = lerp(cam.fy, wy, k);
  cam.zoom = lerp(cam.zoom, wantZoom, 1 - Math.exp(-1.4 * dt));
  cam.s = base * cam.zoom;
  cam.tx = vw / 2 - cam.fx * cam.s;
  cam.ty = vh / 2 - cam.fy * cam.s;
  stage.style.transform = `translate(${cam.tx}px, ${cam.ty}px) scale(${cam.s})`;
}

// ── 메인 루프 ─────────────────────────────────────────
let last = performance.now();
const DT_CAP = +(new URLSearchParams(location.search).get('dtcap') || 0.05);
let statTick = 0;
function frame(now) {
  const dt = Math.min(DT_CAP, (now - last) / 1000);
  last = now;

  runTasks(dt);

  // 방향 부드럽게
  const dh = wrapAngle(S.heading - crow.heading);
  crow.heading += dh * (1 - Math.exp(-14 * dt));
  crow.update(dt);

  // 크로우 캔버스 위치/크기
  const cu = world.camUnitPx(S.x, S.z);
  const [ax, ay] = world.toStage(S.x, S.z, S.y);
  crowRect.size = 6 * cu;
  crowRect.x = ax - 3 * cu;
  crowRect.y = ay - 4.8 * cu;
  crowCanvas.style.transform = `translate(${crowRect.x}px, ${crowRect.y}px) scale(${crowRect.size / 600})`;
  const layerIdx = S.forceLayer ?? world.crowLayer(S);
  const z = layerIdx * 10 + 5;
  crowCanvas.style.zIndex = z;

  // 그림자
  const surf = (S.surface === 'floor' || S.surface === 'air') ? world.surfaceAt(S.x, S.z, S.y) : (FURNITURE.find(f => f.id === S.surface)?.top ?? 0);
  const [sx, sy] = world.toStage(S.x, S.z, Math.min(surf, S.y));
  const lift = Math.max(0, S.y - surf);
  const ss = cu / 100 * 1.25 * (1 - Math.min(0.5, lift * 0.12)) * (crow.p.lie > 0.5 ? 0 : 1);
  shadowEl.style.transform = `translate(${sx - 100}px, ${sy - 40}px) scale(${ss})`;
  shadowEl.style.opacity = 1 - Math.min(0.7, lift * 0.2);
  shadowEl.style.zIndex = z;

  // 렌더 해상도: 화면에 보이는 크기에 맞춤
  view.setSize(crowRect.size * cam.s * Math.min(2, devicePixelRatio || 1));
  view.lamp.intensity = lerp(view.lamp.intensity, document.body.classList.contains('lamp') ? 6 : 0, 0.05);
  const night = document.body.classList.contains('night');
  view.hemi.intensity = lerp(view.hemi.intensity, night ? 0.55 : 1.25, 0.03);
  view.key.intensity = lerp(view.key.intensity, night ? 1.0 : 2.2, 0.03);
  view.render();

  fx.update(dt);
  updateCamera(dt);

  // 말풍선 / 마이크 미터 위치
  const [hx, hy] = headStage(0.15);
  bubble.style.left = hx * cam.s + cam.tx + 'px';
  bubble.style.top = hy * cam.s + cam.ty + 'px';
  const meter = $('#listenMeter');
  if (!meter.hidden) { meter.style.left = hx * cam.s + cam.tx + 'px'; meter.style.top = hy * cam.s + cam.ty + 8 + 'px'; }
  if (bubbleTimer > 0 && (bubbleTimer -= dt) <= 0) bubble.classList.remove('show');

  // 대기 중이면 가끔 스스로 움직이기
  if (!current) {
    idleTimer -= dt;
    if (idleTimer <= 0) { idleTimer = rand(3.5, 8); idleBehaviour(); }
  }

  // 시간에 따른 상태 변화
  if ((statTick += dt) > 15) {
    statTick = 0;
    if (!crow.sleeping) bump('energy', -1);
    bump('mood', stats.mood > 60 ? -1 : 0);
    renderStats();
  }

  requestAnimationFrame(frame);
}

// 첫 등장
Promise.all([...document.images].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; }))).then(() => {
  buildAlphaMaps();
  $('#loading').classList.add('done');
  vw = viewport.clientWidth; vh = viewport.clientHeight;
  requestAnimationFrame(t => { last = t; frame(t); });
  setTimeout(() => {
    if (current) return;
    act('wave', async ctx => {
      await ctx.wait(0.4);
      sound.chirp();
      crow.set({ wingR: 2, beak: 0.7 });
      say('어서 와! 오른쪽 버튼으로\n나랑 놀아 줘', 3.4);
      await ctx.wait(0.9);
      crow.set({ wingR: 0, beak: 0 });
    }, { mood: 'idle', status: '인사하는 중' });
  }, 600);
});

// 디버그/테스트용 (예: ?act=sleep)
const qa = new URLSearchParams(location.search).get('act');
if (qa && actions[qa]) setTimeout(() => actions[qa](), 900);
window.__crow = { S, crow, world, actions, cam, view, stats, poke, get current() { return current; } };
