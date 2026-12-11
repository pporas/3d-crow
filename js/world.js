// 방(배경 이미지)과 바닥 좌표계.
// 월드 좌표: 바닥 위 (x, z) ∈ [0,10]², 높이 y. 원점은 방 안쪽 모서리.
//   +x → 오른쪽 벽을 따라 화면 오른쪽 아래, +z → 왼쪽 벽을 따라 화면 왼쪽 아래.
// 배경 그림은 약한 원근이 있어, 바닥은 호모그래피(H)로 스테이지 픽셀(2720×1530)에 맞춘다.

export const STAGE_W = 2720;
export const STAGE_H = 1530;
export const ROOM = 10;
// 크로우 크기(월드 배율)와 실제 발/몸통 바닥 반폭.
export const CROW_SCALE = 0.8;
export const CROW_RADIUS = 0.62;

// 크로우를 그리는 정사영 카메라 각도 (배경 렌더 시점과 비슷하게)
export const CAM_PITCH = 26 * Math.PI / 180;
const GROUND_UNIT = Math.sqrt(0.5 + 0.5 * Math.sin(CAM_PITCH) ** 2); // 바닥 1유닛이 카메라 화면에서 차지하는 길이
const VERT_UNIT = Math.cos(CAM_PITCH);

// 가구 바닥 영역 (월드 좌표). 순서 = 뒤에서 앞으로 그리는 순서.
// h: 윗면 높이, top: 크로우가 올라설 수 있는 면의 높이
export const FURNITURE = [
  { id: 'shelf',  x0: 5.5, x1: 9.5, z0: 0.0, z1: 0.9, h: 6.0, wall: true },
  { id: 'drawer', x0: 0.0, x1: 2.2, z0: 1.6, z1: 4.2, h: 1.9, top: 1.9 },
  { id: 'plant',  x0: 0.0, x1: 1.3, z0: 2.1, z1: 3.4, h: 2.8, wall: true },
  { id: 'desk',   x0: 4.9, x1: 9.8, z0: 0.0, z1: 2.2, h: 2.35, top: 2.35 },
  { id: 'chair',  x0: 6.7, x1: 8.2, z0: 2.3, z1: 3.65, h: 2.0 }, // 책상 앞 곡선 부클레 의자
  { id: 'bed',    x0: 0.0, x1: 7.9, z0: 5.05, z1: 9.6, h: 1.45, top: 1.30 }, // 침대 오른쪽 이불 끝까지 포함
];
export const FURNITURE_MAP = Object.fromEntries(FURNITURE.map(f => [f.id, f]));

const lerp = (a, b, t) => a + (b - a) * t;

function inv3(m) {
  const [a, b, c] = m[0], [d, e, f] = m[1], [g, h, i] = m[2];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [
    [A / det, -(b * i - c * h) / det, (b * f - c * e) / det],
    [B / det, (a * i - c * g) / det, -(a * f - c * d) / det],
    [C / det, -(a * h - b * g) / det, (a * e - b * d) / det],
  ];
}

export class World {
  constructor(layout) {
    this.layout = layout;
    this.H = layout.H;
    this.Hi = inv3(this.H);
    this.cell = 0.2;
    this.n = Math.round(ROOM / this.cell);
    this.radius = CROW_RADIUS;
    this.buildGrid();
  }

  // 바닥 (x,z) → 스테이지 픽셀
  toStage(x, z, y = 0) {
    const H = this.H;
    const w = H[2][0] * x + H[2][1] * z + H[2][2];
    const u = (H[0][0] * x + H[0][1] * z + H[0][2]) / w;
    const v = (H[1][0] * x + H[1][1] * z + H[1][2]) / w;
    return y ? [u, v - y * this.vertPx(x, z)] : [u, v];
  }

  // 스테이지 픽셀 → 바닥 (x,z)
  toFloor(u, v) {
    const H = this.Hi;
    const w = H[2][0] * u + H[2][1] * v + H[2][2];
    return [(H[0][0] * u + H[0][1] * v + H[0][2]) / w, (H[1][0] * u + H[1][1] * v + H[1][2]) / w];
  }

  groundPx(x, z) {
    const a = this.toStage(x - 0.5, z), b = this.toStage(x + 0.5, z);
    const c = this.toStage(x, z - 0.5), d = this.toStage(x, z + 0.5);
    return (Math.hypot(a[0] - b[0], a[1] - b[1]) + Math.hypot(c[0] - d[0], c[1] - d[1])) / 2;
  }
  // 크로우 카메라 1유닛이 스테이지에서 몇 px인지
  camUnitPx(x, z) { return this.groundPx(x, z) / GROUND_UNIT; }
  vertPx(x, z) { return this.camUnitPx(x, z) * VERT_UNIT; }

  // 화면상 특정 스테이지 점(u,v)에 오도록 (x,z) 위에서의 높이 y 구하기
  heightFor(x, z, v) {
    const [, v0] = this.toStage(x, z);
    return (v0 - v) / this.vertPx(x, z);
  }

  furniture(id) { return FURNITURE_MAP[id] || null; }

  // 이 위치에서 발 아래 면의 높이(그림자용)
  surfaceAt(x, z, y = 99) {
    let s = 0;
    for (let i = 0; i < FURNITURE.length; i++) {
      const f = FURNITURE[i];
      if (f.top == null) continue;
      if (x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1 && f.top <= y + 0.05 && f.top > s) s = f.top;
    }
    return s;
  }

  // 크로우가 어떤 가구보다 앞(카메라 쪽)에 있는가
  inFront(c, f) {
    const e = 0.05;
    if (c.x >= f.x1 - e || c.z >= f.z1 - e) return true;
    const over = c.x > f.x0 && c.x < f.x1 && c.z > f.z0 && c.z < f.z1;
    if (over && !f.wall && c.y >= (f.top ?? f.h) - 0.12) return true;
    // 비행 중에는 장애물 상단을 부드럽게 넘어가며 앞뒤 레이어가 깜빡이지 않게
    if (!f.wall && c.y >= f.h + (c.surface === 'air' ? 0.05 : 0.25)) return true;
    if (f.id === 'shelf' && c.y < 3.0) return true; // 선반 아래쪽은 항상 앞
    return false;
  }

  // 그리기 순서상 크로우 레이어 인덱스 (0 = 모든 가구 뒤)
  crowLayer(c) {
    let idx = 0;
    for (let i = 0; i < FURNITURE.length; i++) {
      if (this.inFront(c, FURNITURE[i])) idx = i + 1;
    }
    return idx;
  }

  // 이 높이에서 (x,z)에 발을 딛고 있는 가구 (윗면 위에 선 경우)
  standingOn(x, z, y) {
    for (let i = 0; i < FURNITURE.length; i++) {
      const f = FURNITURE[i];
      if (f.top != null && Math.abs(y - f.top) < 0.25 &&
        x >= f.x0 - 0.1 && x <= f.x1 + 0.1 && z >= f.z0 - 0.1 && z <= f.z1 + 0.1) return f;
    }
    return null;
  }

  // 공중 이동 경로의 부드러운 단일 포물선 고도 함수 (중간 가구에 걸려 계단처럼 버벅이지 않음)
  flightProfile(x0, z0, y0, x1, z1, y1, arc = 0.6) {
    const N = 24, M = CROW_RADIUS * 0.85, CLEAR = 0.42;
    const f0 = this.standingOn(x0, z0, y0);
    const f1 = this.standingOn(x1, z1, y1);
    let maxObs = 0;
    // 출발·도착 직전 구간(10%..90%) 사이에 놓인 장애물 중 최고 높이만 계산 (O(N))
    for (let i = 2; i <= N - 2; i++) {
      const t = i / N;
      const x = lerp(x0, x1, t), z = lerp(z0, z1, t);
      for (let j = 0; j < FURNITURE.length; j++) {
        const f = FURNITURE[j];
        if (f.wall || f === f0 || f === f1) continue;
        if (x > f.x0 - M && x < f.x1 + M && z > f.z0 - M && z < f.z1 + M) {
          if (f.h + CLEAR > maxObs) maxObs = f.h + CLEAR;
        }
      }
    }
    // 기본 아치와 장애물 회피 고도를 하나의 매끄러운 곡선으로 통합 (하강 시 턱 걸림·급강하 없음)
    const midLinear = (y0 + y1) * 0.5;
    const peakY = Math.max(Math.max(y0, y1) + arc, maxObs);
    const lift = Math.max(arc, peakY - midLinear);
    return (k) => {
      const t = Math.max(0, Math.min(1, k));
      const s = t * t * (3 - 2 * t); // 부드러운 이륙·착지(C1 연속)
      return lerp(y0, y1, s) + lift * Math.sin(Math.PI * t);
    };
  }

  // ── 길찾기 ───────────────────────────────────────────
  buildGrid() {
    const n = this.n, r = this.radius;
    this.free = new Uint8Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * this.cell, z = (j + 0.5) * this.cell;
      let ok = x > r && z > r && x < ROOM - 0.5 && z < ROOM - 0.5;
      for (const f of FURNITURE) {
        if (f.wall || !ok) continue;
        if (x > f.x0 - r && x < f.x1 + r && z > f.z0 - r && z < f.z1 + r) ok = false;
      }
      this.free[j * n + i] = ok ? 1 : 0;
    }
    // 연결된 바닥 영역 번호 매기기 (가구로 막힌 구석은 다른 영역이 된다)
    this.comp = new Int32Array(n * n).fill(-1);
    let label = 0;
    for (let k = 0; k < n * n; k++) {
      if (!this.free[k] || this.comp[k] >= 0) continue;
      const stack = [k];
      this.comp[k] = label;
      while (stack.length) {
        const c = stack.pop(), ci = c % n, cj = Math.floor(c / n);
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ni = ci + di, nj = cj + dj;
          if (ni < 0 || nj < 0 || ni >= n || nj >= n) continue;
          const nk = nj * n + ni;
          if (this.free[nk] && this.comp[nk] < 0) { this.comp[nk] = label; stack.push(nk); }
        }
      }
      label++;
    }
  }
  compAt(x, z) { const [i, j] = this.cellOf(x, z); return this.comp[j * this.n + i]; }
  cellOf(x, z) { return [Math.max(0, Math.min(this.n - 1, Math.floor(x / this.cell))), Math.max(0, Math.min(this.n - 1, Math.floor(z / this.cell)))]; }
  walkable(x, z) {
    if (x < 0 || z < 0 || x >= ROOM || z >= ROOM) return false;
    const [i, j] = this.cellOf(x, z);
    return this.free[j * this.n + i] === 1;
  }
  nearestWalkable(x, z, comp = -1) {
    if (this.walkable(x, z) && (comp < 0 || this.compAt(x, z) === comp)) return [x, z];
    let best = null, bd = Infinity;
    for (let j = 0; j < this.n; j++) for (let i = 0; i < this.n; i++) {
      if (!this.free[j * this.n + i]) continue;
      if (comp >= 0 && this.comp[j * this.n + i] !== comp) continue;
      const cx = (i + 0.5) * this.cell, cz = (j + 0.5) * this.cell;
      const d = (cx - x) ** 2 + (cz - z) ** 2;
      if (d < bd) { bd = d; best = [cx, cz]; }
    }
    return best;
  }
  lineFree(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az), steps = Math.ceil(d / 0.08);
    for (let k = 1; k < steps; k++) {
      const t = k / steps;
      if (!this.walkable(ax + (bx - ax) * t, az + (bz - az) * t)) return false;
    }
    return true;
  }
  findPath(ax, az, bx, bz) {
    if (!this.walkable(ax, az)) [ax, az] = this.nearestWalkable(ax, az);
    [bx, bz] = this.nearestWalkable(bx, bz, this.compAt(ax, az)); // 닿을 수 없는 곳이면 가장 가까운 닿는 곳으로
    if (this.lineFree(ax, az, bx, bz)) return [[bx, bz]];
    const n = this.n, [si, sj] = this.cellOf(ax, az), [ti, tj] = this.cellOf(bx, bz);
    const start = sj * n + si, goal = tj * n + ti;
    const g = new Float32Array(n * n).fill(Infinity), from = new Int32Array(n * n).fill(-1);
    const closed = new Uint8Array(n * n), inOpen = new Uint8Array(n * n);
    const open = [start]; g[start] = 0; inOpen[start] = 1;
    const h = k => Math.hypot((k % n) - ti, ((k / n) | 0) - tj);
    while (open.length) {
      let bi = 0, bf = g[open[0]] + h(open[0]);
      for (let k = 1; k < open.length; k++) {
        const f = g[open[k]] + h(open[k]);
        if (f < bf) { bf = f; bi = k; }
      }
      const cur = open[bi];
      open[bi] = open[open.length - 1];
      open.pop();
      inOpen[cur] = 0;
      if (cur === goal) break;
      closed[cur] = 1;
      const ci = cur % n, cj = (cur / n) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = ci + di, nj = cj + dj;
        if (ni < 0 || nj < 0 || ni >= n || nj >= n) continue;
        const nk = nj * n + ni;
        if (!this.free[nk] || closed[nk]) continue;
        if (di && dj && (!this.free[cj * n + ni] || !this.free[nj * n + ci])) continue;
        const ng = g[cur] + (di && dj ? 1.414 : 1);
        if (ng < g[nk]) {
          g[nk] = ng; from[nk] = cur;
          if (!inOpen[nk]) { inOpen[nk] = 1; open.push(nk); }
        }
      }
    }
    if (from[goal] === -1 && goal !== start) return [[bx, bz]];
    const cells = [];
    for (let k = goal; k !== -1 && k !== start; k = from[k]) cells.unshift([(k % n + 0.5) * this.cell, (Math.floor(k / n) + 0.5) * this.cell]);
    cells.push([bx, bz]);
    // 줄 당기기로 경로 단순화
    const out = [];
    let px = ax, pz = az, k = 0;
    while (k < cells.length) {
      let far = k;
      for (let m = cells.length - 1; m > k; m--) if (this.lineFree(px, pz, cells[m][0], cells[m][1])) { far = m; break; }
      out.push(cells[far]);
      [px, pz] = cells[far];
      k = far + 1;
    }
    return out;
  }
  randomSpot(fromX = 8.5, fromZ = 6.5) {
    const [sx, sz] = this.walkable(fromX, fromZ) ? [fromX, fromZ] : this.nearestWalkable(fromX, fromZ);
    const comp = this.compAt(sx, sz);
    for (let t = 0; t < 200; t++) {
      const x = 0.5 + Math.random() * 9.2, z = 0.5 + Math.random() * 9.2;
      if (this.walkable(x, z) && this.compAt(x, z) === comp) return [x, z];
    }
    return [8.5, 6.5];
  }
}
