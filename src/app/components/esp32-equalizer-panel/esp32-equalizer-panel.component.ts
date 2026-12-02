import { Component, inject } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { EQ_UI_MODE_KEY, EqSchemaGroup, EqSchemaParam } from 'src/app/model/louder-esp32-equalizer.model';
import { LouderEsp32EqualizerService } from 'src/app/services/louder-esp32-equalizer.service';

/**
 * Renders the Louder-ESP32 equalizer from its `/api/eq/schema`: mode, channel gain, presets and
 * the 15-band graphic EQ (vertical sliders). Values are written when a control is released.
 */
@Component({
  selector: 'app-esp32-equalizer-panel',
  standalone: true,
  imports: [IonicModule],
  templateUrl: './esp32-equalizer-panel.component.html',
  styleUrls: ['./esp32-equalizer-panel.component.scss'],
})
export class Esp32EqualizerPanelComponent {
  readonly eq = inject(LouderEsp32EqualizerService);
  readonly modeKey = EQ_UI_MODE_KEY;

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

  // --- ion-range / ion-select / ion-input (ionInput = preview, ionChange = commit) ---

  onPreview(param: EqSchemaParam, event: Event): void {
    const value = Number((event as CustomEvent<{ value: unknown }>).detail?.value);
    this.eq.previewValue(param, value);
  }

  onCommit(param: EqSchemaParam, event: Event): void {
    const value = Number((event as CustomEvent<{ value: unknown }>).detail?.value);
    this.eq.commitValue(param, value);
  }

  // --- native vertical band sliders ---

  onBandInput(param: EqSchemaParam, event: Event): void {
    this.eq.previewValue(param, Number((event.target as HTMLInputElement).value));
  }

  onBandChange(param: EqSchemaParam, event: Event): void {
    this.eq.commitValue(param, Number((event.target as HTMLInputElement).value));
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
