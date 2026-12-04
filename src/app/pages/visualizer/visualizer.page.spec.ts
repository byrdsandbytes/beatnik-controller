import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { Preferences } from '@capacitor/preferences';
import { AlertController, IonicModule, NavController } from '@ionic/angular';
import { BehaviorSubject, of, Subject } from 'rxjs';
import { UserPreference } from 'src/app/enum/user-preference.enum';
import { SignalLevels } from 'src/app/model/camilla-dsp.model';
import { CamillaDspService, ConnectionStatus } from 'src/app/services/camilla-dsp.service';
import { KioskService } from 'src/app/services/kiosk.service';
import { MUSTARD, TEAL } from './visualizer-engine';
import { isCamillaAnswer, isTrainAnswer, VisualizerPage } from './visualizer.page';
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
    await Preferences.remove({ key: UserPreference.RAILS_UNLOCKED });
    await Preferences.remove({ key: UserPreference.SYNTH_UNLOCKED });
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
    await Preferences.remove({ key: UserPreference.RAILS_UNLOCKED });
    await Preferences.remove({ key: UserPreference.SYNTH_UNLOCKED });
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

  it('starts on the VU meters when no scene was chosen yet', () => {
    expect(page.mode()).toBe('vu');
    expect(page.scene()).toBe('vu');
    expect(page.modes()[0].value).toBe('vu');
  });

  it('switches scenes, saves the choice, and cycles in auto', async () => {
    page.setMode('lava');
    expect(page.scene()).toBe('lava');
    expect(page.engine!.scene).toBe('lava');
    await new Promise(resolve => setTimeout(resolve));
    expect((await Preferences.get({ key: UserPreference.VISUALIZER_MODE })).value).toBe('lava');

    page.setMode('auto');
    page.nextScene();
    expect(page.scene()).toBe('waves');
  });

  describe('hidden scenes', () => {
    const tap = (x: number, y: number) => page.onCanvasTap({ clientX: x, clientY: y } as PointerEvent);

    it('hides Rails and Synth until unlocked, also in Auto', () => {
      expect(page.modes().map(m => m.value)).not.toContain('rails');
      expect(page.modes().map(m => m.value)).not.toContain('synth');
      page.setMode('auto');
      const seen = new Set<string>();
      for (let i = 0; i < 8; i++) {
        page.nextScene();
        seen.add(page.scene());
      }
      expect(seen.has('rails')).toBeFalse();
      expect(seen.has('synth')).toBeFalse();
    });

    it('accepts "train" / "trains" only', () => {
      expect(isTrainAnswer(' Train ')).toBeTrue();
      expect(isTrainAnswer('TRAINS')).toBeTrue();
      expect(isTrainAnswer('swish')).toBeFalse();
      expect(isTrainAnswer('trainspotting')).toBeFalse();
      expect(isTrainAnswer(undefined)).toBeFalse();
    });

    it('accepts "CamillaDSP" however it is written', () => {
      expect(isCamillaAnswer('CamillaDSP')).toBeTrue();
      expect(isCamillaAnswer(' camilla dsp ')).toBeTrue();
      expect(isCamillaAnswer('Camilla-DSP')).toBeTrue();
      expect(isCamillaAnswer('camila dsp')).toBeTrue();
      expect(isCamillaAnswer('camilla')).toBeFalse();
      expect(isCamillaAnswer('snapcast')).toBeFalse();
      expect(isCamillaAnswer(undefined)).toBeFalse();
    });

    it('asks the Rails riddle on a double tap on a mustard wave in the Waves scene', async () => {
      page.setMode('waves');
      const rect = page.canvasRef.nativeElement.getBoundingClientRect();
      spyOn(page.engine!, 'waveColorAt').and.returnValue(MUSTARD);

      tap(rect.left + 10, rect.top + 10);
      expect(alertController.create).not.toHaveBeenCalled(); // a single tap does nothing
      tap(rect.left + 12, rect.top + 11);
      expect(alertController.create).toHaveBeenCalledTimes(1);
      expect(alertController.create.calls.mostRecent().args[0]!.message).toContain('brushed drum');
    });

    it('asks the Synth riddle on a double tap on the blue wave', () => {
      page.setMode('waves');
      spyOn(page.engine!, 'waveColorAt').and.returnValue(TEAL);

      tap(10, 10);
      tap(10, 10);
      expect(alertController.create).toHaveBeenCalledTimes(1);
      expect(alertController.create.calls.mostRecent().args[0]!.message).toContain('how loud');
    });

    it('works outside fullscreen too (mobile browsers)', () => {
      (page.fullscreen as { available: boolean }).available = true;
      spyOn(page.fullscreen, 'active').and.returnValue(false);
      page.setMode('waves');
      spyOn(page.engine!, 'waveColorAt').and.returnValue(TEAL);
      tap(10, 10);
      tap(10, 10);
      expect(alertController.create).toHaveBeenCalledTimes(1);
    });

    it('ignores double taps on other colours, other scenes, or scenes already unlocked', () => {
      const colour = spyOn(page.engine!, 'waveColorAt').and.returnValue('#7a8a3c');
      page.setMode('waves');
      tap(10, 10);
      tap(10, 10);
      colour.and.returnValue(MUSTARD);
      page.setMode('lava');
      tap(10, 10);
      tap(10, 10);
      page.answerRiddle('synth', 'camilladsp');
      page.setMode('waves');
      colour.and.returnValue(TEAL);
      tap(10, 10);
      tap(10, 10);
      expect(alertController.create).not.toHaveBeenCalled();
    });

    it('unlocks Rails with the right answer and remembers it', async () => {
      expect(page.answerRiddle('rails', 'swish')).toBeFalse();
      expect(page.unlocked().has('rails')).toBeFalse();

      expect(page.answerRiddle('rails', 'train')).toBeTrue();
      expect(page.modes().map(m => m.value)).toContain('rails');
      expect(page.modes().map(m => m.value)).not.toContain('synth');
      expect(page.scene()).toBe('rails');
      await new Promise(resolve => setTimeout(resolve));
      expect((await Preferences.get({ key: UserPreference.RAILS_UNLOCKED })).value).toBe('true');
    });

    it('unlocks Synth with "CamillaDSP" and remembers it', async () => {
      expect(page.answerRiddle('synth', 'train')).toBeFalse();
      expect(page.answerRiddle('synth', 'CamillaDSP')).toBeTrue();
      expect(page.modes().map(m => m.value)).toContain('synth');
      expect(page.scene()).toBe('synth');
      await new Promise(resolve => setTimeout(resolve));
      expect((await Preferences.get({ key: UserPreference.SYNTH_UNLOCKED })).value).toBe('true');
    });
  });
});
