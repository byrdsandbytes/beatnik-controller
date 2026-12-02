import { POLE_FALLBACK_MS, RailsInput, RailsScene } from './rails-scene';

const input = (level: number, calm = false): RailsInput => ({ level, left: level, right: level, time: 0, calm });

describe('RailsScene', () => {
  let scene: RailsScene;

  beforeEach(() => {
    scene = new RailsScene();
  });

  function run(seconds: number, level: number, from = 0, calm = false): void {
    for (let t = from; t < from + seconds; t += 0.05) {
      scene.update(0.05, t * 1000, input(level, calm));
    }
  }

  it('goes faster when the music is louder', () => {
    run(8, 0.1);
    const slow = scene.speed;
    run(8, 0.9, 8);
    expect(scene.speed).toBeGreaterThan(slow * 2);
  });

  it('sends a pole down the line on a drum hit', () => {
    run(1, 0.5);
    const before = scene.poleCount;
    scene.onDrum(1000, false);
    expect(scene.poleCount).toBe(before + 1);
  });

  it('never stacks two poles right next to each other', () => {
    scene.onDrum(0, false);
    scene.onDrum(10, false);
    expect(scene.poleCount).toBe(1);
  });

  it('keeps poles coming even without drums', () => {
    run((POLE_FALLBACK_MS * 3) / 1000 + 0.5, 0.5);
    expect(scene.poleCount).toBeGreaterThan(1);
  });

  it('draws in landscape and portrait without errors (also right at the near plane)', () => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    for (const [w, h] of [[320, 240], [240, 320]]) {
      canvas.width = w;
      canvas.height = h;
      scene.onDrum(0, false);
      run(4, 0.6);
      expect(() => scene.draw(ctx, w, h, 4000, input(0.6))).not.toThrow();
      expect(() => scene.draw(ctx, w, h, 4200, input(0.6, true))).not.toThrow();
    }
  });
});
