import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { Preferences } from '@capacitor/preferences';
import { AlertController, IonicModule, NavController } from '@ionic/angular';
import { BehaviorSubject, of, Subject } from 'rxjs';
import { UserPreference } from 'src/app/enum/user-preference.enum';
import { SignalLevels } from 'src/app/model/camilla-dsp.model';
import { CamillaDspService, ConnectionStatus } from 'src/app/services/camilla-dsp.service';
import { KioskService } from 'src/app/services/kiosk.service';
import { MUSTARD } from './visualizer-engine';
import { isTrainAnswer, VisualizerPage } from './visualizer.page';
import { SnapcastService } from 'src/app/services/snapcast.service';

describe('VisualizerPage', () => {
  let fixture: ComponentFixture<VisualizerPage>;
  let page: VisualizerPage;
  let status$: BehaviorSubject<ConnectionStatus>;
  let levels$: Subject<SignalLevels>;
  let camilla: jasmine.SpyObj<CamillaDspService>;
  let kiosk: jasmine.SpyObj<KioskService>;
  let alertController: jasmine.SpyObj<AlertController>;

  beforeEach(async () => {
    await Preferences.remove({ key: UserPreference.VISUALIZER_MODE });
    await Preferences.remove({ key: UserPreference.TRAIN_EGG });
    alertController = jasmine.createSpyObj<AlertController>('AlertController', ['create']);
    alertController.create.and.resolveTo({
      present: () => Promise.resolve(),
      onDidDismiss: () => new Promise(() => { /* stays open */ }),
    } as unknown as HTMLIonAlertElement);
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
        { provide: AlertController, useValue: alertController },
        { provide: NavController, useValue: jasmine.createSpyObj('NavController', ['back']) },
        { provide: SnapcastService, useValue: { state$: of(null) } },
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
    await Preferences.remove({ key: UserPreference.TRAIN_EGG });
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
    page.setMode('lamp');
    expect(page.scene()).toBe('lamp');
    expect(page.engine!.scene).toBe('lamp');
    await new Promise(resolve => setTimeout(resolve));
    expect((await Preferences.get({ key: UserPreference.VISUALIZER_MODE })).value).toBe('lamp');

    page.setMode('auto');
    page.nextScene();
    expect(page.scene()).toBe('waves');
  });

  describe('train easter egg', () => {
    const tap = (x: number, y: number) => page.onCanvasTap({ clientX: x, clientY: y } as PointerEvent);

    it('hides Rails until unlocked, also in Auto', () => {
      expect(page.modes().map(m => m.value)).not.toContain('rails');
      page.setMode('auto');
      const seen = new Set<string>();
      for (let i = 0; i < 8; i++) {
        page.nextScene();
        seen.add(page.scene());
      }
      expect(seen.has('rails')).toBeFalse();
    });

    it('accepts "train" / "trains" only', () => {
      expect(isTrainAnswer(' Train ')).toBeTrue();
      expect(isTrainAnswer('TRAINS')).toBeTrue();
      expect(isTrainAnswer('swish')).toBeFalse();
      expect(isTrainAnswer('trainspotting')).toBeFalse();
      expect(isTrainAnswer(undefined)).toBeFalse();
    });

    it('asks the riddle on a double tap on a mustard wave in the Waves scene', () => {
      page.setMode('waves');
      const rect = page.canvasRef.nativeElement.getBoundingClientRect();
      spyOn(page.engine!, 'waveColorAt').and.returnValue(MUSTARD);
      (page.fullscreen as { available: boolean }).available = false; // like the native app

      tap(rect.left + 10, rect.top + 10);
      expect(alertController.create).not.toHaveBeenCalled(); // a single tap does nothing
      tap(rect.left + 12, rect.top + 11);
      expect(alertController.create).toHaveBeenCalledTimes(1);
    });

    it('ignores double taps on other colours or other scenes', () => {
      (page.fullscreen as { available: boolean }).available = false; // like the native app
      const colour = spyOn(page.engine!, 'waveColorAt').and.returnValue('#2f7f78');
      page.setMode('waves');
      tap(10, 10);
      tap(10, 10);
      colour.and.returnValue(MUSTARD);
      page.setMode('lava');
      tap(10, 10);
      tap(10, 10);
      expect(alertController.create).not.toHaveBeenCalled();
    });

    it('unlocks Rails with the right answer and remembers it', async () => {
      expect(page.answerRiddle('swish')).toBeFalse();
      expect(page.trainEgg()).toBeFalse();

      expect(page.answerRiddle('train')).toBeTrue();
      expect(page.modes().map(m => m.value)).toContain('rails');
      expect(page.scene()).toBe('rails');
      await new Promise(resolve => setTimeout(resolve));
      expect((await Preferences.get({ key: UserPreference.TRAIN_EGG })).value).toBe('true');
    });
  });
});
