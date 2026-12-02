import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular';

import { Esp32EqPageRoutingModule } from './esp32-eq-routing.module';
import { Esp32EqPage } from './esp32-eq.page';
import { Esp32EqPanelComponent } from 'src/app/components/esp32-eq-panel/esp32-eq-panel.component';
import { Esp32DeviceCardComponent } from 'src/app/components/esp32-device-card/esp32-device-card.component';
import { Esp32EqualizerPanelComponent } from 'src/app/components/esp32-equalizer-panel/esp32-equalizer-panel.component';

@NgModule({
  imports: [
    CommonModule,
    IonicModule,
    Esp32EqPageRoutingModule,
    Esp32EqPanelComponent,
    Esp32DeviceCardComponent,
    Esp32EqualizerPanelComponent,
  ],
  declarations: [Esp32EqPage]
})
export class Esp32EqPageModule {}
