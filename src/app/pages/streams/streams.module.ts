import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { IonicModule } from '@ionic/angular';

import { StreamsPageRoutingModule } from './streams-routing.module';

import { StreamsPage } from './streams.page';
import { StreamCardComponent } from 'src/app/components/stream-card/stream-card.component';

@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    StreamsPageRoutingModule,
    StreamCardComponent
  ],
  declarations: [StreamsPage]
})
export class StreamsPageModule {}
