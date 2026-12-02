import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { Preferences } from '@capacitor/preferences';
import { IonicModule, NavController } from '@ionic/angular';
import { firstValueFrom, of } from 'rxjs';
import { UserPreference } from 'src/app/enum/user-preference.enum';
import { SnapCastServerStatusResponse } from 'src/app/model/snapcast.model';
import { SnapcastService } from 'src/app/services/snapcast.service';
import { NowPlayingPage } from './now-playing.page';

const STATE = {
  server: {
    streams: [
      { id: 'AirPlay', status: 'playing', uri: { scheme: 'airplay', query: { name: 'AirPlay' } },
        properties: { metadata: { title: 'A Man In Need', artist: ['Richard & Linda Thompson'], album: 'Shoot Out the Lights',
          artData: { data: 'AAAA', extension: 'jpg' } } } },
      { id: 'Line', status: 'idle', uri: { scheme: 'alsa', query: { name: 'Turntable' } }, properties: { metadata: {} } },
    ],
    groups: [
      { id: 'living', name: 'Living Room', stream_id: 'AirPlay', clients: [{ connected: true, config: { name: 'sp.1' }, host: {} }] },
      { id: 'garage', name: 'Garage', stream_id: 'Line', clients: [{ connected: false, config: { name: 'sp.9' }, host: {} }] },
    ],
  },
} as unknown as SnapCastServerStatusResponse;

describe('NowPlayingPage', () => {
  let fixture: ComponentFixture<NowPlayingPage>;
  let page: NowPlayingPage;
  let route: { snapshot: { paramMap: ReturnType<typeof convertToParamMap> } };
  let nav: jasmine.SpyObj<NavController>;

  beforeEach(() => {
    route = { snapshot: { paramMap: convertToParamMap({ id: 'living' }) } };
    nav = jasmine.createSpyObj<NavController>('NavController', ['navigateBack']);
    TestBed.configureTestingModule({
      declarations: [NowPlayingPage],
      imports: [IonicModule.forRoot()],
      providers: [
        { provide: ActivatedRoute, useValue: route },
        { provide: SnapcastService, useValue: { state$: of(STATE), serverHost: '10.0.0.2' } },
        { provide: NavController, useValue: nav },
      ],
    });
    fixture = TestBed.createComponent(NowPlayingPage);
    page = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => page.ngOnDestroy());

  it("shows the room's current track and cover", async () => {
    const view = (await firstValueFrom(page.view$!))!;

    expect(view.room).toBe('Living Room');
    expect(view.playing).toBeTrue();
    expect(view.title).toBe('A Man In Need');
    expect(view.artist).toBe('Richard & Linda Thompson');
    expect(view.hasCover).toBeTrue();
    expect(view.cover).toBe('data:image/jpeg;base64,AAAA');
  });

  it('shows an offline room without cover', async () => {
    route.snapshot.paramMap = convertToParamMap({ id: 'garage' });
    page.ngOnInit();
    const view = (await firstValueFrom(page.view$!))!;

    expect(view.online).toBeFalse();
    expect(view.playing).toBeFalse();
    expect(view.hasCover).toBeFalse();
    expect(view.streamName).toBe('Turntable');
  });

  it('reports an unknown room', async () => {
    route.snapshot.paramMap = convertToParamMap({ id: 'nope' });
    page.ngOnInit();

    expect(await firstValueFrom(page.view$!)).toBeNull();
  });

  it('closes back to the room', () => {
    page.close();

    expect(nav.navigateBack).toHaveBeenCalledWith(['/devices', 'living']);
  });

  it('hides the controls again after a while', () => {
    jasmine.clock().install();
    try {
      page.revealControls();
      expect(page.controlsVisible()).toBeTrue();
      jasmine.clock().tick(4000);
      expect(page.controlsVisible()).toBeFalse();
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('switches to cover only and remembers it', async () => {
    await Preferences.remove({ key: UserPreference.NOW_PLAYING_COVER_ONLY });
    expect(page.coverOnly()).toBeFalse();

    page.toggleCoverOnly();
    expect(page.coverOnly()).toBeTrue();
    await new Promise(resolve => setTimeout(resolve));
    expect((await Preferences.get({ key: UserPreference.NOW_PLAYING_COVER_ONLY })).value).toBe('true');

    // A new page instance picks the saved choice up again.
    const again = TestBed.createComponent(NowPlayingPage).componentInstance;
    again.ngOnInit();
    await new Promise(resolve => setTimeout(resolve));
    expect(again.coverOnly()).toBeTrue();
    again.ngOnDestroy();

    await Preferences.remove({ key: UserPreference.NOW_PLAYING_COVER_ONLY });
  });

  it('switches the background and remembers it', async () => {
    await Preferences.remove({ key: UserPreference.NOW_PLAYING_BACKGROUND });
    expect(page.background()).toBe('ambient');

    page.setBackground('black');
    expect(page.background()).toBe('black');
    await new Promise(resolve => setTimeout(resolve));
    expect((await Preferences.get({ key: UserPreference.NOW_PLAYING_BACKGROUND })).value).toBe('black');

    const again = TestBed.createComponent(NowPlayingPage).componentInstance;
    again.ngOnInit();
    await new Promise(resolve => setTimeout(resolve));
    expect(again.background()).toBe('black');
    again.ngOnDestroy();

    await Preferences.remove({ key: UserPreference.NOW_PLAYING_BACKGROUND });
  });

  it('ignores an unknown saved background', async () => {
    await Preferences.set({ key: UserPreference.NOW_PLAYING_BACKGROUND, value: 'neon' });

    const again = TestBed.createComponent(NowPlayingPage).componentInstance;
    again.ngOnInit();
    await new Promise(resolve => setTimeout(resolve));
    expect(again.background()).toBe('ambient');
    again.ngOnDestroy();

    await Preferences.remove({ key: UserPreference.NOW_PLAYING_BACKGROUND });
  });

  it('offers ambient, dark, black and light', () => {
    expect(page.backgrounds.map(b => b.value)).toEqual(['ambient', 'dark', 'black', 'light']);

    page.setBackground('light');
    expect(page.background()).toBe('light');
  });
});
