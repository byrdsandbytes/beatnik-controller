import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';

import { VolumePresetsService } from './volume-presets.service';

describe('VolumePresetsService', () => {
  let service: VolumePresetsService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient()] });
    service = TestBed.inject(VolumePresetsService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
