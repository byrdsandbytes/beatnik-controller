import { Component, computed, effect, OnInit, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Preferences } from '@capacitor/preferences';
import { UserPreference } from 'src/app/enum/user-preference.enum';
import { LouderEsp32EqService } from 'src/app/services/louder-esp32-eq.service';
import { LouderEsp32EqualizerService } from 'src/app/services/louder-esp32-equalizer.service';

export type Esp32Tab = 'dsp' | 'eq';

/**
 * Proof of concept: DSP flows and 15-band EQ of a Louder-ESP32.
 * Device: route param (`/esp32-eq/<ip>`), else the last used one, else the default. Tab: `?tab=eq`.
 * Only the visible tab loads data, to keep requests to the ESP32 to a minimum.
 */
@Component({
  selector: 'app-esp32-eq',
  templateUrl: './esp32-eq.page.html',
  styleUrls: ['./esp32-eq.page.scss'],
  standalone: false,
})
export class Esp32EqPage implements OnInit {

  readonly tab = signal<Esp32Tab>('dsp');

  /** Status of the visible tab, for the device card. */
  readonly loading = computed(() => this.tab() === 'dsp' ? this.dsp.loading() : this.equalizer.loading());
  readonly saving = computed(() => this.tab() === 'dsp' ? this.dsp.saving() : this.equalizer.saving());
  readonly error = computed(() => this.tab() === 'dsp' ? this.dsp.error() : this.equalizer.error());
  readonly connected = computed(() => this.tab() === 'dsp' ? !!this.dsp.settings() : !!this.equalizer.schema());

  constructor(
    private route: ActivatedRoute,
    readonly dsp: LouderEsp32EqService,
    readonly equalizer: LouderEsp32EqualizerService,
  ) {
    // Remember the last device that loaded successfully.
    effect(() => {
      if (this.dsp.settings() || this.equalizer.schema()) {
        Preferences.set({ key: UserPreference.ESP32_EQ_DEVICE_IP, value: this.dsp.deviceIp() });
      }
    });
  }

  async ngOnInit() {
    const routeIp = this.route.snapshot.paramMap.get('ip');
    if (this.route.snapshot.queryParamMap.get('tab') === 'eq') {
      this.tab.set('eq');
    }
    const lastIp = (await Preferences.get({ key: UserPreference.ESP32_EQ_DEVICE_IP })).value;
    this.connect(routeIp || lastIp || this.dsp.deviceIp());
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
