import { RailsInput } from './rails-scene';
import { fitText, SynthTrack } from './synth-scene';

/**
 * "Vinyl": an LP spinning on a turntable, seen from above, on the app's charcoal.
 *
 * - The record turns at 33⅓ rpm while music plays; in silence it spins down and stops (and back up again).
 * - The label (the circle in the middle) carries the artist, large, with the title and album below the spindle,
 *   printed on it like a real label: it all turns with the record.
 * - On the plain charcoal background, with just the platter's rim under the record (no frame, no coloured background).
 * - Colours: with album art, the label takes the art's most prominent colour. Without art (or art that can't be read,
 *   e.g. a cover server without CORS) a theme colour from variables.scss is picked at random for each song.
 * - A steady light reflects on the grooves (it doesn't follow the music).
 * - The music only drives the turntable: it spins while there is sound and the tonearm trembles slightly.
 *
 * Reduced motion: the record turns slowly.
 */

export type VinylInput = RailsInput;

export type Rgb = [number, number, number];

/** Colours of the record: label background and the ink printed on it. */
export interface VinylColours {
  label: Rgb;
  ink: Rgb;
  /** Where they came from. */
  source: 'art' | 'theme';
}

const RPM = 100 / 3;
const BACKGROUND = '#1d1d1e';
const CHARCOAL: Rgb = [29, 29, 30];
const CREAM: Rgb = [245, 243, 232];
/** The app's font. */
const FONT = '"IBM Plex Mono", monospace';
/** Theme colours in variables.scss (--ion-color-…), with their values there as a fallback. */
export const THEME_COLOURS: { name: string; fallback: string }[] = [
  { name: 'mustard', fallback: '#e8a33d' },
  { name: 'orange', fallback: '#d9622b' },
  { name: 'rust', fallback: '#b5452f' },
  { name: 'olive', fallback: '#7a8a3c' },
  { name: 'teal', fallback: '#2f7f78' },
  { name: 'light', fallback: '#f5f3e8' },
];
/** Label radius as a share of the record's (a real LP: ~0.33; a little more here, so the artist reads well). */
const LABEL_SHARE = 0.38;
/** Level below which the turntable counts as stopped. */
const SILENT_LEVEL = 0.03;
/** Strength of the light on the grooves (constant). */
const SHEEN = 0.1;
const RIM_TEXT = 'BEATNIK · 33 1/3 RPM · STEREO · '; // no ⅓ glyph: missing in most monospace fonts
/** Album art is scaled down to this many pixels square before its colours are counted. */
const ART_SAMPLE = 32;

export class VinylScene {
  /** Rotation of the record in radians. */
  private angle = 0;
  /** Turntable speed, 0 (stopped) … 1 (33⅓ rpm). */
  private speed = 0;
  private track: SynthTrack | null = null;
  private trackKey: string | null = null;
  private themeIndex = -1;
  private palette: VinylColours = themeColours(2);
  /** Resolves once the colours of the current song's art are known (or it turned out unusable). */
  private artLoading: Promise<void> = Promise.resolve();
  /** The record (grooves, label with the song, rim text), rendered once per size, song and colours; turned per frame. */
  private disc: HTMLCanvasElement | null = null;
  private discFor = '';

  /** Rotation in radians (for tests). */
  get rotation(): number {
    return this.angle;
  }

  /** 0 (stopped) … 1 (full speed) (for tests). */
  get spin(): number {
    return this.speed;
  }

  /** The record's current colours. */
  get colours(): VinylColours {
    return this.palette;
  }

  /** Resolves once the current song's art has been read (for tests). */
  get artReady(): Promise<void> {
    return this.artLoading;
  }

  /** The song to show (null: none, the label then just says Beatnik). A new song gets new colours. */
  setTrack(track: SynthTrack | null): void {
    this.track = track?.title ? track : null;
    const key = this.track ? `${this.track.artist}|${this.track.title}|${this.track.album}|${this.track.art ?? ''}` : '';
    if (key === this.trackKey) {
      return;
    }
    this.trackKey = key;
    this.palette = this.randomThemeColours();
    const art = this.track?.art;
    this.artLoading = art ? this.loadArtColours(art, key) : Promise.resolve();
  }

  update(dt: number, input: VinylInput): void {
    const playing = input.level > SILENT_LEVEL;
    // Spins up in about a second, coasts down a little slower (like a real turntable)
    const rate = playing ? 2.5 : 1.2;
    this.speed += ((playing ? 1 : 0) - this.speed) * (1 - Math.exp(-dt * rate));
    if (this.speed < 0.001 && !playing) {
      this.speed = 0;
    }
    const revolutionsPerSecond = (RPM / 60) * (input.calm ? 0.25 : 1);
    this.angle = (this.angle + dt * this.speed * revolutionsPerSecond * Math.PI * 2) % (Math.PI * 2);
  }

  /** `_now` is unused (same signature as the other scenes). */
  draw(ctx: CanvasRenderingContext2D, width: number, height: number, _now: number, input: VinylInput): void {
    const { cx, cy, radius } = layout(width, height);
    const colours = this.palette;

    this.drawPlatter(ctx, width, height, cx, cy, radius);

    // Shadow under the record
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
    ctx.shadowBlur = radius * 0.08;
    ctx.shadowOffsetY = radius * 0.02;
    ctx.fillStyle = '#0c0c0c';
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // The record with its label, turning
    const disc = this.renderDisc(radius, ctx.canvas.width / Math.max(1, width), colours);
    if (disc) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(this.angle);
      ctx.drawImage(disc, -radius, -radius, radius * 2, radius * 2);
      ctx.restore();
    }

    // A lamp's reflection on the grooves: fixed in place and steady (not with the music) while the record turns underneath
    this.drawSheen(ctx, cx, cy, radius);
    this.drawTonearm(ctx, width, cx, cy, radius, input.level);
  }

  // --- colours ---

  /** A theme colour at random, a different one than for the previous song. */
  private randomThemeColours(): VinylColours {
    let index = Math.floor(Math.random() * THEME_COLOURS.length);
    if (index === this.themeIndex) {
      index = (index + 1) % THEME_COLOURS.length;
    }
    this.themeIndex = index;
    return themeColours(index);
  }

  private loadArtColours(src: string, key: string): Promise<void> {
    if (typeof Image === 'undefined' || typeof document === 'undefined') {
      return Promise.resolve();
    }
    return new Promise<void>(resolve => {
      const image = new Image();
      if (/^https?:/i.test(src)) {
        image.crossOrigin = 'anonymous'; // needed to read its pixels; servers without CORS fall back to a theme colour
      }
      image.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = ART_SAMPLE;
          const c = canvas.getContext('2d', { willReadFrequently: true });
          if (c && this.trackKey === key) {
            c.drawImage(image, 0, 0, ART_SAMPLE, ART_SAMPLE);
            const found = coloursFromPixels(c.getImageData(0, 0, ART_SAMPLE, ART_SAMPLE).data);
            if (found.length) {
              this.palette = { label: found[0], ink: inkFor(found[0]), source: 'art' };
            }
          }
        } catch {
          /* tainted canvas (no CORS): keep the theme colour */
        }
        resolve();
      };
      image.onerror = () => resolve();
      image.src = src;
    });
  }

  // --- drawing ---

  /** Plain charcoal with the platter's rim under the record. */
  private drawPlatter(ctx: CanvasRenderingContext2D, width: number, height: number, cx: number, cy: number, radius: number): void {
    ctx.fillStyle = BACKGROUND;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#4a4a4c';
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 1.03, 0, Math.PI * 2);
    ctx.fill();
  }

  /** Two soft light wedges on opposite sides, on the grooves only (not the label). */
  private drawSheen(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number): void {
    if (typeof ctx.createConicGradient !== 'function') {
      return; // older browsers: no sheen
    }
    const sheen = ctx.createConicGradient(-Math.PI / 4, cx, cy);
    const light = rgba(CREAM, SHEEN);
    const none = rgba(CREAM, 0);
    sheen.addColorStop(0, light);
    sheen.addColorStop(0.07, none);
    sheen.addColorStop(0.43, none);
    sheen.addColorStop(0.5, light);
    sheen.addColorStop(0.57, none);
    sheen.addColorStop(0.93, none);
    sheen.addColorStop(1, light);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.985, 0, Math.PI * 2);
    ctx.arc(cx, cy, radius * LABEL_SHARE, 0, Math.PI * 2, true);
    ctx.fillStyle = sheen;
    ctx.fill();
    ctx.restore();
  }

  /** The tonearm, from a pivot top right to the needle on the outer grooves; it trembles a little with the music. */
  private drawTonearm(ctx: CanvasRenderingContext2D, width: number, cx: number, cy: number, radius: number, level: number): void {
    const pivot = { x: Math.min(width - radius * 0.12, cx + radius * 1.1), y: cy - radius * 0.9 };
    const needleAngle = -0.25 + level * 0.004;
    const needle = { x: cx + radius * 0.8 * Math.cos(needleAngle), y: cy + radius * 0.8 * Math.sin(needleAngle) };
    const direction = Math.atan2(needle.y - pivot.y, needle.x - pivot.x);

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
    ctx.shadowBlur = radius * 0.03;
    ctx.shadowOffsetY = radius * 0.015;
    // Base
    ctx.fillStyle = '#3a3a3c';
    ctx.beginPath();
    ctx.arc(pivot.x, pivot.y, radius * 0.09, 0, Math.PI * 2);
    ctx.fill();
    // Arm
    ctx.strokeStyle = rgba(CREAM, 0.85);
    ctx.lineCap = 'butt';
    ctx.lineWidth = Math.max(2, radius * 0.022);
    ctx.beginPath();
    ctx.moveTo(pivot.x, pivot.y);
    ctx.lineTo(needle.x, needle.y);
    ctx.stroke();
    // Headshell (sharp corners, like the app's controls)
    ctx.translate(needle.x, needle.y);
    ctx.rotate(direction);
    ctx.fillStyle = rgba(CREAM, 1);
    ctx.fillRect(-radius * 0.02, -radius * 0.035, radius * 0.1, radius * 0.07);
    ctx.restore();
    // Pivot cap
    ctx.fillStyle = rgba(CREAM, 0.9);
    ctx.beginPath();
    ctx.arc(pivot.x, pivot.y, radius * 0.035, 0, Math.PI * 2);
    ctx.fill();
  }

  /** Grooves, the label with the song and a curved rim text, and the spindle hole. */
  private renderDisc(radius: number, ratio: number, colours: VinylColours): HTMLCanvasElement | null {
    const track = this.track;
    const fontReady = typeof document !== 'undefined' && document.fonts?.check?.(`600 16px ${FONT}`) ? 1 : 0;
    const key = `${Math.round(radius)}|${ratio}|${fontReady}|${colours.label}|${colours.ink}|${track?.artist}|${track?.title}|${track?.album}`;
    if (this.disc && this.discFor === key) {
      return this.disc;
    }
    const size = Math.max(1, Math.round(radius * 2 * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const c = canvas.getContext('2d');
    if (!c) {
      return null;
    }
    c.scale(ratio, ratio);
    c.translate(radius, radius);

    // Vinyl
    const base = c.createRadialGradient(0, 0, radius * LABEL_SHARE, 0, 0, radius);
    base.addColorStop(0, '#161616');
    base.addColorStop(1, '#0e0e0e');
    c.fillStyle = base;
    c.beginPath();
    c.arc(0, 0, radius, 0, Math.PI * 2);
    c.fill();

    // Grooves: fine rings, with a few wider gaps between the tracks
    const inner = radius * (LABEL_SHARE + 0.06);
    const outer = radius * 0.96;
    const gaps = [0.22, 0.41, 0.58, 0.77].map(f => inner + (outer - inner) * f);
    c.lineWidth = Math.max(0.4, radius / 500);
    for (let r = inner; r <= outer; r += Math.max(1.2, radius / 220)) {
      const inGap = gaps.some(g => Math.abs(r - g) < radius * 0.006);
      c.strokeStyle = inGap ? 'rgba(0, 0, 0, 0.9)' : rgba(CREAM, 0.025 + 0.03 * pseudoRandom(r));
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.stroke();
    }
    // Lead-in and run-out: smooth, slightly shinier bands
    for (const [from, to] of [[outer, radius * 0.995], [radius * LABEL_SHARE, inner]]) {
      c.strokeStyle = rgba(CREAM, 0.05);
      c.lineWidth = to - from;
      c.beginPath();
      c.arc(0, 0, (from + to) / 2, 0, Math.PI * 2);
      c.stroke();
    }

    // Label
    const labelRadius = radius * LABEL_SHARE;
    const ink = rgba(colours.ink, 1);
    c.fillStyle = rgba(colours.label, 1);
    c.beginPath();
    c.arc(0, 0, labelRadius, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = ink;
    c.globalAlpha = 0.35;
    c.lineWidth = Math.max(0.8, labelRadius * 0.008);
    c.beginPath();
    c.arc(0, 0, labelRadius * 0.82, 0, Math.PI * 2);
    c.stroke();
    c.globalAlpha = 1;

    // Rim text along the label's edge, all the way round
    c.fillStyle = ink;
    c.globalAlpha = 0.55;
    const rimSize = Math.max(6, labelRadius * 0.065);
    c.font = `500 ${rimSize}px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const rimRadius = labelRadius * 0.91;
    const letters = [...RIM_TEXT];
    // As many times round as fits, spread evenly (no gap where the text meets its start)
    const repeats = Math.max(1, Math.floor((Math.PI * 2) / (letters.length * (rimSize * 0.75) / rimRadius)));
    const step = (Math.PI * 2) / (letters.length * repeats);
    for (let i = 0; i < letters.length * repeats; i++) {
      c.save();
      c.rotate(i * step);
      c.translate(0, -rimRadius);
      c.fillText(letters[i % letters.length], 0, 0);
      c.restore();
    }
    c.globalAlpha = 1;

    this.drawSong(c, labelRadius, ink);

    // Spindle hole
    c.fillStyle = BACKGROUND;
    c.beginPath();
    c.arc(0, 0, Math.max(2, labelRadius * 0.055), 0, Math.PI * 2);
    c.fill();

    this.disc = canvas;
    this.discFor = key;
    return canvas;
  }

  /** Artist (large, above the spindle, up to two lines), title and album (below), centred on the label. */
  private drawSong(c: CanvasRenderingContext2D, labelRadius: number, ink: string): void {
    const track = this.track;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = ink;
    /** Width of the label at height y, minus a margin to the rim text. */
    const chord = (y: number) => 2 * Math.sqrt(Math.max(0, (labelRadius * 0.78) ** 2 - y * y));

    // Artist: the main thing on the label
    const artist = (track?.artist || (track ? '' : 'Beatnik')).toUpperCase();
    if (artist) {
      const font = (s: number) => `600 ${s}px ${FONT}`;
      const start = labelRadius * 0.2;
      const min = Math.max(9, labelRadius * 0.08);
      const centre = -labelRadius * 0.32;
      const single = fitText(c, artist, font, chord(centre) * 0.95, start, min);
      const words = artist.split(/\s+/);
      const cramped = single.size < start * 0.7 || single.text !== artist;
      if (cramped && words.length > 1) {
        // Long name: two lines, split where the halves are most even
        const [first, second] = splitEvenly(words);
        const width = Math.min(chord(centre - start * 0.6), chord(centre + start * 0.6)) * 0.95;
        const s = Math.min(fitText(c, first, font, width, start, min).size, fitText(c, second, font, width, start, min).size);
        const a = fitText(c, first, font, width, s, min);
        const b = fitText(c, second, font, width, s, min);
        c.font = font(s);
        c.fillText(a.text, 0, centre - s * 0.55);
        c.fillText(b.text, 0, centre + s * 0.55);
      } else {
        c.font = font(single.size);
        c.fillText(single.text, 0, centre);
      }
    }

    // Title and album below the spindle
    if (track?.title) {
      const y = labelRadius * 0.3;
      const title = fitText(c, track.title, s => `500 ${s}px ${FONT}`, chord(y) * 0.9, labelRadius * 0.1, Math.max(8, labelRadius * 0.06));
      c.font = `500 ${title.size}px ${FONT}`;
      c.globalAlpha = 0.85;
      c.fillText(title.text, 0, y);
    }
    if (track?.album) {
      const y = labelRadius * 0.5;
      const album = fitText(c, track.album, s => `400 ${s}px ${FONT}`, chord(y) * 0.85, labelRadius * 0.075, Math.max(7, labelRadius * 0.05));
      c.font = `400 ${album.size}px ${FONT}`;
      c.globalAlpha = 0.6;
      c.fillText(album.text, 0, y);
    }
    c.globalAlpha = 1;
  }
}

/** Where the record sits: centred, a little above the middle (room for the scene picker below). */
export function layout(width: number, height: number): { cx: number; cy: number; radius: number } {
  const reserved = 96;
  const radius = Math.max(10, Math.min(width * 0.4, (height - reserved) * 0.44));
  return { cx: width / 2, cy: Math.max(radius + 8, (height - reserved * 0.6) / 2), radius };
}

/** Colours for theme colour `index` (see THEME_COLOURS), read from the CSS variables. */
export function themeColours(index: number): VinylColours {
  const { name, fallback } = THEME_COLOURS[index];
  let value = '';
  if (typeof document !== 'undefined' && typeof getComputedStyle === 'function') {
    value = getComputedStyle(document.documentElement).getPropertyValue(`--ion-color-${name}`).trim();
  }
  const label = parseColour(value) ?? parseColour(fallback)!;
  return { label, ink: inkFor(label), source: 'theme' };
}

/**
 * The most prominent colours of an image (RGBA pixels), most prominent first, up to three, clearly different from each other.
 * Colourful pixels count more than greys, near black and near white count less.
 */
export function coloursFromPixels(data: ArrayLike<number>): Rgb[] {
  const buckets = new Map<number, { count: number; r: number; g: number; b: number }>();
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 200) {
      continue;
    }
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const bucket = buckets.get(key) ?? { count: 0, r: 0, g: 0, b: 0 };
    bucket.count++;
    bucket.r += r;
    bucket.g += g;
    bucket.b += b;
    buckets.set(key, bucket);
  }
  const ranked = [...buckets.values()].map(bucket => {
    const colour: Rgb = [bucket.r / bucket.count, bucket.g / bucket.count, bucket.b / bucket.count].map(Math.round) as Rgb;
    const saturation = (Math.max(...colour) - Math.min(...colour)) / 255;
    const lum = luminance(colour);
    const extreme = lum < 0.04 || lum > 0.9 ? 0.3 : 1;
    return { colour, score: bucket.count * (0.25 + saturation) * extreme };
  }).sort((a, b) => b.score - a.score);
  const chosen: Rgb[] = [];
  for (const { colour } of ranked) {
    if (chosen.every(other => distance(colour, other) > 60)) {
      chosen.push(colour);
    }
    if (chosen.length === 3) {
      break;
    }
  }
  return chosen;
}

/** Charcoal on light colours, cream on dark ones. */
export function inkFor(colour: Rgb): Rgb {
  return luminance(colour) > 0.4 ? CHARCOAL : CREAM;
}

/** '#rgb', '#rrggbb' or 'rgb(r, g, b)' → [r, g, b]; null if not a colour. */
export function parseColour(value: string): Rgb | null {
  const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const digits = hex[1].length === 3 ? [...hex[1]].map(d => d + d).join('') : hex[1];
    const n = parseInt(digits, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const rgb = value.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i);
  return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : null;
}

/** Relative luminance 0…1. */
function luminance([r, g, b]: Rgb): number {
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function distance(a: Rgb, b: Rgb): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function rgba([r, g, b]: Rgb, alpha: number): string {
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

/** Splits words into two lines of about the same length. */
function splitEvenly(words: string[]): [string, string] {
  let best: [string, string] = [words[0], words.slice(1).join(' ')];
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' ');
    const b = words.slice(i).join(' ');
    const diff = Math.abs(a.length - b.length);
    if (diff < bestDiff) {
      best = [a, b];
      bestDiff = diff;
    }
  }
  return best;
}

/** Stable 0…1 noise per groove (no Math.random: the record looks the same every time). */
function pseudoRandom(seed: number): number {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}
