import { dbToUnit, levelsToSample, MIN_BURST_INTERVAL_MS, VisualizerEngine } from './visualizer-engine';

describe('visualizer engine', () => {
  it('maps dBFS to 0…1 over -60…0 dB', () => {
    expect(dbToUnit(0)).toBe(1);
    expect(dbToUnit(-30)).toBe(0.5);
    expect(dbToUnit(-80)).toBe(0);
    expect(dbToUnit(undefined)).toBe(0);
    expect(dbToUnit(NaN)).toBe(0);
  });

  it('uses playback levels, falling back to capture levels', () => {
    expect(levelsToSample({ playback_rms: [-30, -15], playback_peak: [-12, -6], capture_rms: [0, 0], capture_peak: [0, 0] }))
      .toEqual({ left: 0.5, right: 0.75, peak: 0.9 });
    expect(levelsToSample({ playback_rms: [], playback_peak: [], capture_rms: [-30], capture_peak: [-30] }))
      .toEqual({ left: 0.5, right: 0.5, peak: 0.5 });
    expect(levelsToSample(null)).toEqual({ left: 0, right: 0, peak: 0 });
  });

  describe('VisualizerEngine', () => {
    let engine: VisualizerEngine;

    beforeEach(() => {
      engine = new VisualizerEngine(document.createElement('canvas'));
      engine.resize(320, 240, 1);
    });

    it('rises fast and falls slowly (attack / release)', () => {
      engine.setLevels({ left: 1, right: 1, peak: 0 });
      engine.updateSignal(0.1, 0);
      const afterAttack = engine.level;
      expect(afterAttack).toBeGreaterThan(0.85);

      engine.setLevels({ left: 0, right: 0, peak: 0 });
      engine.updateSignal(0.1, 100);
      expect(engine.level).toBeGreaterThan(afterAttack * 0.5); // still well up after 100 ms
      expect(engine.level).toBeLessThan(afterAttack);
    });

    it('limits transient rings to below 3 per second', () => {
      for (let now = 0; now < 1000; now += 50) {
        engine.setLevels({ left: 0.1, right: 0.1, peak: 1 }); // constant, strong transients
        engine.updateSignal(0.05, now);
      }
      expect(engine.activeBursts).toBeLessThanOrEqual(Math.ceil(1000 / MIN_BURST_INTERVAL_MS));
      expect(engine.activeBursts).toBeLessThan(4);
    });

    it('shows no transient rings in calm (reduced motion) mode', () => {
      engine.calm = true;
      engine.setLevels({ left: 0.1, right: 0.1, peak: 1 });
      engine.updateSignal(0.05, 0);
      expect(engine.activeBursts).toBe(0);
    });

    it('renders every scene without errors', () => {
      for (const scene of ['tunnel', 'kaleido', 'bloom'] as const) {
        engine.scene = scene;
        engine.setLevels({ left: 0.7, right: 0.4, peak: 0.9 });
        expect(() => { engine.frame(16); engine.frame(32); }).not.toThrow();
      }
    });
  });
});
