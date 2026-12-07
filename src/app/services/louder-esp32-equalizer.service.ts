import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, OnDestroy, signal } from '@angular/core';
import { catchError, finalize, map, Observable, of, switchMap, tap, timeout } from 'rxjs';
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
import {
  ESP32_DEBOUNCE_MS,
  ESP32_TIMEOUT_MS,
  Esp32ResponseFormatError,
  LouderEsp32DeviceService,
} from './louder-esp32-device.service';

/**
 * 15-band EQ of a Louder-ESP32:
 * - read:  GET /api/eq/schema, then GET /api/eq/settings (fallback values only)
 * - write: POST /api/eq/settings with `{ "<schema key>": value }`
 *
 * Like the device's own UI, values are written when a control is released (knobs: debounced).
 * Requests go through LouderEsp32DeviceService (one queue for the whole device).
 */
@Injectable({ providedIn: 'root' })
export class LouderEsp32EqualizerService implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly device = inject(LouderEsp32DeviceService);

  readonly schema = signal<EqSchema | null>(null);
  readonly settings = signal<EqRawSettings | null>(null);
  /** Current value per schema key, updated optimistically while the user drags. */
  readonly values = signal<Record<string, number | null>>({});

  readonly uiMode = computed(() => this.values()[EQ_UI_MODE_KEY] ?? 0);
  readonly visibleGroups = computed(() =>
    (this.schema()?.groups ?? []).filter(group => isGroupVisible(group, this.uiMode())));

  readonly loading = signal(false);

  private readonly debounceTimers = new Map<string, ReturnType<typeof setTimeout>>();

  ngOnDestroy(): void {
    this.clearTimers();
  }

  /** Forgets the loaded equalizer and pending knob writes (e.g. when switching to another device). */
  reset(): void {
    this.clearTimers();
    this.schema.set(null);
    this.settings.set(null);
    this.values.set({});
  }

  /**
   * Queues: schema, then settings (one after the other, never in parallel).
   * Settings are only a fallback for values, so their failure is tolerated.
   */
  load(): Observable<EqSchema> {
    return this.device.request('load the equalizer', baseUrl => {
      this.loading.set(true);
      return this.http.get<unknown>(`${baseUrl}/api/eq/schema`).pipe(
        map(body => {
          if (!isEqSchema(body)) {
            throw new Esp32ResponseFormatError('an equalizer schema');
          }
          return body;
        }),
        switchMap(schema => this.http.get<unknown>(`${baseUrl}/api/eq/settings`).pipe(
          timeout(ESP32_TIMEOUT_MS),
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
        }),
        map(({ schema }) => schema),
        finalize(() => this.loading.set(false)),
      );
    }, { timeoutMs: 2 * ESP32_TIMEOUT_MS });
  }

  /** Fire-and-forget load (errors are shown through the device's `error`). */
  reload(): void {
    this.load().subscribe({ error: () => { /* surfaced via device.error() */ } });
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
    this.device.request('save the equalizer setting', baseUrl =>
      this.http.post(`${baseUrl}/api/eq/settings`, { [param.key]: next }, { responseType: 'text' }), { write: true });
    if (param.key === EQ_UI_MODE_KEY) {
      this.reload();
    }
  }

  /**
   * For controls that report every step while dragging (rotary knob): shows the value at once and writes
   * it once the control has been still for ESP32_DEBOUNCE_MS.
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
    }, ESP32_DEBOUNCE_MS));
  }

  /** Resets every non-default parameter of a group (e.g. flatten all bands), one write each. */
  resetGroup(parameters: EqSchemaParam[]): void {
    for (const param of parameters) {
      if (param.default !== undefined && this.values()[param.key] !== param.default && !param.readonly) {
        this.commitValue(param, param.default);
      }
    }
  }

  private clearTimers(): void {
    this.debounceTimers.forEach(timer => clearTimeout(timer));
    this.debounceTimers.clear();
  }
}
