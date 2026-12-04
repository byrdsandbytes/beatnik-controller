import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular';

import { VisualizerPageRoutingModule } from './visualizer-routing.module';
import { VisualizerPage } from './visualizer.page';
import { VuMeterModule } from 'src/app/components/camilla-dsp/vu-meter/vu-meter.module';

@NgModule({
  imports: [CommonModule, IonicModule, VisualizerPageRoutingModule, VuMeterModule],
  declarations: [VisualizerPage],
})
export class VisualizerPageModule {}
