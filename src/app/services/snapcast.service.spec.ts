import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { DemoModeService } from './demo/demo-mode.service';
import { SnapcastService } from './snapcast.service';

describe('SnapcastService', () => {
  let service: SnapcastService;
  let http: HttpTestingController;
  let demo: DemoModeService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(SnapcastService);
    http = TestBed.inject(HttpTestingController);
    demo = TestBed.inject(DemoModeService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('demo mode', () => {
    const mock = { server: { groups: [] as unknown[], streams: [] as unknown[], server: {} } };

    beforeEach(() => {
      service.mockServerState();
      http.expectOne('assets/mock/json/server-state.json').flush(mock);
    });

    it('turns demo mode on and shows the mock state', async () => {
      expect(demo.enabled()).toBeTrue();
      expect(await firstValueFrom(service.state$)).toEqual(jasmine.objectContaining({ server: jasmine.anything() }));
    });

    it('refreshes from the mock state instead of a server', async () => {
      expect(await firstValueFrom(service.refreshState())).toEqual(mock as never);
    });

    it('does not connect to a real server while in demo mode', async () => {
      const disconnect = spyOn(service, 'disconnect').and.callThrough();
      await service.connect('10.0.0.2');
      expect(disconnect).not.toHaveBeenCalled();
      expect(await firstValueFrom(service.state$)).not.toBeNull();
    });

    it('exits demo mode', () => {
      spyOn(service, 'connect').and.resolveTo();
      service.exitDemoMode();
      expect(demo.enabled()).toBeFalse();
      expect(service.connect).toHaveBeenCalled();
    });
  });
});
