import { Component, OnInit, ViewChild } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Speaker } from 'src/app/model/speaker.model';
import { ModalController, RefresherCustomEvent } from '@ionic/angular';
import { ChooseSpeakersComponent } from 'src/app/components/choose-speakers/choose-speakers.component';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable, firstValueFrom, timeout } from 'rxjs';
import { ClientInfoComponent } from 'src/app/components/client-info/client-info.component';
import { Client, Group, SnapCastServerStatusResponse, Stream } from 'src/app/model/snapcast.model';
import { CoverDataService } from 'src/app/services/cover-data.service';
import { SnapcastService } from 'src/app/services/snapcast.service';
import { HostAddressService } from 'src/app/services/host-address.service';

@Component({
  selector: 'app-device-details',
  templateUrl: './device-details.page.html',
  styleUrls: ['./device-details.page.scss'],
  standalone: false
})
export class DeviceDetailsPage implements OnInit {

  id?: string;
  group: Group;

  serverState?: Observable<SnapCastServerStatusResponse>;
  selectedClient: Client;
  @ViewChild(ClientInfoComponent) clientInfo?: ClientInfoComponent;
  speakerData: Speaker[] = [];


  constructor(
    private avtivateRoute: ActivatedRoute,
    private snapcastService: SnapcastService,
    private coverDateService: CoverDataService,
    private http: HttpClient,
    private modalController: ModalController,
    private router: Router,
    private hostAddressService: HostAddressService
  ) { }

  async ionViewWillEnter() {
    console.log('ionViewWillEnter called');
    this.loadSpeakerData();
  }

  async ngOnInit() {
    this.serverState = this.snapcastService.state$;
    this.id = this.avtivateRoute.snapshot.paramMap.get('id') || undefined;
    if (!this.id) {
      console.error('DeviceDetailsPage: No ID found in route parameters');
      return;
    }
    this.serverState.subscribe(state => {
      if (!state || !state.server) {
        console.warn('DeviceDetailsPage: Invalid server state received', state);
        return;
      }
      const group = state.server.groups.find(g => g.id === this.id);
      if (group) {
        this.group = group;
        console.log('DeviceDetailsPage: Group found:', this.group);
      } else {
        console.error(`DeviceDetailsPage: Group with ID ${this.id} not found in server state`);
      }
    });
    console.log('DeviceDetailsPage: ID from route parameters:', this.id);
    this.preselectClientFirstClient(this.id);

  }


  loadSpeakerData(): void {
    this.http.get<{ speakers: Speaker[] }>('assets/speakers/speakers-data.json').subscribe({
      next: (response) => this.speakerData = response.speakers,
      error: (error) => console.error('DeviceDetailsPage: Error loading speaker data', error)
    });
  }

  /** Fullscreen cover + track info of this room, e.g. for a wall-mounted iPad. */
  openNowPlayingFullscreen(): void {
    if (this.id) {
      this.router.navigate(['/now-playing', this.id]);
    }
  }

  /** Fullscreen music visualizer driven by this room's CamillaDSP levels. */
  async openVisualizer(): Promise<void> {
    const ip = await this.hostAddressService.resolve(this.group?.clients[0]?.host);
    if (!ip) {
      console.error('DeviceDetailsPage: No client address available for the visualizer');
      return;
    }
    this.router.navigate(['/visualizer'], { queryParams: { url: `ws://${ip}:1234`, group: this.id } });
  }

  async openCamillaDspFullscreen(): Promise<void> {
    const ip = await this.hostAddressService.resolve(this.group?.clients[0]?.host);
    if (!ip) {
      console.error('DeviceDetailsPage: No client address available for CamillaDSP');
      return;
    }
    this.router.navigate(['/full-scrren-dsp'], { queryParams: { url: `ws://${ip}:1234` } });
  }

  async chooseSpeakers(group: Group) {
    const modal = await this.modalController.create({
      component: ChooseSpeakersComponent,
      id: 'choose-speakers-modal',
      componentProps: { clientId: group.clients[0]?.id }
    });

    await modal.present();
    await modal.onDidDismiss();
    this.loadSpeakerData();
    this.snapcastService.refreshState().subscribe();
  }

  changeGroupName(newName: string): void {
    if (!this.id) {
      console.error('DeviceDetailsPage: No ID available to change group name');
      return;
    }
    this.snapcastService.setGroupName(this.id, newName).subscribe({
      next: () => {
        console.log(`DeviceDetailsPage: Group name changed to ${newName} for ID ${this.id}`);
      },
      error: (error) => {
        console.error(`DeviceDetailsPage: Error changing group name for ID ${this.id}`, error);
      }
    });
  }

  changeStream(streamId: string): void {
    // ionChange also fires when the value is updated from server state
    if (!streamId || streamId === this.group?.stream_id) {
      return;
    }
    if (!this.id) {
      console.error('DeviceDetailsPage: No ID available to change stream');
      return;
    }
    this.snapcastService.setGroupStream(this.id, streamId).subscribe({
      next: () => {
        console.log(`DeviceDetailsPage: Stream changed to ${streamId} for ID ${this.id}`);
      },
      error: (error) => {
        console.error(`DeviceDetailsPage: Error changing stream for ID ${this.id}`, error);
      }
    });
  }

  preselectClientFirstClient(id: string): void {
    this.serverState.subscribe(state => {
      if (!state || !state.server) {
        console.warn('DeviceDetailsPage: Invalid server state received', state);
        return;
      }
      const group = state.server.groups.find(g => g.id === id);
      if (group && group.clients && group.clients.length > 0) {
        this.selectedClient = group.clients[0];
        console.log('DeviceDetailsPage: Preselected first client:', this.selectedClient);
      } else {
        console.warn(`DeviceDetailsPage: No clients found for group ID ${id}`);
      }
    });
  }

  convertCoverDataBase64(coverData: string, extension: string): string {
    return this.coverDateService.convertCoverDataBase64(coverData, extension);

  }

  onCoverImageError(event: Event): void {
    this.coverDateService.onCoverImageError(event);
  }

  // Pull-to-refresh: the Snapcast state and whatever the device info tab shows
  async handleRefresh(event: RefresherCustomEvent) {
    await Promise.all([
      firstValueFrom(this.snapcastService.refreshState().pipe(timeout(5000)))
        .catch(err => console.error('Failed to refresh Snapcast state', err)),
      this.clientInfo?.refresh(),
    ]);
    event.target.complete();
  }
}
