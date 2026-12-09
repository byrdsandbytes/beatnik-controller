import { coloursFromPixels, inkFor, layout, parseColour, Rgb, THEME_COLOURS, themeColours, VinylInput, VinylScene } from './vinyl-scene';

/** A data URL of an image: the top 3/4 in `main`, the rest in `other`. */
function artUrl(main: string, other: string): string {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 40;
  const c = canvas.getContext('2d')!;
  c.fillStyle = main;
  c.fillRect(0, 0, 40, 30);
  c.fillStyle = other;
  c.fillRect(0, 30, 40, 10);
  return canvas.toDataURL('image/png');
}

function pixels(...colours: [Rgb, number][]): number[] {
  return colours.flatMap(([rgb, count]) => Array.from({ length: count }, () => [...rgb, 255]).flat());
}

const input = (level: number, calm = false): VinylInput => ({ level, left: level, right: level, time: 0, calm });

describe('VinylScene', () => {
  let scene: VinylScene;

  beforeEach(() => {
    scene = new VinylScene();
  });

  function run(seconds: number, level: number, calm = false): void {
    for (let t = 0; t < seconds; t += 0.05) {
      scene.update(0.05, input(level, calm));
    }
  }

  it('spins up to 33⅓ rpm while music plays', () => {
    run(4, 0.5);
    expect(scene.spin).toBeCloseTo(1, 2);
    const before = scene.rotation;
    scene.update(0.1, input(0.5));
    const turned = (scene.rotation - before + Math.PI * 2) % (Math.PI * 2);
    expect(turned).toBeCloseTo(0.1 * (100 / 3 / 60) * Math.PI * 2, 3);
  });

  it('spins down and stops in silence', () => {
    run(4, 0.5);
    run(10, 0);
    expect(scene.spin).toBe(0);
    const before = scene.rotation;
    scene.update(0.1, input(0));
    expect(scene.rotation).toBe(before);
  });

  it('turns slower with reduced motion', () => {
    run(4, 0.5, true);
    const before = scene.rotation;
    scene.update(0.1, input(0.5, true));
    const turned = (scene.rotation - before + Math.PI * 2) % (Math.PI * 2);
    expect(turned).toBeLessThan(0.1 * (100 / 3 / 60) * Math.PI * 2 * 0.5);
  });

  it('takes the label colour from the album art', async () => {
    scene.setTrack({ artist: 'Nina Simone', title: 'Feeling Good', album: 'I Put a Spell on You', art: artUrl('#2050c0', '#e0c020') });
    await scene.artReady;
    expect(scene.colours.source).toBe('art');
    const [r, g, b] = scene.colours.label;
    expect(b).toBeGreaterThan(150);
    expect(r).toBeLessThan(60);
    expect(g).toBeLessThan(110);
    expect(scene.colours.ink).toEqual(inkFor(scene.colours.label));
  });

  it('picks a theme colour from variables.scss at random when there is no art', () => {
    const themeLabels = THEME_COLOURS.map((_, i) => themeColours(i).label.join());
    const seen = new Set<string>();
    for (let i = 0; i < 30; i++) {
      scene.setTrack({ artist: 'Artist', title: `Song ${i}`, album: '' });
      expect(scene.colours.source).toBe('theme');
      expect(themeLabels).toContain(scene.colours.label.join());
      seen.add(scene.colours.label.join());
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  it('keeps the colour while the same song plays', () => {
    scene.setTrack({ artist: 'Artist', title: 'Song', album: '' });
    const first = scene.colours;
    scene.setTrack({ artist: 'Artist', title: 'Song', album: '' });
    expect(scene.colours).toBe(first);
  });

  it('falls back to a theme colour when the art cannot be loaded', async () => {
    scene.setTrack({ artist: 'Artist', title: 'Song', album: '', art: 'data:image/png;base64,broken' });
    await scene.artReady;
    expect(scene.colours.source).toBe('theme');
  });

  it('finds the prominent colours of an image, colourful before grey', () => {
    const blue: Rgb = [30, 60, 200];
    const grey: Rgb = [128, 128, 128];
    const orange: Rgb = [230, 120, 30];
    const found = coloursFromPixels(pixels([grey, 50], [blue, 40], [orange, 20]));
    expect(found[0]).toEqual(blue);
    expect(found).toContain(orange);
  });

  it('reads theme colours and inks them for contrast', () => {
    expect(parseColour('#e8a33d')).toEqual([232, 163, 61]);
    expect(parseColour('rgb(1, 2, 3)')).toEqual([1, 2, 3]);
    expect(parseColour('nope')).toBeNull();
    expect(inkFor([245, 243, 232])).toEqual([29, 29, 30]);
    expect(inkFor([47, 127, 120])).toEqual([245, 243, 232]);
  });

  it('prints the song on the record, so it turns with it', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 400;
    const ctx = canvas.getContext('2d')!;
    scene.setTrack({ artist: 'WWWWWWWW', title: 'Song', album: '' });
    const snapshot = () => {
      scene.draw(ctx, 400, 400, 0, input(0));
      return ctx.getImageData(100, 120, 200, 40).data.join();
    };
    const before = snapshot();
    run(1, 0.5);
    run(0.3, 0.5);
    expect(snapshot()).not.toBe(before);
  });

  it('keeps the record on screen, above the scene picker', () => {
    for (const [w, h] of [[390, 844], [1280, 800], [300, 200]]) {
      const { cx, cy, radius } = layout(w, h);
      expect(cx - radius).toBeGreaterThanOrEqual(0);
      expect(cx + radius).toBeLessThanOrEqual(w);
      expect(cy - radius).toBeGreaterThanOrEqual(0);
    }
  });

  it('draws with and without a song, long artist names included', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 600;
    const ctx = canvas.getContext('2d')!;
    expect(() => scene.draw(ctx, 800, 600, 0, input(0.4))).not.toThrow();
    scene.setTrack({ artist: 'The Lovin\' Spoonful and the Mamas & the Papas', title: 'Summer in the City', album: 'Hums' });
    expect(() => scene.draw(ctx, 800, 600, 16, input(0.4))).not.toThrow();
    scene.setTrack({ artist: '', title: 'Untitled', album: '' });
    expect(() => scene.draw(ctx, 800, 600, 32, input(0.4))).not.toThrow();
  });
});
