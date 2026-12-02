import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { firstValueFrom, of } from 'rxjs';
import { SnapCastServerStatusResponse } from 'src/app/model/snapcast.model';
import { MopidyService } from 'src/app/services/mopidy.service';
import { SnapcastService } from 'src/app/services/snapcast.service';
import { rawStreamJson, StreamDetailsPage } from './stream-details.page';

const STATE = {
  server: {
    streams: [
      {
        id: 'Spotify', status: 'playing',
        uri: { scheme: 'spotify', query: { name: 'Spotify', codec: 'flac', sampleformat: '44100:16:2', chunk_ms: '20' } },
        properties: { canControl: true, canPlay: true, canPause: true, canGoNext: true, canGoPrevious: false, canSeek: false,
          metadata: { title: 'Fantastic Tomb', artist: ['Beatnik Sessions'], album: 'Late Night Grooves', duration: 350.56 } },
      },
      { id: 'AirPlay', status: 'idle', uri: { scheme: 'airplay', query: { name: 'AirPlay' } }, properties: { metadata: {} } },
    ],
    groups: [
      { id: 'g-office', name: 'Office', stream_id: 'AirPlay', clients: [{ connected: true, config: { name: 'amp.1' }, host: {} }] },
      { id: 'g-terrace', name: 'Terrace', stream_id: 'Spotify', clients: [{ connected: false, config: { name: 'gen.1' }, host: {} }] },
    ],
  },
} as unknown as SnapCastServerStatusResponse;

describe('StreamDetailsPage', () => {
  let component: StreamDetailsPage;
  let fixture: ComponentFixture<StreamDetailsPage>;
  let snapcast: jasmine.SpyObj<SnapcastService> & { state$: unknown; serverHost: string };
  let route: { snapshot: { paramMap: ReturnType<typeof convertToParamMap> } };

  beforeEach(() => {
    snapcast = Object.assign(
      jasmine.createSpyObj<SnapcastService>('SnapcastService', ['setGroupStream', 'controlStream']),
      { state$: of(STATE), serverHost: '10.0.0.2' },
    );
    snapcast.setGroupStream.and.returnValue(of(undefined));
    snapcast.controlStream.and.returnValue(of(undefined));

    route = { snapshot: { paramMap: convertToParamMap({ id: 'Spotify' }) } };

    TestBed.configureTestingModule({
      declarations: [StreamDetailsPage],
      imports: [IonicModule.forRoot()],
      providers: [
        { provide: SnapcastService, useValue: snapcast },
        { provide: MopidyService, useValue: { currentTrack$: of(null) } },
        { provide: ActivatedRoute, useValue: route },
      ],
    });
    fixture = TestBed.createComponent(StreamDetailsPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('builds the view for the stream in the route', async () => {
    const view = (await firstValueFrom(component.view$!))!;

    expect(view.name).toBe('Spotify');
    expect(view.isPlaying).toBeTrue();
    expect(view.albumLine).toBe('Late Night Grooves · 5:51');
    // Rooms playing this stream first, the others say what they play
    expect(view.rooms.map(r => [r.name, r.here, r.otherStream, r.online])).toEqual([
      ['Terrace', true, 'Spotify', false],
      ['Office', false, 'AirPlay', true],
    ]);
    expect(view.details).toContain({ label: 'Sample format', value: '44.1 kHz · 16 bit · 2 ch' });
  });

  it('switches a room to this stream with "Play here"', async () => {
    const view = (await firstValueFrom(component.view$!))!;

    await component.playInGroup(view.rooms[1], view.stream);

    expect(snapcast.setGroupStream).toHaveBeenCalledWith('g-office', 'Spotify');
  });

  it('sends playback commands to the stream', async () => {
    const view = (await firstValueFrom(component.view$!))!;

    await component.control(view.stream, 'next');

    expect(snapcast.controlStream).toHaveBeenCalledWith('Spotify', 'next');
  });

  it('reports an unknown stream as not found', async () => {
    route.snapshot.paramMap = convertToParamMap({ id: 'Nope' });
    component.ngOnInit();

    expect(await firstValueFrom(component.view$!)).toBeNull();
  });

  it('shortens embedded cover data in the raw JSON', () => {
    const json = rawStreamJson({
      id: 'S', properties: { metadata: { artData: { data: 'A'.repeat(4096), extension: 'png' }, title: 'T' } },
    } as never);

    expect(json).toContain('"data": "<base64 png, 3.0 kB>"');
    expect(json).toContain('"title": "T"');
    expect(json).not.toContain('AAAA');
  });
});
