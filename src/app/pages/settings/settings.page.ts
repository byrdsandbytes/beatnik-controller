import { Component, OnInit } from '@angular/core';
import { Preferences } from '@capacitor/preferences';
import { Observable } from 'rxjs';
import { UserPreference } from '../../enum/user-preference.enum';
import { Household } from 'src/app/model/household.model';
import { HouseholdService } from 'src/app/services/household.service';

@Component({
  selector: 'app-settings',
  templateUrl: './settings.page.html',
  styleUrls: ['./settings.page.scss'],
  standalone: false
})
export class SettingsPage implements OnInit {

  userName?: string
  scanForDevicesOnStartup: boolean = false

  // The server URL now lives on the household (see Households page).
  activeHousehold$: Observable<Household | null>;

  constructor(
    private householdService: HouseholdService,
  ) {
    this.activeHousehold$ = this.householdService.activeHousehold$;
  }

  ngOnInit() {
    this.householdService.ensureLoaded();
    this.getUserPreferences();
  }

  getUserPreferences() {
    Preferences.get({ key: UserPreference.USERNAME }).then((result) => {
      this.userName = result.value;
    });

    Preferences.get({ key: UserPreference.SCAN_FOR_DEVICES_ON_STARTUP }).then((result) => {
      this.scanForDevicesOnStartup = result.value === 'true' ? true : false;
    });
  }

  setUserName() {
    Preferences.set({
      key: UserPreference.USERNAME,
      value: this.userName || '',
    }).then(() => {
      console.log('Username set to:', this.userName);
    });
  }

  setScanForDevicesOnStartup() {
    Preferences.set({
      key: UserPreference.SCAN_FOR_DEVICES_ON_STARTUP,
      value: this.scanForDevicesOnStartup ? 'true' : 'false',
    }).then(() => {
      console.log('Scan for devices on startup set to:', this.scanForDevicesOnStartup);
    });
  }
}
