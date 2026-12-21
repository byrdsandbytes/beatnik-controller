import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnChanges } from '@angular/core';
import { AlertController, ToastController } from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import {
  BeatnikSnapcastService, ShairportSettings, ShairportSettingSpec, ShairportSettingsUpdate, ShairportValue,
} from 'src/app/services/beatnik-snapcast.service';

/** Label and section of the settings we know; others (if the API adds some) go to "Other" under their key. */
const SETTING_INFO: Record<string, { label: string; section: string; unit?: string }> = {
  ignore_volume_control: { label: 'Ignore sender volume', section: 'Volume' },
  volume_control_profile: { label: 'Volume profile', section: 'Volume' },
  volume_range_db: { label: 'Volume range', section: 'Volume', unit: 'dB' },
  volume_max_db: { label: 'Maximum volume', section: 'Volume', unit: 'dB' },
  default_airplay_volume: { label: 'Default volume', section: 'Volume' },
  playback_mode: { label: 'Playback mode', section: 'Playback' },
  interpolation: { label: 'Interpolation', section: 'Playback' },
};
const SECTION_ORDER = ['Volume', 'Playback', 'Other'];
/** Editable on the API, but not offered here (sync timing, not needed for now). */
const HIDDEN_SETTINGS = [
  'drift_tolerance_in_seconds',
  'resync_threshold_in_seconds',
  'audio_backend_latency_offset_in_seconds',
  'audio_backend_buffer_desired_length_in_seconds',
];

export interface SettingField {
  key: string;
  label: string;
  unit?: string;
  spec: ShairportSettingSpec;
}

export interface SettingSection {
  title: string;
  fields: SettingField[];
}

/** Form fields from the API's `editable` specs, grouped into sections. */
export function buildSections(editable: Record<string, ShairportSettingSpec>): SettingSection[] {
  const sections = new Map<string, SettingField[]>();
  const known = Object.keys(SETTING_INFO);
  const keys = Object.keys(editable).filter(key => !HIDDEN_SETTINGS.includes(key)).sort((a, b) => rank(a) - rank(b));
  function rank(key: string): number {
    const i = known.indexOf(key);
    return i < 0 ? known.length : i;
  }
  for (const key of keys) {
    const info = SETTING_INFO[key] ?? { label: key, section: 'Other' };
    const fields = sections.get(info.section) ?? [];
    fields.push({ key, label: info.label, unit: info.unit, spec: editable[key] });
    sections.set(info.section, fields);
  }
  return SECTION_ORDER.filter(title => sections.has(title)).map(title => ({ title, fields: sections.get(title)! }));
}

/** The form's text for a value from the file ('' = not set, Shairport Sync's default). */
export function toDraft(value: ShairportValue | undefined): string {
  return value === undefined || value === null ? '' : String(value);
}

/**
 * Checks one form value against its spec. Empty means "default" (the setting is removed).
 * Returns the value to send, or an error message.
 */
export function parseSetting(spec: ShairportSettingSpec, raw: string): { value: ShairportValue | null } | { error: string } {
  const text = raw.trim();
  if (!text) {
    return { value: null };
  }
  if (spec.type === 'enum') {
    return spec.values.includes(text) ? { value: text } : { error: `One of ${spec.values.join(', ')}` };
  }
  const value = Number(text);
  if (!Number.isFinite(value)) {
    return { error: 'Must be a number' };
  }
  if (spec.type === 'int' && !Number.isInteger(value)) {
    return { error: 'Must be a whole number' };
  }
  if (spec.min !== undefined && value < spec.min) {
    return { error: `At least ${spec.min}` };
  }
  if (spec.max !== undefined && value > spec.max) {
    return { error: `At most ${spec.max}` };
  }
  return { value };
}

/** Range hint for a number field, e.g. "30 to 150", "≥ 0". */
export function rangeText(spec: ShairportSettingSpec): string {
  if (spec.type === 'enum') {
    return '';
  }
  if (spec.min !== undefined && spec.max !== undefined) {
    return `${spec.min} to ${spec.max}`;
  }
  return spec.min !== undefined ? `≥ ${spec.min}` : spec.max !== undefined ? `≤ ${spec.max}` : '';
}

/**
 * Shairport Sync settings of the server's AirPlay sources (one config file for all of them),
 * read and written through the Beatnik API of the server. Saving restarts Snapserver.
 */
@Component({
  selector: 'app-shairport-settings',
  templateUrl: './shairport-settings.component.html',
  styleUrls: ['./shairport-settings.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false,
})
export class ShairportSettingsComponent implements OnChanges {
  /** Host of the Snapcast server (its Beatnik API holds the config). */
  @Input() host: string | null = null;

  state: 'loading' | 'ready' | 'error' = 'loading';
  saving = false;
  sections: SettingSection[] = [];
  /** Values in the file. */
  private saved: ShairportSettings = {};
  /** Form values by key ('' = default). */
  draft: Record<string, string> = {};
  errors: Record<string, string> = {};

  readonly rangeText = rangeText;

  constructor(
    private beatnikSnapcast: BeatnikSnapcastService,
    private alertController: AlertController,
    private toastController: ToastController,
    private cdr: ChangeDetectorRef,
  ) { }

  ngOnChanges(): void {
    this.load();
  }

  async load(): Promise<void> {
    if (!this.host) {
      return;
    }
    this.state = 'loading';
    this.cdr.markForCheck();
    try {
      const config = await firstValueFrom(this.beatnikSnapcast.getShairportConfig(this.host));
      this.sections = buildSections(config.editable);
      this.applySaved(config.settings);
      this.state = 'ready';
    } catch (error) {
      console.error('ShairportSettings: could not load the config', error);
      this.state = 'error';
    }
    this.cdr.markForCheck();
  }

  private applySaved(settings: ShairportSettings): void {
    this.saved = { ...settings };
    this.draft = {};
    this.errors = {};
    for (const section of this.sections) {
      for (const field of section.fields) {
        this.draft[field.key] = toDraft(settings[field.key]);
      }
    }
  }

  onInput(field: SettingField, value: unknown): void {
    this.draft[field.key] = value === null || value === undefined ? '' : String(value);
    const result = parseSetting(field.spec, this.draft[field.key]);
    if ('error' in result) {
      this.errors[field.key] = result.error;
    } else {
      delete this.errors[field.key];
    }
  }

  /** Settings that differ from the file: new value, or null to go back to the default. */
  get changes(): ShairportSettingsUpdate {
    const changes: ShairportSettingsUpdate = {};
    for (const section of this.sections) {
      for (const field of section.fields) {
        const result = parseSetting(field.spec, this.draft[field.key] ?? '');
        if ('error' in result) {
          continue;
        }
        const before = this.saved[field.key];
        const unchanged = result.value === null ? before === undefined : String(before) === String(result.value);
        if (!unchanged) {
          changes[field.key] = result.value;
        }
      }
    }
    return changes;
  }

  get hasChanges(): boolean {
    return Object.keys(this.changes).length > 0;
  }

  get hasErrors(): boolean {
    return Object.keys(this.errors).length > 0;
  }

  discard(): void {
    this.applySaved(this.saved);
  }

  /** Asks first: saving restarts Snapserver, which interrupts every stream for a moment. */
  async confirmSave(): Promise<void> {
    if (!this.hasChanges || this.hasErrors || this.saving) {
      return;
    }
    const alert = await this.alertController.create({
      header: 'Save AirPlay settings?',
      message: 'Snapserver restarts to apply them. All streams stop for a few seconds.',
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        { text: 'Save & restart', handler: () => { this.save(); } },
      ],
    });
    await alert.present();
  }

  async save(): Promise<void> {
    if (!this.host) {
      return;
    }
    this.saving = true;
    this.cdr.markForCheck();
    try {
      const response = await firstValueFrom(this.beatnikSnapcast.updateShairportConfig(this.host, this.changes));
      this.applySaved(response.settings);
      this.toast(response.snapserverRestarted ? 'AirPlay settings saved, Snapserver restarted.' : 'AirPlay settings saved. They apply when Snapserver starts.');
    } catch (error) {
      console.error('ShairportSettings: could not save the config', error);
      const message = (error as { error?: { error?: string; message?: string } })?.error;
      this.toast(`Could not save the AirPlay settings${message?.error || message?.message ? ': ' + (message.error || message.message) : '.'}`);
    } finally {
      this.saving = false;
      this.cdr.markForCheck();
    }
  }

  private async toast(message: string): Promise<void> {
    const toast = await this.toastController.create({ message, duration: 2500, position: 'bottom' });
    await toast.present();
  }
}
