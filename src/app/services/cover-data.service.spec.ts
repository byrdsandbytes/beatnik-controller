import { TestBed } from '@angular/core/testing';

import { COVER_PLACEHOLDER, CoverDataService } from './cover-data.service';

describe('CoverDataService', () => {
  let service: CoverDataService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(CoverDataService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('coverSrc', () => {
    it('prefers embedded art', () => {
      const src = service.coverSrc({ artData: { data: 'AAAA', extension: 'jpg' }, artUrl: 'http://x/a.jpg' }, '10.0.0.2');
      expect(src).toBe('data:image/jpeg;base64,AAAA');
    });

    it("points Snapcast's image cache at the server the app is connected to", () => {
      const src = service.coverSrc({ artUrl: 'http://beatnik-server:1780/__image_cache?name=6ecadcd8.jpg' }, '192.168.1.50');
      expect(src).toBe('http://192.168.1.50:1780/__image_cache?name=6ecadcd8.jpg');
    });

    it('treats an empty cache name as no cover', () => {
      expect(service.coverSrc({ artData: { data: '', extension: '' }, artUrl: 'http://beatnik-server:1780/__image_cache?name=' }, '10.0.0.2'))
        .toBe(COVER_PLACEHOLDER);
    });

    it('keeps external art URLs as they are', () => {
      expect(service.coverSrc({ artUrl: 'https://i.scdn.co/image/abc' }, '10.0.0.2')).toBe('https://i.scdn.co/image/abc');
    });

    it('falls back to the placeholder', () => {
      expect(service.coverSrc(undefined)).toBe(COVER_PLACEHOLDER);
      expect(service.coverSrc({ artUrl: 'not a url' })).toBe(COVER_PLACEHOLDER);
    });
  });
});
