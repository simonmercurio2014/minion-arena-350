// Motor de audio WebAudio: música en bucle, efectos con paneo y volumen por categoría.
import { Assets } from './assets.js';

export class AudioEngine {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.weaponsGain = null;
    this.buffers = {};
    this.musicSource = null;
    this.musicStarted = false;
    this.enabled = true;
    this.lastPlay = new Map();
    this._pendingMusic = false;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { this.enabled = false; return null; }
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain();
    this.musicGain.connect(this.master);
    this.sfxGain = this.ctx.createGain();
    this.sfxGain.connect(this.master);
    this.weaponsGain = this.ctx.createGain();
    this.weaponsGain.connect(this.sfxGain);
    this.applyVolumes();
    for (const [name, data] of Object.entries(Assets.audioData)) {
      try {
        this.ctx.decodeAudioData(data.slice(0), buf => { this.buffers[name] = buf; }, () => {});
      } catch (e) { /* ignorar audio corrupto */ }
    }
    if (this._pendingMusic) this.startMusic();
    return this.ctx;
  }

  applyVolumes() {
    if (!this.ctx) return;
    const a = this.settings.get('audio', {});
    const now = this.ctx.currentTime;
    const master = a.master ?? 0.9;
    this.master.gain.setTargetAtTime(this.enabled ? master : 0, now, 0.05);
    this.musicGain.gain.setTargetAtTime(a.muteMusic ? 0 : (a.music ?? 0.55) * 0.8, now, 0.05);
    this.sfxGain.gain.setTargetAtTime(a.muteSfx ? 0 : (a.sfx ?? 0.75), now, 0.05);
    this.weaponsGain.gain.setTargetAtTime(a.weapons ?? 0.8, now, 0.05);
  }

  startMusic() {
    const ctx = this.ensure();
    if (!ctx) return;
    if (!this.buffers.musica) { this._pendingMusic = true; return; }
    if (this.musicSource) return;
    const src = ctx.createBufferSource();
    src.buffer = this.buffers.musica;
    src.loop = true;
    src.connect(this.musicGain);
    src.start();
    this.musicSource = src;
    this.musicStarted = true;
    this._pendingMusic = false;
  }

  stopMusic() {
    if (this.musicSource) {
      try { this.musicSource.stop(); } catch (e) { /* ya parada */ }
      this.musicSource = null;
    }
  }

  setEnabled(on) {
    this.enabled = on;
    this.applyVolumes();
  }

  play(name, volume = 1, opts = {}) {
    if (!this.enabled) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const buf = this.buffers[name] || this.buffers[name.replace('sfx_', '')];
    if (!buf) return;
    const now = ctx.currentTime;
    // limitar repeticiones idénticas para no saturar
    const last = this.lastPlay.get(name) || 0;
    if (now - last < 0.028) return;
    this.lastPlay.set(name, now);

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = opts.rate ?? 1;
    const gain = ctx.createGain();
    let g = volume;
    if (name === 'disparo' || name === 'impacto') g *= (this.settings.get('audio.weapons', 0.8));
    gain.gain.value = Math.max(0, Math.min(1.6, g));
    let node = src.connect(gain);
    if (opts.pan != null && ctx.createStereoPanner) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, opts.pan));
      gain.connect(panner);
      node = panner;
    }
    node.connect(this.sfxGain);
    try { src.start(now); } catch (e) { /* nada */ }
    src.onended = () => { try { gain.disconnect(); } catch (e) { /* nada */ } };
  }

  playSpatial(name, x, y, listener, volume = 1) {
    if (!listener) { this.play(name, volume); return; }
    const dx = x - listener.x, dy = y - listener.y;
    const d = Math.hypot(dx, dy);
    const maxD = 55;
    if (d > maxD) return;
    const falloff = Math.max(0, 1 - d / maxD);
    const ang = Math.atan2(dy, dx) - listener.ang;
    const pan = Math.max(-1, Math.min(1, Math.sin(ang) * 0.85));
    this.play(name, volume * falloff * falloff * 1.4, { pan });
  }

  toggleMusicMute() {
    const muted = !this.settings.get('audio.muteMusic', false);
    this.settings.set('audio.muteMusic', muted);
    this.applyVolumes();
    return muted;
  }
}
