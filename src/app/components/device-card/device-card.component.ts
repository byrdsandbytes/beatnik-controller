import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterModule } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { Speaker } from 'src/app/model/speaker.model';
import { Client, Group, Stream } from 'src/app/model/snapcast.model';
import { artistText, groupName, isGroupOnline, streamName } from 'src/app/model/stream-display';
import { GENERIC_SPEAKER_IMAGE, speakerForGroup } from 'src/app/services/speaker-catalog.service';

export type DeviceStatus = 'playing' | 'idle' | 'muted' | 'offline';

/**
 * One room (Snapcast group), typography first: state and stream, room name, current track, a small
 * speaker photo and its speakers (clients) by hostname with volume. The card opens the room; a speaker
 * link opens that speaker.
 */
@Component({
  selector: 'app-device-card',
  standalone: true,
  imports: [IonicModule, RouterModule],
  templateUrl: './device-card.component.html',
  styleUrls: ['./device-card.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeviceCardComponent {
  readonly group = input.required<Group>();
  readonly streams = input<Stream[]>([]);
  readonly speakers = input<Speaker[]>([]);

  readonly name = computed(() => groupName(this.group()));
  readonly online = computed(() => isGroupOnline(this.group()));
  readonly stream = computed(() => this.streams().find(s => s.id === this.group().stream_id));

  readonly speaker = computed(() => speakerForGroup(this.group(), this.speakers()));
  readonly speakerImage = computed(() => this.speaker()?.image ?? GENERIC_SPEAKER_IMAGE);
  readonly speakerModel = computed(() => {
    const s = this.speaker();
    return s ? [s.manufacturer, s.model].filter(Boolean).join(' ') : '';
  });

  readonly status = computed<DeviceStatus>(() => {
    const group = this.group();
    if (!this.online()) {
      return 'offline';
    }
    const connected = group.clients.filter(c => c.connected);
    if (group.muted || connected.every(c => c.config?.volume?.muted)) {
      return 'muted';
    }
    return this.stream()?.status === 'playing' ? 'playing' : 'idle';
  });

  readonly statusLabel = computed(() => {
    const labels: Record<DeviceStatus, string> = { playing: 'Playing', idle: 'Idle', muted: 'Muted', offline: 'Offline' };
    return labels[this.status()];
  });

  readonly streamLabel = computed(() => {
    const stream = this.stream();
    return stream ? streamName(stream) : this.group().stream_id || 'No stream';
  });

  readonly trackTitle = computed(() => this.stream()?.properties?.metadata?.title ?? '');
  readonly trackArtist = computed(() => {
    const stream = this.stream();
    return stream && this.trackTitle() ? artistText(stream) : '';
  });

  /** "Title — Artist", for the accessible label. */
  readonly nowPlaying = computed(() =>
    [this.trackTitle(), this.trackArtist()].filter(Boolean).join(' — '));

  /** Speakers are always listed by hostname the hostname (the configured name is the room's job). */
  clientName(client: Client): string {
    return client.host?.name || client.id;
  }

  onImageError(event: Event): void {
    const img = event.target as HTMLImageElement;
    if (!img.src.endsWith(GENERIC_SPEAKER_IMAGE)) {
      img.src = GENERIC_SPEAKER_IMAGE;
    }
  }
}
