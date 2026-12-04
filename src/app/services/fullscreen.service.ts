import { Injectable, OnDestroy, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';

/**
 * Browser Fullscreen API (hides the browser UI, e.g. Safari on an iPad on the wall).
 * Not available everywhere (e.g. iPhone Safari): check `available` before offering it.
 *
 * Never in the native apps: they already run edge to edge, and recent iOS WebViews do offer the API, but
 * the app layout doesn't recover after leaving it (page shrunk, white bars after navigating back).
 */
@Injectable({ providedIn: 'root' })
export class FullscreenService implements OnDestroy {
  readonly available = fullscreenAvailable(Capacitor.isNativePlatform());
  /** True while the page is in fullscreen (also when left with Esc / system gestures). */
  readonly active = signal(typeof document !== 'undefined' && !!document.fullscreenElement);

  private readonly onChange = () => this.active.set(!!document.fullscreenElement);

  constructor() {
    if (typeof document !== 'undefined') {
      document.addEventListener('fullscreenchange', this.onChange);
    }
  }

  ngOnDestroy(): void {
    document.removeEventListener('fullscreenchange', this.onChange);
  }

  toggle(): void {
    if (document.fullscreenElement) {
      this.exit();
    } else {
      document.documentElement.requestFullscreen?.()
        .catch(err => console.warn('FullscreenService: fullscreen refused', err));
    }
  }

  exit(): void {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => { /* already left */ });
    }
  }
}

/** Browser fullscreen can be offered: the API exists and we're not inside the native app. */
export function fullscreenAvailable(isNativeApp: boolean): boolean {
  return !isNativeApp && typeof document !== 'undefined' && !!document.fullscreenEnabled;
}
