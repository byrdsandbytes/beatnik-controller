import { NgModule } from '@angular/core';
import { Routes, RouterModule } from '@angular/router';

import { HouseholdDetailPage } from './household-detail.page';

const routes: Routes = [
  {
    path: '',
    component: HouseholdDetailPage
  }
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class HouseholdDetailPageRoutingModule {}
