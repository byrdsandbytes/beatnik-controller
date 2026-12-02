import { Component, OnInit } from '@angular/core';
import { map, Observable } from 'rxjs';
import { Group, Stream } from 'src/app/model/snapcast.model';
import { SnapcastService } from 'src/app/services/snapcast.service';

interface StreamsView {
  playing: Stream[];
  idle: Stream[];
  groups: Group[];
}

/** All Snapcast streams with their state, cover and the rooms playing them. Playing streams first. */
@Component({
  selector: 'app-streams',
  templateUrl: './streams.page.html',
  styleUrls: ['./streams.page.scss'],
  standalone: false,
})
export class StreamsPage implements OnInit {
  view$?: Observable<StreamsView | null>;

  constructor(private readonly snapcastService: SnapcastService) { }

  ngOnInit() {
    this.view$ = this.snapcastService.state$.pipe(
      map(state => {
        if (!state?.server) {
          return null;
        }
        const streams = state.server.streams ?? [];
        return {
          playing: streams.filter(stream => stream.status === 'playing'),
          idle: streams.filter(stream => stream.status !== 'playing'),
          groups: state.server.groups ?? [],
        };
      })
    );
  }

  trackByStream(index: number, stream: Stream): string {
    return stream.id;
  }
}
