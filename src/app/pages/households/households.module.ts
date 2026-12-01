import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { IonicModule } from '@ionic/angular';

import { HouseholdsPageRoutingModule } from './households-routing.module';

import { HouseholdsPage } from './households.page';

@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    HouseholdsPageRoutingModule
  ],
  declarations: [HouseholdsPage]
})
export class HouseholdsPageModule {}
