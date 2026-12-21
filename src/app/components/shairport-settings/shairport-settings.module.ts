import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular';
import { ShairportSettingsComponent } from './shairport-settings.component';

@NgModule({
  imports: [CommonModule, IonicModule],
  declarations: [ShairportSettingsComponent],
  exports: [ShairportSettingsComponent],
})
export class ShairportSettingsModule { }
