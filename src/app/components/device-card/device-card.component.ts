import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterModule } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { Speaker } from 'src/app/model/speaker.model';
import { Client, Group, Stream } from 'src/app/model/snapcast.model';
import { artistText, groupName, isGroupOnline, sourceLabel, streamName } from 'src/app/model/stream-display';
import { COVER_PLACEHOLDER, CoverDataService } from 'src/app/services/cover-data.service';
import { SnapcastService } from 'src/app/services/snapcast.service';
import { GENERIC_SPEAKER_IMAGE, speakerForGroup } from 'src/app/services/speaker-catalog.service';

export type DeviceStatus = 'playing' | 'idle' | 'muted' | 'offline';

/**
 * One room (Snapcast group) in the style of the stream card: speaker photo, current stream, state
 * and its speakers (clients) with volume. The card opens the room; a speaker chip opens that speaker.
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
  private readonly covers = inject(CoverDataService);
  private readonly snapcast = inject(SnapcastService);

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

  /** Cover of the current stream, only if there is a real one (no placeholder badge). */
  readonly cover = computed(() => {
    const src = this.covers.coverSrc(this.stream()?.properties?.metadata, this.snapcast.serverHost);
    return src === COVER_PLACEHOLDER ? null : src;
  });

  readonly streamLabel = computed(() => {
    const stream = this.stream();
    return stream ? streamName(stream) : this.group().stream_id || 'No stream';
  });

  readonly nowPlaying = computed(() => {
    const stream = this.stream();
    const title = stream?.properties?.metadata?.title;
    if (!stream || !title) {
      return '';
    }
    const artist = artistText(stream);
    return artist ? `${title} — ${artist}` : title;
  });

  readonly sourceLabel = computed(() => {
    const stream = this.stream();
    return stream ? sourceLabel(stream) : '';
  });

  /** Speaker chips always show the hostname (the configured name is the room's job). */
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
