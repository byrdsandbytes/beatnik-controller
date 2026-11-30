import { Component, HostListener, OnInit, OnDestroy, ChangeDetectionStrategy } from '@angular/core';
import { Observable, Subscription, EMPTY, firstValueFrom } from 'rxjs';
import { catchError, first, tap } from 'rxjs/operators';
import { SnapcastService } from 'src/app/services/snapcast.service'; // Adjust path
import { Group, Client, Host, Stream, ServerDetail, SnapCastServerStatusResponse } from 'src/app/model/snapcast.model'; // Adjust path
import { BeatnikHardwareService } from 'src/app/services/beatnik-hardware.service';
import { UserPreference } from 'src/app/enum/user-preference.enum';
import { Preferences } from '@capacitor/preferences';
import { AlertController, ToastController } from '@ionic/angular';
import { SwiperOptions } from 'swiper';
import { BeatnikSnapcastService } from 'src/app/services/beatnik-snapcast.service';
import { getHostAddress } from 'src/app/utils/host-address.util';

@Component({
  selector: 'app-snapcast-status',
  templateUrl: './snapcast-status.component.html',
  styleUrls: ['./snapcast-status.component.scss'],
  // changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false // If using standalone components, set to true
})
export class SnapcastStatusComponent implements OnInit, OnDestroy {

  displayState?: Observable<SnapCastServerStatusResponse | null>;
  isLoading: { [key: string]: boolean } = {};
  serverUrl: string = '';
  treeSwiperConfig: SwiperOptions = {
    slidesPerView: 6,
    spaceBetween: 0,
  };
  readonly maxTreeSlides = 6;
  readonly maxTreeSlidesMobile = 1.8;
  screenWidth = window.innerWidth;

  @HostListener('window:resize')
  onResize(): void {
    this.screenWidth = window.innerWidth;
  }

  swiperConfig: SwiperOptions = {
    slidesPerView: 3,
    spaceBetween: 10,
    breakpoints: { 768: { slidesPerView: 2.2 }, 1024: { slidesPerView: 3.2 } },
  };

  private subscriptions = new Subscription();

  constructor(
    public snapcastService: SnapcastService,
    private beatnikHardwareService: BeatnikHardwareService,
    private beatnikSnapcastService: BeatnikSnapcastService,
    private toastController: ToastController,
    private alertController: AlertController) {

  }

  ngOnInit() {
    this.displayState = this.snapcastService.state$;
    Preferences.get({ key: UserPreference.SERVER_URL }).then(r => this.serverUrl = r.value ?? '');
  }

  getClientStats(state: SnapCastServerStatusResponse): { total: number, online: number, offline: number } {
    if (!state?.server?.groups) return { total: 0, online: 0, offline: 0 };

    let total = 0;
    let online = 0;

    state.server.groups.forEach(group => {
      group.clients?.forEach(client => {
        total++;
        if (client.connected) online++;
      });
    });

    return { total, online, offline: total - online };
  }



  onSetClientVolumePercent(clientId: string, event: Event): void {
    const inputElement = event.target as HTMLInputElement;
    if (!inputElement) return;
    const volume = +inputElement.value;

    this.subscriptions.add(
      this.snapcastService.setClientVolumePercent(clientId, volume).pipe(
        catchError(err => {
          console.error(`Component: Failed to set volume for ${clientId}`, err);
          return EMPTY;
        })
      ).subscribe()
    );
  }

  // Clean offline clients and empty groups if needed. Maybe not the best place to do this, but it works for now.
  async cleanOfflineClients(): Promise<void> {
    const state = await firstValueFrom(this.displayState!);
    if (!state) return;

    const offlineClientIds: string[] = [];

    state.server.groups.forEach(group => {
      group.clients?.forEach(client => {
        if (!client.connected) {
          offlineClientIds.push(client.id);
        }
      });
    });

    for (const clientId of offlineClientIds) {
      try {
        await this.snapcastService.deleteServerClient(clientId);
        console.log(`Deleted offline client ${clientId}`);
      } catch (err) {
        console.error(`Failed to delete offline client ${clientId}`, err);
      }
    }
  }

  async rebootServerAndClients(): Promise<void> {
    await this.rebootServer();
    // wait 5 seconds before rebooting clients to give the server time to come back online
    await new Promise(resolve => setTimeout(resolve, 5000));
    await this.rebootClients();
  }

  // Up to 6 columns (1.8 on small screens); fewer groups share the full width
  getTreeSlidesPerView(groupCount: number): number {
    const max = this.screenWidth < 768 ? this.maxTreeSlidesMobile : this.maxTreeSlides;
    return Math.max(1, Math.min(groupCount, max));
  }

  formatLastSeen(client: Client): string {
    if (client.connected) return 'Now';
    const ms = client.lastSeen?.sec ? client.lastSeen.sec * 1000 : 0;
    if (!ms) return 'Unknown';
    const diffMin = Math.floor((Date.now() - ms) / 60000);
    if (diffMin < 1) return 'Just now';
    if (diffMin < 60) return `${diffMin} min ago`;
    if (diffMin < 1440) return `${Math.floor(diffMin / 60)} h ago`;
    return new Date(ms).toLocaleString();
  }

  // Snapcast may report IPv6 (mapped or link-local) addresses, show the one we connect to
  formatIpAddress(host: Host): string {
    return getHostAddress(host);
  }

  async rebootDevice(ip: string): Promise<void> {

    this.isLoading['reboot'] = true;
    this.beatnikHardwareService.reboot(ip).subscribe({
      next: () => {
        console.log(`Client Info Component: Successfully triggered reboot for client ${ip}`);
        this.isLoading['reboot'] = false;
        // this.presentToast('Device Reboot Initiated', 'success');
      },
      error: (err) => {
        console.error(`Client Info Component: Failed to trigger reboot for client ${ip}`, err);
        this.isLoading['reboot'] = false;
        this.presentToast('Failed to Reboot Device', 'danger');
      }
    });
  }

  presentToast(message: string, color: 'success' | 'danger'): void {
    // Implement toast notification logic here, e.g., using Ionic's ToastController
    console.log(`Toast: ${message} (color: ${color})`);
    this.toastController.create({
      message,
      color,
      duration: 2000
    }).then(toast => toast.present());
  }

  async getUrl(host: Host): Promise<string> {

    let ipAddress = getHostAddress(host);
    console.log('Original IP address:', host.ip);
    // if ip adress is 127.0.0.1 or localhost, it's the client running on the server so we get the server ip from user preferences
    if (ipAddress === '127.0.0.1' || ipAddress === 'localhost') {
      await Preferences.get({ key: UserPreference.SERVER_URL }).then((result) => {
        ipAddress = result.value ?? '';
      });
    }
    return ipAddress;
  }

  async rebootServer(): Promise<void> {
    const state = await firstValueFrom(this.displayState!);
    if (!state) return;

    // const serverIp = await this.formatIpAddress(state.server.server.host.ip);

    // get server ip from user preferences and reboot using hardware service
    const serverIp = await Preferences.get({ key: UserPreference.SERVER_URL }).then((result) => {
      return result.value;
    });


    console.log(`Rebooting server and ${serverIp}...`);
    try {
      await this.rebootDevice(serverIp);
      console.log(`Rebooted server ${serverIp}`);
      this.presentToast('Reboot Initiated for Server', 'success');
    } catch (err) {
      console.error('Failed to reboot server and clients', err);
      this.presentToast('Failed to Reboot Server', 'danger');
    }
  }

  async rebootClients(): Promise<void> {
    const state = await firstValueFrom(this.displayState!);
    if (!state) return;

    const clientHosts = state.server.groups.flatMap(group => group.clients?.map(client => client.host) || []);
    for (const host of clientHosts) {
      const formattedIp = await this.getUrl(host);


      try {
        // if ip adress is server ip from user preferences, skip rebooting since it will be handled in rebootServer
        const serverIp = await Preferences.get({ key: UserPreference.SERVER_URL }).then(result => result.value);
        if (formattedIp === serverIp) {
          console.log(`Skipping reboot for client ${formattedIp} since it matches the server IP`);
          continue;
        }

        await this.rebootDevice(formattedIp);
        console.log(`Rebooted client ${formattedIp}`);
      } catch (err) {
        console.error(`Failed to reboot client ${formattedIp}`, err);
      }
    }
    this.presentToast('Reboot Initiated for All Clients', 'success');
  }


  async showRebootServerAndClientsAlert(): Promise<void> {
    const alert = await this.alertController.create({
      header: 'Confirm Reboot',
      message: 'Are you sure you want to reboot the server and all clients? This will cause temporary disruption of audio playback.',
      buttons: [
        {
          text: 'Cancel',
          role: 'cancel'
        },
        {
          text: 'Reboot',
          handler: () => {
            this.rebootServerAndClients();
          }
        }
      ]
    });

    await alert.present();
  }

  async showRebootClientsAlert(): Promise<void> {
    const alert = await this.alertController.create({
      header: 'Confirm Reboot',
      message: 'Are you sure you want to reboot all clients? This will cause temporary disruption of audio playback on all clients.',
      buttons: [
        {
          text: 'Cancel',
          role: 'cancel'
        },
        {
          text: 'Reboot',
          handler: () => {
            this.rebootClients();
          }
        }
      ]
    });

    await alert.present();
  }

  showRebootServerAlert(): void {
    this.alertController.create({
      header: 'Confirm Reboot',
      message: 'Are you sure you want to reboot the server? This will cause temporary disruption of audio playback.',
      buttons: [
        {
          text: 'Cancel',
          role: 'cancel'
        },
        {
          text: 'Reboot',
          handler: () => {
            this.rebootServer();
          }
        }
      ]
    }).then(alert => alert.present());
  }

  async showRestartSnapserverAndClientsAlert(): Promise<void> {
    const alert = await this.alertController.create({
      header: 'Confirm Restart',
      message: 'Are you sure you want to restart the Snapserver and all Snapclients? This will cause temporary disruption of audio playback.',
      buttons: [
        {
          text: 'Cancel',
          role: 'cancel'
        },
        {
          text: 'Restart',
          handler: () => {
            this.restartSnapserverAndClients();
          }
        }
      ]
    });

    await alert.present();
  }

  async restartSnapserverAndClients(): Promise<void> {
    await this.restartSnapserver();
    // wait 5 seconds before restarting clients to give the server time to come back online
    await new Promise(resolve => setTimeout(resolve, 5000));
    await this.restartSnapclients();
  }

  async restartSnapserver(): Promise<void> {
    const serverIp = await Preferences.get({ key: UserPreference.SERVER_URL }).then((result) => result.value);
    if (!serverIp) {
      console.error('No server IP found in user preferences.');
      return;
    }

    this.isLoading['restartServer'] = true;
    this.beatnikSnapcastService.restartServer(serverIp).subscribe({
      next: () => {
        console.log(`Successfully restarted Snapserver on server at IP ${serverIp}`);
        this.isLoading['restartServer'] = false;
        this.presentToast('Snapserver Restart Initiated', 'success');
      },
      error: (err) => {
        console.error(`Failed to restart Snapserver on server at IP ${serverIp}`, err);
        this.isLoading['restartServer'] = false;
        this.presentToast('Failed to Restart Snapserver', 'danger');
      }
    });
  }

  async restartSnapclients(): Promise<void> {
    const state = await firstValueFrom(this.displayState!);
    if (!state) return;

    const clientHosts = state.server.groups.flatMap(group => group.clients?.map(client => client.host) || []);
    for (const host of clientHosts) {
      const formattedIp = await this.getUrl(host);

      try {
        // if ip adress is server ip from user preferences, skip restarting since it will be handled in restartSnapserver
        const serverIp = await Preferences.get({ key: UserPreference.SERVER_URL }).then(result => result.value);
        if (formattedIp === serverIp) {
          console.log(`Skipping restart for client ${formattedIp} since it matches the server IP`);
          continue;
        }

        this.isLoading[`restartClient-${formattedIp}`] = true;
        await firstValueFrom(this.beatnikSnapcastService.restartClient(formattedIp));
        console.log(`Successfully restarted Snapclient on client ${formattedIp}`);
        this.isLoading[`restartClient-${formattedIp}`] = false;
        this.presentToast(`Snapclient Restart Initiated for ${formattedIp}`, 'success');
      } catch (err) {
        console.error(`Failed to restart Snapclient on client ${formattedIp}`, err);
        this.isLoading[`restartClient-${formattedIp}`] = false;
        this.presentToast(`Failed to Restart Snapclient for ${formattedIp}`, 'danger');
      }
    }
  }

  showRestartSnapserverAlert(): void {
    this.alertController.create({
      header: 'Confirm Restart',
      message: 'Are you sure you want to restart the Snapserver? This will cause temporary disruption of audio playback.',
      buttons: [
        {
          text: 'Cancel',
          role: 'cancel'
        },
        {
          text: 'Restart',
          handler: () => {
            this.restartSnapserver();
          }
        }
      ]
    }).then(alert => alert.present());
  }

  showRestartSnapclientAlert(): void {
    this.alertController.create({
      header: 'Confirm Restart',
      message: 'Are you sure you want to restart all Snapclients? This will cause temporary disruption of audio playback on all clients.',
      buttons: [
        {
          text: 'Cancel',
          role: 'cancel'
        },
        {
          text: 'Restart',
          handler: () => {
            this.restartSnapclients();
          }
        }
      ]
    }).then(alert => alert.present());
  }




  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }
}