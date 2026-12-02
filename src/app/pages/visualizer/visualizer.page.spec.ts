import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { Preferences } from '@capacitor/preferences';
import { IonicModule, NavController } from '@ionic/angular';
import { BehaviorSubject, Subject } from 'rxjs';
import { UserPreference } from 'src/app/enum/user-preference.enum';
import { SignalLevels } from 'src/app/model/camilla-dsp.model';
import { CamillaDspService, ConnectionStatus } from 'src/app/services/camilla-dsp.service';
import { KioskService } from 'src/app/services/kiosk.service';
import { VisualizerPage } from './visualizer.page';

describe('VisualizerPage', () => {
  let fixture: ComponentFixture<VisualizerPage>;
  let page: VisualizerPage;
  let status$: BehaviorSubject<ConnectionStatus>;
  let levels$: Subject<SignalLevels>;
  let camilla: jasmine.SpyObj<CamillaDspService>;
  let kiosk: jasmine.SpyObj<KioskService>;

  beforeEach(async () => {
    await Preferences.remove({ key: UserPreference.VISUALIZER_MODE });
    status$ = new BehaviorSubject<ConnectionStatus>('Connecting');
    levels$ = new Subject<SignalLevels>();
    camilla = jasmine.createSpyObj<CamillaDspService>('CamillaDspService', ['acquire', 'release', 'startLevelUpdates']);
    Object.assign(camilla, { connectionStatus$: status$, signalLevels$: levels$ });
    kiosk = jasmine.createSpyObj<KioskService>('KioskService', ['enter', 'exit']);

    TestBed.configureTestingModule({
      declarations: [VisualizerPage],
      imports: [IonicModule.forRoot()],
      providers: [
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({ url: 'ws://10.0.0.9:1234' }) } } },
        { provide: CamillaDspService, useValue: camilla },
        { provide: KioskService, useValue: kiosk },
        { provide: NavController, useValue: jasmine.createSpyObj('NavController', ['back']) },
      ],
    });
    fixture = TestBed.createComponent(VisualizerPage);
    page = fixture.componentInstance;
    fixture.detectChanges();
    page.ionViewDidEnter();
  });

  afterEach(async () => {
    page.ngOnDestroy();
    await Preferences.remove({ key: UserPreference.VISUALIZER_MODE });
  });

  it('connects to CamillaDSP and polls levels once connected', () => {
    expect(camilla.acquire).toHaveBeenCalledWith('ws://10.0.0.9:1234');
    expect(camilla.startLevelUpdates).not.toHaveBeenCalled();

    status$.next('Connected');
    expect(camilla.startLevelUpdates).toHaveBeenCalled();
    expect(page.connection()).toBe('Connected');
    expect(kiosk.enter).toHaveBeenCalled();
  });

  it('feeds levels into the engine', () => {
    levels$.next({ playback_rms: [-6, -6], playback_peak: [-3, -3], capture_rms: [], capture_peak: [] });
    for (let i = 0; i < 20; i++) {
      page.engine!.updateSignal(0.05, i * 50);
    }

    // A steady loud level sits above the middle (adaptive: loud, but not moving)
    expect(page.engine!.level).toBeGreaterThan(0.5);
  });

  it('releases CamillaDSP and kiosk mode when leaving', () => {
    page.ionViewWillLeave();

    expect(camilla.release).toHaveBeenCalledTimes(1);
    expect(kiosk.exit).toHaveBeenCalled();

    page.ngOnDestroy(); // second cleanup must not release twice
    expect(camilla.release).toHaveBeenCalledTimes(1);
  });

  it('switches scenes, saves the choice, and cycles in auto', async () => {
    page.setMode('flower');
    expect(page.scene()).toBe('flower');
    expect(page.engine!.scene).toBe('flower');
    await new Promise(resolve => setTimeout(resolve));
    expect((await Preferences.get({ key: UserPreference.VISUALIZER_MODE })).value).toBe('flower');

    page.setMode('auto');
    page.nextScene();
    expect(page.scene()).toBe('waves');
  });
});
