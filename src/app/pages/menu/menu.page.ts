import { Component, OnInit } from '@angular/core';
import packageJson from '../../../../package.json';
import { SnapcastService } from 'src/app/services/snapcast.service';
import { Router } from '@angular/router';
import { Observable } from 'rxjs';
import { Household } from 'src/app/model/household.model';
import { HouseholdService } from 'src/app/services/household.service';
import { DemoModeService } from 'src/app/services/demo/demo-mode.service';

@Component({
  selector: 'app-menu',
  templateUrl: './menu.page.html',
  styleUrls: ['./menu.page.scss'],
  standalone: false
})
export class MenuPage implements OnInit {

  version: string = '0.0.0';
  activeHousehold$: Observable<Household | null>;

  constructor(
    private snapcastService: SnapcastService,
    private router: Router,
    private householdService: HouseholdService,
    readonly demoMode: DemoModeService,
  ) {
    this.activeHousehold$ = this.householdService.activeHousehold$;
  }

  ngOnInit() {
    this.householdService.ensureLoaded();
       this.version = packageJson.version;

  }

  async getVersion() {
    // get version from package.json
  }

  enableDemoMode() {
    this.snapcastService.mockServerState();
    this.router.navigate(['/tabs/dashboard']);
  }

  exitDemoMode() {
    this.snapcastService.exitDemoMode();
    this.router.navigate(['/tabs/dashboard']);
  }

}
