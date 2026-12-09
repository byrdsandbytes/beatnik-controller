import { AfterViewInit, Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { GestureController, ModalController } from '@ionic/angular';
import { SnapcastService } from '../services/snapcast.service';
import { PlayerToolbarComponent } from '../components/player-toolbar/player-toolbar.component';

@Component({
  selector: 'app-tabs',
  templateUrl: 'tabs.page.html',
  styleUrls: ['tabs.page.scss'],
  standalone: false,
})
export class TabsPage implements OnInit, AfterViewInit {

  isModalOpen:boolean = false;



  constructor(
    private modalController: ModalController) { }

  ngOnInit(): void {

  }

  ionViewWillEnter() {
    this.createPlayerModal();
  }


  ionViewWillLeave() {
    console.log('ionViewWillLeave');
    this.isModalOpen = false;
    this.modalController.dismiss();
    console.log('Modal closed');
  }

  ngAfterViewInit() {
  }

  async createPlayerModal() {
    const modal = await this.modalController.create({
      component: PlayerToolbarComponent,
      cssClass: 'player-modal',
      animated: true,
      keyboardClose: true,
      showBackdrop: false,
      backdropDismiss: false,
      initialBreakpoint: 0.25,
      breakpoints: [0.05, 0.25, 0.5, 0.75,1
      ],
      backdropBreakpoint: 0.75,

    });
    this.preventBackgroundScrollWhileDragging(modal);
    await modal.present();
    this.isModalOpen = true;
  }


  /**
   * Android: Ionic's sheet gesture listens passively, so the browser still starts a native
   * scroll while the sheet is dragged. Below the backdrop breakpoint ion-modal has
   * pointer-events: none, and Chrome chains that scroll to the page behind the sheet.
   * Cancelling touchmove stops the native scroll; Ionic's gesture still gets the events.
   * At the top breakpoint the sheet's own content is scrollable, so we leave it alone there.
   */
  private preventBackgroundScrollWhileDragging(modal: HTMLIonModalElement) {
    const maxBreakpoint = Math.max(...(modal.breakpoints ?? [1]));
    let currentBreakpoint = modal.initialBreakpoint ?? maxBreakpoint;

    modal.addEventListener('ionBreakpointDidChange', (ev: Event) => {
      currentBreakpoint = (ev as CustomEvent<{ breakpoint: number }>).detail.breakpoint;
    });

    modal.addEventListener('touchmove', (ev: TouchEvent) => {
      if (currentBreakpoint < maxBreakpoint && ev.cancelable) {
        ev.preventDefault();
      }
    }, { passive: false });
  }

  async closePlayerModalToInitialBreakpoint() {
    const modal = await this.modalController.getTop();
    if (modal) {
      await modal.setCurrentBreakpoint(0.05);
    }
  }


}
