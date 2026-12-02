import { Component, ElementRef, HostListener, OnDestroy, signal, ViewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Preferences } from '@capacitor/preferences';
import { NavController } from '@ionic/angular';
import { Subscription } from 'rxjs';
import { UserPreference } from 'src/app/enum/user-preference.enum';
import { CamillaDspService, ConnectionStatus } from 'src/app/services/camilla-dsp.service';
import { FullscreenService } from 'src/app/services/fullscreen.service';
import { KioskService } from 'src/app/services/kiosk.service';
import { levelsToSample, VISUALIZER_SCENES, VisualizerEngine, VisualizerScene } from './visualizer-engine';

export type VisualizerMode = VisualizerScene | 'auto';

export const VISUALIZER_MODES: { value: VisualizerMode; label: string }[] = [
  { value: 'lava', label: 'Lava' },
  { value: 'flower', label: 'Flower' },
  { value: 'waves', label: 'Waves' },
  { value: 'rails', label: 'Rails' },
  { value: 'auto', label: 'Auto' },
];

/** How long a scene stays in "Auto" mode. */
export const AUTO_SCENE_MS = 60_000;
/** Level polling interval (CamillaDSP has no push). */
const LEVEL_INTERVAL_MS = 40;
const CONTROLS_TIMEOUT_MS = 3500;

/**
 * Fullscreen music visualizer driven by CamillaDSP's signal levels: `/visualizer?url=ws://<device>:1234`.
 * Scenes: Lava, Flower, Waves, Rails (a train ride: drum hits become passing telegraph poles),
 * or Auto (slow crossfading cycle). The choice is saved in the user preferences.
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
  readonly modes = VISUALIZER_MODES;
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

  constructor(
    private route: ActivatedRoute,
    private camilla: CamillaDspService,
    private navController: NavController,
    private kiosk: KioskService,
    readonly fullscreen: FullscreenService,
  ) { }

  ionViewDidEnter(): void {
    const canvas = this.canvasRef.nativeElement;
    this.engine = new VisualizerEngine(canvas);
    this.engine.calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.applyScene();
    this.observeSize(canvas);

    this.loadMode();
    this.connect();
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

  private loadMode(): void {
    Preferences.get({ key: UserPreference.VISUALIZER_MODE })
      .then(({ value }) => {
        if (VISUALIZER_MODES.some(m => m.value === value)) {
          this.mode.set(value as VisualizerMode);
          this.applyScene();
        }
      })
      .catch(() => { /* default: auto */ });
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
    const index = VISUALIZER_SCENES.indexOf(this.scene());
    this.setScene(VISUALIZER_SCENES[(index + 1) % VISUALIZER_SCENES.length]);
  }

  private setScene(scene: VisualizerScene): void {
    this.scene.set(scene);
    if (this.engine) {
      this.engine.scene = scene;
    }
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
