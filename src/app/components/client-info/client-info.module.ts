import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular';
import { ClientInfoComponent } from './client-info.component';
import { FormsModule } from '@angular/forms';
import { CamillaDspModule } from '../camilla-dsp/camilla-dsp.module';
import { SoundcardPickerModule } from '../soundcard-picker/soundcard-picker.module';
import { ChooseSpeakersModule } from '../choose-speakers/choose-speakers.module';

import { HardwareInfoModule } from '../hardware-info/hardware-info-module';
import { BeatnikDeviceUpdateModule } from '../beatnik-device-update/beatnik-device-update.module';
import { Esp32DspComponent } from '../esp32-dsp/esp32-dsp.component';

@NgModule({
  declarations: [
    ClientInfoComponent
  ],
  imports: [
    CommonModule,
    IonicModule,
    FormsModule,
    CamillaDspModule,
    SoundcardPickerModule,
    ChooseSpeakersModule,
    BeatnikDeviceUpdateModule,
    HardwareInfoModule,
    Esp32DspComponent
  ],
  exports: [
    ClientInfoComponent
  ]
})
export class ClientInfoModule { }
