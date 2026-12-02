import { TestBed } from '@angular/core/testing';
import { firstValueFrom, filter, take } from 'rxjs';
import { CamillaDspService } from '../camilla-dsp.service';
import { DemoModeService } from './demo-mode.service';

describe('CamillaDspService in demo mode', () => {
  let service: CamillaDspService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    TestBed.inject(DemoModeService).enabled.set(true);
    service = TestBed.inject(CamillaDspService);
  });

  afterEach(() => service.disconnect());

  it('connects without a websocket and answers commands', async () => {
    service.connect('ws://10.0.0.9:1234');
    await firstValueFrom(service.connectionStatus$.pipe(filter(s => s === 'Connected'), take(1)));

    const reply = firstValueFrom(service.messages$.pipe(filter(m => !!m.GetVolume), take(1)));
    service.sendCommand('GetVolume');
    expect((await reply).GetVolume.result).toBe('Ok');

    const levels = firstValueFrom(service.signalLevels$.pipe(take(1)));
    service.startLevelUpdates(20);
    expect((await levels).playback_rms.length).toBe(2);
  });
});
