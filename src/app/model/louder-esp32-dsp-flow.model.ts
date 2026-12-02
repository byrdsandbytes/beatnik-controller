/**
 * DSP flows of a Sonocotta Louder-ESP32 (TAS5805M) running esparagus-snapclient,
 * as returned by `GET http://<device>/capabilities?tab=dsp`.
 *
 * Not to be confused with the 15-band equalizer (`/api/eq/*`, see louder-esp32-equalizer.model.ts).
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
  /** Firmware enum value. `DspFlowSettings.active_flow` refers to this, never to the array index. */
  enum_value: number;
  parameters: DspParameter[];
}

export interface DspFlowSettings {
  active_flow: number;
  flows: DspFlow[];
}

/** The active flow, resolved by `enum_value === active_flow` (not by index). */
export function getActiveFlow(settings: DspFlowSettings | null): DspFlow | null {
  if (!settings) {
    return null;
  }
  return settings.flows.find(flow => flow.enum_value === settings.active_flow) ?? null;
}

/** Deep clone of the settings, including flows and their parameters. */
export function cloneDspFlowSettings(settings: DspFlowSettings): DspFlowSettings {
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
export function isDspFlowSettings(value: unknown): value is DspFlowSettings {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const settings = value as DspFlowSettings;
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
