/**
 * DSP flows of a Sonocotta Louder-ESP32 (TAS5805M) running esparagus-snapclient,
 * as returned by `GET http://<device>/capabilities?tab=dsp`.
 *
 * Note: `/api/eq/settings` on the same firmware is a different feature (15-band EQ) with another schema.
 */

export interface DspParameter {
  key: string;
  name: string;
  unit: 'Hz' | 'dB' | string;
  min: number;
  max: number;
  default: number;
  step: number;
  current: number;
}

export interface DspFlow {
  id: string;
  name: string;
  description: string;
  /** Firmware enum value. `EqSettings.active_flow` refers to this, never to the array index. */
  enum_value: number;
  parameters: DspParameter[];
}

export interface EqSettings {
  active_flow: number;
  flows: DspFlow[];
}

/** The active flow, resolved by `enum_value === active_flow` (not by index). */
export function getActiveFlow(settings: EqSettings | null): DspFlow | null {
  if (!settings) {
    return null;
  }
  return settings.flows.find(flow => flow.enum_value === settings.active_flow) ?? null;
}

/** Deep clone of the settings, including flows and their parameters. */
export function cloneEqSettings(settings: EqSettings): EqSettings {
  return {
    ...settings,
    flows: settings.flows.map(flow => ({
      ...flow,
      parameters: flow.parameters.map(param => ({ ...param })),
    })),
  };
}

/** Clamps a value to the parameter's range. */
export function clampToParameter(param: DspParameter, value: number): number {
  return Math.min(param.max, Math.max(param.min, value));
}

/** Runtime check of the device response, so an unexpected format shows an error instead of crashing the UI. */
export function isEqSettings(value: unknown): value is EqSettings {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const settings = value as EqSettings;
  return typeof settings.active_flow === 'number'
    && Array.isArray(settings.flows)
    && settings.flows.every(flow =>
      typeof flow?.enum_value === 'number'
      && typeof flow.name === 'string'
      && Array.isArray(flow.parameters)
      && flow.parameters.every(p =>
        typeof p?.key === 'string'
        && typeof p.min === 'number'
        && typeof p.max === 'number'
        && typeof p.default === 'number'));
}

/**
 * Whether a Snapcast client runs on an ESP32 (e.g. Louder-ESP32 with esparagus-snapclient), based on what
 * it reports to the Snapcast server: `"os": "esp32"`, `"arch": "xtensa"`. Such devices have no Beatnik API.
 */
export function isEsp32Host(host: { os?: string; arch?: string } | null | undefined): boolean {
  const os = (host?.os ?? '').trim().toLowerCase();
  const arch = (host?.arch ?? '').trim().toLowerCase();
  return os.startsWith('esp32') || arch === 'xtensa';
}
