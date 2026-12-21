import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Preferences } from '@capacitor/preferences';
import { ToastController } from '@ionic/angular';
import { firstValueFrom, map, Observable } from 'rxjs';
import { UserPreference } from 'src/app/enum/user-preference.enum';
import { Group, Stream, StreamControlCommandType } from 'src/app/model/snapcast.model';
import {
  artistText, formatSampleFormat, groupName, isGroupOnline, sourceIcon, sourceLabel, statusLabel, streamDuration, streamName,
} from 'src/app/model/stream-display';
import { CoverDataService } from 'src/app/services/cover-data.service';
import { MopidyService } from 'src/app/services/mopidy.service';
import { SnapcastService } from 'src/app/services/snapcast.service';

interface RoomView {
  group: Group;
  name: string;
  online: boolean;
  /** Plays this stream. */
  here: boolean;
  /** Name of the stream it plays otherwise. */
  otherStream: string;
}

interface DetailRow {
  label: string;
  value: string;
}

interface StreamDetailsView {
  stream: Stream;
  name: string;
  isPlaying: boolean;
  statusLabel: string;
  cover: string;
  sourceIcon: string | null;
  sourceLabel: string;
  artist: string;
  albumLine: string;
  rooms: RoomView[];
  details: DetailRow[];
  /** Pretty-printed stream JSON with the embedded cover shortened. */
  rawJson: string;
}

/** One stream: now playing, playback controls (if the source supports them), rooms and technical details. */
@Component({
  selector: 'app-stream-details',
  templateUrl: './stream-details.page.html',
  styleUrls: ['./stream-details.page.scss'],
  standalone: false
})
export class StreamDetailsPage implements OnInit {

  streamId?: string;
  /** null = the server has no stream with this id. */
  view$?: Observable<StreamDetailsView | null>;

  streamCamillaDSPPort: number = 1235;
  serverUrl: string = '';

  /** Group ids with a "Play here" request in flight. */
  switchingGroups = new Set<string>();

  currentTrack$ = this.mopidy.currentTrack$;

  constructor(
    private activatedRoute: ActivatedRoute,
    private snapcastService: SnapcastService,
    private coverDataService: CoverDataService,
    public mopidy: MopidyService,
    private toastController: ToastController
  ) { }

  ngOnInit() {
    this.streamId = this.activatedRoute.snapshot.paramMap.get('id') || undefined;
    if (!this.streamId) {
      console.error('StreamDetailsPage: No ID found in route parameters');
      return;
    }
    const streamId = this.streamId;
    this.view$ = this.snapcastService.state$.pipe(
      map(state => {
        const stream = state?.server?.streams?.find(s => s.id === streamId);
        return stream ? this.buildView(stream, state!.server.groups ?? [], state!.server.streams) : null;
      })
    );
    this.getCamillaDspUrl();
  }

  private buildView(stream: Stream, groups: Group[], streams: Stream[]): StreamDetailsView {
    const metadata = stream.properties?.metadata;
    const query = stream.uri?.query ?? ({} as Stream['uri']['query']);
    const details: DetailRow[] = [
      { label: 'Source', value: sourceLabel(stream) },
      { label: 'Device name', value: query.devicename ?? '' },
      { label: 'Codec', value: query.codec ?? '' },
      { label: 'Sample format', value: formatSampleFormat(query.sampleformat) },
      { label: 'Chunk', value: query.chunk_ms ? `${query.chunk_ms} ms` : '' },
      { label: 'Port', value: query.port ?? '' },
      { label: 'Input device', value: (query as { device?: string }).device ?? '' },
      { label: 'Stream ID', value: stream.id },
    ].filter(row => !!row.value);

    return {
      stream,
      name: streamName(stream),
      isPlaying: stream.status === 'playing',
      statusLabel: statusLabel(stream),
      cover: this.coverDataService.coverSrc(metadata, this.snapcastService.serverHost),
      sourceIcon: sourceIcon(stream),
      sourceLabel: sourceLabel(stream),
      artist: artistText(stream),
      albumLine: [metadata?.album, streamDuration(stream)].filter(Boolean).join(' · '),
      rooms: groups.map(group => {
        const other = streams.find(s => s.id === group.stream_id);
        return {
          group,
          name: groupName(group),
          online: isGroupOnline(group),
          here: group.stream_id === stream.id,
          otherStream: other ? streamName(other) : group.stream_id,
        };
      }).sort((a, b) => Number(b.here) - Number(a.here)),
      details,
      rawJson: rawStreamJson(stream),
    };
  }

  /** Host of the Snapcast server, whose Beatnik API holds the AirPlay (Shairport Sync) settings. */
  get serverHost(): string | null {
    return this.snapcastService.serverHost;
  }

  isAirplay(stream: Stream): boolean {
    return (stream.uri?.scheme ?? '').toLowerCase() === 'airplay';
  }

  /** Assigns this stream to a group ("Play here"). */
  async playInGroup(room: RoomView, stream: Stream): Promise<void> {
    if (room.here || this.switchingGroups.has(room.group.id)) {
      return;
    }
    this.switchingGroups.add(room.group.id);
    try {
      await firstValueFrom(this.snapcastService.setGroupStream(room.group.id, stream.id));
      this.presentToast(`${room.name} now plays ${streamName(stream)}`);
    } catch (error) {
      console.error('StreamDetailsPage: Failed to set group stream', error);
      this.presentToast(`Could not switch ${room.name} to ${streamName(stream)}`);
    } finally {
      this.switchingGroups.delete(room.group.id);
    }
  }

  async control(stream: Stream, command: StreamControlCommandType): Promise<void> {
    try {
      await firstValueFrom(this.snapcastService.controlStream(stream.id, command));
    } catch (error) {
      console.error(`StreamDetailsPage: Stream control "${command}" failed`, error);
      this.presentToast(`The ${sourceLabel(stream)} source did not accept "${command}".`);
    }
  }

  onCoverError(event: Event): void {
    this.coverDataService.onCoverImageError(event);
  }

  trackByIndex(index: number): number {
    return index;
  }

  // get serverUrl from UserPreferences and append camillaDSP port
  async getCamillaDspUrl(): Promise<string> {
    const url = (await Preferences.get({ key: UserPreference.SERVER_URL })).value || '';
    const camillaPort = this.streamCamillaDSPPort || 1235; // Default port if not set
    const websocket = 'ws://' + url.replace(/(^\w+:|^)\/\//, '') + `:${camillaPort}`;
    this.serverUrl = websocket;
    return websocket;
  }

  async playHofBarRadio() {
    this.presentToast('Initializing Hofbar Radio Stream, this may take a few seconds...');
    try {
      await this.mopidy.playHofbarStream();
    } catch (error: any) {
      console.error('Failed to play stream:', error);
      this.presentToast(error.message || 'Failed to connect to media server.');
    }
  }

  async presentToast(message: string) {
    const toast = await this.toastController.create({
      message,
      duration: 2000,
      position: 'bottom'
    });
    toast.present();
  }
}

/** The stream as JSON for the "Raw JSON" section, with base64 cover data replaced by a short note. */
export function rawStreamJson(stream: Stream): string {
  return JSON.stringify(stream, (key, value) => {
    if (key === 'artData' && value && typeof value.data === 'string' && value.data.length > 64) {
      const kb = (value.data.length * 3 / 4 / 1024).toFixed(1);
      return { ...value, data: `<base64 ${value.extension || 'image'}, ${kb} kB>` };
    }
    return value;
  }, 2);
}
