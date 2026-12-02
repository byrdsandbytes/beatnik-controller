import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { EqSchemaGroup, EqSchemaParam } from 'src/app/model/louder-esp32-equalizer.model';
import { ControlStyleService } from 'src/app/services/control-style.service';
import { LouderEsp32EqualizerService } from 'src/app/services/louder-esp32-equalizer.service';
import { CamillaRangeSliderModule } from '../camilla-dsp/camilla-range-slider/camilla-range-slider-module';
import { RotaryKnobModule } from '../camilla-dsp/rotary-knob/rotary-knob.module';
import { BandFaderComponent } from './band-fader/band-fader.component';

/** Faders show one tick per step; beyond this many steps a plain slider is used. */
const MAX_FADER_STEPS = 60;

/**
 * Renders the Louder-ESP32 equalizer from its `/api/eq/schema` in the CamillaDSP style:
 * mode, channel gain (Lines / Rotary), presets and the 15-band graphic EQ.
 * Faders write on release; knobs write debounced.
 */
@Component({
  selector: 'app-esp32-equalizer-panel',
  standalone: true,
  imports: [IonicModule, FormsModule, CamillaRangeSliderModule, RotaryKnobModule, BandFaderComponent],
  templateUrl: './esp32-equalizer-panel.component.html',
  styleUrls: ['./esp32-equalizer-panel.component.scss'],
})
export class Esp32EqualizerPanelComponent {
  readonly eq = inject(LouderEsp32EqualizerService);
  readonly controls = inject(ControlStyleService);

  /** Collapsed state for collapsible groups, by group name. */
  private collapsed = new Map<string, boolean>();

  value(param: EqSchemaParam): number | null {
    return this.eq.values()[param.key] ?? null;
  }

  isUnavailable(param: EqSchemaParam): boolean {
    return this.value(param) === null;
  }

  formatValue(param: EqSchemaParam): string {
    const value = this.value(param);
    if (value === null) {
      return 'n/a';
    }
    const text = param.decimals !== undefined ? value.toFixed(param.decimals) : String(value);
    const sign = param.unit === 'dB' && value > 0 ? '+' : '';
    return `${sign}${text}${param.unit ? ' ' + param.unit : ''}`;
  }

  /** "16000 Hz" → "16k", "1250 Hz" → "1.25k", "80 Hz" → "80": fits 15 faders on a phone. */
  shortLabel(param: EqSchemaParam): string {
    const text = param.label || param.name;
    const hz = /^(\d+(?:\.\d+)?)\s*Hz$/i.exec(text);
    if (!hz) {
      return text;
    }
    const f = Number(hz[1]);
    return f >= 1000 ? `${Number((f / 1000).toFixed(2))}k` : String(f);
  }

  /** Groups with sliders other than EQ bands get the Lines / Rotary switch. */
  hasRangeControls(group: EqSchemaGroup): boolean {
    return group.layout !== 'eq-bands' && group.parameters.some(p => p.type === 'range');
  }

  useFader(param: EqSchemaParam): boolean {
    const min = param.min ?? 0;
    const max = param.max ?? 100;
    const step = param.step ?? 1;
    return step > 0 && (max - min) / step <= MAX_FADER_STEPS;
  }

  onPreview(param: EqSchemaParam, event: Event): void {
    this.eq.previewValue(param, Number((event as CustomEvent<{ value: unknown }>).detail?.value));
  }

  onCommit(param: EqSchemaParam, event: Event): void {
    this.eq.commitValue(param, Number((event as CustomEvent<{ value: unknown }>).detail?.value));
  }

  resetParam(param: EqSchemaParam): void {
    if (param.default !== undefined && this.value(param) !== param.default) {
      this.eq.commitValue(param, param.default);
    }
  }

  isFlat(group: EqSchemaGroup): boolean {
    return group.parameters.every(p => p.default === undefined || this.value(p) === p.default);
  }

  flatten(group: EqSchemaGroup): void {
    this.eq.resetGroup(group.parameters);
  }

  isCollapsed(group: EqSchemaGroup): boolean {
    return this.collapsed.get(group.name) ?? !!group.collapsed;
  }

  toggle(group: EqSchemaGroup): void {
    if (group.collapsible) {
      this.collapsed.set(group.name, !this.isCollapsed(group));
    }
  }
}
