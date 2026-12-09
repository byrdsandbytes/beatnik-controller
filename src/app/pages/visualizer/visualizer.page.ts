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
import { COVER_PLACEHOLDER, CoverDataService } from 'src/app/services/cover-data.service';
import { SynthTrack } from './synth-scene';
import { SignalLevels } from 'src/app/model/camilla-dsp.model';
import { levelsToSample, MUSTARD, TEAL, VISUALIZER_SCENES, VisualizerEngine, VisualizerScene } from './visualizer-engine';

export type VisualizerMode = VisualizerScene | 'auto';

export const VISUALIZER_MODES: { value: VisualizerMode; label: string }[] = [
  { value: 'vu', label: 'VU' },
  { value: 'lava', label: 'Lava' },
  { value: 'waves', label: 'Waves' },
  { value: 'vinyl', label: 'Vinyl' },
  { value: 'synth', label: 'Synth' },
  { value: 'rails', label: 'Rails' },
  { value: 'auto', label: 'Auto' },
];

/** Left / Right for stereo, otherwise numbered (CamillaDSP doesn't send channel names with the levels). */
export function channelName(index: number, count: number): string {
  if (count === 1) {
    return 'Mono';
  }
  if (count === 2) {
    return index ? 'Right' : 'Left';
  }
  return `Ch ${index + 1}`;
}

/** How long a scene stays in "Auto" mode. */
export const AUTO_SCENE_MS = 60_000;
/** Level polling interval (CamillaDSP has no push). */
const LEVEL_INTERVAL_MS = 40;
const CONTROLS_TIMEOUT_MS = 3500;
/** Two taps within this time and distance count as a double tap. */
const DOUBLE_TAP_MS = 350;
const DOUBLE_TAP_PX = 40;

/** Riddle answer to "What does a brushed drum sound like?" */
export function isTrainAnswer(answer: unknown): boolean {
  return typeof answer === 'string' && /^trains?$/i.test(answer.trim());
}

/** Riddle answer to "Who tells these waves how loud the music is?" ("CamillaDSP", spaces / hyphen / case don't matter). */
export function isCamillaAnswer(answer: unknown): boolean {
  return typeof answer === 'string' && /^camill?a[\s-]*dsp$/i.test(answer.trim());
}

/** A hidden scene: double tap a wave of its colour in the Waves scene and answer the riddle to unlock it. */
export interface SecretScene {
  scene: VisualizerScene;
  wave: string;
  question: string;
  isAnswer: (answer: unknown) => boolean;
  preference: UserPreference;
}

export const SECRET_SCENES: SecretScene[] = [
  { scene: 'rails', wave: MUSTARD, question: 'What does a brushed drum sound like?', isAnswer: isTrainAnswer, preference: UserPreference.RAILS_UNLOCKED },
  { scene: 'synth', wave: TEAL, question: 'Who tells these waves how loud the music is?', isAnswer: isCamillaAnswer, preference: UserPreference.SYNTH_UNLOCKED },
];
const HIDDEN_SCENES = SECRET_SCENES.map(secret => secret.scene);

/**
 * Fullscreen music visualizer driven by CamillaDSP's signal levels: `/visualizer?url=ws://<device>:1234&group=<id>`.
 * With a Snapcast group the song playing in that room is shown too: as a caption, on the record's label on Vinyl, and poster style on Synth.
 * Scenes: VU (the default: the app's VU meters, one per playback channel), Lava, Waves, Vinyl (an LP spinning, the artist on its label), Synth (80s synthwave), Rails (a train ride: drum hits become passing telegraph poles),
 * or Auto (slow crossfading cycle). The choice is saved in the user preferences.
 *
 * Hidden scenes: Rails and Synth stay hidden until unlocked. On the Waves scene, double tap a mustard wave
 * (Rails, answer "train") or the blue one (Synth, answer "CamillaDSP"); unlocks are saved as `railsUnlocked` / `synthUnlocked`.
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
  /** Hidden scenes the user has unlocked (see SECRET_SCENES). */
  readonly unlocked = signal<ReadonlySet<VisualizerScene>>(new Set());
  readonly modes = computed(() => VISUALIZER_MODES.filter(m => this.isAvailable(m.value)));
  readonly mode = signal<VisualizerMode>('vu');
  readonly scene = signal<VisualizerScene>('vu');
  readonly connection = signal<ConnectionStatus>('Disconnected');
  readonly controlsVisible = signal(true);
  /** Latest CamillaDSP levels, for the VU scene (the app's VU meters, one per playback channel). */
  private readonly levels = signal<SignalLevels | null>(null);
  readonly meters = computed(() => {
    const levels = this.levels();
    // Until the first levels arrive: two silent meters (Left / Right)
    const rms = levels?.playback_rms?.length ? levels.playback_rms : [-Infinity, -Infinity];
    const peak = levels?.playback_peak ?? [];
    return rms.map((value, i) => ({ label: channelName(i, rms.length), rms: value, peak: peak[i] ?? value }));
  });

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
    private covers: CoverDataService,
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
      if (this.scene() === 'vu') {
        this.levels.set(levels);
      }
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
        if (!meta?.title) {
          return null;
        }
        const cover = this.covers.coverSrc(meta, this.snapcast.serverHost);
        const art = cover && cover !== COVER_PLACEHOLDER ? cover : undefined;
        return { artist: artistText(stream!), title: meta.title, album: meta.album ?? '', art };
      }),
      distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
    ).subscribe(track => this.engine?.setTrack(track)));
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
      const unlocked = await Promise.all(SECRET_SCENES.map(async secret =>
        (await Preferences.get({ key: secret.preference })).value === 'true' ? [secret.scene] : []));
      this.unlocked.set(new Set(unlocked.flat()));
      const { value } = await Preferences.get({ key: UserPreference.VISUALIZER_MODE });
      if (this.modes().some(m => m.value === value)) {
        this.mode.set(value as VisualizerMode);
        this.applyScene();
      }
    } catch {
      /* default: VU, nothing unlocked */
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
    const scenes = VISUALIZER_SCENES.filter(scene => this.isAvailable(scene));
    const index = scenes.indexOf(this.scene());
    this.setScene(scenes[(index + 1) % scenes.length]);
  }

  private isAvailable(mode: VisualizerMode): boolean {
    return !HIDDEN_SCENES.includes(mode as VisualizerScene) || this.unlocked().has(mode as VisualizerScene);
  }

  private setScene(scene: VisualizerScene): void {
    this.scene.set(scene);
    if (this.engine) {
      this.engine.scene = scene;
    }
  }

  // --- hidden scenes ---

  /** Double tap on a wave (Waves scene) asks the riddle of the hidden scene with that colour, if still locked. */
  onCanvasTap(event: PointerEvent): void {
    const now = performance.now();
    const tap = { at: now, x: event.clientX, y: event.clientY };
    const last = this.lastTap;
    this.lastTap = tap;
    const isDoubleTap = !!last && now - last.at < DOUBLE_TAP_MS
      && Math.hypot(tap.x - last.x, tap.y - last.y) < DOUBLE_TAP_PX;
    if (!isDoubleTap || this.riddleOpen || this.scene() !== 'waves') {
      return;
    }
    this.lastTap = undefined;
    const rect = this.canvasRef.nativeElement.getBoundingClientRect();
    const colour = this.engine?.waveColorAt(tap.x - rect.left, tap.y - rect.top);
    const secret = SECRET_SCENES.find(s => s.wave === colour && !this.unlocked().has(s.scene));
    if (secret) {
      this.askRiddle(secret);
    }
  }

  private async askRiddle(secret: SecretScene): Promise<void> {
    this.riddleOpen = true;
    const alert = await this.alertController.create({
      header: 'A riddle',
      message: secret.question,
      inputs: [{ name: 'answer', type: 'text', placeholder: 'Your answer', attributes: { autocapitalize: 'off', autocorrect: 'off' } }],
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        { text: 'Answer', handler: (data: { answer?: string }) => { this.answerRiddle(secret.scene, data?.answer); } },
      ],
    });
    alert.onDidDismiss().then(() => (this.riddleOpen = false));
    await alert.present();
  }

  /** Right answer: the hidden scene appears (and starts), and stays unlocked. */
  answerRiddle(scene: VisualizerScene, answer: unknown): boolean {
    const secret = SECRET_SCENES.find(s => s.scene === scene);
    if (!secret?.isAnswer(answer)) {
      return false;
    }
    this.unlocked.set(new Set([...this.unlocked(), scene]));
    Preferences.set({ key: secret.preference, value: 'true' })
      .catch(err => console.warn('VisualizerPage: could not save the unlocked scene', err));
    this.setMode(scene);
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
