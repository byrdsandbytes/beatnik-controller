import { HttpErrorResponse } from '@angular/common/http';
import { computed, Injectable, OnDestroy, signal } from '@angular/core';
import {
  AsyncSubject,
  catchError,
  concatMap,
  defer,
  EMPTY,
  finalize,
  Observable,
  Subject,
  Subscription,
  tap,
  timeout,
  TimeoutError,
} from 'rxjs';

export const DEFAULT_ESP32_DEVICE_IP = '192.168.1.72';
/** Unreachable LAN devices should fail fast. */
export const ESP32_TIMEOUT_MS = 5000;
/**
 * Debounce for controls that report every step while dragging. The device's own web UI uses 300ms;
 * every write goes over I2C to the TAS5805M.
 */
export const ESP32_DEBOUNCE_MS = 300;

/** Thrown by request work when the device answered with something we don't understand. */
export class Esp32ResponseFormatError extends Error {
  /** @param expected e.g. "DSP flows" → "…answered, but not with DSP flows." */
  constructor(readonly expected: string) {
    super(`Unexpected response format (expected ${expected})`);
  }
}

export interface Esp32RequestOptions {
  /** Counts towards `saving` (writes) instead of being a read. */
  write?: boolean;
  /** Overall timeout for the work (default ESP32_TIMEOUT_MS), e.g. longer for several sequential requests. */
  timeoutMs?: number;
}

/**
 * The Louder-ESP32 a page is talking to, and the single gateway for all HTTP requests to it.
 *
 * The ESP32's HTTP server is easily overwhelmed (it stopped responding during development), so every
 * request from every feature (DSP flows, equalizer) goes through ONE queue and runs strictly one at a time.
 */
@Injectable({ providedIn: 'root' })
export class LouderEsp32DeviceService implements OnDestroy {
  readonly deviceIp = signal<string>(DEFAULT_ESP32_DEVICE_IP);
  readonly baseUrl = computed(() => `http://${this.deviceIp()}`);
  /** The device's own web UI. */
  readonly webUiUrl = computed(() => `${this.baseUrl()}/`);

  /** Last request error (any feature); cleared by the next successful request. */
  readonly error = signal<string | null>(null);
  /** Writes queued or in flight. */
  readonly saving = computed(() => this.pendingWrites() > 0);

  private readonly pendingWrites = signal(0);
  private readonly queue$ = new Subject<Observable<unknown>>();
  private readonly subscriptions = new Subscription();

  constructor() {
    // Failures are handled per request, so the queue keeps running.
    this.subscriptions.add(
      this.queue$.pipe(concatMap(job => job.pipe(catchError(() => EMPTY)))).subscribe()
    );
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  /**
   * Switches to another device. Accepts "1.2.3.4", "host.local" or "http://1.2.3.4/".
   * Returns false (and sets `error`) for an empty address. Callers reset and reload their own data.
   */
  setDeviceIp(ip: string): boolean {
    const host = stripProtocol(ip);
    if (!host) {
      this.error.set('Please enter the IP address or hostname of the device.');
      return false;
    }
    this.deviceIp.set(host);
    this.error.set(null);
    return true;
  }

  /**
   * Queues a request to the device and returns its result.
   *
   * - Runs after all previously queued requests have finished, whether or not the result is subscribed to.
   * - `work` gets the base URL captured at enqueue time, so a request queued for one device never goes to another.
   * - Times out after `options.timeoutMs` (default ESP32_TIMEOUT_MS). Errors set `error` (with `action` in the message) and are re-emitted.
   */
  request<T>(action: string, work: (baseUrl: string) => Observable<T>, options: Esp32RequestOptions = {}): Observable<T> {
    const baseUrl = this.baseUrl();
    const ip = this.deviceIp();
    const result = new AsyncSubject<T>();
    if (options.write) {
      this.pendingWrites.update(n => n + 1);
    }
    this.queue$.next(defer(() => work(baseUrl)).pipe(
      timeout(options.timeoutMs ?? ESP32_TIMEOUT_MS),
      tap({
        next: value => result.next(value),
        complete: () => {
          this.error.set(null);
          result.complete();
        },
      }),
      catchError(err => {
        const message = describeError(err, ip, action);
        console.error('LouderEsp32DeviceService:', message, err);
        this.error.set(message);
        result.error(err);
        return EMPTY;
      }),
      finalize(() => {
        if (options.write) {
          this.pendingWrites.update(n => n - 1);
        }
      }),
    ));
    return result.asObservable();
  }
}

function stripProtocol(ip: string): string {
  return (ip ?? '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
}

function describeError(err: unknown, ip: string, action: string): string {
  if (err instanceof Esp32ResponseFormatError) {
    return `Device ${ip} answered, but not with ${err.expected}. Is it a Louder-ESP32 with esparagus-snapclient?`;
  }
  if (err instanceof TimeoutError) {
    return `Device ${ip} did not respond within ${ESP32_TIMEOUT_MS / 1000}s. Could not ${action}.`;
  }
  if (err instanceof HttpErrorResponse && err.status === 0) {
    return `Device ${ip} is not reachable. Could not ${action}.`;
  }
  if (err instanceof HttpErrorResponse) {
    return `Could not ${action} (HTTP ${err.status}${err.statusText ? ' ' + err.statusText : ''}).`;
  }
  return `Could not ${action}.`;
}
