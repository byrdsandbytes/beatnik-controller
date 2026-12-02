import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular';

import { VisualizerPageRoutingModule } from './visualizer-routing.module';
import { VisualizerPage } from './visualizer.page';

@NgModule({
  imports: [CommonModule, IonicModule, VisualizerPageRoutingModule],
  declarations: [VisualizerPage],
})
export class VisualizerPageModule {}
