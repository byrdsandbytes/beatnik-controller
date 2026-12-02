import { Component, OnInit } from '@angular/core';
import { Observable } from 'rxjs';
import { Household } from 'src/app/model/household.model';
import { HouseholdService } from 'src/app/services/household.service';

@Component({
  selector: 'app-households',
  templateUrl: './households.page.html',
  styleUrls: ['./households.page.scss'],
  standalone: false,
})
export class HouseholdsPage implements OnInit {

  households$: Observable<Household[]>;
  activeHousehold$: Observable<Household | null>;

  constructor(private householdService: HouseholdService) {
    this.households$ = this.householdService.households$;
    this.activeHousehold$ = this.householdService.activeHousehold$;
  }

  ngOnInit() {
    this.householdService.ensureLoaded();
  }

  trackByHousehold(index: number, household: Household): string {
    return household.id;
  }
}
