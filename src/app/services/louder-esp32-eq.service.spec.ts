import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { HttpRequest, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { cloneEqSettings, EqSettings, getActiveFlow, isEqSettings, isEsp32Host } from '../model/louder-esp32-eq.model';
import { ESP32_EQ_DEBOUNCE_MS, LouderEsp32EqService } from './louder-esp32-eq.service';

const BASE = 'http://192.168.1.72';

/** Response of GET /capabilities?tab=dsp, as captured from a real device. */
function fixture(): EqSettings {
  return {
    active_flow: 4,
    flows: [
      { id: 'dspfStereo', name: 'Stereo Pass-Through', description: 'No DSP processing, optional soft volume', enum_value: 0, parameters: [] },
      {
        id: 'dspfEQBassTreble', name: 'Bass & Treble EQ', description: 'Simple 2-band equalizer with bass and treble controls', enum_value: 5,
        parameters: [
          { key: 'fc_1', name: 'Bass Frequency', unit: 'Hz', min: 30, max: 500, default: 150, step: 5, current: 150 },
          { key: 'gain_1', name: 'Bass Gain', unit: 'dB', min: -15, max: 15, default: 0, step: 1, current: 6 },
          { key: 'fc_3', name: 'Treble Frequency', unit: 'Hz', min: 2000, max: 16000, default: 8000, step: 100, current: 8000 },
          { key: 'gain_3', name: 'Treble Gain', unit: 'dB', min: -15, max: 15, default: 0, step: 1, current: 0 },
        ],
      },
      {
        id: 'dspfBassBoost', name: 'Bass Boost', description: 'Adjustable bass enhancement', enum_value: 4,
        parameters: [
          { key: 'fc_1', name: 'Bass Frequency', unit: 'Hz', min: 30, max: 500, default: 150, step: 5, current: 100 },
          { key: 'gain_1', name: 'Bass Gain', unit: 'dB', min: -18, max: 18, default: 9, step: 1, current: 12 },
        ],
      },
      {
        id: 'dspfBiamp', name: 'Bi-Amp Crossover', description: 'Channel 0: Low-pass, Channel 1: High-pass', enum_value: 1,
        parameters: [
          { key: 'fc_1', name: 'Low-Pass Frequency', unit: 'Hz', min: 80, max: 3000, default: 500, step: 10, current: 200 },
          { key: 'gain_1', name: 'Low-Pass Gain', unit: 'dB', min: -15, max: 15, default: 0, step: 1, current: 0 },
        ],
      },
    ],
  };
}

const isWrite = (param: string, value?: string) => (req: HttpRequest<unknown>) =>
  req.method === 'POST' && req.url === `${BASE}/post`
  && req.params.get('param') === param
  && (value === undefined || req.params.get('value') === value);

const anyWrite = (req: HttpRequest<unknown>) => req.method === 'POST' && req.url === `${BASE}/post`;

describe('LouderEsp32EqService', () => {
  let service: LouderEsp32EqService;
  let http: HttpTestingController;

  function load(settings: unknown = fixture()): void {
    service.loadSettings().subscribe({ error: () => {} });
    http.expectOne(req => req.method === 'GET' && req.url === `${BASE}/capabilities` && req.params.get('tab') === 'dsp')
      .flush(settings);
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(LouderEsp32EqService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('loads flows from /capabilities?tab=dsp and resolves the active flow by enum_value', () => {
    load();

    expect(service.activeFlow()?.id).toBe('dspfBassBoost');
    expect(service.error()).toBeNull();
    expect(service.loading()).toBeFalse();
  });

  it('shows an error instead of crashing when the device returns another format', () => {
    // What /api/eq/settings returns on the real firmware (15-band EQ, not flows).
    load({ eq_mode: 6, eq_ui_mode: 1, eq_gain_l_0: 0 });

    expect(service.settings()).toBeNull();
    expect(service.activeFlow()).toBeNull();
    expect(service.error()).toContain('not with DSP flows');
  });

  it('links to the device web UI and follows device changes', () => {
    expect(service.nativeDspUiUrl()).toBe('http://192.168.1.72/');

    service.setDeviceIp('http://10.0.0.5/');

    expect(service.deviceIp()).toBe('10.0.0.5');
    expect(service.nativeDspUiUrl()).toBe('http://10.0.0.5/');
    http.expectOne(req => req.url === 'http://10.0.0.5/capabilities').flush(fixture());
  });

  it('switches the flow right away with POST /post?param=dspFlow, without a body', () => {
    load();

    service.selectFlow(5);

    expect(service.activeFlow()?.id).toBe('dspfEQBassTreble');
    const req = http.expectOne(isWrite('dspFlow', '5'));
    expect(req.request.body).toBeNull();
    req.flush('OK');
    expect(service.saving()).toBeFalse();
  });

  it('collapses rapid slider changes into one debounced write with the final clamped value', fakeAsync(() => {
    load();

    service.updateParameter(4, 'gain_1', 13);
    tick(100);
    service.updateParameter(4, 'gain_1', 15.4);
    tick(100);
    service.updateParameter(4, 'gain_1', 99); // clamped to max 18

    expect(getActiveFlow(service.settings())!.parameters[1].current).toBe(18);
    http.expectNone(anyWrite);

    tick(ESP32_EQ_DEBOUNCE_MS);

    http.expectOne(isWrite('gain_1', '18')).flush('OK');
  }));

  it('ignores parameter changes for a flow that is not active (the firmware applies them to the active flow)', fakeAsync(() => {
    load();

    service.updateParameter(5, 'gain_1', 3);
    tick(ESP32_EQ_DEBOUNCE_MS);

    http.expectNone(anyWrite);
    expect(service.settings()!.flows[1].parameters[1].current).toBe(6);
  }));

  it('sends pending slider values before a flow switch', fakeAsync(() => {
    load();

    service.updateParameter(4, 'gain_1', 10);
    service.selectFlow(5);

    // One at a time: the parameter write first, the flow switch only after it completed.
    http.expectOne(isWrite('gain_1', '10')).flush('OK');
    http.expectOne(isWrite('dspFlow', '5')).flush('OK');

    tick(ESP32_EQ_DEBOUNCE_MS);
    http.expectNone(anyWrite);
  }));

  it('resets the active flow to defaults, one write per changed parameter, sequentially', () => {
    load();

    service.resetFlowToDefaults(4);

    expect(getActiveFlow(service.settings())!.parameters.map(p => p.current)).toEqual([150, 9]);
    const first = http.expectOne(anyWrite);
    expect(first.request.params.get('param')).toBe('fc_1');
    first.flush('OK');
    http.expectOne(isWrite('gain_1', '9')).flush('OK');
  });

  it('reports write errors and keeps the queue running', fakeAsync(() => {
    load();

    service.updateParameter(4, 'gain_1', 10);
    tick(ESP32_EQ_DEBOUNCE_MS);
    http.expectOne(isWrite('gain_1', '10')).error(new ProgressEvent('error'));

    expect(service.error()).toContain('not reachable');
    expect(service.saving()).toBeFalse();

    service.updateParameter(4, 'gain_1', 11);
    tick(ESP32_EQ_DEBOUNCE_MS);
    http.expectOne(isWrite('gain_1', '11')).flush('OK');

    expect(service.error()).toBeNull();
  }));
});

describe('louder-esp32-eq model helpers', () => {
  it('getActiveFlow returns null for missing settings or unknown flows', () => {
    expect(getActiveFlow(null)).toBeNull();
    expect(getActiveFlow({ ...fixture(), active_flow: 42 })).toBeNull();
  });

  it('cloneEqSettings deep-clones parameters', () => {
    const original = fixture();
    const clone = cloneEqSettings(original);
    clone.flows[1].parameters[0].current = 999;
    expect(original.flows[1].parameters[0].current).toBe(150);
  });

  it('isEqSettings accepts flows and rejects other formats', () => {
    expect(isEqSettings(fixture())).toBeTrue();
    expect(isEqSettings({ eq_mode: 6 })).toBeFalse();
    expect(isEqSettings(null)).toBeFalse();
    expect(isEqSettings({ active_flow: 1, flows: [{ name: 'x' }] })).toBeFalse();
  });

  it('isEsp32Host detects ESP32 Snapcast clients from their host info', () => {
    // As reported by a Louder-ESP32 to the Snapcast server
    expect(isEsp32Host({ arch: 'xtensa', os: 'esp32' })).toBeTrue();
    expect(isEsp32Host({ arch: 'xtensa', os: '' })).toBeTrue();
    expect(isEsp32Host({ arch: 'riscv32', os: 'ESP32-C3' })).toBeTrue();
    // Beatnik Pi / other clients
    expect(isEsp32Host({ arch: 'aarch64', os: 'Debian GNU/Linux 12 (bookworm)' })).toBeFalse();
    expect(isEsp32Host(undefined)).toBeFalse();
  });
});
