import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { LouderEsp32DeviceService } from 'src/app/services/louder-esp32-device.service';
import { LouderEsp32DspFlowService } from 'src/app/services/louder-esp32-dsp-flow.service';
import { LouderEsp32EqualizerService } from 'src/app/services/louder-esp32-equalizer.service';
import { Esp32DeviceCardComponent } from '../esp32-device-card/esp32-device-card.component';
import { Esp32DspFlowPanelComponent } from '../esp32-dsp-flow-panel/esp32-dsp-flow-panel.component';
import { Esp32EqualizerPanelComponent } from '../esp32-equalizer-panel/esp32-equalizer-panel.component';

export type Esp32DspTab = 'dsp' | 'eq';

/**
 * Complete Louder-ESP32 DSP UI: device header, DSP Flow / Equalizer tabs and their panels.
 * Used by the `/esp32-eq` page and by the client details of ESP32 Snapcast clients.
 *
 * Only the visible tab loads data, to keep requests to the ESP32 to a minimum.
 */
@Component({
  selector: 'app-esp32-dsp',
  standalone: true,
  imports: [IonicModule, Esp32DeviceCardComponent, Esp32DspFlowPanelComponent, Esp32EqualizerPanelComponent],
  templateUrl: './esp32-dsp.component.html',
  styleUrls: ['./esp32-dsp.component.scss'],
})
export class Esp32DspComponent {
  readonly device = inject(LouderEsp32DeviceService);
  readonly flows = inject(LouderEsp32DspFlowService);
  readonly equalizer = inject(LouderEsp32EqualizerService);

  /** Device address (IP or hostname). Connects whenever it changes. */
  readonly host = input<string>('');
  /** The address comes from elsewhere (e.g. Snapcast) and can't be edited. */
  readonly lockHost = input(false);
  readonly initialTab = input<Esp32DspTab>('dsp');

  readonly tab = signal<Esp32DspTab>('dsp');

  /** Status for the device card: loading/connected of the visible tab; saving/error are device-wide. */
  readonly loading = computed(() => this.tab() === 'dsp' ? this.flows.loading() : this.equalizer.loading());
  readonly connected = computed(() => this.tab() === 'dsp' ? !!this.flows.settings() : !!this.equalizer.schema());

  constructor() {
    effect(() => {
      const tab = this.initialTab();
      untracked(() => this.tab.set(tab));
    });
    effect(() => {
      const host = this.host().trim();
      if (host) {
        untracked(() => this.connect(host));
      }
    });
  }

  connect(ip: string): void {
    this.flows.reset();
    this.equalizer.reset();
    if (this.device.setDeviceIp(ip)) {
      this.loadTab(true);
    }
  }

  onTabChange(value: unknown): void {
    if (value === 'dsp' || value === 'eq') {
      this.tab.set(value);
      this.loadTab(false);
    }
  }

  /** Loads the visible tab's data (always when forced, otherwise only if not loaded yet). */
  private loadTab(force: boolean): void {
    if (this.tab() === 'dsp') {
      if (force || !this.flows.settings()) {
        this.flows.loadSettings().subscribe({ error: () => { /* shown in the device card */ } });
      }
    } else if (force || !this.equalizer.schema()) {
      this.equalizer.reload();
    }
  }
}
