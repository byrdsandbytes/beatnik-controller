import { DemoCamillaBackend } from './demo-camilla-backend';

describe('DemoCamillaBackend', () => {
  let backend: DemoCamillaBackend;

  beforeEach(() => backend = new DemoCamillaBackend());

  it('answers like CamillaDSP: { Command: { result, value } }', () => {
    expect(backend.reply('GetState', null)).toEqual({ GetState: { result: 'Ok', value: 'Running' } });
    const config = JSON.parse(backend.reply('GetConfigJson', null)['GetConfigJson'].value as string);
    expect(Object.keys(config.filters)).toContain('Low_EQ');
  });

  it('keeps volume and config changes', () => {
    backend.reply('SetVolume', -12);
    expect(backend.reply('GetVolume', null)['GetVolume'].value).toBe(-12);

    const config = JSON.parse(backend.reply('GetConfigJson', null)['GetConfigJson'].value as string);
    config.filters.Low_EQ.parameters.gain = 5;
    backend.reply('SetConfigJson', JSON.stringify(config));
    const saved = JSON.parse(backend.reply('GetConfigJson', null)['GetConfigJson'].value as string);
    expect(saved.filters.Low_EQ.parameters.gain).toBe(5);
  });

  it('resets the clipped samples counter', () => {
    spyOn(Math, 'random').and.returnValue(0); // every poll counts a clipped sample
    backend.reply('GetClippedSamples', null);
    expect(backend.reply('GetClippedSamples', null)['GetClippedSamples'].value).toBe(2);

    expect(backend.reply('ResetClippedSamples', null)).toEqual({ ResetClippedSamples: { result: 'Ok', value: null } });
    (Math.random as jasmine.Spy).and.returnValue(0.5);
    expect(backend.reply('GetClippedSamples', null)['GetClippedSamples'].value).toBe(0);
  });

  it('produces stereo signal levels in dBFS', () => {
    const levels = backend.levels();
    for (const key of ['playback_rms', 'playback_peak', 'capture_rms', 'capture_peak'] as const) {
      expect(levels[key].length).toBe(2);
      levels[key].forEach(v => expect(v).toBeLessThanOrEqual(0));
    }
    expect(levels.playback_peak[0]).toBeGreaterThan(levels.playback_rms[0]);
  });
});
