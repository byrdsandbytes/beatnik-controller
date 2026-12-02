import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { LouderEsp32EqService } from 'src/app/services/louder-esp32-eq.service';
import { LouderEsp32EqualizerService } from 'src/app/services/louder-esp32-equalizer.service';
import { Esp32DeviceCardComponent } from '../esp32-device-card/esp32-device-card.component';
import { Esp32EqPanelComponent } from '../esp32-eq-panel/esp32-eq-panel.component';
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
  imports: [IonicModule, Esp32DeviceCardComponent, Esp32EqPanelComponent, Esp32EqualizerPanelComponent],
  templateUrl: './esp32-dsp.component.html',
  styleUrls: ['./esp32-dsp.component.scss'],
})
export class Esp32DspComponent {
  readonly dsp = inject(LouderEsp32EqService);
  readonly equalizer = inject(LouderEsp32EqualizerService);

  /** Device address (IP or hostname). Connects whenever it changes. */
  readonly host = input<string>('');
  /** The address comes from elsewhere (e.g. Snapcast) and can't be edited. */
  readonly lockHost = input(false);
  readonly initialTab = input<Esp32DspTab>('dsp');

  readonly tab = signal<Esp32DspTab>('dsp');

  /** Status of the visible tab, for the device card. */
  readonly loading = computed(() => this.tab() === 'dsp' ? this.dsp.loading() : this.equalizer.loading());
  readonly saving = computed(() => this.tab() === 'dsp' ? this.dsp.saving() : this.equalizer.saving());
  readonly error = computed(() => this.tab() === 'dsp' ? this.dsp.error() : this.equalizer.error());
  readonly connected = computed(() => this.tab() === 'dsp' ? !!this.dsp.settings() : !!this.equalizer.schema());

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
    this.equalizer.reset();
    this.dsp.setDeviceIp(ip, false);
    this.loadTab(true);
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
      if (force || !this.dsp.settings()) {
        this.dsp.loadSettings().subscribe({ error: () => { /* shown in the device card */ } });
      }
    } else if (force || !this.equalizer.schema()) {
      this.equalizer.reload();
    }
  }
}
