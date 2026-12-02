import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterModule } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { Group, Stream } from 'src/app/model/snapcast.model';
import {
  artistText, groupName, isGroupOnline, sourceIcon, sourceLabel, statusLabel, streamDuration, streamName,
} from 'src/app/model/stream-display';
import { CoverDataService } from 'src/app/services/cover-data.service';
import { SnapcastService } from 'src/app/services/snapcast.service';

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

  readonly statusLabel = computed(() => statusLabel(this.stream()));

  readonly metadata = computed(() => this.stream().properties?.metadata);

  readonly cover = computed(() => this.covers.coverSrc(this.metadata(), this.snapcast.serverHost));

  readonly name = computed(() => streamName(this.stream()));
  readonly sourceIcon = computed(() => sourceIcon(this.stream()));
  readonly sourceLabel = computed(() => sourceLabel(this.stream()));
  readonly artist = computed(() => artistText(this.stream()));
  readonly duration = computed(() => streamDuration(this.stream()));

  /** "Album · 5:50" (either part may be missing). */
  readonly albumLine = computed(() => [this.metadata()?.album, this.duration()].filter(Boolean).join(' · '));

  /** Groups set to this stream, with their display name and whether any client is connected. */
  readonly rooms = computed(() => this.groups()
    .filter(group => group.stream_id === this.stream().id)
    .map(group => ({
      id: group.id,
      name: groupName(group),
      online: isGroupOnline(group),
    })));

  onCoverError(event: Event): void {
    this.covers.onCoverImageError(event);
  }
}
