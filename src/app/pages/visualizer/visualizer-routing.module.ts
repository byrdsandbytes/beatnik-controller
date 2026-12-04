import { NgModule } from '@angular/core';
import { Routes, RouterModule } from '@angular/router';

import { VisualizerPage } from './visualizer.page';

const routes: Routes = [
  { path: '', component: VisualizerPage },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class VisualizerPageRoutingModule {}
