import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, OnDestroy, signal } from '@angular/core';
import {
  catchError,
  concatMap,
  defer,
  EMPTY,
  finalize,
  map,
  Observable,
  of,
  Subject,
  Subscription,
  switchMap,
  tap,
  throwError,
  timeout,
  TimeoutError,
} from 'rxjs';
import {
  buildValues,
  EQ_UI_MODE_KEY,
  EqRawSettings,
  EqSchema,
  EqSchemaParam,
  isEqRawSettings,
  isEqSchema,
  isGroupVisible,
  normalizeParamValue,
} from '../model/louder-esp32-equalizer.model';
import { ESP32_EQ_DEBOUNCE_MS, ESP32_EQ_TIMEOUT_MS, LouderEsp32EqService } from './louder-esp32-eq.service';

/**
 * 15-band EQ of a Louder-ESP32. Device address comes from LouderEsp32EqService (shared with the DSP flow tab).
 *
 * Like the device's own UI, values are written when a control is released, one `POST /api/eq/settings`
 * with a single key per change. All requests to the device (reads and writes) go through one queue,
 * one at a time, because the ESP32's HTTP server is easily overwhelmed.
 */
@Injectable({ providedIn: 'root' })
export class LouderEsp32EqualizerService implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly device = inject(LouderEsp32EqService);

  readonly schema = signal<EqSchema | null>(null);
  readonly settings = signal<EqRawSettings | null>(null);
  /** Current value per schema key, updated optimistically while the user drags. */
  readonly values = signal<Record<string, number | null>>({});

  readonly uiMode = computed(() => this.values()[EQ_UI_MODE_KEY] ?? 0);
  readonly visibleGroups = computed(() =>
    (this.schema()?.groups ?? []).filter(group => isGroupVisible(group, this.uiMode())));

  readonly loading = signal(false);
  readonly saving = computed(() => this.pendingWrites() > 0);
  readonly error = signal<string | null>(null);

  private readonly pendingWrites = signal(0);
  private readonly debounceTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly queue$ = new Subject<Observable<unknown>>();
  private readonly subscriptions = new Subscription();

  constructor() {
    this.subscriptions.add(
      this.queue$.pipe(concatMap(job => job.pipe(catchError(() => EMPTY)))).subscribe()
    );
  }

  ngOnDestroy(): void {
    this.debounceTimers.forEach(timer => clearTimeout(timer));
    this.subscriptions.unsubscribe();
  }

  private get baseUrl(): string {
    return this.device.baseUrl();
  }

  /** Loads schema, then settings (sequentially). Settings are only a fallback, so their failure is tolerated. */
  load(): Observable<EqSchema> {
    return defer(() => {
      this.loading.set(true);
      return this.http.get<unknown>(`${this.baseUrl}/api/eq/schema`).pipe(
        timeout(ESP32_EQ_TIMEOUT_MS),
        map(body => {
          if (!isEqSchema(body)) {
            throw new UnexpectedEqResponseError();
          }
          return body;
        }),
        switchMap(schema => this.http.get<unknown>(`${this.baseUrl}/api/eq/settings`).pipe(
          timeout(ESP32_EQ_TIMEOUT_MS),
          map(body => (isEqRawSettings(body) ? body : null)),
          catchError(err => {
            console.warn('LouderEsp32EqualizerService: settings not available, using schema values only', err);
            return of(null);
          }),
          map(settings => ({ schema, settings })),
        )),
        tap(({ schema, settings }) => {
          this.schema.set(schema);
          this.settings.set(settings);
          this.values.set(buildValues(schema, settings));
          this.error.set(null);
        }),
        map(({ schema }) => schema),
        catchError(err => this.handleError(err, 'load the equalizer')),
        finalize(() => this.loading.set(false)),
      );
    });
  }

  /** Loads through the request queue, so it never overlaps with writes. */
  reload(): void {
    this.queue$.next(this.load());
  }

  /** Clears loaded data (e.g. when switching to another device). */
  reset(): void {
    this.debounceTimers.forEach(timer => clearTimeout(timer));
    this.debounceTimers.clear();
    this.schema.set(null);
    this.settings.set(null);
    this.values.set({});
    this.error.set(null);
  }

  /** Local-only update while dragging (no request). */
  previewValue(param: EqSchemaParam, value: number): void {
    if (!Number.isFinite(value)) {
      return;
    }
    this.values.update(values => ({ ...values, [param.key]: normalizeParamValue(param, value) }));
  }

  /** Sets a value and writes it to the device. A mode change reloads the schema afterwards. */
  commitValue(param: EqSchemaParam, value: number): void {
    if (!Number.isFinite(value) || param.readonly) {
      return;
    }
    const next = param.type === 'enum' ? Math.round(value) : normalizeParamValue(param, value);
    this.values.update(values => ({ ...values, [param.key]: next }));
    this.enqueueWrite(param.key, next);
    if (param.key === EQ_UI_MODE_KEY) {
      this.reload();
    }
  }

  /**
   * For controls that report every step while dragging (rotary knob): shows the value at once and writes
   * it once the control has been still for ESP32_EQ_DEBOUNCE_MS.
   */
  setValueDebounced(param: EqSchemaParam, value: number): void {
    this.previewValue(param, value);
    clearTimeout(this.debounceTimers.get(param.key));
    this.debounceTimers.set(param.key, setTimeout(() => {
      this.debounceTimers.delete(param.key);
      const latest = this.values()[param.key];
      if (typeof latest === 'number') {
        this.commitValue(param, latest);
      }
    }, ESP32_EQ_DEBOUNCE_MS));
  }

  /** Resets every non-default parameter of a group (e.g. flatten all bands), one write each. */
  resetGroup(parameters: EqSchemaParam[]): void {
    for (const param of parameters) {
      if (param.default !== undefined && this.values()[param.key] !== param.default && !param.readonly) {
        this.commitValue(param, param.default);
      }
    }
  }

  private enqueueWrite(key: string, value: number): void {
    this.pendingWrites.update(n => n + 1);
    this.queue$.next(defer(() =>
      this.http.post(`${this.baseUrl}/api/eq/settings`, { [key]: value }, { responseType: 'text' })
    ).pipe(
      timeout(ESP32_EQ_TIMEOUT_MS),
      tap(() => this.error.set(null)),
      catchError(err => this.handleError(err, 'save the equalizer setting')),
      finalize(() => this.pendingWrites.update(n => n - 1)),
    ));
  }

  private handleError(err: unknown, action: string): Observable<never> {
    const ip = this.device.deviceIp();
    let message: string;
    if (err instanceof UnexpectedEqResponseError) {
      message = `Device ${ip} answered, but not with an equalizer schema.`;
    } else if (err instanceof TimeoutError) {
      message = `Device ${ip} did not respond within ${ESP32_EQ_TIMEOUT_MS / 1000}s. Could not ${action}.`;
    } else if (err instanceof HttpErrorResponse && err.status === 0) {
      message = `Device ${ip} is not reachable. Could not ${action}.`;
    } else if (err instanceof HttpErrorResponse) {
      message = `Could not ${action} (HTTP ${err.status}${err.statusText ? ' ' + err.statusText : ''}).`;
    } else {
      message = `Could not ${action}.`;
    }
    console.error('LouderEsp32EqualizerService:', message, err);
    this.error.set(message);
    return throwError(() => err);
  }
}

class UnexpectedEqResponseError extends Error {
  constructor() {
    super('Unexpected equalizer response format');
  }
}
