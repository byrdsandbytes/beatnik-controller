import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular';

import { NowPlayingPageRoutingModule } from './now-playing-routing.module';
import { NowPlayingPage } from './now-playing.page';

@NgModule({
  imports: [CommonModule, IonicModule, NowPlayingPageRoutingModule],
  declarations: [NowPlayingPage],
})
export class NowPlayingPageModule {}
