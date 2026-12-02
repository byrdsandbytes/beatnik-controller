import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { computed, Injectable, OnDestroy, signal } from '@angular/core';
import {
  catchError,
  concatMap,
  debounceTime,
  defer,
  EMPTY,
  finalize,
  map,
  Observable,
  Subject,
  Subscription,
  tap,
  throwError,
  timeout,
  TimeoutError,
} from 'rxjs';
import {
  clampToParameter,
  cloneEqSettings,
  EqSettings,
  getActiveFlow,
  isEqSettings,
} from '../model/louder-esp32-eq.model';

export const DEFAULT_ESP32_DEVICE_IP = '192.168.1.72';
/**
 * Debounce for slider-driven writes. The device's own web UI uses 300ms; each write goes over I2C
 * to the TAS5805M, so we match it rather than the 180ms from the original spec.
 */
export const ESP32_EQ_DEBOUNCE_MS = 300;
/** Unreachable LAN devices should fail fast. */
export const ESP32_EQ_TIMEOUT_MS = 5000;

/**
 * Talks to the DSP flow API of a Louder-ESP32 (esparagus-snapclient), the same way the device's own web UI does:
 * - read:          GET  /capabilities?tab=dsp
 * - switch flow:   POST /post?param=dspFlow&value=<enum_value>
 * - set parameter: POST /post?param=<key>&value=<int>   (applies to the active flow)
 *
 * Writes are sent one at a time (the ESP32's HTTP server is small) through a single queue,
 * so a flow switch can't overtake pending parameter writes of the previous flow.
 */
@Injectable({ providedIn: 'root' })
export class LouderEsp32EqService implements OnDestroy {

  // --- State ---
  readonly deviceIp = signal<string>(DEFAULT_ESP32_DEVICE_IP);
  readonly baseUrl = computed(() => this.normalizeUrl(this.deviceIp()));
  /** The device's own web UI (DSP is one of its tabs). */
  readonly nativeDspUiUrl = computed(() => `${this.baseUrl()}/`);

  readonly settings = signal<EqSettings | null>(null);
  readonly activeFlow = computed(() => getActiveFlow(this.settings()));

  /** Loading settings from the device. */
  readonly loading = signal(false);
  /** Writes queued or in flight. */
  readonly saving = computed(() => this.pendingWrites() > 0);
  readonly error = signal<string | null>(null);

  private readonly pendingWrites = signal(0);
  /** Parameter values changed by sliders, not yet sent (key → value). */
  private pendingParameters = new Map<string, number>();
  private readonly parameterChanges$ = new Subject<void>();
  private readonly writeQueue$ = new Subject<Observable<unknown>>();
  private readonly subscriptions = new Subscription();

  constructor(private http: HttpClient) {
    // All writes run strictly one after another. Errors are caught per write so the queue keeps running.
    this.subscriptions.add(
      this.writeQueue$.pipe(concatMap(write => write.pipe(catchError(() => EMPTY)))).subscribe()
    );
    // Slider changes update local state immediately; the device write is debounced.
    this.subscriptions.add(
      this.parameterChanges$.pipe(debounceTime(ESP32_EQ_DEBOUNCE_MS)).subscribe(() => this.flushPendingParameters())
    );
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  /**
   * Changes the target device. Accepts "1.2.3.4", "host.local" or "http://1.2.3.4/".
   * Loads its DSP flows unless `load` is false (e.g. when another tab needs the device first).
   */
  setDeviceIp(ip: string, load = true): void {
    const host = this.stripProtocol(ip);
    if (!host) {
      this.error.set('Please enter the IP address or hostname of the device.');
      return;
    }
    this.deviceIp.set(host);
    this.settings.set(null);
    this.pendingParameters.clear();
    this.error.set(null);
    if (load) {
      this.loadSettings().subscribe({ error: () => { /* surfaced via error() */ } });
    }
  }

  loadSettings(): Observable<EqSettings> {
    return defer(() => {
      this.loading.set(true);
      return this.http.get<unknown>(`${this.baseUrl()}/capabilities`, { params: { tab: 'dsp' } }).pipe(
        timeout(ESP32_EQ_TIMEOUT_MS),
        map(body => {
          if (!isEqSettings(body)) {
            throw new UnexpectedResponseError();
          }
          return body;
        }),
        tap(settings => {
          this.settings.set(settings);
          this.error.set(null);
        }),
        catchError(err => this.handleError(err, 'load the DSP settings')),
        finalize(() => this.loading.set(false)),
      );
    });
  }

  /** Switches the DSP flow (sent right away, after any pending parameter writes). */
  selectFlow(enumValue: number): void {
    const current = this.settings();
    if (!current || current.active_flow === enumValue) {
      return;
    }
    if (!current.flows.some(flow => flow.enum_value === enumValue)) {
      this.error.set(`Unknown DSP flow ${enumValue}.`);
      return;
    }
    // Pending slider values belong to the previous flow: send them before switching.
    this.flushPendingParameters();
    this.settings.set({ ...cloneEqSettings(current), active_flow: enumValue });
    this.enqueueWrite('dspFlow', enumValue, 'switch the DSP flow');
  }

  /**
   * Updates a parameter of the active flow optimistically (clamped, rounded like the device UI)
   * and schedules a debounced write. The firmware applies parameters to the active flow only.
   */
  updateParameter(flowEnumValue: number, paramKey: string, value: number): void {
    const current = this.settings();
    if (!current || current.active_flow !== flowEnumValue || !Number.isFinite(value)) {
      return;
    }
    const param = getActiveFlow(current)?.parameters.find(p => p.key === paramKey);
    if (!param) {
      return;
    }
    const next = Math.round(clampToParameter(param, value));
    if (next === param.current) {
      return;
    }
    this.setLocalParameter(paramKey, next);
    this.pendingParameters.set(paramKey, next);
    this.parameterChanges$.next();
  }

  /** Resets one parameter of the active flow to its default (debounced like a slider change). */
  resetParameter(flowEnumValue: number, paramKey: string): void {
    const param = this.activeFlow()?.parameters.find(p => p.key === paramKey);
    if (param) {
      this.updateParameter(flowEnumValue, paramKey, param.default);
    }
  }

  /** Resets all parameters of the active flow to their defaults and sends them right away. */
  resetFlowToDefaults(flowEnumValue: number): void {
    const flow = this.activeFlow();
    if (!flow || flow.enum_value !== flowEnumValue) {
      return;
    }
    for (const param of flow.parameters) {
      if (param.current !== param.default) {
        this.setLocalParameter(param.key, param.default);
        this.pendingParameters.set(param.key, param.default);
      }
    }
    this.flushPendingParameters();
  }

  // --- internals ---

  private setLocalParameter(paramKey: string, value: number): void {
    const next = cloneEqSettings(this.settings()!);
    const param = getActiveFlow(next)!.parameters.find(p => p.key === paramKey)!;
    param.current = value;
    this.settings.set(next);
  }

  private flushPendingParameters(): void {
    const entries = [...this.pendingParameters.entries()];
    this.pendingParameters.clear();
    for (const [key, value] of entries) {
      this.enqueueWrite(key, value, 'save the DSP setting');
    }
  }

  /** Queues `POST /post?param=<key>&value=<value>` (no body, like the device's own UI). */
  private enqueueWrite(param: string, value: number, action: string): void {
    this.pendingWrites.update(n => n + 1);
    const write = defer(() =>
      this.http.post(`${this.baseUrl()}/post`, null, {
        params: new HttpParams().set('param', param).set('value', String(value)),
        responseType: 'text',
      })
    ).pipe(
      timeout(ESP32_EQ_TIMEOUT_MS),
      tap(() => this.error.set(null)),
      catchError(err => this.handleError(err, action)),
      finalize(() => this.pendingWrites.update(n => n - 1)),
    );
    this.writeQueue$.next(write);
  }

  private normalizeUrl(ip: string): string {
    return `http://${this.stripProtocol(ip)}`;
  }

  private stripProtocol(ip: string): string {
    return (ip ?? '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  }

  private handleError(err: unknown, action: string): Observable<never> {
    let message: string;
    if (err instanceof UnexpectedResponseError) {
      message = `Device ${this.deviceIp()} answered, but not with DSP flows. Is it a Louder-ESP32 with esparagus-snapclient?`;
    } else if (err instanceof TimeoutError) {
      message = `Device ${this.deviceIp()} did not respond within ${ESP32_EQ_TIMEOUT_MS / 1000}s. Could not ${action}.`;
    } else if (err instanceof HttpErrorResponse && err.status === 0) {
      message = `Device ${this.deviceIp()} is not reachable. Could not ${action}.`;
    } else if (err instanceof HttpErrorResponse) {
      message = `Could not ${action} (HTTP ${err.status}${err.statusText ? ' ' + err.statusText : ''}).`;
    } else {
      message = `Could not ${action}.`;
    }
    console.error('LouderEsp32EqService:', message, err);
    this.error.set(message);
    return throwError(() => err);
  }
}

class UnexpectedResponseError extends Error {
  constructor() {
    super('Unexpected response format');
  }
}
