import {
  AdaptiveLevel, BEATNIK_PALETTE, dbToUnit, levelsToSample, LevelSample, MIN_RIPPLE_INTERVAL_MS, MUSTARD, SCENE_FADE_MS, VU_FADE_MS,
  VisualizerEngine,
} from './visualizer-engine';

/** Levels like a real CamillaDSP with normal music: RMS around -26…-31 dBFS, peaks around -17…-21. */
function realisticSample(t: number): LevelSample {
  const swing = 2.5 * Math.sin(t * 2 * Math.PI * 0.5) + 0.8 * Math.sin(t * 2 * Math.PI * 2.1);
  const rms = -28.5 + swing;
  return { leftDb: rms, rightDb: rms - 0.4, peakDb: rms + 9 + (((t * 2) % 1) < 0.1 ? 3 : 0) };
}

describe('visualizer engine', () => {
  it('maps dBFS to 0…1 over a range', () => {
    expect(dbToUnit(0)).toBe(1);
    expect(dbToUnit(-30)).toBe(0.5);
    expect(dbToUnit(-80)).toBe(0);
    expect(dbToUnit(undefined)).toBe(0);
  });

  it('takes playback levels in dB, falling back to capture levels', () => {
    expect(levelsToSample({ playback_rms: [-27.7, -27.4], playback_peak: [-17.3, -17.5], capture_rms: [], capture_peak: [] }))
      .toEqual(jasmine.objectContaining({ leftDb: -27.7, rightDb: -27.4, peakDb: -17.3 }));
    expect(levelsToSample({ playback_rms: [], playback_peak: [], capture_rms: [-30], capture_peak: [-21] }))
      .toEqual(jasmine.objectContaining({ leftDb: -30, rightDb: -30, peakDb: -21 }));
    expect(levelsToSample(null)).toEqual(jasmine.objectContaining({ leftDb: null, rightDb: null, peakDb: null }));
  });

  it('uses the Beatnik poster palette (cream included)', () => {
    expect(BEATNIK_PALETTE).toContain('#f5f3e8');
  });

  describe('AdaptiveLevel', () => {
    it('spreads normal music (a few dB of movement around -28 dB) over most of the range', () => {
      const level = new AdaptiveLevel();
      const values: number[] = [];
      for (let t = 0; t < 15; t += 0.05) {
        const value = level.update(realisticSample(t).leftDb, 0.05);
        if (t > 8) {
          values.push(value); // after it has learnt the music
        }
      }
      expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(0.45);
    });

    it('treats silence as zero', () => {
      const level = new AdaptiveLevel();
      expect(level.update(-120, 0.05)).toBe(0);
      expect(level.update(null, 0.05)).toBe(0);
    });

    it('keeps quiet music calmer than loud music', () => {
      const quiet = new AdaptiveLevel();
      const loud = new AdaptiveLevel();
      let q = 0;
      let l = 0;
      for (let t = 0; t < 10; t += 0.05) {
        q = quiet.update(-45, 0.05);
        l = loud.update(-12, 0.05);
      }
      expect(l).toBeGreaterThan(q);
    });
  });

  describe('VisualizerEngine', () => {
    let engine: VisualizerEngine;

    beforeEach(() => {
      engine = new VisualizerEngine(document.createElement('canvas'));
      engine.resize(320, 240, 1);
    });

    /** Feeds realistic levels for `seconds` at 20 updates/s and returns the smoothed level per step. */
    function play(seconds: number, from = 0): number[] {
      const levels: number[] = [];
      for (let t = from; t < from + seconds; t += 0.05) {
        const now = t * 1000;
        engine.setLevels(realisticSample(t), now);
        engine.updateSignal(0.05, now);
        levels.push(engine.level);
      }
      return levels;
    }

    it('moves visibly with normal music levels (not boring)', () => {
      play(8);
      const levels = play(6, 8);
      expect(Math.max(...levels) - Math.min(...levels)).toBeGreaterThan(0.3);
    });

    it('still changes gently between updates (calm, not nervous)', () => {
      play(2); // fade in from silence
      const levels = play(10, 2);
      const steps = levels.slice(1).map((v, i) => Math.abs(v - levels[i]));
      expect(Math.max(...steps)).toBeLessThan(0.12); // per 50 ms
    });

    it('shows occasional ripples on beats, at most one per 1.6 s', () => {
      play(8);
      let maxRipples = 0;
      for (let t = 8; t < 20; t += 0.05) {
        engine.setLevels(realisticSample(t), t * 1000);
        engine.updateSignal(0.05, t * 1000);
        maxRipples = Math.max(maxRipples, engine.activeRipples);
      }
      expect(maxRipples).toBeGreaterThan(0);
      expect(maxRipples).toBeLessThanOrEqual(Math.ceil(3200 / MIN_RIPPLE_INTERVAL_MS));
    });

    it('shows no ripples in calm (reduced motion) mode', () => {
      engine.calm = true;
      play(20);
      expect(engine.activeRipples).toBe(0);
    });

    it('knows which wave is under a point (for the hidden scenes)', () => {
      engine.scene = 'waves';
      engine.frame(16);
      expect(engine.waveColorAt(160, 236)).toBe(MUSTARD); // the last (bottom) band is mustard
      expect(engine.waveColorAt(160, 2)).toBeNull();       // dark sky above the waves
      engine.scene = 'lava';
      expect(engine.waveColorAt(160, 236)).toBeNull();
    });

    it('renders every scene, also mid-crossfade, without errors', () => {
      let now = 16;
      for (const scene of ['vu', 'lava', 'waves', 'vinyl', 'synth', 'rails'] as const) {
        engine.scene = scene;
        engine.setLevels(realisticSample(now / 1000), now);
        expect(() => { engine.frame(now); engine.frame(now + SCENE_FADE_MS / 2); engine.frame(now + SCENE_FADE_MS); }).not.toThrow();
        now += SCENE_FADE_MS + 16;
      }
    });

    it('switches to and from VU faster than between the other scenes (in step with the meters)', () => {
      expect(VU_FADE_MS).toBeLessThan(SCENE_FADE_MS);
      let now = 16;
      for (const scene of ['lava', 'vu', 'waves'] as const) {
        engine.scene = scene;
        expect(() => { engine.frame(now); engine.frame(now + VU_FADE_MS / 2); engine.frame(now + VU_FADE_MS); }).not.toThrow();
        now += VU_FADE_MS + 16;
      }
    });
  });
});
