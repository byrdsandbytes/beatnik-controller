import { Injectable, signal } from '@angular/core';

/**
 * Whether the app runs in demo mode (no real devices). While enabled:
 * - SnapcastService shows the mock server state and doesn't connect to a real server,
 * - DemoApiInterceptor answers all Beatnik API requests (ports 4410 and 3000) from a demo device,
 * - CamillaDspService talks to a demo CamillaDSP instead of a websocket.
 * Not persisted: demo mode ends when the app restarts or via "Exit Demo Mode".
 */
@Injectable({ providedIn: 'root' })
export class DemoModeService {
  readonly enabled = signal(false);
}
