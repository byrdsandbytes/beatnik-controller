import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import { BeatnikApiService, BEATNIK_API_PORTS } from './beatnik-api.service';

describe('BeatnikApiService', () => {
  let service: BeatnikApiService;
  let http: HttpClient;
  let backend: HttpTestingController;

  const info = (host: string) => firstValueFrom(
    service.request(host, api => http.get<{ hostname: string }>(`${api}/system/info`))
  );

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(BeatnikApiService);
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('tries 4410 before 3000', () => {
    expect(BEATNIK_API_PORTS).toEqual([4410, 3000]);
  });

  it('uses the first port when it answers and remembers it', async () => {
    const pending = info('192.168.1.5');
    backend.expectOne('http://192.168.1.5:4410/api/system/info').flush({ hostname: 'living' });
    expect((await pending).hostname).toBe('living');
    expect(service.getPort('192.168.1.5')).toBe(4410);
  });

  it('falls back to the legacy port when nothing answers on 4410', async () => {
    const pending = info('192.168.1.5');
    backend.expectOne('http://192.168.1.5:4410/api/system/info').error(new ProgressEvent('error'), { status: 0 });
    backend.expectOne('http://192.168.1.5:3000/api/system/info').flush({ hostname: 'legacy' });
    expect((await pending).hostname).toBe('legacy');
    expect(service.getPort('192.168.1.5')).toBe(3000);

    // The next request goes straight to the port that worked
    const next = info('192.168.1.5');
    backend.expectOne('http://192.168.1.5:3000/api/system/info').flush({ hostname: 'legacy' });
    await next;
  });

  it('passes HTTP errors on without trying another port', async () => {
    const pending = info('192.168.1.5');
    backend.expectOne('http://192.168.1.5:4410/api/system/info').flush({ error: 'nope' }, { status: 404, statusText: 'Not Found' });
    await expectAsync(pending).toBeRejectedWith(jasmine.objectContaining({ status: 404 }));
    backend.expectNone('http://192.168.1.5:3000/api/system/info');
  });

  it('fails with the last error when no port answers', async () => {
    const pending = info('192.168.1.5');
    backend.expectOne('http://192.168.1.5:4410/api/system/info').error(new ProgressEvent('error'), { status: 0 });
    backend.expectOne('http://192.168.1.5:3000/api/system/info').error(new ProgressEvent('error'), { status: 0 });
    await expectAsync(pending).toBeRejectedWith(jasmine.any(HttpErrorResponse));
    expect(service.getPort('192.168.1.5')).toBeUndefined();
  });

  it('tries the port mDNS reported first, whatever form the host is given in', async () => {
    service.setPort('beatnik-kitchen.local.', 5555);
    const pending = info('beatnik-kitchen.local');
    backend.expectOne('http://beatnik-kitchen.local:5555/api/system/info').flush({ hostname: 'kitchen' });
    expect((await pending).hostname).toBe('kitchen');
  });

  it('falls back to the default ports when the remembered port stops answering', async () => {
    service.setPort('192.168.1.5', 3000);
    const pending = info('192.168.1.5');
    backend.expectOne('http://192.168.1.5:3000/api/system/info').error(new ProgressEvent('error'), { status: 0 });
    backend.expectOne('http://192.168.1.5:4410/api/system/info').flush({ hostname: 'upgraded' });
    expect((await pending).hostname).toBe('upgraded');
    expect(service.getPort('192.168.1.5')).toBe(4410);
  });

  it('remembers the port of a discovered device under each of its addresses', () => {
    service.rememberService({ port: 4410, hosts: ['192.168.1.7', 'fe80::1'], hostname: 'beatnik-terrace.local.' });
    expect(service.getPort('192.168.1.7')).toBe(4410);
    expect(service.getPort('[fe80::1]')).toBe(4410);
    expect(service.getPort('beatnik-terrace.local')).toBe(4410);
  });

  it('ignores invalid ports', () => {
    service.setPort('192.168.1.5', 0);
    service.setPort('192.168.1.5', NaN);
    service.setPort('', 4410);
    expect(service.getPort('192.168.1.5')).toBeUndefined();
  });
});
