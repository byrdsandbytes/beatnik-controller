import { SignalLevels } from 'src/app/model/camilla-dsp.model';
import { RailsScene } from './rails-scene';
import { SynthScene, SynthTrack } from './synth-scene';

/**
 * Calm, level-driven visuals in the Beatnik style: a 60s/70s poster palette on the app's charcoal,
 * slow organic motion, film grain and a vignette.
 *
 * CamillaDSP only reports RMS / peak per channel (no spectrum), so the music drives size and flow
 * (loudness, per channel) plus a soft ripple on clear beats. Everything is deliberately slow: levels are
 * smoothed (gentle rise, slow fall), scenes crossfade, and there are no flashes.
 *
 * Levels are adaptive: real music sits around -30 dBFS and moves only a few dB, which would barely
 * show on a fixed scale. AdaptiveLevel learns the current "normal" loudness and spread over a few
 * seconds and maps the music's own ups and downs onto the full 0…1 range (plus some absolute loudness,
 * so quiet music stays calmer than loud music and silence stays still).
 */

export type VisualizerScene = 'lava' | 'lamp' | 'waves' | 'synth' | 'rails';
export const VISUALIZER_SCENES: VisualizerScene[] = ['lava', 'lamp', 'waves', 'synth', 'rails'];
/** Scenes that paint the whole screen themselves (no motion-blur trail, no beat ripples). */
const FULL_FRAME_SCENES: VisualizerScene[] = ['synth', 'rails'];

/** Beatnik / hippie poster palette (on charcoal). Same colours as the theme: --ion-color-mustard, -orange, -rust, -olive, -teal, -light. */
export const BEATNIK_PALETTE = ['#e8a33d', '#d9622b', '#b5452f', '#7a8a3c', '#2f7f78', '#f5f3e8'];
const BACKGROUND = '#1d1d1e';
/** The mustard yellow of the palette (the waves you can tap for the train easter egg). */
export const MUSTARD = BEATNIK_PALETTE[0];
const WAVE_BANDS = 7;
const CREAM = '245, 243, 232';
/** The app's font, for the song caption. */
const CAPTION_FONT = '"IBM Plex Mono", monospace';

/**
 * Wax blobs of the lava lamp. Each one rises and sinks on its own slow cycle (`speed`, `phase`),
 * at a horizontal offset (`x`, share of half the screen width) and with a size (`r`, share of the
 * shorter screen side). Even blobs follow the left channel, odd ones the right.
 */
const LAMP_BLOBS = [
  { speed: 0.9, phase: 0.0, x: -0.6, r: 0.105 },
  { speed: 0.7, phase: 2.1, x: 0.55, r: 0.09 },
  { speed: 1.15, phase: 4.0, x: 0.05, r: 0.07 },
  { speed: 0.55, phase: 1.2, x: -0.2, r: 0.115 },
  { speed: 1.3, phase: 5.2, x: 0.3, r: 0.065 },
  { speed: 0.8, phase: 3.3, x: -0.75, r: 0.07 },
  { speed: 0.6, phase: 0.7, x: 0.8, r: 0.085 },
];
/** The wax field has one column per this many CSS pixels (low resolution, drawn scaled up and smooth). */
const LAMP_FIELD_CELL = 6;

/** One level update in dBFS (as CamillaDSP reports it). */
export interface LevelSample {
  leftDb: number | null;
  rightDb: number | null;
  peakDb: number | null;
}

/** Below this the signal counts as silence. */
const SILENCE_DB = -70;

/**
 * Maps dBFS to 0…1 relative to the music's recent loudness: ~0.5 at the running average,
 * towards 1 when it rises a "typical swing" above it, towards 0 below. Blended with absolute loudness.
 */
export class AdaptiveLevel {
  private mean: number | null = null;
  private spread = 3;

  constructor(
    private readonly meanSeconds = 6,
    private readonly spreadSeconds = 4,
    private readonly minSpreadDb = 1,
    private readonly absoluteWeight = 0.35,
  ) { }

  /** dt: seconds since the previous update. Returns 0…1. */
  update(db: number | null, dt: number): number {
    if (typeof db !== 'number' || !Number.isFinite(db) || db < SILENCE_DB) {
      return 0;
    }
    if (this.mean === null) {
      this.mean = db;
    }
    this.mean += (db - this.mean) * (1 - Math.exp(-dt / this.meanSeconds));
    const deviation = db - this.mean;
    this.spread += (Math.abs(deviation) - this.spread) * (1 - Math.exp(-dt / this.spreadSeconds));
    this.spread = Math.max(this.minSpreadDb, this.spread);
    const relative = clamp01(0.5 + deviation / (3 * this.spread));
    const absolute = dbToUnit(db, -50);
    return (1 - this.absoluteWeight) * relative + this.absoluteWeight * absolute;
  }
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** dBFS → 0…1 over the given range (default: -60 dB … 0 dB). */
export function dbToUnit(db: number | null | undefined, floorDb = -60): number {
  if (typeof db !== 'number' || !Number.isFinite(db)) {
    return 0;
  }
  return Math.min(1, Math.max(0, (db - floorDb) / -floorDb));
}

/** Playback (what is heard) levels of CamillaDSP in dBFS; falls back to capture levels. */
export function levelsToSample(levels: SignalLevels | null | undefined): LevelSample {
  const rms = levels?.playback_rms?.length ? levels.playback_rms : levels?.capture_rms ?? [];
  const peak = levels?.playback_peak?.length ? levels.playback_peak : levels?.capture_peak ?? [];
  const finite = (v: number | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const peaks = [finite(peak[0]), finite(peak[1] ?? peak[0])].filter((v): v is number => v !== null);
  return {
    leftDb: finite(rms[0]),
    rightDb: finite(rms[1] ?? rms[0]),
    peakDb: peaks.length ? Math.max(...peaks) : null,
  };
}

/** Minimum time between two beat ripples. */
export const MIN_RIPPLE_INTERVAL_MS = 1600;
/** Minimum time between two drum hits (Rails: one telegraph pole each). */
export const MIN_DRUM_INTERVAL_MS = 400;
/** Drum hit: the (adaptive) peak rises through this threshold. */
const DRUM_THRESHOLD = 0.66;

/** Crossfade between scenes. */
export const SCENE_FADE_MS = 2500;
const RIPPLE_LIFETIME_MS = 3200;

interface Ripple {
  born: number;
  power: number;
}

export class VisualizerEngine {
  /** Reduced motion: even slower, no ripples. */
  calm = false;

  /** Smoothed loudness per channel, 0…1. */
  readonly energy = { left: 0, right: 0 };

  private currentScene: VisualizerScene = 'lava';
  private previousScene: VisualizerScene = 'lava';
  private sceneChangedAt = -Infinity;
  private readonly ctx: CanvasRenderingContext2D;
  private grain: CanvasPattern | null = null;
  /** Vignette + film grain, rendered once per size (full-screen gradients are expensive per frame). */
  private overlay: HTMLCanvasElement | null = null;
  /** Normalised targets (0…1) from the latest level update. */
  private target = { left: 0, right: 0, peak: 0 };
  private readonly adaptive = { left: new AdaptiveLevel(), right: new AdaptiveLevel(), peak: new AdaptiveLevel(6, 4, 1.5, 0.2) };
  private lastSampleAt: number | null = null;
  private average = 0;
  private lastRipple = -Infinity;
  private lastDrum = -Infinity;
  private previousPeak = 0;
  /** The train ride scene keeps its own world (track, poles, speed). */
  readonly rails = new RailsScene();
  /** The 80s synthwave scene (grid floor, neon horizon). */
  readonly synth = new SynthScene();
  /** The song playing in the room (null: none). Synth shows it poster style, the other scenes as a caption. */
  private track: SynthTrack | null = null;
  /** The caption, rendered once per song and size. */
  private caption: HTMLCanvasElement | null = null;
  private captionFor = '';
  private ripples: Ripple[] = [];
  private time = 0;
  private lastFrame = 0;
  private width = 0;
  private height = 0;
  private pixelRatio = 1;
  /** Lava lamp wax: a small offscreen canvas holding the metaball field, reused every frame. */
  private wax: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; image: ImageData } | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.grain = this.createGrain();
  }

  get scene(): VisualizerScene {
    return this.currentScene;
  }

  /** Changing the scene crossfades from the old one. */
  set scene(scene: VisualizerScene) {
    if (scene !== this.currentScene) {
      this.previousScene = this.currentScene;
      this.currentScene = scene;
      this.sceneChangedAt = this.lastFrame || 0;
    }
  }
  /** The song playing in the room (null: none). */
  setTrack(track: SynthTrack | null): void {
    this.track = track?.title ? track : null;
    this.synth.setTrack(this.track);
  }


  /** Size in CSS pixels. The internal resolution is capped so iPads stay smooth. */
  resize(cssWidth: number, cssHeight: number, devicePixelRatio = 1): void {
    const maxPixels = 2_000_000;
    let ratio = Math.min(devicePixelRatio, 1.5);
    if (cssWidth * cssHeight * ratio * ratio > maxPixels) {
      ratio = Math.sqrt(maxPixels / (cssWidth * cssHeight));
    }
    this.width = cssWidth;
    this.height = cssHeight;
    this.pixelRatio = ratio;
    this.canvas.width = Math.max(1, Math.round(cssWidth * ratio));
    this.canvas.height = Math.max(1, Math.round(cssHeight * ratio));
    this.ctx.fillStyle = BACKGROUND;
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this.overlay = this.renderOverlay();
  }

  /** A level update from CamillaDSP. `now` in ms (defaults to performance.now()). */
  setLevels(sample: LevelSample, now = performance.now()): void {
    const dt = this.lastSampleAt === null ? 0.05 : Math.min(1, Math.max(0.001, (now - this.lastSampleAt) / 1000));
    this.lastSampleAt = now;
    this.target = {
      left: this.adaptive.left.update(sample.leftDb, dt),
      right: this.adaptive.right.update(sample.rightDb, dt),
      peak: this.adaptive.peak.update(sample.peakDb, dt),
    };
  }

  /** Overall loudness 0…1. */
  get level(): number {
    return (this.energy.left + this.energy.right) / 2;
  }

  /** Number of beat ripples currently on screen (for tests). */
  get activeRipples(): number {
    return this.ripples.length;
  }

  /** Renders one frame. `now` in ms (requestAnimationFrame timestamp). */
  frame(now: number): void {
    const dt = this.lastFrame ? Math.min(0.05, (now - this.lastFrame) / 1000) : 1 / 60;
    this.lastFrame = now;
    this.updateSignal(dt, now);
    if (!this.width || !this.height) {
      return;
    }
    const { ctx } = this;
    const fadeIn = Math.min(1, (now - this.sceneChangedAt) / SCENE_FADE_MS);

    ctx.save();
    ctx.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);

    // Background: soft motion blur; during a scene change the old picture fades out slowly.
    // (Rails paints the whole screen itself, so it only needs this while crossfading.)
    const trail = { lava: 0.22, lamp: 0.3, waves: 0.35, synth: 1, rails: 1 }[this.currentScene];
    ctx.globalCompositeOperation = 'source-over';
    if (fadeIn < 1 || !FULL_FRAME_SCENES.includes(this.currentScene)) {
      ctx.globalAlpha = fadeIn < 1 ? Math.min(trail, 0.05) : trail;
      ctx.fillStyle = BACKGROUND;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    ctx.globalAlpha = fadeIn;
    switch (this.currentScene) {
      case 'lamp': this.drawLamp(); break;
      case 'waves': this.drawWaves(); break;
      case 'synth': {
        const input = { level: this.level, left: this.energy.left, right: this.energy.right, time: this.time, calm: this.calm };
        this.synth.update(dt, input);
        this.synth.draw(ctx, this.width, this.height, now, input);
        break;
      }
      case 'rails': {
        const input = { level: this.level, left: this.energy.left, right: this.energy.right, time: this.time, calm: this.calm };
        this.rails.update(dt, now, input);
        this.rails.draw(ctx, this.width, this.height, now, input);
        break;
      }
      default: this.drawLava();
    }
    ctx.globalAlpha = 1;
    if (!FULL_FRAME_SCENES.includes(this.currentScene) && this.currentScene !== 'lamp') {
      this.drawRipples(now); // Rails shows beats as passing poles, Synth as a horizon flash, the lamp as swelling wax
    }
    this.drawFinish();
    // The song caption on every scene but Synth (which shows it big); fades along with a change to / from Synth
    const captionAlpha = this.currentScene === 'synth' ? 1 - fadeIn : this.previousScene === 'synth' ? fadeIn : 1;
    if (captionAlpha > 0) {
      this.drawCaption(captionAlpha);
    }
    ctx.restore();
  }

  // --- signal ---

  /** Smoothing (gentle rise, slow fall), slow time and beat detection. */
  updateSignal(dt: number, now: number): void {
    const attack = 1 - Math.exp(-dt * 8);
    const release = 1 - Math.exp(-dt * 2);
    for (const side of ['left', 'right'] as const) {
      const target = this.target[side];
      const current = this.energy[side];
      this.energy[side] = current + (target - current) * (target > current ? attack : release);
    }
    const level = this.level;
    this.time += dt * (0.12 + level * 0.45) * (this.calm ? 0.5 : 1);
    this.average += (level - this.average) * (1 - Math.exp(-dt * 0.8));

    // A peak clearly above the music's own usual peaks (adaptive), not just "loud".
    const beat = this.target.peak > 0.78 && this.target.peak > this.average + 0.15;
    if (!this.calm && beat && now - this.lastRipple >= MIN_RIPPLE_INTERVAL_MS) {
      this.lastRipple = now;
      this.ripples.push({ born: now, power: Math.min(1, this.target.peak) });
    }
    this.ripples = this.ripples.filter(r => now - r.born < RIPPLE_LIFETIME_MS);

    // Drum hits: the adaptive peak rising through the threshold (a "hit", not just "loud")
    const peak = this.target.peak;
    if (peak >= DRUM_THRESHOLD && this.previousPeak < DRUM_THRESHOLD && now - this.lastDrum >= MIN_DRUM_INTERVAL_MS) {
      this.lastDrum = now;
      this.rails.onDrum(now, this.calm);
      this.synth.onDrum(now, this.calm);
    }
    this.previousPeak = peak;
  }

  // --- scenes ---

  private get radius(): number {
    return Math.min(this.width, this.height) / 2;
  }

  private color(index: number): string {
    return BEATNIK_PALETTE[((index % BEATNIK_PALETTE.length) + BEATNIK_PALETTE.length) % BEATNIK_PALETTE.length];
  }

  /** Lava lamp: soft blobs drifting on slow Lissajous paths, merging, swelling with the music. */
  private drawLava(): void {
    const { ctx } = this;
    const R = this.radius;
    const cx = this.width / 2;
    const cy = this.height / 2;
    const t = this.time;
    ctx.globalCompositeOperation = 'screen';
    // Colours only (no cream): with 'screen' the cream would glow almost white.
    const colours = BEATNIK_PALETTE.length - 1;
    for (let i = 0; i < 6; i++) {
      const colour = this.color(i % colours);
      const energy = i % 2 ? this.energy.right : this.energy.left;
      const x = cx + this.width * 0.32 * Math.sin(t * (0.6 + i * 0.13) + i * 1.7);
      const y = cy + this.height * 0.3 * Math.sin(t * (0.45 + i * 0.11) + i * 2.3);
      const r = R * (0.16 + 0.05 * Math.sin(t * 0.8 + i) + energy * 0.3);
      const gradient = ctx.createRadialGradient(x, y, r * 0.1, x, y, r);
      gradient.addColorStop(0, hexAlpha(colour, 0.75));
      gradient.addColorStop(0.6, hexAlpha(colour, 0.35));
      gradient.addColorStop(1, hexAlpha(colour, 0));
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  /**
   * Lava lamp, seen from inside: just the wax on the charcoal, rising, sinking, stretching and merging,
   * with a pool on the bottom. The music heats it: the wax moves faster and swells a little.
   */
  private drawLamp(): void {
    const field = this.renderWax(this.width, this.height);
    if (field) {
      this.ctx.imageSmoothingEnabled = true;
      this.ctx.drawImage(field, 0, 0, this.width, this.height);
    }
  }

  /**
   * The wax as a metaball field on a small offscreen canvas (scaled up to the screen):
   * blobs plus a pool on the bottom; where the field passes the threshold there is wax, hotter towards the middle.
   */
  private renderWax(width: number, height: number): HTMLCanvasElement | null {
    const columns = Math.min(220, Math.max(64, Math.round(width / LAMP_FIELD_CELL)));
    const rows = Math.max(8, Math.round(columns * height / width));
    if (!this.wax || this.wax.canvas.width !== columns || this.wax.canvas.height !== rows) {
      const canvas = document.createElement('canvas');
      canvas.width = columns;
      canvas.height = rows;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return null;
      }
      this.wax = { canvas, ctx, image: ctx.createImageData(columns, rows) };
    }
    const scale = columns / width; // CSS px → field px
    const unit = Math.min(width, height); // blob sizes follow the shorter side (portrait and landscape alike)
    const t = this.time;
    const blobs = LAMP_BLOBS.map((blob, i) => {
      const energy = i % 2 ? this.energy.right : this.energy.left;
      // Rise and sink: s goes 0.08 (top) … 0.92 (bottom); stretched while moving fast
      const s = 0.5 + 0.42 * Math.cos(t * blob.speed + blob.phase);
      const speed = Math.abs(Math.sin(t * blob.speed + blob.phase));
      // Influence radius: twice the blob's own radius (the wax surface sits about halfway)
      const reach = 2 * unit * blob.r * (0.9 + energy * 0.25) * scale;
      return {
        x: width * (0.5 + blob.x * 0.45) * scale,
        y: s * height * scale,
        reach2: reach * reach,
        stretch: 1 + speed * 0.6,
      };
    });
    // The pool of wax lying on the bottom (where sinking blobs melt in)
    const pool = { y: rows * 1.02, reachX: columns * 0.7, reachY: unit * 0.1 * scale };

    const { image } = this.wax;
    const data = image.data;
    const [br, bg, bb] = hexRgb(BACKGROUND);
    const [wr, wg, wb] = hexRgb(this.color(1)); // orange wax
    const [hr, hg, hb] = hexRgb(MUSTARD); // hot middle
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) {
        // Compact metaballs: each blob adds (1 - d²/reach²)², zero beyond its reach, so separate blobs stay
        // separate and only merge when they come close
        let f = 0;
        for (const b of blobs) {
          const dx = x - b.x;
          const dy = (y - b.y) / b.stretch;
          const q = 1 - (dx * dx + dy * dy) / b.reach2;
          if (q > 0) {
            f += q * q;
          }
        }
        const px = (x - columns / 2) / pool.reachX;
        const py = (y - pool.y) / pool.reachY;
        const q = 1 - (px * px + py * py);
        if (q > 0) {
          f += q * q;
        }
        const i = (y * columns + x) * 4;
        const wax = Math.min(1, Math.max(0, (f - 0.17) / 0.12)); // the wax surface: a clean, slightly soft edge
        const heat = Math.min(1, Math.max(0, (f - 0.35) / 0.6)); // brighter (hotter) towards the middle
        const r = wr + (hr - wr) * heat;
        const g = wg + (hg - wg) * heat;
        const bl = wb + (hb - wb) * heat;
        // Opaque: wax over the charcoal (the trail of the frame below stays as soft motion blur)
        data[i] = br + (r - br) * wax;
        data[i + 1] = bg + (g - bg) * wax;
        data[i + 2] = bb + (bl - bb) * wax;
        data[i + 3] = 255;
      }
    }
    this.wax.ctx.putImageData(image, 0, 0);
    return this.wax.canvas;
  }

  /** Groovy 70s stripes: layered waves flowing across, their swing following the music. */
  private drawWaves(): void {
    const { ctx } = this;
    const w = this.width;
    const h = this.height;
    for (let k = 0; k < WAVE_BANDS; k++) {
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w + 8; x += 8) {
        ctx.lineTo(x, this.waveY(k, x));
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = this.color(k);
      ctx.fill();
    }
  }

  /** Surface height of wave band `k` at `x` (each band is filled from there down to the bottom). */
  private waveY(k: number, x: number): number {
    const energy = k % 2 ? this.energy.right : this.energy.left;
    const base = this.height * (0.22 + (k / WAVE_BANDS) * 0.7);
    const amplitude = this.height * (0.015 + energy * 0.09);
    const frequency = (Math.PI * 2) / (this.width * (0.7 + k * 0.12));
    const t = this.time;
    return base
      + amplitude * Math.sin(x * frequency + t * (1.2 + k * 0.15) + k)
      + amplitude * 0.4 * Math.sin(x * frequency * 2.3 - t * 0.7 + k * 2);
  }

  /** Colour of the wave visible at a point (CSS pixels) in the Waves scene, or null (sky / other scene). */
  waveColorAt(x: number, y: number): string | null {
    if (this.currentScene !== 'waves') {
      return null;
    }
    for (let k = WAVE_BANDS - 1; k >= 0; k--) { // the last band drawn is on top
      if (y >= this.waveY(k, x)) {
        return this.color(k);
      }
    }
    return null;
  }

  /** Soft cream ripples on clear beats. */
  private drawRipples(now: number): void {
    const { ctx } = this;
    const R = this.radius;
    for (const ripple of this.ripples) {
      const age = (now - ripple.born) / RIPPLE_LIFETIME_MS;
      ctx.beginPath();
      ctx.arc(this.width / 2, this.height / 2, R * (0.15 + age * 1.2), 0, Math.PI * 2);
      ctx.lineWidth = 2;
      ctx.strokeStyle = `rgba(${CREAM}, ${(1 - age) * 0.22 * ripple.power})`;
      ctx.stroke();
    }
  }

  /** The song as a quiet caption, bottom left: artist (small capitals), title (Medium), album (muted). */
  private drawCaption(alpha: number): void {
    const caption = this.renderCaption();
    if (caption) {
      this.ctx.globalAlpha = alpha;
      this.ctx.drawImage(caption, 0, 0, this.width, this.height);
      this.ctx.globalAlpha = 1;
    }
  }

  private renderCaption(): HTMLCanvasElement | null {
    const track = this.track;
    const w = this.width;
    const h = this.height;
    if (!track || !w || !h) {
      return null;
    }
    // Re-render once the app font has loaded (the first frames may still use the fallback)
    const fontReady = typeof document !== 'undefined' && document.fonts?.check?.(`500 16px ${CAPTION_FONT}`) ? 1 : 0;
    const key = `${Math.round(w)}x${Math.round(h)}|${fontReady}|${track.artist}|${track.title}|${track.album}`;
    if (this.caption && this.captionFor === key) {
      return this.caption;
    }
    const canvas = document.createElement('canvas');
    canvas.width = this.canvas.width;
    canvas.height = this.canvas.height;
    const c = canvas.getContext('2d');
    if (!c) {
      return null;
    }
    c.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
    const inset = Math.min(w, h) * 0.02 + 8;
    const left = inset + 8;
    const maxWidth = w * 0.7;
    // Above the scene picker (bottom centre, 48px + inset) so they never collide
    let y = h - inset - 72;
    const titleSize = Math.round(Math.min(32, Math.max(18, Math.min(w, h) * 0.045)));
    const smallSize = Math.round(titleSize * 0.45 + 4);
    // A soft dark band along the bottom, so the caption reads on light scenes too (the cream wave)
    const captionTop = y - titleSize * 2.6 - smallSize;
    const scrim = c.createLinearGradient(0, captionTop - titleSize, 0, h);
    scrim.addColorStop(0, 'rgba(20, 20, 21, 0)');
    scrim.addColorStop(0.45, 'rgba(20, 20, 21, 0.5)');
    scrim.addColorStop(1, 'rgba(20, 20, 21, 0.65)');
    c.fillStyle = scrim;
    c.fillRect(0, captionTop - titleSize, w, h - captionTop + titleSize);
    c.textBaseline = 'alphabetic';
    c.shadowColor = 'rgba(0, 0, 0, 0.7)';
    c.shadowBlur = 10;
    const line = (text: string, font: string, colour: string) => {
      c.font = font;
      let fitted = text;
      while (fitted.length > 1 && c.measureText(fitted).width > maxWidth) {
        fitted = fitted.slice(0, -2) + '…';
      }
      c.fillStyle = colour;
      c.fillText(fitted, left, y);
    };
    if (track.album) {
      line(track.album, `400 ${smallSize}px ${CAPTION_FONT}`, `rgba(${CREAM}, 0.55)`);
      y -= titleSize * 1.15;
    }
    line(track.title, `500 ${titleSize}px ${CAPTION_FONT}`, `rgba(${CREAM}, 0.95)`);
    if (track.artist) {
      y -= titleSize * 1.05;
      c.letterSpacing = '0.08em'; // ignored where unsupported
      line(track.artist.toUpperCase(), `500 ${smallSize}px ${CAPTION_FONT}`, `rgba(${CREAM}, 0.7)`);
      c.letterSpacing = '0px';
    }
    this.caption = canvas;
    this.captionFor = key;
    return canvas;
  }

  /** Vignette and film grain for a printed-poster feel (cached overlay). */
  private drawFinish(): void {
    if (this.overlay) {
      this.ctx.drawImage(this.overlay, 0, 0, this.width, this.height);
    }
  }

  private renderOverlay(): HTMLCanvasElement | null {
    const w = this.width;
    const h = this.height;
    if (!w || !h) {
      return null;
    }
    const overlay = document.createElement('canvas');
    overlay.width = this.canvas.width;
    overlay.height = this.canvas.height;
    const ctx = overlay.getContext('2d');
    if (!ctx) {
      return null;
    }
    ctx.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
    const vignette = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
    vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vignette.addColorStop(1, 'rgba(0, 0, 0, 0.45)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);
    if (this.grain) {
      ctx.globalAlpha = 0.035;
      ctx.fillStyle = this.grain;
      ctx.fillRect(0, 0, w, h);
    }
    return overlay;
  }

  private createGrain(): CanvasPattern | null {
    const size = 128;
    const tile = document.createElement('canvas');
    tile.width = tile.height = size;
    const tileCtx = tile.getContext('2d');
    if (!tileCtx) {
      return null;
    }
    const image = tileCtx.createImageData(size, size);
    for (let i = 0; i < image.data.length; i += 4) {
      const v = Math.random() * 255;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = v;
      image.data[i + 3] = 255;
    }
    tileCtx.putImageData(image, 0, 0);
    return this.ctx.createPattern(tile, 'repeat');
  }
}

/** '#rrggbb' → [r, g, b]. */
function hexRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** '#rrggbb' + alpha → rgba(). */
function hexAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}
