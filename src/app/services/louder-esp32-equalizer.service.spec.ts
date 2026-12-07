import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { HttpRequest, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import {
  buildValues,
  EqRawSettings,
  EqSchema,
  EqSchemaParam,
  isEqSchema,
  isGroupVisible,
  normalizeParamValue,
} from '../model/louder-esp32-equalizer.model';
import { LouderEsp32DeviceService } from './louder-esp32-device.service';
import { LouderEsp32EqualizerService } from './louder-esp32-equalizer.service';

const BASE = 'http://192.168.1.72';
const FREQS = [20, 32, 50, 80, 125, 200, 315, 500, 800, 1250, 2000, 3150, 5000, 8000, 16000];
const PRESETS = ['Flat', 'LF 60 Hz Cutoff', 'HF 60 Hz Cutoff'];

/** Same structure as GET /api/eq/schema on a real device (presets shortened). */
function schemaFixture(uiMode = 1): EqSchema {
  const bands = (ch: 'l' | 'r') => FREQS.map((f, band) => ({
    key: `eq_gain_${ch}_${band}`, name: `${f} Hz`, type: 'range', unit: 'dB', label: `${f} Hz`, layout: 'vertical',
    band, min: -15, max: 15, step: 1, default: 0, current: 0,
  }));
  const presetValues = PRESETS.map((name, value) => ({ value, name }));
  return {
    groups: [
      {
        name: 'Channel Gain', description: 'Per-channel mixer gain control', parameters: [
          { key: 'channel_gain_l', name: 'Channel Gain (L)', type: 'range', unit: 'dB', min: -24, max: 24, step: 1, default: 0, current: 0 },
          { key: 'channel_gain_r', name: 'Channel Gain (R)', type: 'range', unit: 'dB', min: -24, max: 24, step: 1, default: 0, current: 0 },
        ],
      },
      {
        name: 'EQ Mode', description: 'Equalizer operation mode', parameters: [
          { key: 'eq_ui_mode', name: 'EQ UI Mode', type: 'enum', current: uiMode, values: [
            { value: 0, name: 'Off' }, { value: 1, name: '15-Band' }, { value: 2, name: '15-Band Bi-Amp' }, { value: 3, name: 'Presets' },
          ] },
        ],
      },
      {
        name: 'EQ Presets', layout: 'eq-presets', parameters: [
          { key: 'eq_profile_l', name: 'EQ Preset (L)', type: 'enum', current: 0, values: presetValues },
          { key: 'eq_profile_r', name: 'EQ Preset (R)', type: 'enum', current: 0, values: presetValues },
        ],
      },
      { name: 'EQ Bands (Left)', layout: 'eq-bands', channel: 'left', parameters: bands('l') },
      { name: 'EQ Bands (Right)', layout: 'eq-bands', channel: 'right', parameters: bands('r') },
    ],
  };
}

/** GET /api/eq/settings on a real device: partly different key names than the schema. */
function settingsFixture(): EqRawSettings {
  const s: EqRawSettings = { eq_mode: 6, eq_ui_mode: 1, eq_profile_left: 0, eq_profile_right: 0, channel_gain_left: 0, channel_gain_right: 0 };
  FREQS.forEach((_, i) => { s[`eq_gain_l_${i}`] = 0; s[`eq_gain_r_${i}`] = 0; });
  return s;
}

const isGet = (path: string) => (req: HttpRequest<unknown>) => req.method === 'GET' && req.url === `${BASE}${path}`;
const isWrite = (req: HttpRequest<unknown>) => req.method === 'POST' && req.url === `${BASE}/api/eq/settings`;

describe('LouderEsp32EqualizerService', () => {
  let service: LouderEsp32EqualizerService;
  let device: LouderEsp32DeviceService;
  let http: HttpTestingController;

  function load(schema: unknown = schemaFixture(), settings: unknown = settingsFixture()): void {
    service.load().subscribe({ error: () => {} });
    http.expectOne(isGet('/api/eq/schema')).flush(schema);
    if (isEqSchema(schema)) {
      http.expectOne(isGet('/api/eq/settings')).flush(settings);
    }
  }

  const param = (key: string): EqSchemaParam =>
    service.schema()!.groups.flatMap(g => g.parameters).find(p => p.key === key)!;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(LouderEsp32EqualizerService);
    device = TestBed.inject(LouderEsp32DeviceService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads the schema first, then the settings (never in parallel)', () => {
    service.load().subscribe();

    http.expectOne(isGet('/api/eq/schema')).flush(schemaFixture());
    // settings only requested after the schema arrived
    http.expectOne(isGet('/api/eq/settings')).flush(settingsFixture());

    expect(service.uiMode()).toBe(1);
    expect(service.values()['channel_gain_l']).toBe(0);
    expect(device.error()).toBeNull();
  });

  it('works with the schema alone when settings fail', () => {
    service.load().subscribe();
    http.expectOne(isGet('/api/eq/schema')).flush(schemaFixture());
    http.expectOne(isGet('/api/eq/settings')).flush('boom', { status: 500, statusText: 'Error' });

    expect(service.schema()).not.toBeNull();
    expect(service.values()['eq_gain_l_3']).toBe(0);
    expect(device.error()).toBeNull();
  });

  it('shows an error for an unexpected schema format', () => {
    load({ active_flow: 1, flows: [] });

    expect(service.schema()).toBeNull();
    expect(device.error()).toContain('not with an equalizer schema');
  });

  it('shows only the left bands in 15-band mode, both in bi-amp, presets only in preset mode', () => {
    load(schemaFixture(1));
    expect(service.visibleGroups().map(g => g.name)).toEqual(['Channel Gain', 'EQ Mode', 'EQ Bands (Left)']);

    service.values.update(v => ({ ...v, eq_ui_mode: 2 }));
    expect(service.visibleGroups().map(g => g.name)).toEqual(['Channel Gain', 'EQ Mode', 'EQ Bands (Left)', 'EQ Bands (Right)']);

    service.values.update(v => ({ ...v, eq_ui_mode: 3 }));
    expect(service.visibleGroups().map(g => g.name)).toEqual(['Channel Gain', 'EQ Mode', 'EQ Presets']);

    service.values.update(v => ({ ...v, eq_ui_mode: 0 }));
    expect(service.visibleGroups().map(g => g.name)).toEqual(['Channel Gain', 'EQ Mode']);
  });

  it('previews locally without a request, and writes one key with the schema key on commit', () => {
    load();
    const band = param('eq_gain_l_3');

    service.previewValue(band, 4);
    service.previewValue(band, 6);
    expect(service.values()['eq_gain_l_3']).toBe(6);
    http.expectNone(isWrite);

    service.commitValue(band, 6);
    const req = http.expectOne(isWrite);
    expect(req.request.body).toEqual({ eq_gain_l_3: 6 });
    req.flush('');
    expect(device.saving()).toBeFalse();
  });

  it('uses the schema key, not the settings key (channel_gain_l, not channel_gain_left)', () => {
    load();
    service.commitValue(param('channel_gain_l'), 99); // clamped to 24

    expect(http.expectOne(isWrite).request.body).toEqual({ channel_gain_l: 24 });
  });

  it('reloads schema and settings after a mode change, after the write completed', () => {
    load();
    service.commitValue(param('eq_ui_mode'), 3);

    expect(service.visibleGroups().map(g => g.name)).toContain('EQ Presets'); // optimistic
    http.expectOne(isWrite).flush('');
    http.expectOne(isGet('/api/eq/schema')).flush(schemaFixture(3));
    http.expectOne(isGet('/api/eq/settings')).flush({ ...settingsFixture(), eq_ui_mode: 3 });
    expect(service.uiMode()).toBe(3);
  });

  it('flattens a band group with one write per changed band, sequentially', () => {
    const schema = schemaFixture();
    schema.groups[3].parameters[2].current = 5;
    schema.groups[3].parameters[9].current = -3;
    load(schema);

    service.resetGroup(service.schema()!.groups[3].parameters);

    const first = http.expectOne(isWrite);
    expect(first.request.body).toEqual({ eq_gain_l_2: 0 });
    first.flush('');
    const second = http.expectOne(isWrite);
    expect(second.request.body).toEqual({ eq_gain_l_9: 0 });
    second.flush('');
  });

  it('reports write errors and keeps the queue running', fakeAsync(() => {
    load();
    service.commitValue(param('eq_gain_l_1'), 2);
    service.commitValue(param('eq_gain_l_2'), 3);

    http.expectOne(isWrite).error(new ProgressEvent('error'));
    expect(device.error()).toContain('not reachable');

    const next = http.expectOne(isWrite);
    expect(next.request.body).toEqual({ eq_gain_l_2: 3 });
    next.flush('');
    tick();
    expect(device.error()).toBeNull();
  }));
});

describe('louder-esp32-equalizer model', () => {
  it('resolves values like the device UI: schema current > settings > default', () => {
    const values = buildValues({
      groups: [{
        name: 'g', parameters: [
          { key: 'a', name: 'a', type: 'range', current: 3, default: 0 },
          { key: 'b', name: 'b', type: 'range', default: 7 },
          { key: 'c', name: 'c', type: 'range', default: 0 },
          { key: 'd', name: 'd', type: 'float', current: null },
        ],
      }],
    }, { a: 1, c: 5 });
    expect(values).toEqual({ a: 3, b: 7, c: 5, d: null });
  });

  it('treats groups without layout as always visible', () => {
    expect(isGroupVisible({ name: 'x', parameters: [] }, 0)).toBeTrue();
    expect(isGroupVisible({ name: 'x', layout: 'eq-bands', channel: 'right', parameters: [] }, 1)).toBeFalse();
  });

  it('clamps and rounds to integer steps', () => {
    const p: EqSchemaParam = { key: 'k', name: 'k', type: 'range', min: -15, max: 15, step: 1 };
    expect(normalizeParamValue(p, 20)).toBe(15);
    expect(normalizeParamValue(p, 2.6)).toBe(3);
  });
});
