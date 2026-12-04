import { Component, OnDestroy, OnInit } from '@angular/core';
import { AlertController } from '@ionic/angular';
import { Router } from '@angular/router';
import { VolumePresetsService } from '../../services/volume-presets.service';
import { VolumePreset, VolumePresetData } from '../../model/volume-presets.model';
import { SnapcastService } from '../../services/snapcast.service';

/** A drag must start on the knob: a first jump bigger than this (tap on the track) is ignored. */
const KNOB_GRAB_TOLERANCE = 8;
/** Live volume updates are sent at most this often per client while dragging. */
const LIVE_VOLUME_INTERVAL_MS = 60;

@Component({
  selector: 'app-volume-preset-edit',
  templateUrl: './volume-preset-edit.page.html',
  styleUrls: ['./volume-preset-edit.page.scss'],
  standalone: false
})
export class VolumePresetEditPage implements OnInit, OnDestroy {
  caputredPreset: VolumePreset = { id: crypto.randomUUID(), presetName: '', data: [] };
  isEditMode: boolean = false;
  originalPresetName: string = '';

  // Live volume while dragging a preset slider (like the player toolbar: knob drags only)
  private gestures = new Map<string, { start: number; state: 'pending' | 'accepted' | 'rejected' }>();
  private liveTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private liveSentAt = new Map<string, number>();

  constructor(
    private volumePresetsService: VolumePresetsService,
    private alertController: AlertController,
    private router: Router,
    private snapcastService: SnapcastService,
  ) {
    const navigation = this.router.getCurrentNavigation();
    if (navigation?.extras?.state?.['preset']) {
      const preset = navigation.extras.state['preset'];
      // Deep copy so we don't accidentally mutate the store directly until saved
      this.caputredPreset = JSON.parse(JSON.stringify(preset));
      this.isEditMode = true;
      this.originalPresetName = this.caputredPreset.presetName;
    }
  }

  async ngOnInit() {
    if (!this.isEditMode) {
      await this.capturePreset();
    }
  }

  ngOnDestroy(): void {
    this.liveTimers.forEach(timer => clearTimeout(timer));
    this.liveTimers.clear();
  }

  // --- live volume ---

  onKnobMoveStart(entry: VolumePresetData, event: any): void {
    const start = typeof event?.detail?.value === 'number' ? event.detail.value : entry.volumePercent;
    this.gestures.set(entry.clientId, { start, state: 'pending' });
  }

  /** Slider moved: update the preset value and the speaker's live volume. */
  onVolumeInput(entry: VolumePresetData, event: any): void {
    const value = Number(event?.detail?.value);
    if (Number.isNaN(value)) {
      return;
    }
    // ion-range also emits ionInput when its value is set programmatically (e.g. on page load):
    // only a real knob gesture (pointer or keyboard) may change the live volume.
    const gesture = this.gestures.get(entry.clientId);
    if (!gesture || gesture.state === 'rejected') {
      return;
    }
    if (gesture.state === 'pending') {
      if (Math.abs(value - gesture.start) > KNOB_GRAB_TOLERANCE) {
        gesture.state = 'rejected'; // tap on the track: no sudden jump (live or in the preset)
        return;
      }
      gesture.state = 'accepted';
    }
    entry.volumePercent = Math.round(value);
    this.sendLiveVolume(entry);
  }

  onKnobMoveEnd(entry: VolumePresetData, event: any): void {
    const gesture = this.gestures.get(entry.clientId);
    this.gestures.delete(entry.clientId);
    if (gesture?.state === 'rejected') {
      // The range already moved visually; put it back
      const range = event?.target as HTMLIonRangeElement | undefined;
      entry.volumePercent = gesture.start;
      if (range) {
        range.value = gesture.start;
      }
      return;
    }
    this.sendLiveVolume(entry, true); // make sure the final value arrives
  }

  /** Throttled per client; speakers that are not connected right now are skipped quietly. */
  private sendLiveVolume(entry: VolumePresetData, now = false): void {
    const clientId = entry.clientId;
    clearTimeout(this.liveTimers.get(clientId));
    this.liveTimers.delete(clientId);
    const wait = LIVE_VOLUME_INTERVAL_MS - (Date.now() - (this.liveSentAt.get(clientId) ?? 0));
    if (!now && wait > 0) {
      this.liveTimers.set(clientId, setTimeout(() => this.sendLiveVolume(entry, true), wait));
      return;
    }
    this.liveSentAt.set(clientId, Date.now());
    this.snapcastService.setClientVolumePercent(clientId, entry.volumePercent).subscribe({
      error: err => console.warn(`VolumePresetEditPage: live volume for ${clientId} not set`, err),
    });
  }

  async capturePreset() {
    const preset = await this.volumePresetsService.capturePreset();
    if (preset) {
      console.log('Captured Volume Preset:', preset);
      // Keep existing name/description if re-capturing in edit mode
      this.caputredPreset = {
        ...this.caputredPreset,
        data: preset.data
      };
    }
  }

  async savePresetInUserPreferences() {
    if (!this.isEditMode) {
      const name = await this.promtNameAlert();
      if (!name) {
        console.warn('VolumePresetEditPage: Preset name is required to save');
        return;
      }
      this.caputredPreset.presetName = name.presetName;
      this.caputredPreset.presetDescription = name.presetDescription || '';
    } else {
      // In edit mode we can also allow renaming, or keep it simple
      const confirmState = await this.promtNameAlert(this.caputredPreset.presetName, this.caputredPreset.presetDescription);
      if (!confirmState) {
        return;
      }
      this.caputredPreset.presetName = confirmState.presetName;
      this.caputredPreset.presetDescription = confirmState.presetDescription || '';
    }
    
    try {
      await this.volumePresetsService.savePreset(this.caputredPreset);
      console.log('Volume preset saved to user preferences');
      this.router.navigate(['/volume-presets'], { replaceUrl: true });
    } catch (error) {
      console.error('VolumePresetEditPage: Failed to save preset', error);
    }
  }

  async promtNameAlert(defaultName: string = '', defaultDescription: string = ''): Promise<{presetName: string, presetDescription?: string} | null> {
    const alert = await this.alertController.create({
      header: 'Save Volume Preset',
      inputs: [
        {
          name: 'presetName',
          type: 'text',
          placeholder: 'Enter preset name',
          value: defaultName
        },
        {
          name: 'presetDescription',
          type: 'text',
          placeholder: 'Enter preset description (optional)',
          value: defaultDescription
        }
      ],
      buttons: [
        {
          text: 'Cancel',
          role: 'cancel'
        },
        {
          text: 'Save',
          handler: (data: any) => {
            return { presetName: data.presetName, presetDescription: data.presetDescription };
          }
        }
      ]
    });

    await alert.present();
    const { data } = await alert.onDidDismiss();
    return data?.values || null;
  }
}
