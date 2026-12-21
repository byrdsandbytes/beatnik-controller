import { DEMO_PLAYBACK_CONFIGS, DemoBeatnikApi } from './demo-beatnik-api';

describe('DemoBeatnikApi', () => {
  let api: DemoBeatnikApi;
  const base = 'http://192.168.1.151:4410/api';

  beforeEach(() => api = new DemoBeatnikApi());

  it('ignores non Beatnik API URLs', () => {
    expect(api.handle('GET', 'assets/mock/json/server-state.json', null)).toBeNull();
    expect(api.handle('GET', 'http://192.168.1.151:1780/jsonrpc', null)).toBeNull();
    expect(api.handle('GET', 'http://192.168.1.151:8080/api/system/info', null)).toBeNull();
  });

  it('starts updates with or without pre-releases and reports the channel in the status', () => {
    const plain = api.handle('POST', `${base}/update/all`, {})!.body as { targets: string[]; prerelease: boolean };
    expect(plain.targets).toEqual(['bleno', 'controller', 'raspotify', 'api']);
    expect(plain.prerelease).toBeFalse();

    const beta = api.handle('POST', `${base}/update/api?prerelease=true`, {})!.body as { prerelease: boolean };
    expect(beta.prerelease).toBeTrue();
    const status = api.handle('GET', `${base}/update/status`, null)!.body as { targets: { target: string; prerelease?: boolean }[] };
    expect(status.targets.find(t => t.target === 'api')?.prerelease).toBeTrue();
    expect(status.targets.find(t => t.target === 'controller')?.prerelease).toBeUndefined();
  });

  it('answers on the legacy port 3000 too', () => {
    expect(api.handle('GET', 'http://192.168.1.151:3000/api/system/info', null)?.status).toBe(200);
  });

  it('answers hardware, system, snapcast and update reads', () => {
    for (const path of ['hardware/hats', 'hardware/status', 'hardware/camilla/configs', 'system/info', 'snapcast/status', 'update/status', 'update/versions']) {
      const response = api.handle('GET', `${base}/${path}`, null)!;
      expect(response.status).withContext(path).toBe(200);
      expect(response.body).withContext(path).toBeTruthy();
    }
    const info = api.handle('GET', `${base}/system/info`, null)!.body as { totalRam: number; freeRam: number };
    expect(info.totalRam).toBeLessThan(100_000); // MB, not bytes
  });

  it('keeps changes per device for the session', () => {
    api.handle('PUT', `${base}/hardware/camilla/configs/default`, { fileName: 'loudness.yml' });
    api.handle('POST', `${base}/hardware/apply`, { hatId: 'hifiberry-amp2' });
    api.handle('POST', `${base}/snapcast/enable`, {});

    const status = api.handle('GET', `${base}/hardware/status`, null)!.body as { camillaConfigFile: string; currentConfig: { id: string } };
    expect(status.camillaConfigFile).toBe('loudness.yml');
    expect(status.currentConfig.id).toBe('hifiberry-amp2');
    expect(api.handle('GET', `${base}/snapcast/status`, null)!.body).toEqual({ active: true, enabled: true });

    // another device is independent
    const other = api.handle('GET', 'http://10.0.0.7:3000/api/hardware/camilla/configs/default', null)!.body as { fileName: string };
    expect(DEMO_PLAYBACK_CONFIGS).toContain(other.fileName);
  });

  it('answers unknown endpoints with 404', () => {
    expect(api.handle('DELETE', `${base}/hardware/everything`, null)!.status).toBe(404);
  });

  it('reads and writes the Shairport Sync settings', () => {
    const url = 'http://10.0.0.5:4410/api/snapcast/shairport/config';
    const get = api.handle('GET', url, null)!.body as { settings: Record<string, unknown>; editable: object };
    expect(Object.keys(get.editable)).toContain('volume_range_db');

    const put = api.handle('PUT', url, { volume_range_db: 60, ignore_volume_control: null })!;
    expect(put.status).toBe(200);
    expect((put.body as { settings: Record<string, unknown> }).settings).toEqual(jasmine.objectContaining({ volume_range_db: 60 }));
    expect((put.body as { settings: Record<string, unknown> }).settings['ignore_volume_control']).toBeUndefined();

    expect(api.handle('PUT', url, { volume_range_db: 10 })!.status).toBe(400);
    expect(api.handle('PUT', url, { name: 'x' })!.status).toBe(400);
  });
});
