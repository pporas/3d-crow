// 효과음은 파일 없이 WebAudio로 합성한다. 따라 말하기(마이크 → 높은 목소리 재생)도 여기서.

export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }
  out() { return this.master; }

  tone({ f0, f1 = f0, dur = 0.2, type = 'sine', vol = 0.3, at = 0, q = 0, filt = 0 }) {
    const c = this.ensure(); if (!c || this.muted) return;
    const t = c.currentTime + at;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = o;
    if (filt) {
      const bf = c.createBiquadFilter();
      bf.type = 'bandpass'; bf.frequency.value = filt; bf.Q.value = q || 3;
      o.connect(bf); node = bf;
    }
    node.connect(g); g.connect(this.out());
    o.start(t); o.stop(t + dur + 0.05);
  }
  noise({ dur = 0.3, vol = 0.2, at = 0, freq = 1200, q = 1, type = 'bandpass', sweep = 0 }) {
    const c = this.ensure(); if (!c || this.muted) return;
    const t = c.currentTime + at;
    const len = Math.ceil(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource(); src.buffer = buf;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweep) f.frequency.exponentialRampToValueAtTime(freq * sweep, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.05, dur / 3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.out());
    src.start(t); src.stop(t + dur);
  }

  caw(n = 1, pitch = 1) {
    for (let i = 0; i < n; i++) {
      const at = i * 0.26;
      this.tone({ f0: 820 * pitch, f1: 520 * pitch, dur: 0.2, type: 'sawtooth', vol: 0.16, at, filt: 1400, q: 2.5 });
      this.tone({ f0: 1650 * pitch, f1: 1050 * pitch, dur: 0.18, type: 'square', vol: 0.05, at, filt: 2600, q: 4 });
      this.noise({ dur: 0.16, vol: 0.05, at, freq: 2200, q: 2 });
    }
  }
  chirp() { this.tone({ f0: 1400, f1: 2300, dur: 0.12, type: 'sine', vol: 0.18 }); this.tone({ f0: 2000, f1: 2800, dur: 0.1, vol: 0.12, at: 0.12 }); }
  giggle() { for (let i = 0; i < 4; i++) this.tone({ f0: 900 + i * 60, f1: 1300 + i * 60, dur: 0.08, type: 'triangle', vol: 0.15, at: i * 0.1 }); }
  boing() { this.tone({ f0: 180, f1: 520, dur: 0.25, type: 'sine', vol: 0.25 }); }
  pop() { this.tone({ f0: 500, f1: 1100, dur: 0.08, type: 'sine', vol: 0.25 }); }
  flap() { this.noise({ dur: 0.12, vol: 0.12, freq: 700, q: 0.7, type: 'lowpass' }); }
  step() { this.noise({ dur: 0.05, vol: 0.05, freq: 900, q: 1 }); }
  water() { this.noise({ dur: 1.4, vol: 0.09, freq: 3200, q: 0.6, type: 'highpass' }); }
  flip() { this.noise({ dur: 0.25, vol: 0.12, freq: 2500, q: 0.8, sweep: 0.4 }); }
  coin() { this.tone({ f0: 1568, dur: 0.12, type: 'square', vol: 0.08 }); this.tone({ f0: 2093, dur: 0.35, type: 'square', vol: 0.08, at: 0.1 }); }
  yawn() { this.tone({ f0: 520, f1: 260, dur: 1.1, type: 'triangle', vol: 0.12, filt: 700, q: 1.5 }); }
  snore() { this.noise({ dur: 1.2, vol: 0.06, freq: 260, q: 3, sweep: 1.6 }); }
  chime() { [1047, 1319, 1568, 2093].forEach((f, i) => this.tone({ f0: f, dur: 0.5, vol: 0.09, at: i * 0.09 })); }
  hum() { [659, 784, 880, 784, 659].forEach((f, i) => this.tone({ f0: f, dur: 0.22, type: 'triangle', vol: 0.08, at: i * 0.2 })); }

  // ── 따라 말하기 ──
  async record(maxSec = 4, onLevel) {
    const c = this.ensure();
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('nomic');
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const rec = new MediaRecorder(stream);
    const chunks = [];
    rec.ondataavailable = e => chunks.push(e.data);
    const an = c.createAnalyser(); an.fftSize = 512;
    c.createMediaStreamSource(stream).connect(an);
    const buf = new Uint8Array(an.fftSize);
    let stopped = false;
    this.stopRecording = () => { if (!stopped) { stopped = true; rec.stop(); } };
    const done = new Promise(res => { rec.onstop = res; });
    rec.start();
    const t0 = performance.now();
    let silentSince = null, heard = false;
    const tick = () => {
      if (stopped) return;
      an.getByteTimeDomainData(buf);
      let peak = 0; for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
      const lvl = peak / 128;
      onLevel?.(lvl);
      if (lvl > 0.08) { heard = true; silentSince = null; } else if (heard) silentSince ??= performance.now();
      const el = (performance.now() - t0) / 1000;
      if (el > maxSec || (silentSince && performance.now() - silentSince > 900)) this.stopRecording();
      else requestAnimationFrame(tick);
    };
    tick();
    await done;
    stream.getTracks().forEach(t => t.stop());
    this.stopRecording = null;
    const blob = new Blob(chunks, { type: rec.mimeType });
    return await c.decodeAudioData(await blob.arrayBuffer());
  }

  // 녹음을 높은 목소리로 재생. onLevel(0..1)로 부리를 움직인다.
  playback(buffer, onLevel) {
    const c = this.ensure();
    const src = c.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = 1.55;
    const an = c.createAnalyser(); an.fftSize = 512;
    const g = c.createGain(); g.gain.value = this.muted ? 0 : 1.6;
    src.connect(an); an.connect(g); g.connect(c.destination);
    const data = new Uint8Array(an.fftSize);
    let on = true;
    const tick = () => {
      if (!on) return;
      an.getByteTimeDomainData(data);
      let peak = 0; for (const v of data) peak = Math.max(peak, Math.abs(v - 128));
      onLevel?.(Math.min(1, peak / 50));
      requestAnimationFrame(tick);
    };
    return new Promise(res => {
      src.onended = () => { on = false; onLevel?.(0); res(); };
      src.start(); tick();
    });
  }
}
