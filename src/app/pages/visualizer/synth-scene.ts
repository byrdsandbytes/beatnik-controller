import { RailsInput } from './rails-scene';

/**
 * "Synth": an 80s synthwave poster. A starry night sky fading from navy to magenta, glowing pink and blue
 * triangles, a bright neon horizon and a magenta grid floor rushing towards you.
 *
 * - Loudness sets the speed of the grid and the glow of the horizon and the triangles.
 * - Drum hits make the horizon flash briefly (a soft flash that fades, never a strobe).
 * - Left/right energy each drive one of the two triangles.
 * - The current song, poster style: the artist in pink script, the title in big chrome capitals,
 *   the album in glowing blue (see `setTrack`). The brightness of the text breathes with the music.
 *
 * Deliberately not the Beatnik palette: this scene is the neon exception. Reduced motion: slower, no flash.
 */

export type SynthInput = RailsInput;

/** The song shown on the poster (empty strings are left out; no title, no text). */
export interface SynthTrack {
  artist: string;
  title: string;
  album: string;
  /** Cover image (data or http URL), if the stream has one. Used by Vinyl for its colours. */
  art?: string;
}

const PINK = '255, 79, 216';
const BLUE = '110, 140, 255';
const MAGENTA = '255, 60, 199';
const WHITE = '255, 240, 255';
const rgba = (rgb: string, alpha: number) => `rgba(${rgb}, ${Math.max(0, Math.min(1, alpha))})`;

/** Horizon height as a share of the screen height. */
const HORIZON = 0.64;
/** Horizontal grid lines between the horizon and the bottom of the screen. */
const GRID_ROWS = 14;
/** Flash of a drum hit on the horizon. */
const FLASH_MS = 600;

interface Star {
  x: number;
  y: number;
  size: number;
  twinkle: number;
}

export class SynthScene {
  /** Grid scroll position (0…1, one row per unit). */
  private scroll = 0;
  private flashAt = -Infinity;
  private stars: Star[] = [];
  /** Sky gradient and stars, rendered once per size (full-screen gradients are expensive per frame). */
  private sky: HTMLCanvasElement | null = null;
  private skyFor = '';
  private track: SynthTrack | null = null;
  /** The poster text, rendered once per song and size (glows and gradients are too expensive per frame). */
  private text: HTMLCanvasElement | null = null;
  private textFor = '';

  /** The song to show (null: none). */
  setTrack(track: SynthTrack | null): void {
    this.track = track?.title ? track : null;
  }

  /** Drum hit: the horizon flashes. */
  onDrum(now: number, calm: boolean): void {
    if (!calm) {
      this.flashAt = now;
    }
  }

  update(dt: number, input: SynthInput): void {
    const speed = (0.25 + input.level * 1.6) * (input.calm ? 0.4 : 1);
    this.scroll = (this.scroll + dt * speed) % 1;
  }

  draw(ctx: CanvasRenderingContext2D, width: number, height: number, now: number, input: SynthInput): void {
    const horizon = height * HORIZON;
    const cx = width / 2;
    const flash = Math.max(0, 1 - (now - this.flashAt) / FLASH_MS);

    // Sky with stars (cached), a few of them twinkling
    const sky = this.renderSky(ctx, width, height, horizon);
    if (sky) {
      ctx.drawImage(sky, 0, 0, width, horizon);
    }
    for (const star of this.stars) {
      if (star.twinkle > 0.8) {
        const alpha = 0.4 + 0.6 * Math.abs(Math.sin(input.time * 3 + star.twinkle * 40));
        ctx.fillStyle = rgba(WHITE, alpha);
        ctx.fillRect(star.x * width, star.y * horizon, star.size * 1.6, star.size * 1.6);
      }
    }

    // Two neon triangles (pointing down, standing on the horizon), breathing with left / right
    const size = triangleSize(width, height);
    this.triangle(ctx, cx - size * 0.08, horizon - size * 0.08, size, PINK, input.left);
    this.triangle(ctx, cx + size * 0.08, horizon - size * 0.02, size * 0.92, BLUE, input.right);

    // Floor
    const floor = ctx.createLinearGradient(0, horizon, 0, height);
    floor.addColorStop(0, '#2a0b45');
    floor.addColorStop(1, '#120320');
    ctx.fillStyle = floor;
    ctx.fillRect(0, horizon, width, height - horizon);

    // Grid: lines fanning out from the vanishing point, rows rushing towards you
    const depth = height - horizon;
    ctx.lineWidth = 1.5;
    const columns = 12;
    for (let i = -columns; i <= columns; i++) {
      const xBottom = cx + (i / columns) * width * 1.6;
      const grad = ctx.createLinearGradient(0, horizon, 0, height);
      grad.addColorStop(0, rgba(MAGENTA, 0.05));
      grad.addColorStop(1, rgba(MAGENTA, 0.75));
      ctx.strokeStyle = grad;
      ctx.beginPath();
      ctx.moveTo(cx + (i / columns) * width * 0.04, horizon);
      ctx.lineTo(xBottom, height);
      ctx.stroke();
    }
    for (let k = 0; k < GRID_ROWS; k++) {
      const t = (k + this.scroll) / GRID_ROWS; // 0 at the horizon … 1 at the bottom
      const y = horizon + depth * Math.pow(t, 2.6); // perspective: rows bunch up towards the horizon
      ctx.strokeStyle = rgba(MAGENTA, 0.08 + 0.7 * t);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Neon horizon: a wide glow and a bright core
    const glowHeight = height * (0.05 + input.level * 0.05 + flash * 0.05);
    const glow = ctx.createLinearGradient(0, horizon - glowHeight, 0, horizon + glowHeight);
    const glowAlpha = 0.35 + input.level * 0.35 + flash * 0.3;
    glow.addColorStop(0, rgba(PINK, 0));
    glow.addColorStop(0.5, rgba(PINK, glowAlpha));
    glow.addColorStop(1, rgba(PINK, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, horizon - glowHeight, width, glowHeight * 2);
    ctx.fillStyle = rgba(WHITE, 0.85 + flash * 0.15);
    ctx.fillRect(0, horizon - 1.5, width, 3);

    // The song, on top of everything; its brightness breathes with the music
    const text = this.renderText(ctx, width, height, horizon);
    if (text) {
      const alpha = ctx.globalAlpha;
      ctx.globalAlpha = alpha * (0.8 + input.level * 0.2);
      ctx.drawImage(text, 0, 0, width, height);
      ctx.globalAlpha = alpha;
    }
  }

  /** Artist (pink script), title (chrome capitals with a cyan neon edge) and album (blue glow), centred in the sky. */
  private renderText(ctx: CanvasRenderingContext2D, width: number, height: number, horizon: number): HTMLCanvasElement | null {
    const track = this.track;
    if (!track) {
      return null;
    }
    const key = `${Math.round(width)}x${Math.round(height)}|${track.artist}|${track.title}|${track.album}`;
    if (this.text && this.textFor === key) {
      return this.text;
    }
    const ratio = ctx.canvas.width / Math.max(1, width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    const c = canvas.getContext('2d');
    if (!c) {
      return null;
    }
    c.scale(ratio, ratio);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const cx = width / 2;
    const maxWidth = width * 0.88;
    // On the upper part of the triangles (like the poster), wherever they are on this screen shape
    const triangleTop = horizon - triangleSize(width, height) * 1.53;
    const centre = triangleTop + (horizon - triangleTop) * 0.38;

    // Title: chrome
    const titleFont = (size: number) => `900 ${size}px "Arial Black", "Helvetica Neue", Arial, sans-serif`;
    const title = fitText(c, track.title.toUpperCase(), titleFont, maxWidth, Math.min(width * 0.15, height * 0.12), 18);
    c.font = titleFont(title.size);
    c.lineJoin = 'round';
    c.save();
    c.shadowColor = rgba('120, 235, 255', 0.95);
    c.shadowBlur = title.size * 0.25;
    c.lineWidth = Math.max(2, title.size * 0.07);
    c.strokeStyle = rgba('150, 240, 255', 0.95);
    c.strokeText(title.text, cx, centre);
    c.restore();
    c.lineWidth = Math.max(1, title.size * 0.03);
    c.strokeStyle = '#1a0f2e';
    c.strokeText(title.text, cx, centre);
    const chrome = c.createLinearGradient(0, centre - title.size * 0.45, 0, centre + title.size * 0.45);
    chrome.addColorStop(0, '#ffffff');
    chrome.addColorStop(0.4, '#c8c8d8');
    chrome.addColorStop(0.5, '#3b3b4d');
    chrome.addColorStop(0.56, '#20202c');
    chrome.addColorStop(0.8, '#9a9ab4');
    chrome.addColorStop(1, '#f4f4ff');
    c.fillStyle = chrome;
    c.fillText(title.text, cx, centre);

    // Artist: pink script above, slightly overlapping like the poster
    if (track.artist) {
      const artistFont = (size: number) => `italic 700 ${size}px "Brush Script MT", "Snell Roundhand", "Segoe Script", cursive`;
      const artist = fitText(c, track.artist, artistFont, maxWidth * 0.9, title.size * 0.85, 14);
      c.font = artistFont(artist.size);
      c.save();
      c.shadowColor = rgba(PINK, 0.9);
      c.shadowBlur = artist.size * 0.3;
      c.lineWidth = Math.max(1, artist.size * 0.04);
      c.strokeStyle = rgba(WHITE, 0.9);
      c.strokeText(artist.text, cx, centre - title.size * 0.95);
      c.restore();
      c.fillStyle = '#ff5fd2';
      c.fillText(artist.text, cx, centre - title.size * 0.95);
    }

    // Album: blue glowing italic capitals below
    if (track.album) {
      const albumFont = (size: number) => `italic 700 ${size}px "Avenir Next Condensed", "Arial Narrow", "Helvetica Neue", sans-serif`;
      const album = fitText(c, track.album.toUpperCase(), albumFont, maxWidth * 0.8, title.size * 0.3, 11);
      c.font = albumFont(album.size);
      c.save();
      c.shadowColor = rgba('90, 200, 255', 1);
      c.shadowBlur = album.size * 0.6;
      c.fillStyle = '#d6f6ff';
      c.fillText(album.text, cx, centre + title.size * 0.9);
      c.restore();
    }

    this.text = canvas;
    this.textFor = key;
    return canvas;
  }

  /** A glowing triangle outline, pointing down, its tip just above the horizon. */
  private triangle(ctx: CanvasRenderingContext2D, cx: number, tipY: number, size: number, rgb: string, energy: number): void {
    const half = size * (0.95 + energy * 0.1);
    const top = tipY - size * 1.45;
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.shadowColor = rgba(rgb, 0.9);
    ctx.shadowBlur = 10 + energy * 22;
    ctx.lineWidth = 2 + energy * 2.5;
    ctx.strokeStyle = rgba(rgb, 0.55 + energy * 0.45);
    ctx.beginPath();
    ctx.moveTo(cx - half, top);
    ctx.lineTo(cx + half, top);
    ctx.lineTo(cx, tipY);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  private renderSky(ctx: CanvasRenderingContext2D, width: number, height: number, horizon: number): HTMLCanvasElement | null {
    const key = `${Math.round(width)}x${Math.round(height)}`;
    if (this.sky && this.skyFor === key) {
      return this.sky;
    }
    const ratio = ctx.canvas.width / Math.max(1, width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(horizon * ratio));
    const sky = canvas.getContext('2d');
    if (!sky) {
      return null;
    }
    sky.scale(ratio, ratio);
    const gradient = sky.createLinearGradient(0, 0, 0, horizon);
    gradient.addColorStop(0, '#070a24');
    gradient.addColorStop(0.55, '#2b1150');
    gradient.addColorStop(1, '#8a1f78');
    sky.fillStyle = gradient;
    sky.fillRect(0, 0, width, horizon);
    // A cold blue haze on one side, like the poster
    const haze = sky.createRadialGradient(width * 0.85, horizon * 0.45, 0, width * 0.85, horizon * 0.45, Math.max(width, horizon) * 0.6);
    haze.addColorStop(0, 'rgba(60, 90, 220, 0.35)');
    haze.addColorStop(1, 'rgba(60, 90, 220, 0)');
    sky.fillStyle = haze;
    sky.fillRect(0, 0, width, horizon);

    // Stars: fixed positions per size, fewer towards the glowing horizon
    this.stars = Array.from({ length: Math.round((width * horizon) / 2600) }, () => {
      const y = Math.pow(Math.random(), 1.4);
      return { x: Math.random(), y, size: Math.random() < 0.9 ? 1 : 2, twinkle: Math.random() };
    });
    for (const star of this.stars) {
      sky.fillStyle = rgba(WHITE, 0.35 + Math.random() * 0.5);
      sky.fillRect(star.x * width, star.y * horizon, star.size, star.size);
    }
    this.sky = canvas;
    this.skyFor = key;
    return canvas;
  }
}

/** Size of the neon triangles (the text is placed on them). */
function triangleSize(width: number, height: number): number {
  return Math.min(width, height) * 0.36;
}

/** Largest font size (down to `min`) at which `text` fits `maxWidth`; below that it's shortened with "…". */
export function fitText(
  ctx: CanvasRenderingContext2D, text: string, font: (size: number) => string, maxWidth: number, start: number, min: number,
): { text: string; size: number } {
  let size = Math.max(min, Math.round(start));
  ctx.font = font(size);
  while (size > min && ctx.measureText(text).width > maxWidth) {
    size -= 1;
    ctx.font = font(size);
  }
  let fitted = text;
  while (fitted.length > 1 && ctx.measureText(fitted).width > maxWidth) {
    fitted = fitted.slice(0, -2) + '…';
  }
  return { text: fitted, size };
}
