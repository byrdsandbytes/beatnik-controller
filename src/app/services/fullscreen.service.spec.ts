import { TestBed } from '@angular/core/testing';
import { FullscreenService, fullscreenAvailable } from './fullscreen.service';

describe('FullscreenService', () => {
  let service: FullscreenService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(FullscreenService);
  });

  it('follows the document fullscreen state', () => {
    const element = spyOnProperty(document, 'fullscreenElement', 'get').and.returnValue(document.documentElement);
    document.dispatchEvent(new Event('fullscreenchange'));
    expect(service.active()).toBeTrue();

    element.and.returnValue(null);
    document.dispatchEvent(new Event('fullscreenchange'));
    expect(service.active()).toBeFalse();
  });

  it('requests fullscreen, and exits when already in fullscreen', () => {
    const request = spyOn(document.documentElement, 'requestFullscreen').and.resolveTo();
    const exit = spyOn(document, 'exitFullscreen').and.resolveTo();
    const element = spyOnProperty(document, 'fullscreenElement', 'get').and.returnValue(null);

    service.toggle();
    expect(request).toHaveBeenCalled();

    element.and.returnValue(document.documentElement);
    service.toggle();
    expect(exit).toHaveBeenCalled();
  });

  it('is never offered inside the native app (it breaks the app layout there)', () => {
    spyOnProperty(document, 'fullscreenEnabled', 'get').and.returnValue(true);
    expect(fullscreenAvailable(true)).toBeFalse();
    expect(fullscreenAvailable(false)).toBeTrue();
  });
});
