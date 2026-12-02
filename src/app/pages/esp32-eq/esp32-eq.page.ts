import { Component, effect, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Preferences } from '@capacitor/preferences';
import { UserPreference } from 'src/app/enum/user-preference.enum';
import { LouderEsp32EqService } from 'src/app/services/louder-esp32-eq.service';

/**
 * Proof of concept: DSP control for a Louder-ESP32.
 * Device IP comes from the route (`/esp32-eq/<ip>`), else the last used one, else the service default.
 */
@Component({
  selector: 'app-esp32-eq',
  templateUrl: './esp32-eq.page.html',
  styleUrls: ['./esp32-eq.page.scss'],
  standalone: false,
})
export class Esp32EqPage implements OnInit {

  constructor(
    private route: ActivatedRoute,
    private eq: LouderEsp32EqService,
  ) {
    // Remember the last device that loaded successfully.
    effect(() => {
      if (this.eq.settings()) {
        Preferences.set({ key: UserPreference.ESP32_EQ_DEVICE_IP, value: this.eq.deviceIp() });
      }
    });
  }

  async ngOnInit() {
    const routeIp = this.route.snapshot.paramMap.get('ip');
    const lastIp = (await Preferences.get({ key: UserPreference.ESP32_EQ_DEVICE_IP })).value;
    this.eq.setDeviceIp(routeIp || lastIp || this.eq.deviceIp());
  }
}
