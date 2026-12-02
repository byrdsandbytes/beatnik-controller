import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { IonicModule } from '@ionic/angular';

import { HouseholdDetailPageRoutingModule } from './household-detail-routing.module';

import { HouseholdDetailPage } from './household-detail.page';

@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    HouseholdDetailPageRoutingModule
  ],
  declarations: [HouseholdDetailPage]
})
export class HouseholdDetailPageModule {}
