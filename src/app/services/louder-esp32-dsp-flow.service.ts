import { HttpClient, HttpParams } from '@angular/common/http';
import { computed, inject, Injectable, OnDestroy, signal } from '@angular/core';
import { debounceTime, finalize, map, Observable, Subject, Subscription, tap } from 'rxjs';
import {
  clampToParameter,
  cloneDspFlowSettings,
  DspFlowSettings,
  getActiveFlow,
  isDspFlowSettings,
} from '../model/louder-esp32-dsp-flow.model';
import { ESP32_DEBOUNCE_MS, Esp32ResponseFormatError, LouderEsp32DeviceService } from './louder-esp32-device.service';

/**
 * DSP flows of a Louder-ESP32 (esparagus-snapclient), the same way the device's own web UI uses them:
 * - read:          GET  /capabilities?tab=dsp
 * - switch flow:   POST /post?param=dspFlow&value=<enum_value>
 * - set parameter: POST /post?param=<key>&value=<int>   (applies to the active flow)
 *
 * Requests go through LouderEsp32DeviceService (one queue for the whole device).
 */
@Injectable({ providedIn: 'root' })
export class LouderEsp32DspFlowService implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly device = inject(LouderEsp32DeviceService);

  readonly settings = signal<DspFlowSettings | null>(null);
  readonly activeFlow = computed(() => getActiveFlow(this.settings()));
  readonly loading = signal(false);

  /** Parameter values changed by sliders, not yet sent (key → value). */
  private pendingParameters = new Map<string, number>();
  private readonly parameterChanges$ = new Subject<void>();
  private readonly subscriptions = new Subscription();

  constructor() {
    // Slider changes update local state immediately; the device write is debounced.
    this.subscriptions.add(
      this.parameterChanges$.pipe(debounceTime(ESP32_DEBOUNCE_MS)).subscribe(() => this.flushPendingParameters())
    );
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  /** Forgets the loaded flows and unsent slider values (e.g. when switching to another device). */
  reset(): void {
    this.settings.set(null);
    this.pendingParameters.clear();
  }

  loadSettings(): Observable<DspFlowSettings> {
    return this.device.request('load the DSP settings', baseUrl => {
      this.loading.set(true);
      return this.http.get<unknown>(`${baseUrl}/capabilities`, { params: { tab: 'dsp' } }).pipe(
        map(body => {
          if (!isDspFlowSettings(body)) {
            throw new Esp32ResponseFormatError('DSP flows');
          }
          return body;
        }),
        tap(settings => this.settings.set(settings)),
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
      this.device.error.set(`Unknown DSP flow ${enumValue}.`);
      return;
    }
    // Pending slider values belong to the previous flow: send them before switching.
    this.flushPendingParameters();
    this.settings.set({ ...cloneDspFlowSettings(current), active_flow: enumValue });
    this.write('dspFlow', enumValue, 'switch the DSP flow');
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
    const next = cloneDspFlowSettings(this.settings()!);
    const param = getActiveFlow(next)!.parameters.find(p => p.key === paramKey)!;
    param.current = value;
    this.settings.set(next);
  }

  private flushPendingParameters(): void {
    const entries = [...this.pendingParameters.entries()];
    this.pendingParameters.clear();
    for (const [key, value] of entries) {
      this.write(key, value, 'save the DSP setting');
    }
  }

  /** `POST /post?param=<key>&value=<value>` without a body, like the device's own UI. */
  private write(param: string, value: number, action: string): void {
    this.device.request(action, baseUrl =>
      this.http.post(`${baseUrl}/post`, null, {
        params: new HttpParams().set('param', param).set('value', String(value)),
        responseType: 'text',
      }), { write: true });
  }
}
