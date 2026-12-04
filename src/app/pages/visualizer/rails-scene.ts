/**
 * "Rails": riding at the front of a train at night, looking down the track towards a striped poster sun.
 * Minimal Beatnik style: cream line art on charcoal, nothing else.
 *
 * - Loudness sets the speed: sleepers rush towards you faster when the music gets louder.
 * - Every drum hit sends a telegraph pole into the distance that then passes by (wires sag from pole
 *   to pole), plus a tiny "clack" bump of the cab, like a rail joint.
 * - The left/right balance (and a slow drift) gently bends the track; the ridge and sun follow.
 *
 * Calm by design: speed, curve and bump are smoothed; no flashes. Reduced motion: slower, no bump.
 */

export interface RailsInput {
  /** Overall smoothed loudness 0…1. */
  level: number;
  left: number;
  right: number;
  /** Slow, music-driven time (seconds-ish) shared with the other scenes. */
  time: number;
  calm: boolean;
}

/** Beatnik main colours only: cream line art on charcoal. Depth is shown by fading, not by colour. */
const CHARCOAL = '#1d1d1e';
const CREAM = '245, 243, 232';
const cream = (alpha: number) => `rgba(${CREAM}, ${Math.max(0, Math.min(1, alpha))})`;

const Z_NEAR = 0.9;
const Z_FAR = 70;
const CAMERA_HEIGHT = 1.6;
const GAUGE = 0.72;          // rail distance from centre (world units)
const SLEEPER_SPACING = 1.2;
const POLE_X = 3.1;
const POLE_HEIGHT = 4.4;
/** The slowly changing backdrop (sky, stars, sun, ground) is re-rendered at this interval only. */
const BACKDROP_REFRESH_MS = 100;
/** Even without drum hits a pole passes every few seconds, so the landscape never feels empty. */
export const POLE_FALLBACK_MS = 3200;

interface Pole {
  z: number;
}

interface Star {
  x: number;
  y: number;
  size: number;
  phase: number;
}

export class RailsScene {
  /** Current speed in world units per second (for tests). */
  speed = 3;
  private trackPosition = 0;
  private curve = 0;
  private poles: Pole[] = [];
  private lastPoleAt = 0;
  private bump = 0;
  private bumpVelocity = 0;
  private hillScroll = 0;
  private stars: Star[] = [];
  private starsFor = '';
  private backdrop: HTMLCanvasElement | null = null;
  private backdropKey = '';
  private backdropAt = -Infinity;

  /** A drum hit: send a pole down the line and give the cab a little clack. */
  onDrum(now: number, calm: boolean): void {
    this.spawnPole(now);
    if (!calm) {
      this.bumpVelocity += 70;
    }
  }

  get poleCount(): number {
    return this.poles.length;
  }

  update(dt: number, now: number, input: RailsInput): void {
    const calmFactor = input.calm ? 0.6 : 1;
    const targetSpeed = (3 + input.level * 13) * calmFactor;
    this.speed += (targetSpeed - this.speed) * (1 - Math.exp(-dt * 0.9));
    this.trackPosition += this.speed * dt;

    const targetCurve = Math.max(-0.6, Math.min(0.6, (input.right - input.left) * 1.6 + 0.35 * Math.sin(input.time * 0.22)));
    this.curve += (targetCurve - this.curve) * (1 - Math.exp(-dt * 0.35));
    this.hillScroll += this.curve * dt * 18 + dt * 2;

    for (const pole of this.poles) {
      pole.z -= this.speed * dt;
    }
    this.poles = this.poles.filter(pole => pole.z > Z_NEAR * 0.6);
    if (now - this.lastPoleAt > POLE_FALLBACK_MS) {
      this.spawnPole(now);
    }

    // Damped spring for the cab bump
    const stiffness = 220;
    const damping = 18;
    this.bumpVelocity += (-stiffness * this.bump - damping * this.bumpVelocity) * dt;
    this.bump += this.bumpVelocity * dt;
  }

  draw(ctx: CanvasRenderingContext2D, w: number, h: number, now: number, input: RailsInput): void {
    const horizon = h * 0.46;
    const focal = ((h - horizon) * 1.15) / CAMERA_HEIGHT * Z_NEAR;
    // Gentle "clickety" from the sleepers plus the drum bump (a few pixels at most)
    const clickety = input.calm ? 0 : Math.sin((this.trackPosition / SLEEPER_SPACING) * Math.PI * 2) * 0.4 * (0.3 + input.level);
    const shake = Math.max(-4, Math.min(4, this.bump + clickety));

    const project = (worldX: number, z: number, worldY = 0) => {
      const offset = this.curve * z * z * 0.012;
      return {
        x: w / 2 + ((worldX + offset) * focal) / z,
        y: horizon + ((CAMERA_HEIGHT - worldY) * focal) / z,
      };
    };
    const vanishX = project(0, Z_FAR).x;

    this.drawBackdrop(ctx, w, h, horizon, vanishX, now, input.level);
    this.drawRidge(ctx, w, horizon, vanishX);

    ctx.save();
    ctx.translate(0, shake);
    this.drawSleepers(ctx, project);
    this.drawRails(ctx, project);
    this.drawPoles(ctx, project, focal);
    ctx.restore();
  }

  // --- world ---

  private spawnPole(now: number): void {
    // Never two poles right next to each other
    const farthest = this.poles.reduce((max, pole) => Math.max(max, pole.z), 0);
    if (farthest > Z_FAR - 6) {
      return;
    }
    this.poles.push({ z: Z_FAR });
    this.lastPoleAt = now;
  }

  // --- drawing ---

  /**
   * Charcoal sky, stars, sun and horizon line change slowly: render them into a cached canvas a few
   * times per second instead of every frame.
   */
  private drawBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number, horizon: number, vanishX: number,
                       now: number, level: number): void {
    const ratio = ctx.getTransform().a || 1;
    const key = `${Math.round(w)}x${Math.round(h)}@${ratio}`;
    if (!this.backdrop || key !== this.backdropKey || now - this.backdropAt >= BACKDROP_REFRESH_MS) {
      if (!this.backdrop || key !== this.backdropKey) {
        this.backdrop = document.createElement('canvas');
        this.backdrop.width = Math.max(1, Math.round(w * ratio));
        this.backdrop.height = Math.max(1, Math.round(h * ratio));
        this.backdropKey = key;
      }
      const b = this.backdrop.getContext('2d');
      if (b) {
        b.setTransform(ratio, 0, 0, ratio, 0, 0);
        b.fillStyle = CHARCOAL;
        b.fillRect(0, 0, w, h);
        this.drawStars(b, w, h, horizon, now);
        this.drawSun(b, w, horizon, vanishX, level);
      }
      this.backdropAt = now;
    }
    ctx.drawImage(this.backdrop, 0, 0, w, h);
  }

  private drawStars(ctx: CanvasRenderingContext2D, w: number, h: number, horizon: number, now: number): void {
    const key = `${Math.round(w)}x${Math.round(h)}`;
    if (this.starsFor !== key) {
      this.starsFor = key;
      this.stars = Array.from({ length: 40 }, () => ({
        x: Math.random() * w,
        y: Math.random() * horizon * 0.6,
        size: Math.random() < 0.85 ? 1 : 1.5,
        phase: Math.random() * Math.PI * 2,
      }));
    }
    for (const star of this.stars) {
      const twinkle = 0.3 + 0.25 * Math.sin(now / 1400 + star.phase);
      ctx.fillStyle = cream(twinkle * (1 - star.y / (horizon * 0.7)));
      ctx.fillRect(star.x, star.y, star.size, star.size);
    }
  }

  /** Cream poster sun sitting on the horizon: solid on top, cut into widening stripes towards the bottom. */
  private drawSun(ctx: CanvasRenderingContext2D, w: number, horizon: number, vanishX: number, level: number): void {
    const r = Math.min(w, horizon * 2) * 0.17 * (1 + level * 0.04);
    const cx = w / 2 + (vanishX - w / 2) * 0.45;
    const cy = horizon - r * 0.3;
    const stripesTop = horizon - r * 0.75;
    const stripes = 5;
    const band = (horizon - stripesTop) / stripes;

    ctx.save();
    ctx.beginPath();
    ctx.rect(cx - r, cy - r, r * 2, stripesTop - (cy - r));
    for (let i = 0; i < stripes; i++) {
      const gap = band * (0.18 + i * 0.14);
      ctx.rect(cx - r, stripesTop + i * band + gap, r * 2, band - gap);
    }
    ctx.clip();
    ctx.fillStyle = cream(0.92);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** One low ridge on the horizon: a thin cream line that drifts with the curve (it hides the sun's foot). */
  private drawRidge(ctx: CanvasRenderingContext2D, w: number, horizon: number, vanishX: number): void {
    const shift = (vanishX - w / 2) / w;
    ctx.beginPath();
    ctx.moveTo(0, horizon);
    for (let x = 0; x <= w + 10; x += 10) {
      const u = x / w + this.hillScroll * 0.0012 + shift * 0.4;
      const y = horizon - horizon * 0.035 * (0.5 + 0.35 * Math.sin(u * Math.PI * 2.2 + 0.4) + 0.15 * Math.sin(u * Math.PI * 6.1 + 1.9));
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, horizon);
    ctx.closePath();
    ctx.fillStyle = CHARCOAL;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = cream(0.35);
    ctx.stroke();
  }

  /** Sleepers rushing towards the viewer, fading into the dark in the distance. */
  private drawSleepers(ctx: CanvasRenderingContext2D, project: Projector): void {
    const offset = this.trackPosition % SLEEPER_SPACING;
    const count = Math.ceil((Z_FAR - Z_NEAR) / SLEEPER_SPACING);
    for (let i = count; i >= 0; i--) {
      const z = Z_NEAR + i * SLEEPER_SPACING - offset;
      if (z < Z_NEAR * 0.7) {
        continue;
      }
      const z2 = z + 0.16;
      const a = project(-1.1, z);
      const b = project(1.1, z);
      const c = project(1.1, z2);
      const d = project(-1.1, z2);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(c.x, c.y);
      ctx.lineTo(d.x, d.y);
      ctx.closePath();
      ctx.fillStyle = cream(0.38 * (1 - fog(z)));
      ctx.fill();
    }
  }

  /** Two cream rails, bright near, fading towards the horizon (one shape each, so no seams). */
  private drawRails(ctx: CanvasRenderingContext2D, project: Projector): void {
    const samples = depthSamples(60);
    const nearY = project(0, samples[0], 0.12).y;
    const farY = project(0, samples[samples.length - 1], 0.12).y;
    const fade = ctx.createLinearGradient(0, nearY, 0, farY);
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      // gradient stop t (screen space) -> depth: y is proportional to 1/z
      const z = 1 / (1 / samples[0] + t * (1 / samples[samples.length - 1] - 1 / samples[0]));
      fade.addColorStop(t, cream(1 - fog(z) * 0.75));
    }
    ctx.fillStyle = fade;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      samples.forEach((z, i) => {
        const p = project(side * (GAUGE - 0.03), z, 0.12);
        i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y);
      });
      for (let i = samples.length - 1; i >= 0; i--) {
        const p = project(side * (GAUGE + 0.03), samples[i], 0.12);
        ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();
      ctx.fill();
    }
  }

  /** Telegraph poles (one per drum hit) with sagging wires between them. */
  private drawPoles(ctx: CanvasRenderingContext2D, project: Projector, focal: number): void {
    const poles = [...this.poles].sort((a, b) => b.z - a.z); // far first
    const tops = poles.map(pole => ({
      left: project(POLE_X - 0.55, pole.z, POLE_HEIGHT - 0.35),
      right: project(POLE_X + 0.55, pole.z, POLE_HEIGHT - 0.35),
      z: pole.z,
    }));

    // Wires between neighbouring poles, sagging in the middle
    ctx.lineWidth = 1;
    for (let i = 0; i < tops.length - 1; i++) {
      const far = tops[i];
      const near = tops[i + 1];
      for (const key of ['left', 'right'] as const) {
        const from = far[key];
        const to = near[key];
        const sag = Math.abs(to.y - from.y) * 0.25 + 6;
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.quadraticCurveTo((from.x + to.x) / 2, (from.y + to.y) / 2 + sag, to.x, to.y);
        ctx.strokeStyle = cream(0.5 * (1 - fog(far.z) * 0.8));
        ctx.stroke();
      }
    }

    for (const pole of poles) {
      const base = project(POLE_X, pole.z);
      const top = project(POLE_X, pole.z, POLE_HEIGHT);
      const width = Math.max(1, (0.09 * focal) / pole.z);
      const armLeft = project(POLE_X - 0.6, pole.z, POLE_HEIGHT - 0.35);
      const armRight = project(POLE_X + 0.6, pole.z, POLE_HEIGHT - 0.35);
      const armHeight = Math.max(1, width * 0.6);
      // Charcoal outline first, so a pole stays visible in front of the cream sun
      ctx.fillStyle = CHARCOAL;
      ctx.fillRect(base.x - width / 2 - 1.5, top.y - 1.5, width + 3, base.y - top.y + 1.5);
      ctx.fillRect(armLeft.x - 1.5, armLeft.y - width * 0.3 - 1.5, armRight.x - armLeft.x + 3, armHeight + 3);
      ctx.fillStyle = cream(1 - fog(pole.z) * 0.8);
      ctx.fillRect(base.x - width / 2, top.y, width, base.y - top.y);
      ctx.fillRect(armLeft.x, armLeft.y - width * 0.3, armRight.x - armLeft.x, armHeight);
    }
  }
}

interface Point {
  x: number;
  y: number;
}

type Projector = (worldX: number, z: number, worldY?: number) => Point;

/** Depth samples, denser near the viewer (where the perspective changes fastest). */
function depthSamples(count: number): number[] {
  return Array.from({ length: count + 1 }, (_, i) => Z_NEAR * Math.pow(Z_FAR / Z_NEAR, i / count));
}

/** 0 near … 1 at the horizon. */
function fog(z: number): number {
  return Math.min(1, Math.pow(Math.max(0, (z - Z_NEAR) / (Z_FAR - Z_NEAR)), 0.6));
}
