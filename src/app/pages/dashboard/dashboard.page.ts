import { Component, HostListener, OnInit } from '@angular/core';
import { ActionSheetButton, ActionSheetController, AlertController, ModalController, NavController, Platform, RefresherCustomEvent } from '@ionic/angular';
import { first, firstValueFrom, interval, Observable } from 'rxjs';
import { Client, Group, ServerDetail, SnapCastServerStatusResponse, Stream } from 'src/app/model/snapcast.model';
import { SnapcastService } from 'src/app/services/snapcast.service';
import { SwiperOptions } from 'swiper';
import { environment } from 'src/environments/environment';
import { omit } from 'lodash-es';
import { Preferences } from '@capacitor/preferences';
import { UserPreference } from 'src/app/enum/user-preference.enum';
import { Speaker } from 'src/app/model/speaker.model';
import { HttpClient } from '@angular/common/http';
import { CapMdnsService } from 'src/app/services/cap-mdns.service';
import { HouseholdService } from 'src/app/services/household.service';
import { Household } from 'src/app/model/household.model';

@Component({
  selector: 'app-dashboard',
  templateUrl: './dashboard.page.html',
  styleUrls: ['./dashboard.page.scss'],
  standalone: false
})
export class DashboardPage implements OnInit {

  @HostListener('window:resize', ['$event'])
  getScreenSize(event: any) {
    this.scrHeight = window.innerHeight;
    this.scrWidth = window.innerWidth;
    // console.log(this.scrHeight, this.scrWidth);
    if (this.scrWidth < 1024) {
      this.swiperConfig = this.defaultConfigMd
    } else {
      this.swiperConfig = this.defaulConfigXl
      this.swiperConfig.pagination = { clickable: true };
    }
  }

  defaultConfigMd: SwiperOptions = {
    slidesPerView: 1.6,
    spaceBetween: 10,
  };

  defaulConfigXl: SwiperOptions = {
    slidesPerView: 3.2,
    spaceBetween: 10,
  }
  scrHeight: number;
  scrWidth: number;


  swiperConfig: SwiperOptions = {
    slidesPerView: 1.3,
    spaceBetween: 10,
  };

  displayState?: Observable<SnapCastServerStatusResponse | null>;
  activeHousehold$: Observable<Household | null>;

  today: Date = new Date();
  isLoading: boolean = true;
  environment = environment;
  userPreferenceServerUrl?: string;
  userPreeferenceUsername?: string;

  hasAnyPlayingClients = false;
  hasPlayingStreams = false;
  numberOfPlayingClients = 0;
  numberOfPlayingStreams = 0;
  totalClients = 0;
  totalStreams = 0;
  lastServerResponseTime?: Date;
  lastServerResponseDeltaInSeconds?: number;

  speakerData: Speaker[] = [];

  refreshingText: string = 'Refreshing... ';

  readonly SERVICE_SNAPCAST = '_snapcast._tcp.';
  scanForDevicesOnStartup: boolean = false;



  constructor(
    private snapcastService: SnapcastService,
    private http: HttpClient,
    private capMdnsService: CapMdnsService,
    private alertController: AlertController,
    private platform: Platform,
    private householdService: HouseholdService,
    private actionSheetController: ActionSheetController,
    private navController: NavController,

  ) {
    this.activeHousehold$ = this.householdService.activeHousehold$;
  }

  async ionViewDidEnter() {
    console.log('ionViewDidEnter called');
    this.loadSpeakerData();
    console.log('Platform:', this.platform);
   this.platform.ready().then(() => {
     console.log('Platform is ready');
     console.log('Platform name:', this.platform.platforms());
     console.log('Platform is ready and fully initialized.');
     console.log('Is desktop platform:', this.platform.is('desktop'));
    //  check if platform is ios or android
    console.log('Is iOS platform:', this.platform.is('ios'));
    console.log('Is Android platform:', this.platform.is('android'));

    if (this.platform.is('desktop')) {
      console.log('Running on a desktop platform');
      const windowHost = window.location.hostname;
      console.log('Window host:', windowHost);
    }
   });
   
  }

  async ngOnInit() {
    // this.snapcastService.connect();
    this.getScreenSize(null); // Initialize screen size
    // this.loadSpeakerData();

    this.userPreferenceServerUrl = await this.getUserPreferenceServerUrl();
    this.userPreeferenceUsername = await this.getUserName();

    this.displayState = this.snapcastService.state$;
    this.displayState.pipe(first()).subscribe((state) => {
      if (state) {
        console.log('Server state loaded:', state);
        this.isLoading = false;
      } else {
        console.log('No server state available');
      }
    });
    this.noServerTimeout();

    this.displayState.subscribe(state => {
      if (state) {
        this.lastServerResponseTime = new Date();
        this.checkForPlayingStreamsAndClients();
      } else {
        console.warn('SnapcastStateIndicatorService: No state available to check for playing streams and clients.');
      }
    });

    interval(1000).subscribe(() => {
      const today = new Date();
      this.lastServerResponseDeltaInSeconds = Math.floor((today.getTime() - (this.lastServerResponseTime?.getTime() || today.getTime())) / 1000);
    });

  }

  async ionViewWillEnter() {
    console.log('ionViewWillEnter called');
    // Ensure the service is connected and fetch the latest data
    try {
      this.snapcastService.connect();
      this.ngOnInit(); // Re-initialize to fetch the latest state
      console.log('Connected to Snapcast server');
    } catch (error) {
      console.error('Error connecting to Snapcast server:', error);
    }
  }

  /** Opened by tapping the dashboard title: switch between households. */
  async openHouseholdSwitcher(): Promise<void> {
    await this.householdService.ensureLoaded();
    const [households, active] = await Promise.all([
      firstValueFrom(this.householdService.households$),
      this.householdService.getActiveHousehold(),
    ]);

    const householdButtons: ActionSheetButton[] = households.map(household => ({
      text: household.name,
      icon: household.id === active?.id ? 'checkmark' : 'home-outline',
      cssClass: household.id === active?.id ? 'active-household' : undefined,
      handler: () => {
        if (household.id !== active?.id) {
          this.switchHousehold(household.id);
        }
      },
    }));

    const actionSheet = await this.actionSheetController.create({
      header: 'Switch household',
      buttons: [
        ...householdButtons,
        {
          text: 'Manage households',
          icon: 'settings-outline',
          handler: () => { this.navController.navigateForward('/households'); },
        },
        { text: 'Cancel', role: 'cancel' },
      ],
    });
    await actionSheet.present();
  }

  private async switchHousehold(id: string): Promise<void> {
    await this.householdService.activate(id);
    this.isLoading = true;
    // connect() reads the new household's server and clears the previous server's state.
    await this.snapcastService.connect();
    await this.ngOnInit();
  }

  onSlideChange(event: any) {
    console.log('slide change');
  }

  onSwiper(event: any) {
    console.log('swiper');
  }

  openModal() {
    console.log('Open modal for device:');
    // Here you would typically open a modal with the device details
  }

  getPlayerStatus(): void {
  }

  getDeviceStatus(): void {
    // This method would typically fetch the device status from a service
    console.log('Fetching device status...');
  }

  // async getStreamDataById(streamId: string): Promise<Stream | undefined> {
  //   // This method would typically fetch the stream data by ID from a service
  //   console.log(`Fetching stream data for ID: ${streamId}`);
  //   const streams = await firstValueFrom(this.streams$);
  //   return streams.find(stream => stream.id === streamId);
  // }

  noServerTimeout(): void {
    // wait 5 seconds before timing out search for server
    setTimeout(() => {
      if (this.isLoading) {
        this.isLoading = false;
        console.error('No Snapcast server found after 5 seconds.');
        this.checkUserPreferencesForAutomaticScan();

      }
    }, 2000);

  }

  async getUserPreferenceServerUrl(): Promise<string | undefined> {
    try {
      const result = await Preferences.get({ key: UserPreference.SERVER_URL });
      this.userPreferenceServerUrl = result.value;
      console.log('User preference server URL:', this.userPreferenceServerUrl);
      return this.userPreferenceServerUrl;
    } catch (error) {
      console.error('Error retrieving user preference server URL:', error);
      return undefined;
    }
  }

  async getUserName(): Promise<string | undefined> {
    try {
      const result = await Preferences.get({ key: UserPreference.USERNAME });
      console.log('Username:', result.value);
      return result.value;
    } catch (error) {
      console.error('Error retrieving username:', error);
      return undefined;
    }
  }

  async checkForPlayingStreamsAndClients(): Promise<void> {
    console.log('PlayerToolbarComponent: Checking for playing streams and clients...');
    const state = await firstValueFrom(this.displayState);
    if (!state) {
      console.warn('PlayerToolbarComponent: No state available to check for playing streams and clients.');
      return;
    }
    // Check if there are any playing streams
    this.hasPlayingStreams = state.server.streams.some(stream => stream.status === 'playing');
    console.log('PlayerToolbarComponent: hasPlayingStreams:', this.hasPlayingStreams);
    // Check if there are any playing clients, i.e., clients that have a playing stream asigned
    this.hasAnyPlayingClients = state.server.groups.some((group: Group) =>
      group.clients.some((client: Client) => {
        const clientStream = state.server.streams.find(stream => stream.id === group.stream_id);
        return client.connected && clientStream && clientStream.status === 'playing';
      })
    );
    console.log('PlayerToolbarComponent: hasAnyPlayingClients:', this.hasAnyPlayingClients);
    this.numberOfPlayingClients = state.server.groups.reduce((count, group) => {
      return count + group.clients.filter(client => client.connected && state.server.streams.some(stream => stream.id === group.stream_id && stream.status === 'playing')).length;
    }, 0);
    console.log('PlayerToolbarComponent: numberOfPlayingClients:', this.numberOfPlayingClients);
    this.numberOfPlayingStreams = state.server.streams.filter(stream => stream.status === 'playing').length;
    console.log('PlayerToolbarComponent: numberOfPlayingStreams:', this.numberOfPlayingStreams);

    this.totalClients = state.server.groups.reduce((total, group) => total + group.clients.length, 0);
    console.log('PlayerToolbarComponent: totalClients:', this.totalClients);

    this.totalStreams = state.server.streams.length;
    console.log('PlayerToolbarComponent: totalStreams:', this.totalStreams);

  }

  enableDemoMode(): void {
    console.log('Enabling demo mode...');
    this.snapcastService.mockServerState()
    this.isLoading = false;
  }

  loadSpeakerData(): void {
    this.http.get<{ speakers: Speaker[] }>('assets/speakers/speakers-data.json').subscribe({
      next: (response) => {
        this.speakerData = response.speakers;
        console.log('Speaker data loaded:', this.speakerData);
      },
      error: (error) => {
        console.error('Error loading speaker data:', error);
      }
    });
  }

  /**
   * iOS large title "stretch" while pulling down. Ionic only scales large titles on native overscroll and turns
   * that off when the page has a refresher (the refresher moves the content instead), so follow the refresher's
   * offset ourselves: same curve as Ionic (1 + distance / 500, max 110%), back to 100% when the content is back.
   */
  private titleScaleFrame?: number;

  async scaleTitleWhilePulling(event: Event) {
    if (this.titleScaleFrame !== undefined) {
      return; // already following
    }
    const content = (event.target as HTMLElement).closest('ion-content');
    const title = content?.querySelector('ion-title.household-title')?.shadowRoot
      ?.querySelector<HTMLElement>('.toolbar-title');
    if (!content || !title) {
      return;
    }
    const scrollEl = await content.getScrollElement();

    const follow = () => {
      const transform = getComputedStyle(scrollEl).transform;
      const pulled = transform && transform !== 'none' ? new DOMMatrixReadOnly(transform).m42 : 0;
      if (pulled > 0) {
        const scale = Math.min(1.1, 1 + pulled / 500);
        title.style.transform = `scale3d(${scale}, ${scale}, 1)`;
        this.titleScaleFrame = requestAnimationFrame(follow);
      } else {
        title.style.transform = '';
        this.titleScaleFrame = undefined;
      }
    };
    this.titleScaleFrame = requestAnimationFrame(follow);
  }

  handleRefresh(event: RefresherCustomEvent) {
    this.refreshSeverState(event);

  }

  refreshSeverState(event: RefresherCustomEvent): void {
    console.log('Refreshing server state...');
    this.snapcastService.refreshState().subscribe({
      next: () => {
        console.log('Server state refreshed successfully');
        const now = new Date();
        setTimeout(() => {
          this.refreshingText = 'Server state refreshed successfully at ' + now.toLocaleTimeString();
        }, 500);
        // this.refreshingText = 'Server state refreshed successfully at ' + now.toLocaleTimeString();
        // event.target.complete();
        setTimeout(() => {
          event.target.complete();
          this.refreshingText = 'Refreshing... ';
        }, 1500);
      },
      error: (error) => {
        console.error('Error refreshing server state:', error);
        this.refreshingText = 'Error refreshing server state';
        setTimeout(() => {
          event.target.complete();
        }, 1500);
      }
    });
  }



  async scanForZeroConfServices(): Promise<void> {
    try {
      console.log(`Started scanning for services of type: ${this.SERVICE_SNAPCAST}`);
      const mdnsResult = await this.capMdnsService.discover({ type: this.SERVICE_SNAPCAST, timeout: 5000 });
      console.log('Discovered Snapcast services:', mdnsResult);
      if (mdnsResult.services.length === 0) {
        console.log('No services found.');
      } else {
        console.log('Services found.');
        const serverIP = mdnsResult.services[0].hosts[0];
        const serverHostname = mdnsResult.services[0].hostname;
        console.log('Setting discovered Snapcast server as the server URL:', serverIP);
        const userPreferenceServerUrl = await Preferences.get({ key: UserPreference.SERVER_URL });
        if (userPreferenceServerUrl.value !== serverIP && userPreferenceServerUrl.value !== serverHostname) {
          const alert = await this.alertController.create({
            header: 'Different Snapcast Server Found',
            message: `We discovered a Snapcast server at ${serverIP} (${serverHostname}) that is different from your current preference. Do you want to set this as your Snapcast server?`,
            buttons: [
              {
                text: 'Cancel',
                role: 'cancel'
              },
              {
                text: 'Set as Server',
                handler: async () => {
                  await this.householdService.setActiveServerUrl(serverIP);
                  console.log('Server URL set to:', serverIP);
                  this.ionViewWillEnter(); // Refresh the view to reflect the new server URL

                }
              }
            ]
          });
          await alert.present();
        } else {
          console.log('Discovered server IP is the same as the current user preference. No action needed.');
        }
      }

    }
    catch (error) {
      console.error('Error starting service scan:', error);
    }

  }

  async checkUserPreferencesForAutomaticScan(): Promise<void> {
    const result = await Preferences.get({ key: UserPreference.SCAN_FOR_DEVICES_ON_STARTUP });
    this.scanForDevicesOnStartup = result.value === 'true' ? true : false;
    if (this.scanForDevicesOnStartup) {
      console.log('User preference indicates to scan for devices on startup. Starting scan...');

      await this.scanForZeroConfServices();

    } else {
      console.log('User preference indicates NOT to scan for devices on startup.');
    }
  }
}






