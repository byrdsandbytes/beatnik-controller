// player-toolbar.component.ts
import { Component, OnInit, OnDestroy, OnChanges, SimpleChanges } from '@angular/core'; // OnChanges und SimpleChanges hinzugefügt
import { Observable, Subscription, tap, firstValueFrom, map } from 'rxjs'; // firstValueFrom hinzugefügt
import { Group, Stream, ServerDetail, Client, SnapCastServerStatusResponse } from 'src/app/model/snapcast.model'; // Client importiert für Typisierung
import { SnapcastService } from 'src/app/services/snapcast.service';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { CoverDataService } from 'src/app/services/cover-data.service';


@Component({
  selector: 'app-player-toolbar',
  templateUrl: './player-toolbar.component.html',
  styleUrls: ['./player-toolbar.component.scss'],
  standalone: false,
})
export class PlayerToolbarComponent implements OnInit, OnChanges, OnDestroy {

  // This is the primary state observable for the component.
  public displayState$: Observable<SnapCastServerStatusResponse | null>;

  private subscriptions = new Subscription();

  // Make sure it's this device that changes the volume. If multiple devices are connected, we want to avoid conflicts.
  private draggingClients = new Map<string, boolean>();
  private lastDragEndTimes = new Map<string, number>();
  private optimisticVolumes = new Map<string, number>();
  private readonly VOLUME_COOLDOWN_MS = 5000;

  // Guard against accidental volume jumps: ion-range jumps to wherever the track is tapped
  // (or where a drag starts). We only accept gestures that start on/near the knob.
  // A gesture is 'pending' until its first value arrives, then 'accepted' or 'rejected'.
  private gestureStates = new Map<string, 'pending' | 'accepted' | 'rejected'>();
  private gestureStartValues = new Map<string, number>();
  private readonly KNOB_GRAB_TOLERANCE = 8; // in volume percent



  constructor(
    public snapcastService: SnapcastService,
    private coverDateService: CoverDataService
  ) {


  }

  ngOnInit(): void {
    this.displayState$ = this.snapcastService.state$.pipe(
      map(state => {
        if (!state) return state;

        // Deep clone to avoid mutating the service's state
        const modifiedState = JSON.parse(JSON.stringify(state));

        modifiedState.server.groups.forEach((group: Group) => {
          group.clients.forEach((client: Client) => {
            const isDragging = this.draggingClients.get(client.id);
            const lastDragEnd = this.lastDragEndTimes.get(client.id) || 0;
            const inCooldown = (Date.now() - lastDragEnd) < this.VOLUME_COOLDOWN_MS;

            if (isDragging || inCooldown) {
              // Retain optimistic volume to prevent jumping backward
              const optVol = this.optimisticVolumes.get(client.id);
              if (optVol !== undefined) {
                client.config.volume.percent = optVol;
              }
            } else {
              // Store the definitive server truth if we are out of cooldown
              this.optimisticVolumes.set(client.id, client.config.volume.percent);
            }
          });
        });

        return modifiedState;
      })
    );
    this.snapcastService.connect();
  }

  ngOnChanges(changes: SimpleChanges): void {
    console.log('PlayerToolbarComponent: ngOnChanges triggered', changes);
  }

  /**
   * Handles a volume change event for a specific client.
   * @param client The client object whose volume is being changed.
   * @param event The event emitted from the range slider (e.g., ionChange).
   */
  changeVolumeForClient(client: Client, event: any): void {
    if (!this.draggingClients.get(client.id)) {
      console.warn(`PlayerToolbarComponent: changeVolumeForClient called without knobMoveStart for ${client.id}. Ignoring event.`, event);
      return;
    }
    // Step 1: Robustly extract the numerical value from the event.
    // Ionic's ion-range often uses `event.detail.value`.
    let newVolume: number;
    if (event && typeof event.detail?.value === 'number') {
      newVolume = event.detail.value;
    } else if (event && event.target && typeof event.target.value !== 'undefined') {
      newVolume = parseFloat(event.target.value);
    } else {
      console.error('PlayerToolbarComponent: Could not extract volume value from event:', event);
      return;
    }

    if (isNaN(newVolume)) {
      console.error('PlayerToolbarComponent: Volume value is not a number:', event);
      return;
    }

    // Step 1b: Only accept gestures that started on the knob (no tap-to-jump).
    const gestureState = this.gestureStates.get(client.id);
    if (gestureState === 'rejected') {
      return;
    }
    if (gestureState === 'pending') {
      const startValue = this.gestureStartValues.get(client.id) ?? newVolume;
      if (Math.abs(newVolume - startValue) > this.KNOB_GRAB_TOLERANCE) {
        console.log(`PlayerToolbarComponent: Ignoring volume jump for ${client.id} (${startValue} -> ${newVolume}). Drag the knob to change volume.`);
        this.gestureStates.set(client.id, 'rejected');
        return;
      }
      this.gestureStates.set(client.id, 'accepted');
    }

    // Immediately track the optimistic volume so the local view freezes on the current slider value
    this.optimisticVolumes.set(client.id, newVolume);

    console.log(`PlayerToolbarComponent: Setting desired volume for client ${client.id} to ${newVolume}`);

    // Step 2: Call the service method.
    // The service will optimistically update the `desiredState`, which makes the UI feel instant.
    // It then sends the RPC command to the server.
    const volumeUpdate$ = this.snapcastService.setClientVolumePercent(client.id, newVolume);
    this.hapticsImpactLight();

    // Step 3: Subscribe to handle the result of the RPC call (especially errors).
    // This subscription is managed to prevent memory leaks.
    this.subscriptions.add(
      volumeUpdate$.subscribe({
        next: () => {
          // The UI has already updated optimistically. This confirms the RPC was sent.
          console.log(`PlayerToolbarComponent: RPC for client ${client.id} volume sent successfully.`);
        },
        error: err => {
          // If the RPC fails, the service should ideally handle rolling back the desiredState.
          // The component can show a user-facing error here.
          console.error(`PlayerToolbarComponent: Failed to set volume for client ${client.id}`, err);
          // Example: this.toastController.create({ message: 'Failed to change volume', ... }).present();
        }
      })
    );
  }

  /**
   * Good practice: Implement OnDestroy to clean up all manual subscriptions.
   */
  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  async hapticsImpactHeavy() {
    await Haptics.impact({ style: ImpactStyle.Heavy });
  }
  async hapticsImpactMedium() {
    await Haptics.impact({ style: ImpactStyle.Medium });
  }

  async hapticsImpactLight() {
    await Haptics.impact({ style: ImpactStyle.Light });
  }

  async hapticsNotificationSuccess() {
    await Haptics.notification({ type: NotificationType.Success });
  }

  async hapticsNotificationWarning() {
    await Haptics.notification({ type: NotificationType.Warning });
  }

  async hapticsNotificationError() {
    await Haptics.notification({ type: NotificationType.Error });
  }

  // vibraate and slection methods
  async hapticsVibrate() {
    await Haptics.vibrate();
  }


  convertCoverDataBase64(coverData: string, extension: string): string {
    return this.coverDateService.convertCoverDataBase64(coverData, extension);
  }

  knobMoveStartEvent(clientId: string, event: any): void {
    console.log(`Knob move started for client ${clientId}:`, event);
    this.draggingClients.set(clientId, true);
    this.gestureStates.set(clientId, 'pending');
    const startValue = event?.detail?.value;
    if (typeof startValue === 'number') {
      this.gestureStartValues.set(clientId, startValue);
    } else {
      this.gestureStartValues.delete(clientId);
    }
  }

  knobMoveEndEvent(clientId: string, event: any): void {
    console.log(`Knob move ended for client ${clientId}:`, event);
    this.draggingClients.set(clientId, false);
    this.lastDragEndTimes.set(clientId, Date.now());

    // If the gesture was rejected (tap/drag on the track away from the knob), the range element
    // has already moved visually. ngModel won't reset it because the bound value didn't change,
    // so put the knob back by hand.
    if (this.gestureStates.get(clientId) === 'rejected') {
      const restoreValue = this.optimisticVolumes.get(clientId) ?? this.gestureStartValues.get(clientId);
      const rangeEl = event?.target as HTMLIonRangeElement | undefined;
      if (rangeEl && restoreValue !== undefined) {
        rangeEl.value = restoreValue;
      }
    }
    this.gestureStates.delete(clientId);
    this.gestureStartValues.delete(clientId);
  }

  onCoverImageError(event: Event): void {
    this.coverDateService.onCoverImageError(event);
  }

  trackByStream(index: number, stream: Stream): string {
    return stream.id;
  }

  trackByGroup(index: number, group: Group): string {
    return group.id;
  }

  trackByClient(index: number, client: Client): string {
    return client.id;
  }

  hasAssignedGroup(stream: Stream, groups?: Group[]): boolean {
    if (!groups || !stream) {
      return false;
    }
    return groups.some(group => group.stream_id === stream.id);
  }

}