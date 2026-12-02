import { SignalLevels } from 'src/app/model/camilla-dsp.model';

/**
 * Psychedelic, level-driven visuals on a 2D canvas.
 *
 * CamillaDSP only reports RMS / peak per channel (no spectrum), so the visuals are driven by
 * loudness (size, speed, colour), the left/right balance (rotation) and transients (expanding rings),
 * animated with feedback trails: every frame redraws the previous one slightly zoomed and rotated.
 *
 * Photosensitivity: no full-screen flashes; transient rings are rate-limited to below 3 per second.
 */

export type VisualizerScene = 'tunnel' | 'kaleido' | 'bloom';
export const VISUALIZER_SCENES: VisualizerScene[] = ['tunnel', 'kaleido', 'bloom'];

/** Loudness of one update, 0 (silence) … 1 (0 dBFS). */
export interface LevelSample {
  left: number;
  right: number;
  peak: number;
}

/** dBFS → 0…1 over the given range (default: -60 dB … 0 dB). */
export function dbToUnit(db: number | null | undefined, floorDb = -60): number {
  if (typeof db !== 'number' || !Number.isFinite(db)) {
    return 0;
  }
  return Math.min(1, Math.max(0, (db - floorDb) / -floorDb));
}

/** Playback (what is heard) levels of CamillaDSP as a sample; falls back to capture levels. */
export function levelsToSample(levels: SignalLevels | null | undefined): LevelSample {
  const rms = levels?.playback_rms?.length ? levels.playback_rms : levels?.capture_rms ?? [];
  const peak = levels?.playback_peak?.length ? levels.playback_peak : levels?.capture_peak ?? [];
  const left = dbToUnit(rms[0]);
  const right = dbToUnit(rms[1] ?? rms[0]);
  return { left, right, peak: Math.max(dbToUnit(peak[0]), dbToUnit(peak[1] ?? peak[0])) };
}

/** Minimum time between two transient rings (keeps them below 3 per second). */
export const MIN_BURST_INTERVAL_MS = 350;

interface Burst {
  born: number;
  hue: number;
  power: number;
}

export class VisualizerEngine {
  scene: VisualizerScene = 'tunnel';
  /** Reduced motion: slower, no transient rings. */
  calm = false;

  /** Smoothed loudness per channel, 0…1. */
  readonly energy = { left: 0, right: 0 };

  private readonly ctx: CanvasRenderingContext2D;
  private readonly buffer: HTMLCanvasElement;
  private readonly bufferCtx: CanvasRenderingContext2D;
  private target: LevelSample = { left: 0, right: 0, peak: 0 };
  private average = 0;
  private lastBurst = -Infinity;
  private bursts: Burst[] = [];
  private hue = Math.random() * 360;
  private phase = 0;
  private lastFrame = 0;
  private width = 0;
  private height = 0;
  private pixelRatio = 1;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.buffer = document.createElement('canvas');
    this.bufferCtx = this.buffer.getContext('2d', { alpha: false })!;
  }

  /** Size in CSS pixels. The internal resolution is capped so iPads keep 60 fps. */
  resize(cssWidth: number, cssHeight: number, devicePixelRatio = 1): void {
    const maxPixels = 2_000_000;
    let ratio = Math.min(devicePixelRatio, 1.5);
    if (cssWidth * cssHeight * ratio * ratio > maxPixels) {
      ratio = Math.sqrt(maxPixels / (cssWidth * cssHeight));
    }
    this.width = cssWidth;
    this.height = cssHeight;
    this.pixelRatio = ratio;
    for (const c of [this.canvas, this.buffer]) {
      c.width = Math.max(1, Math.round(cssWidth * ratio));
      c.height = Math.max(1, Math.round(cssHeight * ratio));
    }
    this.ctx.fillStyle = '#050408';
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
  }

  setLevels(sample: LevelSample): void {
    this.target = sample;
  }

  /** Renders one frame. `now` in ms (requestAnimationFrame timestamp). */
  frame(now: number): void {
    const dt = this.lastFrame ? Math.min(0.05, (now - this.lastFrame) / 1000) : 1 / 60;
    this.lastFrame = now;
    this.updateSignal(dt, now);
    if (!this.width || !this.height) {
      return;
    }
    this.feedback();
    const { ctx } = this;
    ctx.save();
    ctx.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
    ctx.translate(this.width / 2, this.height / 2);
    ctx.globalCompositeOperation = 'lighter';
    switch (this.scene) {
      case 'kaleido': this.drawKaleido(); break;
      case 'bloom': this.drawBloom(); break;
      default: this.drawTunnel();
    }
    this.drawBursts(now);
    ctx.restore();
  }

  /** Overall loudness 0…1. */
  get level(): number {
    return (this.energy.left + this.energy.right) / 2;
  }

  // --- signal ---

  /** Smoothing (fast attack, slow release), colour/time drift and transient detection. */
  updateSignal(dt: number, now: number): void {
    const attack = 1 - Math.exp(-dt * 25);
    const release = 1 - Math.exp(-dt * 4);
    for (const side of ['left', 'right'] as const) {
      const target = this.target[side];
      const current = this.energy[side];
      this.energy[side] = current + (target - current) * (target > current ? attack : release);
    }
    const speed = this.calm ? 0.35 : 1;
    const level = this.level;
    this.hue = (this.hue + dt * (6 + level * 50) * speed) % 360;
    this.phase += dt * (0.25 + level * 1.6) * speed;
    this.average += (level - this.average) * (1 - Math.exp(-dt * 1.5));

    const transient = this.target.peak > this.average + 0.18 && this.target.peak > 0.35;
    if (!this.calm && transient && now - this.lastBurst >= MIN_BURST_INTERVAL_MS) {
      this.lastBurst = now;
      this.bursts.push({ born: now, hue: (this.hue + 180) % 360, power: Math.min(1, this.target.peak) });
    }
    this.bursts = this.bursts.filter(b => now - b.born < 1100);
  }

  /** Number of transient rings currently on screen (for tests). */
  get activeBursts(): number {
    return this.bursts.length;
  }

  // --- drawing ---

  /** Previous frame, zoomed/rotated per scene, faded towards the background: the trails. */
  private feedback(): void {
    const { ctx, bufferCtx, buffer, canvas } = this;
    const level = this.level;
    const tilt = (this.energy.right - this.energy.left) * 0.03;
    const settings = {
      tunnel: { zoom: 1.012 + level * 0.035, rotate: 0.004 + tilt, keep: 0.93, fade: 0.06 },
      kaleido: { zoom: 1.004 + level * 0.01, rotate: -0.008 - tilt, keep: 0.9, fade: 0.08 },
      bloom: { zoom: 0.996 - level * 0.006, rotate: 0.002 + tilt, keep: 0.93, fade: 0.06 },
    }[this.scene];

    bufferCtx.setTransform(1, 0, 0, 1, 0, 0);
    bufferCtx.drawImage(canvas, 0, 0);

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#050408';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(settings.rotate * (this.calm ? 0.4 : 1));
    ctx.scale(settings.zoom, settings.zoom);
    ctx.globalAlpha = settings.keep;
    ctx.drawImage(buffer, -canvas.width / 2, -canvas.height / 2);
    ctx.restore();

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = `rgba(5, 4, 8, ${settings.fade})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  }

  private get radius(): number {
    return Math.min(this.width, this.height) / 2;
  }

  /** Two pulsing, petal-shaped rings (left / right) feeding the zoom tunnel. */
  private drawTunnel(): void {
    const { ctx } = this;
    const R = this.radius;
    const petals = 5 + Math.round(this.level * 5);
    const rings = [
      { energy: this.energy.left, hue: this.hue, dir: 1 },
      { energy: this.energy.right, hue: this.hue + 60, dir: -1 },
    ];
    for (const ring of rings) {
      ctx.beginPath();
      for (let i = 0; i <= 180; i++) {
        const a = (i / 180) * Math.PI * 2;
        const wobble = 1
          + (0.12 + ring.energy * 0.35) * Math.sin(petals * a + this.phase * 2 * ring.dir)
          + 0.06 * Math.sin(3 * a - this.phase * 3);
        const r = R * (0.18 + ring.energy * 0.32) * wobble;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r;
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.lineWidth = 1.5 + ring.energy * 6;
      ctx.strokeStyle = `hsla(${ring.hue}, 95%, 58%, ${0.45 + ring.energy * 0.35})`;
      ctx.stroke();
    }
  }

  /** Mirrored shapes in 8 wedges. */
  private drawKaleido(): void {
    const { ctx } = this;
    const R = this.radius;
    const wedges = 8;
    const level = this.level;
    for (let w = 0; w < wedges; w++) {
      ctx.save();
      ctx.rotate((w / wedges) * Math.PI * 2);
      if (w % 2) {
        ctx.scale(1, -1);
      }
      for (let j = 0; j < 5; j++) {
        const t = (this.phase * 0.18 + j / 5) % 1;
        const dist = R * (0.08 + t * 0.85);
        const angle = 0.18 + 0.2 * Math.sin(this.phase * 0.9 + j);
        const size = R * (0.015 + level * 0.06) * (1 - t * 0.5);
        ctx.beginPath();
        ctx.arc(Math.cos(angle) * dist, Math.sin(angle) * dist, Math.max(0.5, size), 0, Math.PI * 2);
        ctx.fillStyle = `hsla(${(this.hue + j * 45 + t * 90) % 360}, 95%, 60%, ${0.35 + level * 0.5})`;
        ctx.fill();
      }
      ctx.beginPath();
      ctx.moveTo(0, 0);
      const reach = R * (0.3 + level * 0.6);
      ctx.quadraticCurveTo(reach * 0.5, reach * 0.35 * Math.sin(this.phase), reach, reach * 0.12);
      ctx.lineWidth = 1 + level * 3;
      ctx.strokeStyle = `hsla(${(this.hue + 200) % 360}, 90%, 65%, 0.5)`;
      ctx.stroke();
      ctx.restore();
    }
  }

  /** Soft glowing orbs orbiting with the music. */
  private drawBloom(): void {
    const { ctx } = this;
    const R = this.radius;
    const level = this.level;
    for (let j = 0; j < 7; j++) {
      const energy = j % 2 ? this.energy.right : this.energy.left;
      const angle = this.phase * (0.35 + j * 0.08) * (j % 2 ? -1 : 1) + j;
      const orbit = R * (0.12 + 0.38 * (0.5 + 0.5 * Math.sin(this.phase * 0.7 + j))) * (1 + level * 0.4);
      const size = R * (0.06 + energy * 0.2);
      const x = Math.cos(angle) * orbit;
      const y = Math.sin(angle) * orbit;
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, size);
      const hue = (this.hue + j * 50) % 360;
      gradient.addColorStop(0, `hsla(${hue}, 100%, 60%, ${0.22 + energy * 0.33})`);
      gradient.addColorStop(1, `hsla(${hue}, 100%, 50%, 0)`);
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** Expanding rings on transients. */
  private drawBursts(now: number): void {
    const { ctx } = this;
    const R = this.radius;
    for (const burst of this.bursts) {
      const age = (now - burst.born) / 1100;
      ctx.beginPath();
      ctx.arc(0, 0, R * (0.1 + age * 1.1), 0, Math.PI * 2);
      ctx.lineWidth = Math.max(0.5, (1 - age) * 8 * burst.power);
      ctx.strokeStyle = `hsla(${burst.hue}, 100%, 70%, ${(1 - age) * 0.7})`;
      ctx.stroke();
    }
  }
}
