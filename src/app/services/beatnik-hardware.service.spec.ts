import { HttpClientTestingModule } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { BeatnikHardwareService } from './beatnik-hardware.service';

describe('BeatnikHardwareService', () => {
  let service: BeatnikHardwareService;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(BeatnikHardwareService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
