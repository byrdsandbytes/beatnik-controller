import { Injectable, OnDestroy, signal } from '@angular/core';

/**
 * Browser Fullscreen API (hides the browser UI, e.g. Safari on an iPad on the wall).
 * Not available everywhere (e.g. iPhone Safari, some WebViews): check `available` before offering it.
 */
@Injectable({ providedIn: 'root' })
export class FullscreenService implements OnDestroy {
  readonly available = typeof document !== 'undefined' && !!document.fullscreenEnabled;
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
