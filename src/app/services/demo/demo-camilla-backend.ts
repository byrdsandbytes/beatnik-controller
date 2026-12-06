import { CamillaDspConfig, Filter, SignalLevels } from 'src/app/model/camilla-dsp.model';

/**
 * Stand-in for a CamillaDSP websocket in demo mode: answers the commands the app sends with
 * realistic replies (`{ "<Command>": { result, value } }`), keeps volume and config changes for
 * the session and produces music-like signal levels (beat, swell, left/right sway).
 */
export class DemoCamillaBackend {
  private volume = -6;
  private config: CamillaDspConfig = demoConfig();
  private readonly start = Date.now();
  private clipped = 0;

  /** Reply to one command, like CamillaDSP would. */
  reply(command: string, params: unknown): Record<string, { result: 'Ok' | 'Error'; value: unknown }> {
    const ok = (value: unknown) => ({ [command]: { result: 'Ok' as const, value } });
    switch (command) {
      case 'GetSignalLevelsSinceLast':
      case 'GetSignalLevels':
        return ok(this.levels());
      case 'GetConfigJson':
        return ok(JSON.stringify(this.config));
      case 'GetConfig':
        return ok(JSON.stringify(this.config, null, 2));
      case 'SetConfigJson':
        try {
          this.config = JSON.parse(String(params));
          return ok(null);
        } catch {
          return { [command]: { result: 'Error', value: 'Invalid config' } };
        }
      case 'GetVolume':
        return ok(this.volume);
      case 'SetVolume':
        this.volume = Math.max(-150, Math.min(50, Number(params) || 0));
        return ok(null);
      case 'GetState':
        return ok('Running');
      case 'GetUpdateInterval':
        return ok(100);
      case 'GetClippedSamples':
        if (Math.random() < 0.01) {
          this.clipped++;
        }
        return ok(this.clipped);
      case 'ResetClippedSamples':
        this.clipped = 0;
        return ok(null);
      case 'GetBufferLevel':
        return ok(960 + Math.round(Math.random() * 60));
      case 'GetProcessingLoad':
        return ok(Math.round((2.5 + Math.random() * 2.5) * 10) / 10);
      case 'GetCaptureRate':
        return ok(this.config.devices?.samplerate ?? 48000);
      default:
        return ok(null);
    }
  }

  /**
   * Music-like levels in dBFS, like a real device with normal music: RMS around -26…-31 dB,
   * peaks ~9 dB above, a gentle swell, a light 120 bpm pulse and a slight left/right sway.
   */
  levels(now = Date.now()): SignalLevels {
    const t = (now - this.start) / 1000;
    const pulse = Math.exp(-((t * 2) % 1) * 9);
    const swell = 2.5 * Math.sin(t * Math.PI * 0.5) + 0.8 * Math.sin(t * Math.PI * 4.2);
    const base = -28.5 + swell + pulse * 1.5 + this.volume * 0.4 + 2.4;
    const sway = Math.sin(t * 0.6) * 0.5;
    const left = base + sway;
    const right = base - sway;
    const round = (v: number) => Math.round(Math.min(0, v) * 10) / 10;
    return {
      capture_rms: [round(left - 1), round(right - 1)],
      capture_peak: [round(left + 8), round(right + 8)],
      playback_rms: [round(left), round(right)],
      playback_peak: [round(left + 9 + pulse * 3), round(right + 9 + pulse * 3)],
    };
  }
}

function demoConfig(): CamillaDspConfig {
  const peaking = (freq: number, gain: number, q = 0.9): Filter => ({
    type: 'Biquad', description: null, parameters: { type: 'Peaking', freq, q, gain },
  });
  return {
    title: 'Demo: stereo 3-band EQ',
    description: 'Demo mode configuration',
    devices: {
      samplerate: 48000, chunksize: 1024, queuelimit: null, silence_threshold: null, silence_timeout: null,
      capture: { type: 'Stdin', channels: 2, device: 'snapclient', format: 'S16LE' },
      playback: { type: 'Alsa', channels: 2, device: 'plughw:CARD=sndrpihifiberry,DEV=0', format: 'S32LE' },
      enable_rate_adjust: null, target_level: null, adjust_period: null, resampler: null,
      capture_samplerate: null, stop_on_rate_change: null, rate_measure_interval: null, volume_ramp_time: 200,
    },
    mixers: {
      Stereo: {
        description: null,
        channels: { in: 2, out: 2 },
        mapping: [
          { dest: 0, mute: null, sources: [{ channel: 0, gain: 0, inverted: false, mute: false, scale: 'dB' }] },
          { dest: 1, mute: null, sources: [{ channel: 1, gain: 0, inverted: false, mute: false, scale: 'dB' }] },
        ],
      },
    },
    filters: {
      Low_EQ: peaking(100, 2),
      Mid_EQ: peaking(1000, -1),
      High_EQ: peaking(8000, 1.5),
    },
    processors: {
      Compressor: {
        type: 'Compressor',
        description: 'Gentle bus compressor',
        parameters: {
          channels: 2, monitor_channels: null, process_channels: null,
          attack: 0.025, release: 1, threshold: -18, factor: 3, makeup_gain: 2, soft_clip: false, clip_limit: null,
        },
      },
    },
    pipeline: [
      { type: 'Mixer', name: 'Stereo', description: null, bypassed: null },
      { type: 'Filter', channel: 0, names: ['Low_EQ', 'Mid_EQ', 'High_EQ'], description: null, bypassed: null },
      { type: 'Filter', channel: 1, names: ['Low_EQ', 'Mid_EQ', 'High_EQ'], description: null, bypassed: null },
      { type: 'Processor', name: 'Compressor', description: null, bypassed: null },
    ],
  };
}
