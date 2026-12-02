import { Component, HostListener, OnDestroy, OnInit, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { StatusBar } from '@capacitor/status-bar';
import { NavController } from '@ionic/angular';
import { map, Observable } from 'rxjs';
import { UserPreference } from 'src/app/enum/user-preference.enum';
import { Group, Stream } from 'src/app/model/snapcast.model';
import { artistText, groupName, isGroupOnline, sourceLabel, streamDuration, streamName } from 'src/app/model/stream-display';
import { COVER_PLACEHOLDER, CoverDataService } from 'src/app/services/cover-data.service';
import { FullscreenService } from 'src/app/services/fullscreen.service';
import { SnapcastService } from 'src/app/services/snapcast.service';

interface NowPlayingView {
  room: string;
  online: boolean;
  playing: boolean;
  source: string;
  streamName: string;
  cover: string;
  hasCover: boolean;
  title: string;
  artist: string;
  album: string;
}

export type NowPlayingBackground = 'ambient' | 'dark' | 'black' | 'light';

/** Background choices, in the order shown in the controls. */
export const NOW_PLAYING_BACKGROUNDS: { value: NowPlayingBackground; label: string }[] = [
  { value: 'ambient', label: 'Ambient' },
  { value: 'dark', label: 'Dark' },
  { value: 'black', label: 'Black' },
  { value: 'light', label: 'Light' },
];

/** How long the Close / Fullscreen buttons stay visible after a tap or mouse move. */
const CONTROLS_TIMEOUT_MS = 3500;
/** Burn-in protection for always-on wall displays: shift the content a few pixels every minute. */
const DRIFT_INTERVAL_MS = 60_000;
const DRIFT_MAX_PX = 10;

/**
 * Fullscreen "now playing" for one room (Snapcast group), e.g. for an iPad on the wall:
 * large cover on a blurred cover backdrop, track info, clock. Follows the room's stream live.
 * "Cover only" reduces it to just the centered album art; the background can be ambient (blurred cover),
 * dark, black or light. Both choices are saved in the user preferences.
 * Controls appear on tap and hide again; the screen is kept awake where the platform allows it.
 */
@Component({
  selector: 'app-now-playing',
  templateUrl: './now-playing.page.html',
  styleUrls: ['./now-playing.page.scss'],
  standalone: false,
})
export class NowPlayingPage implements OnInit, OnDestroy {
  groupId = '';
  view$?: Observable<NowPlayingView | null>;

  readonly now = signal(new Date());
  readonly controlsVisible = signal(true);
  /** Ultra minimal: only the centered album art. Saved in the user preferences. */
  readonly coverOnly = signal(false);
  /** Ambient (blurred cover), dark or black. Saved in the user preferences. */
  readonly background = signal<NowPlayingBackground>('ambient');
  readonly backgrounds = NOW_PLAYING_BACKGROUNDS;
  readonly drift = signal('translate(0px, 0px)');

  private clockTimer?: ReturnType<typeof setInterval>;
  private driftTimer?: ReturnType<typeof setInterval>;
  private controlsTimer?: ReturnType<typeof setTimeout>;
  private wakeLock: { release(): Promise<void> } | null = null;

  constructor(
    private route: ActivatedRoute,
    private snapcastService: SnapcastService,
    private coverDataService: CoverDataService,
    private navController: NavController,
    readonly fullscreen: FullscreenService,
  ) { }

  ngOnInit(): void {
    Preferences.get({ key: UserPreference.NOW_PLAYING_COVER_ONLY })
      .then(({ value }) => this.coverOnly.set(value === 'true'))
      .catch(() => { /* default: full view */ });
    Preferences.get({ key: UserPreference.NOW_PLAYING_BACKGROUND })
      .then(({ value }) => {
        if (NOW_PLAYING_BACKGROUNDS.some(option => option.value === value)) {
          this.background.set(value as NowPlayingBackground);
        }
      })
      .catch(() => { /* default: ambient */ });
    this.groupId = this.route.snapshot.paramMap.get('id') ?? '';
    const groupId = this.groupId;
    this.view$ = this.snapcastService.state$.pipe(
      map(state => {
        const group = state?.server?.groups?.find(g => g.id === groupId);
        if (!group) {
          return null;
        }
        const stream = state!.server.streams?.find(s => s.id === group.stream_id);
        return this.buildView(group, stream);
      })
    );
  }

  ionViewDidEnter(): void {
    this.clockTimer = setInterval(() => this.now.set(new Date()), 10_000);
    this.driftTimer = setInterval(() => this.shiftContent(), DRIFT_INTERVAL_MS);
    this.revealControls();
    this.requestWakeLock();
    this.setStatusBarHidden(true);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  ionViewWillLeave(): void {
    this.cleanup();
  }

  ngOnDestroy(): void {
    this.cleanup();
  }

  private buildView(group: Group, stream: Stream | undefined): NowPlayingView {
    const metadata = stream?.properties?.metadata;
    const cover = this.coverDataService.coverSrc(metadata, this.snapcastService.serverHost);
    return {
      room: groupName(group),
      online: isGroupOnline(group),
      playing: stream?.status === 'playing',
      source: stream ? sourceLabel(stream) : '',
      streamName: stream ? streamName(stream) : '',
      cover,
      hasCover: cover !== COVER_PLACEHOLDER,
      title: metadata?.title ?? '',
      artist: stream ? artistText(stream) : '',
      album: [metadata?.album, stream ? streamDuration(stream) : ''].filter(Boolean).join(' · '),
    };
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

  toggleCoverOnly(): void {
    const next = !this.coverOnly();
    this.coverOnly.set(next);
    Preferences.set({ key: UserPreference.NOW_PLAYING_COVER_ONLY, value: String(next) })
      .catch(err => console.warn('NowPlayingPage: could not save the cover-only preference', err));
    this.revealControls();
  }

  setBackground(background: NowPlayingBackground): void {
    this.background.set(background);
    Preferences.set({ key: UserPreference.NOW_PLAYING_BACKGROUND, value: background })
      .catch(err => console.warn('NowPlayingPage: could not save the background preference', err));
    this.revealControls();
  }

  close(): void {
    this.fullscreen.exit();
    this.navController.navigateBack(['/devices', this.groupId]);
  }

  toggleFullscreen(): void {
    this.fullscreen.toggle();
  }

  onCoverError(event: Event): void {
    this.coverDataService.onCoverImageError(event);
  }

  // --- wall display helpers ---

  private shiftContent(): void {
    const offset = () => Math.round((Math.random() * 2 - 1) * DRIFT_MAX_PX);
    this.drift.set(`translate(${offset()}px, ${offset()}px)`);
  }

  /** Keeps the screen on while the page is open (Screen Wake Lock API; silently unavailable elsewhere). */
  private async requestWakeLock(): Promise<void> {
    const wakeLockApi = (navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock;
    if (!wakeLockApi || this.wakeLock) {
      return;
    }
    try {
      this.wakeLock = await wakeLockApi.request('screen');
    } catch (err) {
      console.warn('NowPlayingPage: screen wake lock not granted', err);
    }
  }

  /** The browser releases the wake lock when the page is hidden; ask again when it comes back. */
  private readonly onVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      this.wakeLock = null;
      this.requestWakeLock();
    }
  };

  private setStatusBarHidden(hidden: boolean): void {
    if (!Capacitor.isNativePlatform()) {
      return;
    }
    (hidden ? StatusBar.hide() : StatusBar.show()).catch(() => { /* not available on this platform */ });
  }

  private cleanup(): void {
    clearInterval(this.clockTimer);
    clearInterval(this.driftTimer);
    clearTimeout(this.controlsTimer);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.wakeLock?.release().catch(() => { /* already released */ });
    this.wakeLock = null;
    this.setStatusBarHidden(false);
  }
}
