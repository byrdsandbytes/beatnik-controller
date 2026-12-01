import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';

import { StreamPresetsService } from './stream-presets.service';

describe('StreamPresetsService', () => {
  let service: StreamPresetsService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient()] });
    service = TestBed.inject(StreamPresetsService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
