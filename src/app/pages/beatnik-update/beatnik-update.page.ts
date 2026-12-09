import { Component, ViewChild } from '@angular/core';
import { RefresherCustomEvent } from '@ionic/angular';
import { BeatnikDeviceUpdateComponent } from 'src/app/components/beatnik-device-update/beatnik-device-update.component';

@Component({
  selector: 'app-beatnik-update',
  templateUrl: './beatnik-update.page.html',
  styleUrls: ['./beatnik-update.page.scss'],
  standalone: false,
})
export class BeatnikUpdatePage {
  @ViewChild(BeatnikDeviceUpdateComponent) deviceUpdate?: BeatnikDeviceUpdateComponent;

  async handleRefresh(event: RefresherCustomEvent) {
    await this.deviceUpdate?.refresh();
    event.target.complete();
  }
}
