import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { DspParameter } from 'src/app/model/louder-esp32-dsp-flow.model';
import { ControlStyleService } from 'src/app/services/control-style.service';
import { LouderEsp32DspFlowService } from 'src/app/services/louder-esp32-dsp-flow.service';
import { CamillaRangeSliderModule } from '../camilla-dsp/camilla-range-slider/camilla-range-slider-module';
import { RotaryKnobModule } from '../camilla-dsp/rotary-knob/rotary-knob.module';

/** Faders show one tick per step; beyond this many steps (e.g. Hz ranges) a plain slider is used. */
const MAX_FADER_STEPS = 60;

/**
 * DSP flow selector and parameter controls for a Louder-ESP32, styled like the CamillaDSP panel
 * (device header: Esp32DeviceCardComponent).
 */
@Component({
  selector: 'app-esp32-dsp-flow-panel',
  standalone: true,
  imports: [IonicModule, FormsModule, CamillaRangeSliderModule, RotaryKnobModule],
  templateUrl: './esp32-dsp-flow-panel.component.html',
  styleUrls: ['./esp32-dsp-flow-panel.component.scss'],
})
export class Esp32DspFlowPanelComponent {
  readonly flows = inject(LouderEsp32DspFlowService);
  readonly controls = inject(ControlStyleService);

  onFlowChange(value: unknown): void {
    const enumValue = Number(value);
    if (Number.isFinite(enumValue)) {
      this.flows.selectFlow(enumValue);
    }
  }

  /** From the fader / knob (writes are debounced in the service). */
  setParameter(flowEnumValue: number, param: DspParameter, value: number): void {
    this.flows.updateParameter(flowEnumValue, param.key, Number(value));
  }

  onParameterInput(flowEnumValue: number, param: DspParameter, event: Event): void {
    const value = (event as CustomEvent<{ value: number }>).detail?.value;
    if (typeof value === 'number') {
      this.flows.updateParameter(flowEnumValue, param.key, value);
    }
  }

  resetParameter(flowEnumValue: number, param: DspParameter): void {
    this.flows.resetParameter(flowEnumValue, param.key);
  }

  resetFlow(flowEnumValue: number): void {
    this.flows.resetFlowToDefaults(flowEnumValue);
  }

  useFader(param: DspParameter): boolean {
    return param.step > 0 && (param.max - param.min) / param.step <= MAX_FADER_STEPS;
  }

  formatValue(param: DspParameter): string {
    const sign = param.unit === 'dB' && param.current > 0 ? '+' : '';
    return `${sign}${param.current} ${param.unit}`;
  }

  isDefault(param: DspParameter): boolean {
    return param.current === param.default;
  }
}
