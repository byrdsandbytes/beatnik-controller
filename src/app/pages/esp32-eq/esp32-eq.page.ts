import { Component, effect, OnInit, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Preferences } from '@capacitor/preferences';
import { Esp32DspTab } from 'src/app/components/esp32-dsp/esp32-dsp.component';
import { UserPreference } from 'src/app/enum/user-preference.enum';
import { DEFAULT_ESP32_DEVICE_IP, LouderEsp32EqService } from 'src/app/services/louder-esp32-eq.service';
import { LouderEsp32EqualizerService } from 'src/app/services/louder-esp32-equalizer.service';

/**
 * Stand-alone Louder-ESP32 DSP page (Menu → ESP32 DSP). For ESP32 Snapcast clients the same UI
 * is also shown in the client details.
 * Device: route param (`/esp32-eq/<ip>`), else the last used one, else the default. Tab: `?tab=eq`.
 */
@Component({
  selector: 'app-esp32-eq',
  templateUrl: './esp32-eq.page.html',
  styleUrls: ['./esp32-eq.page.scss'],
  standalone: false,
})
export class Esp32EqPage implements OnInit {

  readonly host = signal('');
  readonly initialTab = signal<Esp32DspTab>('dsp');

  constructor(
    private route: ActivatedRoute,
    dsp: LouderEsp32EqService,
    equalizer: LouderEsp32EqualizerService,
  ) {
    // Remember the last device that loaded successfully.
    effect(() => {
      if (dsp.settings() || equalizer.schema()) {
        Preferences.set({ key: UserPreference.ESP32_EQ_DEVICE_IP, value: dsp.deviceIp() });
      }
    });
  }

  async ngOnInit() {
    if (this.route.snapshot.queryParamMap.get('tab') === 'eq') {
      this.initialTab.set('eq');
    }
    const routeIp = this.route.snapshot.paramMap.get('ip');
    const lastIp = (await Preferences.get({ key: UserPreference.ESP32_EQ_DEVICE_IP })).value;
    this.host.set(routeIp || lastIp || DEFAULT_ESP32_DEVICE_IP);
  }
}
