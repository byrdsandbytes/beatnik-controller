import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterModule } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { Group, Stream } from 'src/app/model/snapcast.model';
import { CoverDataService } from 'src/app/services/cover-data.service';
import { SnapcastService } from 'src/app/services/snapcast.service';

/** Sources we have an icon for in assets/streams/. */
const SOURCE_ICONS = ['airplay', 'spotify', 'pipe'];

/**
 * One Snapcast stream as a "now playing" card: cover, source, state, track info and the rooms playing it.
 * Links to the stream details.
 */
@Component({
  selector: 'app-stream-card',
  standalone: true,
  imports: [IonicModule, RouterModule],
  templateUrl: './stream-card.component.html',
  styleUrls: ['./stream-card.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StreamCardComponent {
  private readonly covers = inject(CoverDataService);
  private readonly snapcast = inject(SnapcastService);

  readonly stream = input.required<Stream>();
  /** All groups of the server; the card shows those playing this stream. */
  readonly groups = input<Group[]>([]);

  readonly isPlaying = computed(() => this.stream().status === 'playing');

  readonly statusLabel = computed(() => {
    const status = this.stream().status || 'unknown';
    return status.charAt(0).toUpperCase() + status.slice(1);
  });

  readonly metadata = computed(() => this.stream().properties?.metadata);

  readonly cover = computed(() => this.covers.coverSrc(this.metadata(), this.snapcast.serverHost));

  /** Display name: the name in the stream URI, else the stream id. */
  readonly name = computed(() => this.stream().uri?.query?.name || this.stream().id);

  readonly sourceIcon = computed(() => {
    const scheme = (this.stream().uri?.scheme ?? '').toLowerCase();
    return SOURCE_ICONS.includes(scheme) ? `assets/streams/${scheme}.svg` : null;
  });

  readonly sourceLabel = computed(() => {
    const scheme = this.stream().uri?.scheme ?? '';
    const labels: Record<string, string> = { airplay: 'AirPlay', spotify: 'Spotify', librespot: 'Spotify', alsa: 'Line in', pipe: 'Pipe' };
    return labels[scheme.toLowerCase()] ?? scheme;
  });

  readonly artist = computed(() => {
    const artist = this.metadata()?.artist as string[] | string | undefined;
    return Array.isArray(artist) ? artist.filter(Boolean).join(', ') : (artist ?? '');
  });

  readonly duration = computed(() => {
    const seconds = Number((this.metadata() as { duration?: number } | undefined)?.duration);
    if (!Number.isFinite(seconds) || seconds <= 0) {
      return '';
    }
    const total = Math.round(seconds);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  });

  /** "Album · 5:50" (either part may be missing). */
  readonly albumLine = computed(() => [this.metadata()?.album, this.duration()].filter(Boolean).join(' · '));

  /** Groups set to this stream, with their display name and whether any client is connected. */
  readonly rooms = computed(() => this.groups()
    .filter(group => group.stream_id === this.stream().id)
    .map(group => ({
      id: group.id,
      name: group.name || group.clients?.map(c => c.config?.name || c.host?.name).filter(Boolean).join(', ') || 'Unnamed group',
      online: group.clients?.some(c => c.connected) ?? false,
    })));

  onCoverError(event: Event): void {
    this.covers.onCoverImageError(event);
  }
}
