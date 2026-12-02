import { TestBed } from '@angular/core/testing';
import { HTTP_INTERCEPTORS, HttpClient, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { DemoApiInterceptor } from './demo-api.interceptor';
import { DemoModeService } from './demo-mode.service';

describe('DemoApiInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let demo: DemoModeService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        { provide: HTTP_INTERCEPTORS, useClass: DemoApiInterceptor, multi: true },
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    demo = TestBed.inject(DemoModeService);
  });

  afterEach(() => backend.verify());

  it('passes requests through when demo mode is off', () => {
    http.get('http://10.0.0.2:3000/api/system/info').subscribe();
    backend.expectOne('http://10.0.0.2:3000/api/system/info').flush({});
  });

  it('answers Beatnik API requests itself in demo mode', async () => {
    demo.enabled.set(true);
    const info = await firstValueFrom(http.get<{ hostname: string }>('http://10.0.0.2:3000/api/system/info'));
    expect(info.hostname).toMatch(/^beatnik-/);
    backend.expectNone('http://10.0.0.2:3000/api/system/info');
  });

  it('still lets other requests through in demo mode', () => {
    demo.enabled.set(true);
    http.get('assets/speakers/speakers-data.json').subscribe();
    backend.expectOne('assets/speakers/speakers-data.json').flush({});
  });
});
