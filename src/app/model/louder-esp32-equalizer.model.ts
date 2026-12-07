/**
 * 15-band EQ of a Louder-ESP32 (TAS5805M, esparagus-snapclient):
 * - `GET /api/eq/schema`   → groups of self-describing parameters (incl. `current` values)
 * - `GET /api/eq/settings` → flat key/value map (fallback for values; partly uses other key names)
 * - `POST /api/eq/settings` with `{ "<schema key>": value }` → change one value
 *
 * Mirrors the device's own UI (eq-settings.html / settings-ui.js).
 */

export type EqParamType = 'range' | 'enum' | 'float';

export interface EqEnumOption {
  value: number;
  name: string;
}

export interface EqSchemaParam {
  key: string;
  name: string;
  type: EqParamType | string;
  unit?: string;
  label?: string;
  min?: number;
  max?: number;
  step?: number;
  default?: number;
  /** null = not available yet (e.g. coefficients before the I2S clock runs). */
  current?: number | null;
  values?: EqEnumOption[];
  readonly?: boolean;
  decimals?: number;
  band?: number;
  layout?: string;
}

export type EqGroupLayout = 'eq-bands' | 'eq-presets' | 'biquad-manual' | string;

export interface EqSchemaGroup {
  name: string;
  description?: string;
  layout?: EqGroupLayout;
  channel?: 'left' | 'right' | string;
  collapsible?: boolean;
  collapsed?: boolean;
  parameters: EqSchemaParam[];
}

export interface EqSchema {
  groups: EqSchemaGroup[];
}

/** Raw `/api/eq/settings` response. */
export type EqRawSettings = Record<string, number | null>;

export enum EqUiMode {
  Off = 0,
  FifteenBand = 1,
  FifteenBandBiAmp = 2,
  Presets = 3,
  /** Only in firmwares that expose manual biquads. */
  ManualBiquad = 4,
}

export const EQ_UI_MODE_KEY = 'eq_ui_mode';

/** Value shown for a parameter. Same priority as the device UI: schema `current` > settings > `default`. */
export function resolveParamValue(param: EqSchemaParam, settings: EqRawSettings | null): number | null {
  if (param.current !== undefined) {
    return param.current;
  }
  if (settings && settings[param.key] !== undefined) {
    return settings[param.key];
  }
  return param.default ?? null;
}

/** Initial values for every parameter in the schema. */
export function buildValues(schema: EqSchema, settings: EqRawSettings | null): Record<string, number | null> {
  const values: Record<string, number | null> = {};
  for (const group of schema.groups) {
    for (const param of group.parameters) {
      values[param.key] = resolveParamValue(param, settings);
    }
  }
  return values;
}

/** Same rules as `settingsUI.updateGroupVisibility` on the device. Groups without a layout are always shown. */
export function isGroupVisible(group: EqSchemaGroup, uiMode: number): boolean {
  switch (group.layout) {
    case 'eq-bands':
      if (uiMode === EqUiMode.FifteenBand) {
        return group.channel === 'left';
      }
      return uiMode === EqUiMode.FifteenBandBiAmp;
    case 'eq-presets':
      return uiMode === EqUiMode.Presets;
    default:
      return true;
  }
}

export function isEqSchema(value: unknown): value is EqSchema {
  if (!value || typeof value !== 'object' || !Array.isArray((value as EqSchema).groups)) {
    return false;
  }
  return (value as EqSchema).groups.every(group =>
    typeof group?.name === 'string'
    && Array.isArray(group.parameters)
    && group.parameters.every(p => typeof p?.key === 'string' && typeof p.type === 'string'));
}

export function isEqRawSettings(value: unknown): value is EqRawSettings {
  return !!value && typeof value === 'object' && !Array.isArray(value)
    && Object.values(value as object).every(v => v === null || typeof v === 'number');
}

/** Clamps (and rounds to the step) a value for a range/float parameter. */
export function normalizeParamValue(param: EqSchemaParam, value: number): number {
  let next = value;
  if (param.min !== undefined) next = Math.max(param.min, next);
  if (param.max !== undefined) next = Math.min(param.max, next);
  if (param.step && param.step >= 1) next = Math.round(next / param.step) * param.step;
  return next;
}
