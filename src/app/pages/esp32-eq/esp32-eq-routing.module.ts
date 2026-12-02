import { NgModule } from '@angular/core';
import { Routes, RouterModule } from '@angular/router';

import { Esp32EqPage } from './esp32-eq.page';

const routes: Routes = [
  { path: '', component: Esp32EqPage },
  { path: ':ip', component: Esp32EqPage },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class Esp32EqPageRoutingModule {}
