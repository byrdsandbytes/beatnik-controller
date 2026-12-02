import { Component, effect, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { DspParameter } from 'src/app/model/louder-esp32-eq.model';
import { LouderEsp32EqService } from 'src/app/services/louder-esp32-eq.service';

/**
 * DSP flow selector and dynamic parameter sliders for a Louder-ESP32.
 * All state lives in LouderEsp32EqService; this component only renders it.
 */
@Component({
  selector: 'app-esp32-eq-panel',
  standalone: true,
  imports: [IonicModule, FormsModule],
  templateUrl: './esp32-eq-panel.component.html',
  styleUrls: ['./esp32-eq-panel.component.scss'],
})
export class Esp32EqPanelComponent {
  readonly eq = inject(LouderEsp32EqService);

  /** Text field value; applied with Connect. */
  ipInput = this.eq.deviceIp();

  constructor() {
    // Keep the input in sync when the device is changed from outside (e.g. route param).
    effect(() => { this.ipInput = this.eq.deviceIp(); });
  }

  connect(): void {
    this.eq.setDeviceIp(this.ipInput);
  }

  onFlowChange(value: unknown): void {
    const enumValue = Number(value);
    if (Number.isFinite(enumValue)) {
      this.eq.selectFlow(enumValue);
    }
  }

  onParameterInput(flowEnumValue: number, param: DspParameter, event: Event): void {
    const value = (event as CustomEvent<{ value: number }>).detail?.value;
    if (typeof value === 'number') {
      this.eq.updateParameter(flowEnumValue, param.key, value);
    }
  }

  resetParameter(flowEnumValue: number, param: DspParameter): void {
    this.eq.resetParameter(flowEnumValue, param.key);
  }

  resetFlow(flowEnumValue: number): void {
    this.eq.resetFlowToDefaults(flowEnumValue);
  }

  formatValue(param: DspParameter): string {
    const sign = param.unit === 'dB' && param.current > 0 ? '+' : '';
    return `${sign}${param.current} ${param.unit}`;
  }

  isDefault(param: DspParameter): boolean {
    return param.current === param.default;
  }
}
