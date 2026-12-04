import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { StatusBar } from '@capacitor/status-bar';

type WakeLockSentinelLike = { release(): Promise<void> };
type WakeLockApi = { request(type: 'screen'): Promise<WakeLockSentinelLike> };

/**
 * "Kiosk" behaviour for always-on fullscreen views (Now Playing, Visualizer), e.g. an iPad on the wall:
 * keeps the screen awake (Screen Wake Lock API, where available) and hides the status bar in the native app.
 * Call enter() when the view appears and exit() when it goes away.
 */
@Injectable({ providedIn: 'root' })
export class KioskService {
  private active = false;
  private wakeLock: WakeLockSentinelLike | null = null;

  /** The browser releases the wake lock when the page is hidden; ask again when it comes back. */
  private readonly onVisibilityChange = () => {
    if (this.active && document.visibilityState === 'visible') {
      this.wakeLock = null;
      this.requestWakeLock();
    }
  };

  enter(): void {
    if (this.active) {
      return;
    }
    this.active = true;
    this.requestWakeLock();
    this.setStatusBarHidden(true);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  exit(): void {
    if (!this.active) {
      return;
    }
    this.active = false;
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.wakeLock?.release().catch(() => { /* already released */ });
    this.wakeLock = null;
    this.setStatusBarHidden(false);
  }

  private async requestWakeLock(): Promise<void> {
    const api = (navigator as Navigator & { wakeLock?: WakeLockApi }).wakeLock;
    if (!api || this.wakeLock) {
      return;
    }
    try {
      this.wakeLock = await api.request('screen');
    } catch (err) {
      console.warn('KioskService: screen wake lock not granted', err);
    }
  }

  private setStatusBarHidden(hidden: boolean): void {
    if (!Capacitor.isNativePlatform()) {
      return;
    }
    (hidden ? StatusBar.hide() : StatusBar.show()).catch(() => { /* not available on this platform */ });
  }
}
