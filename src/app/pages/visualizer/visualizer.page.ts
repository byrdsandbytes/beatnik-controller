import { Component, computed, ElementRef, HostListener, OnDestroy, signal, ViewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Preferences } from '@capacitor/preferences';
import { AlertController, NavController } from '@ionic/angular';
import { distinctUntilChanged, map, Subscription } from 'rxjs';
import { artistText } from 'src/app/model/stream-display';
import { UserPreference } from 'src/app/enum/user-preference.enum';
import { CamillaDspService, ConnectionStatus } from 'src/app/services/camilla-dsp.service';
import { FullscreenService } from 'src/app/services/fullscreen.service';
import { KioskService } from 'src/app/services/kiosk.service';
import { SnapcastService } from 'src/app/services/snapcast.service';
import { SynthTrack } from './synth-scene';
import { levelsToSample, MUSTARD, VISUALIZER_SCENES, VisualizerEngine, VisualizerScene } from './visualizer-engine';

export type VisualizerMode = VisualizerScene | 'auto';

export const VISUALIZER_MODES: { value: VisualizerMode; label: string }[] = [
  { value: 'lava', label: 'Lava' },
  { value: 'lamp', label: 'Lamp' },
  { value: 'waves', label: 'Waves' },
  { value: 'synth', label: 'Synth' },
  { value: 'rails', label: 'Rails' },
  { value: 'auto', label: 'Auto' },
];

/** How long a scene stays in "Auto" mode. */
export const AUTO_SCENE_MS = 60_000;
/** Level polling interval (CamillaDSP has no push). */
const LEVEL_INTERVAL_MS = 40;
const CONTROLS_TIMEOUT_MS = 3500;
/** Two taps within this time and distance count as a double tap. */
const DOUBLE_TAP_MS = 350;
const DOUBLE_TAP_PX = 40;

/** Easter egg answer to "What does a brushed drum sound like?" */
export function isTrainAnswer(answer: unknown): boolean {
  return typeof answer === 'string' && /^trains?$/i.test(answer.trim());
}

/**
 * Fullscreen music visualizer driven by CamillaDSP's signal levels: `/visualizer?url=ws://<device>:1234&group=<id>`.
 * With a Snapcast group the Synth scene also shows the song playing in that room (artist, title, album).
 * Scenes: Lava, Lamp (a lava lamp), Waves, Synth (80s synthwave), Rails (a train ride: drum hits become passing telegraph poles),
 * or Auto (slow crossfading cycle). The choice is saved in the user preferences.
 *
 * Easter egg: Rails is hidden until unlocked. In fullscreen on the Waves scene, double tap a mustard wave
 * and answer the riddle ("train"); the unlock is saved as `trainEgg`.
 */
@Component({
  selector: 'app-visualizer',
  templateUrl: './visualizer.page.html',
  styleUrls: ['./visualizer.page.scss'],
  standalone: false,
})
export class VisualizerPage implements OnDestroy {
  @ViewChild('canvas', { static: true }) canvasRef!: ElementRef<HTMLCanvasElement>;

  readonly url = this.route.snapshot.queryParamMap.get('url') || 'ws://beatnik-server.local:1234';
  /** The room (Snapcast group) whose song is shown, if any. */
  readonly groupId = this.route.snapshot.queryParamMap.get('group');
  readonly trainEgg = signal(false);
  readonly modes = computed(() => VISUALIZER_MODES.filter(m => m.value !== 'rails' || this.trainEgg()));
  readonly mode = signal<VisualizerMode>('auto');
  readonly scene = signal<VisualizerScene>('lava');
  readonly connection = signal<ConnectionStatus>('Disconnected');
  readonly controlsVisible = signal(true);

  engine?: VisualizerEngine;
  private running = false;
  private animationFrame = 0;
  private resizeObserver?: ResizeObserver;
  private subscriptions = new Subscription();
  private acquired = false;
  private autoTimer?: ReturnType<typeof setInterval>;
  private controlsTimer?: ReturnType<typeof setTimeout>;
  private lastTap?: { at: number; x: number; y: number };
  private riddleOpen = false;

  constructor(
    private route: ActivatedRoute,
    private camilla: CamillaDspService,
    private navController: NavController,
    private alertController: AlertController,
    private kiosk: KioskService,
    readonly fullscreen: FullscreenService,
    private snapcast: SnapcastService,
  ) { }

  ionViewDidEnter(): void {
    const canvas = this.canvasRef.nativeElement;
    this.engine = new VisualizerEngine(canvas);
    this.engine.calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.applyScene();
    this.observeSize(canvas);

    this.loadMode();
    this.connect();
    this.watchTrack();
    this.kiosk.enter();
    this.revealControls();
    this.start();
  }

  ionViewWillLeave(): void {
    this.cleanup();
  }

  ngOnDestroy(): void {
    this.cleanup();
  }

  // --- CamillaDSP ---

  private connect(): void {
    this.camilla.acquire(this.url);
    this.acquired = true;
    this.subscriptions.add(this.camilla.connectionStatus$.subscribe(status => {
      this.connection.set(status);
      if (status === 'Connected') {
        this.camilla.startLevelUpdates(LEVEL_INTERVAL_MS);
      }
    }));
    this.subscriptions.add(this.camilla.signalLevels$.subscribe(levels => {
      this.engine?.setLevels(levelsToSample(levels));
    }));
  }

  // --- Snapcast: the song playing in the room ---

  private watchTrack(): void {
    if (!this.groupId) {
      return;
    }
    this.subscriptions.add(this.snapcast.state$.pipe(
      map((state): SynthTrack | null => {
        const group = state?.server.groups.find(g => g.id === this.groupId);
        const stream = state?.server.streams.find(s => s.id === group?.stream_id);
        const meta = stream?.properties?.metadata;
        return meta?.title ? { artist: artistText(stream!), title: meta.title, album: meta.album ?? '' } : null;
      }),
      distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
    ).subscribe(track => this.engine?.synth.setTrack(track)));
  }

  // --- animation ---

  private start(): void {
    this.running = true;
    const loop = (now: number) => {
      if (!this.running) {
        return;
      }
      this.engine?.frame(now);
      this.animationFrame = requestAnimationFrame(loop);
    };
    this.animationFrame = requestAnimationFrame(loop);
  }

  private observeSize(canvas: HTMLCanvasElement): void {
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      this.engine?.resize(rect.width, rect.height, window.devicePixelRatio || 1);
    };
    resize();
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(resize);
      this.resizeObserver.observe(canvas);
    }
  }

  // --- scenes ---

  setMode(mode: VisualizerMode): void {
    this.mode.set(mode);
    Preferences.set({ key: UserPreference.VISUALIZER_MODE, value: mode })
      .catch(err => console.warn('VisualizerPage: could not save the mode', err));
    this.applyScene();
    this.revealControls();
  }

  private async loadMode(): Promise<void> {
    try {
      this.trainEgg.set((await Preferences.get({ key: UserPreference.TRAIN_EGG })).value === 'true');
      const { value } = await Preferences.get({ key: UserPreference.VISUALIZER_MODE });
      if (this.modes().some(m => m.value === value)) {
        this.mode.set(value as VisualizerMode);
        this.applyScene();
      }
    } catch {
      /* default: auto, no egg */
    }
  }

  /** Fixed scene, or start cycling in Auto. */
  private applyScene(): void {
    clearInterval(this.autoTimer);
    const mode = this.mode();
    if (mode === 'auto') {
      this.autoTimer = setInterval(() => this.nextScene(), AUTO_SCENE_MS);
    } else {
      this.setScene(mode);
    }
  }

  nextScene(): void {
    const scenes = VISUALIZER_SCENES.filter(scene => scene !== 'rails' || this.trainEgg());
    const index = scenes.indexOf(this.scene());
    this.setScene(scenes[(index + 1) % scenes.length]);
  }

  private setScene(scene: VisualizerScene): void {
    this.scene.set(scene);
    if (this.engine) {
      this.engine.scene = scene;
    }
  }

  // --- easter egg ---

  /** Double tap on a mustard wave (Waves scene, fullscreen) asks the riddle that unlocks Rails. */
  onCanvasTap(event: PointerEvent): void {
    const now = performance.now();
    const tap = { at: now, x: event.clientX, y: event.clientY };
    const last = this.lastTap;
    this.lastTap = tap;
    const isDoubleTap = !!last && now - last.at < DOUBLE_TAP_MS
      && Math.hypot(tap.x - last.x, tap.y - last.y) < DOUBLE_TAP_PX;
    if (!isDoubleTap || this.trainEgg() || this.riddleOpen || this.scene() !== 'waves') {
      return;
    }
    this.lastTap = undefined;
    // In the browser only in fullscreen; the native app has no Fullscreen API and is always fullscreen
    if (this.fullscreen.available && !this.fullscreen.active()) {
      return;
    }
    const rect = this.canvasRef.nativeElement.getBoundingClientRect();
    if (this.engine?.waveColorAt(tap.x - rect.left, tap.y - rect.top) === MUSTARD) {
      this.askRiddle();
    }
  }

  private async askRiddle(): Promise<void> {
    this.riddleOpen = true;
    const alert = await this.alertController.create({
      header: 'A riddle',
      message: 'What does a brushed drum sound like?',
      inputs: [{ name: 'answer', type: 'text', placeholder: 'Your answer', attributes: { autocapitalize: 'off', autocorrect: 'off' } }],
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        { text: 'Answer', handler: (data: { answer?: string }) => { this.answerRiddle(data?.answer); } },
      ],
    });
    alert.onDidDismiss().then(() => (this.riddleOpen = false));
    await alert.present();
  }

  /** Right answer: Rails appears (and starts), and stays unlocked. */
  answerRiddle(answer: unknown): boolean {
    if (!isTrainAnswer(answer)) {
      return false;
    }
    this.trainEgg.set(true);
    Preferences.set({ key: UserPreference.TRAIN_EGG, value: 'true' })
      .catch(err => console.warn('VisualizerPage: could not save the easter egg', err));
    this.setMode('rails');
    return true;
  }

  // --- controls ---

  @HostListener('pointermove')
  @HostListener('pointerdown')
  @HostListener('keydown')
  revealControls(): void {
    this.controlsVisible.set(true);
    clearTimeout(this.controlsTimer);
    this.controlsTimer = setTimeout(() => this.controlsVisible.set(false), CONTROLS_TIMEOUT_MS);
  }

  close(): void {
    this.fullscreen.exit();
    this.navController.back();
  }

  private cleanup(): void {
    this.running = false;
    cancelAnimationFrame(this.animationFrame);
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    clearInterval(this.autoTimer);
    clearTimeout(this.controlsTimer);
    this.subscriptions.unsubscribe();
    this.subscriptions = new Subscription();
    if (this.acquired) {
      this.camilla.release();
      this.acquired = false;
    }
    this.kiosk.exit();
  }
}
