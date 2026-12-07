import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { isEsp32Host } from '../model/louder-esp32-device.model';
import { EqSchemaParam } from '../model/louder-esp32-equalizer.model';
import { DspFlowSettings } from '../model/louder-esp32-dsp-flow.model';
import { Esp32ResponseFormatError, LouderEsp32DeviceService } from './louder-esp32-device.service';
import { LouderEsp32DspFlowService } from './louder-esp32-dsp-flow.service';
import { LouderEsp32EqualizerService } from './louder-esp32-equalizer.service';

const FLOWS: DspFlowSettings = {
  active_flow: 4,
  flows: [{
    id: 'dspfBassBoost', name: 'Bass Boost', description: '', enum_value: 4,
    parameters: [{ key: 'gain_1', name: 'Bass Gain', unit: 'dB', min: -18, max: 18, default: 9, step: 1, current: 12 }],
  }, { id: 'dspfStereo', name: 'Stereo', description: '', enum_value: 0, parameters: [] }],
};

const BAND: EqSchemaParam = { key: 'eq_gain_l_3', name: '80 Hz', type: 'range', unit: 'dB', min: -15, max: 15, step: 1, default: 0 };

describe('LouderEsp32DeviceService', () => {
  let device: LouderEsp32DeviceService;
  let httpClient: HttpClient;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    device = TestBed.inject(LouderEsp32DeviceService);
    httpClient = TestBed.inject(HttpClient);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('normalises the address and builds the web UI URL', () => {
    expect(device.webUiUrl()).toBe('http://192.168.1.72/');

    expect(device.setDeviceIp(' http://10.0.0.5/ ')).toBeTrue();

    expect(device.deviceIp()).toBe('10.0.0.5');
    expect(device.baseUrl()).toBe('http://10.0.0.5');
    expect(device.webUiUrl()).toBe('http://10.0.0.5/');
  });

  it('rejects an empty address', () => {
    expect(device.setDeviceIp('  ')).toBeFalse();
    expect(device.deviceIp()).toBe('192.168.1.72');
    expect(device.error()).toContain('IP address');
  });

  it('never runs requests from the DSP flow and equalizer services at the same time', () => {
    const flows = TestBed.inject(LouderEsp32DspFlowService);
    const equalizer = TestBed.inject(LouderEsp32EqualizerService);
    flows.settings.set(structuredClone(FLOWS));

    flows.selectFlow(0);                // DSP flow write
    equalizer.commitValue(BAND, 4);     // equalizer write, queued behind it

    // Only the first request is open; the second waits for it.
    const first = http.match(() => true);
    expect(first.length).toBe(1);
    expect(first[0].request.params.get('param')).toBe('dspFlow');
    expect(device.saving()).toBeTrue();
    first[0].flush('OK');

    const second = http.match(() => true);
    expect(second.length).toBe(1);
    expect(second[0].request.body).toEqual({ eq_gain_l_3: 4 });
    second[0].flush('');

    expect(device.saving()).toBeFalse();
  });

  it('sends a queued request to the device it was queued for, even after switching devices', () => {
    const results: string[] = [];
    device.request('a', base => httpClient.get(`${base}/a`, { responseType: 'text' })).subscribe(r => results.push(r));
    device.request('b', base => httpClient.get(`${base}/b`, { responseType: 'text' })).subscribe(r => results.push(r));
    device.setDeviceIp('10.0.0.9');

    http.expectOne('http://192.168.1.72/a').flush('A');
    http.expectOne('http://192.168.1.72/b').flush('B');
    expect(results).toEqual(['A', 'B']);
  });

  it('reports errors, keeps the queue running and clears the error on the next success', () => {
    let failed = false;
    device.request('save the setting', base => httpClient.post(`${base}/x`, null), { write: true })
      .subscribe({ error: () => failed = true });
    device.request('load', base => httpClient.get(`${base}/y`)).subscribe();

    http.expectOne('http://192.168.1.72/x').error(new ProgressEvent('error'));
    expect(failed).toBeTrue();
    expect(device.error()).toBe('Device 192.168.1.72 is not reachable. Could not save the setting.');
    expect(device.saving()).toBeFalse();

    http.expectOne('http://192.168.1.72/y').flush({});
    expect(device.error()).toBeNull();
  });

  it('explains unexpected response formats', () => {
    device.request('load', () => { throw new Esp32ResponseFormatError('DSP flows'); }).subscribe({ error: () => {} });

    expect(device.error()).toContain('answered, but not with DSP flows');
  });
});

describe('isEsp32Host', () => {
  it('detects ESP32 Snapcast clients from their host info', () => {
    // As reported by a Louder-ESP32 to the Snapcast server
    expect(isEsp32Host({ arch: 'xtensa', os: 'esp32' })).toBeTrue();
    expect(isEsp32Host({ arch: 'xtensa', os: '' })).toBeTrue();
    expect(isEsp32Host({ arch: 'riscv32', os: 'ESP32-C3' })).toBeTrue();
    // Beatnik Pi / other clients
    expect(isEsp32Host({ arch: 'aarch64', os: 'Debian GNU/Linux 12 (bookworm)' })).toBeFalse();
    expect(isEsp32Host(undefined)).toBeFalse();
  });
});
