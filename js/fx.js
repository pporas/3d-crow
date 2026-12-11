// 스테이지 위 2D 효과: 물방울, 반짝이, 하트, Zzz, 음표, 깃털.
// 스테이지 좌표(2720×1530)로 받고, 캔버스는 절반 해상도로 그린다.

export class FX {
  constructor(canvas) {
    this.c = canvas;
    this.g = canvas.getContext('2d');
    this.scale = 0.5;
    canvas.width = 2720 * this.scale;
    canvas.height = 1530 * this.scale;
    this.ps = [];
    this.dirty = false;
  }

  add(p) { this.ps.push({ age: 0, life: 1.2, vx: 0, vy: 0, g: 0, rot: 0, vr: 0, size: 20, ...p }); }

  drops(x, y, tx, ty, n = 3) {
    for (let i = 0; i < n; i++) {
      const t = 0.42 + Math.random() * 0.12;
      this.add({ kind: 'drop', x: x + (Math.random() - 0.5) * 10, y, vx: (tx - x) / t + (Math.random() - 0.5) * 40, vy: (ty - y - 0.5 * 1400 * t * t) / t, g: 1400, life: t, size: 7 + Math.random() * 4, onEnd: () => this.splash(tx + (Math.random() - 0.5) * 40, ty) });
    }
  }
  splash(x, y) {
    for (let i = 0; i < 3; i++) this.add({ kind: 'drop', x, y, vx: (Math.random() - 0.5) * 260, vy: -120 - Math.random() * 160, g: 1200, life: 0.3, size: 4 });
  }
  sparkles(x, y, n = 8, spread = 120, color = '#fff6c9') {
    for (let i = 0; i < n; i++) this.add({ kind: 'spark', x: x + (Math.random() - 0.5) * spread, y: y + (Math.random() - 0.5) * spread * 0.7, vy: -30 - Math.random() * 50, life: 0.8 + Math.random() * 0.8, size: 10 + Math.random() * 14, color, delay: Math.random() * 0.4 });
  }
  hearts(x, y, n = 4) {
    for (let i = 0; i < n; i++) this.add({ kind: 'heart', x: x + (Math.random() - 0.5) * 80, y, vx: (Math.random() - 0.5) * 60, vy: -110 - Math.random() * 60, life: 1.4, size: 22 + Math.random() * 12, delay: i * 0.12 });
  }
  zzz(x, y) { this.add({ kind: 'text', text: 'z', x, y, vx: 30 + Math.random() * 20, vy: -60, life: 2.4, size: 26 + Math.random() * 20, color: '#dfe6ff', wob: Math.random() * 6 }); }
  note(x, y) { this.add({ kind: 'text', text: Math.random() < 0.5 ? '♪' : '♫', x, y, vx: (Math.random() - 0.5) * 70, vy: -80, life: 1.6, size: 34, color: '#ffe2a8', wob: Math.random() * 6 }); }
  text(x, y, text, color = '#fff', size = 34) { this.add({ kind: 'text', text, x, y, vy: -70, life: 1.3, size, color, wob: 0 }); }
  stars(x, y) {
    for (let i = 0; i < 5; i++) this.add({ kind: 'orbit', x, y, life: 2.2, size: 14, phase: (i / 5) * Math.PI * 2 });
  }

  update(dt) {
    const g = this.g, s = this.scale;
    if (!this.ps.length) {
      if (this.dirty) { g.clearRect(0, 0, this.c.width, this.c.height); this.dirty = false; }
      return;
    }
    g.clearRect(0, 0, this.c.width, this.c.height);
    this.dirty = true;
    const keep = [];
    for (const p of this.ps) {
      if (p.delay > 0) { p.delay -= dt; keep.push(p); continue; }
      p.age += dt;
      if (p.age >= p.life) { p.onEnd?.(); continue; }
      p.vy += p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.rot += p.vr * dt;
      keep.push(p);
      const k = p.age / p.life;
      const a = k < 0.15 ? k / 0.15 : 1 - Math.max(0, (k - 0.6) / 0.4);
      g.save();
      g.globalAlpha = Math.max(0, a);
      let x = p.x * s, y = p.y * s;
      if (p.kind === 'drop') {
        g.fillStyle = '#9fe3ff';
        g.beginPath();
        const r = p.size * s;
        g.ellipse(x, y, r * 0.7, r, Math.atan2(p.vx, -p.vy) * 0.3, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,.8)';
        g.beginPath(); g.arc(x - r * 0.2, y - r * 0.3, r * 0.22, 0, Math.PI * 2); g.fill();
      } else if (p.kind === 'spark') {
        const r = p.size * s * Math.sin(k * Math.PI);
        g.fillStyle = p.color;
        g.shadowColor = p.color; g.shadowBlur = 8;
        g.beginPath();
        for (let i = 0; i < 8; i++) {
          const ang = i * Math.PI / 4, rr = i % 2 ? r * 0.28 : r;
          g.lineTo(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr);
        }
        g.fill();
      } else if (p.kind === 'heart') {
        const r = p.size * s * (0.6 + 0.4 * Math.min(1, k * 4));
        x += Math.sin(p.age * 5) * 6 * s;
        g.fillStyle = '#ff7f9c';
        g.beginPath();
        g.moveTo(x, y + r * 0.35);
        g.bezierCurveTo(x - r, y - r * 0.35, x - r * 0.45, y - r * 1.05, x, y - r * 0.45);
        g.bezierCurveTo(x + r * 0.45, y - r * 1.05, x + r, y - r * 0.35, x, y + r * 0.35);
        g.fill();
      } else if (p.kind === 'text') {
        x += Math.sin(p.age * 3 + p.wob) * 10 * s;
        g.fillStyle = p.color;
        g.font = `800 ${p.size * s}px "Pretendard","Noto Sans KR",system-ui,sans-serif`;
        g.textAlign = 'center';
        g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 6;
        g.fillText(p.text, x, y);
      } else if (p.kind === 'orbit') {
        const ang = p.phase + p.age * 5;
        x += Math.cos(ang) * 70 * s; y += Math.sin(ang) * 22 * s;
        g.fillStyle = '#ffe680';
        g.font = `${p.size * 2 * s}px sans-serif`;
        g.textAlign = 'center';
        g.fillText('★', x, y);
      }
      g.restore();
    }
    this.ps = keep;
  }
}
