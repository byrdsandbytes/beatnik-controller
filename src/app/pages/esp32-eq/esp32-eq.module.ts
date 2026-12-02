import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular';

import { Esp32EqPageRoutingModule } from './esp32-eq-routing.module';
import { Esp32EqPage } from './esp32-eq.page';
import { Esp32DspComponent } from 'src/app/components/esp32-dsp/esp32-dsp.component';

@NgModule({
  imports: [
    CommonModule,
    IonicModule,
    Esp32EqPageRoutingModule,
    Esp32DspComponent,
  ],
  declarations: [Esp32EqPage]
})
export class Esp32EqPageModule {}
