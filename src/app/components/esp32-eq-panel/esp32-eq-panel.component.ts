import { Component, inject } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { DspParameter } from 'src/app/model/louder-esp32-eq.model';
import { LouderEsp32EqService } from 'src/app/services/louder-esp32-eq.service';

/**
 * DSP flow selector and dynamic parameter sliders for a Louder-ESP32 (device header: Esp32DeviceCardComponent).
 * All state lives in LouderEsp32EqService; this component only renders it.
 */
@Component({
  selector: 'app-esp32-eq-panel',
  standalone: true,
  imports: [IonicModule],
  templateUrl: './esp32-eq-panel.component.html',
  styleUrls: ['./esp32-eq-panel.component.scss'],
})
export class Esp32EqPanelComponent {
  readonly eq = inject(LouderEsp32EqService);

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
