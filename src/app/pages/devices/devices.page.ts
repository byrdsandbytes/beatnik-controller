import { Component, OnInit } from '@angular/core';
import { ReorderEndCustomEvent } from '@ionic/angular';
import { combineLatest, map, Observable } from 'rxjs';
import { Speaker } from 'src/app/model/speaker.model';
import { Group, Stream } from 'src/app/model/snapcast.model';
import { groupName, isGroupOnline } from 'src/app/model/stream-display';
import { GroupOrderService } from 'src/app/services/group-order.service';
import { SnapcastService } from 'src/app/services/snapcast.service';
import { SpeakerCatalogService } from 'src/app/services/speaker-catalog.service';

interface DevicesView {
  online: Group[];
  offline: Group[];
  all: Group[];
  streams: Stream[];
  speakers: Speaker[];
}

/** All rooms (Snapcast groups) with their speakers, online first, in the user's order (reorderable). */
@Component({
  selector: 'app-devices',
  templateUrl: './devices.page.html',
  styleUrls: ['./devices.page.scss'],
  standalone: false,
})
export class DevicesPage implements OnInit {

  view$?: Observable<DevicesView | null>;

  // Reorder mode works on a snapshot so live server updates don't reshuffle the list mid-drag.
  reorderMode = false;
  reorderGroups: Group[] = [];

  readonly groupName = groupName;

  constructor(
    private snapcastService: SnapcastService,
    private groupOrderService: GroupOrderService,
    private speakerCatalog: SpeakerCatalogService,
  ) { }

  ngOnInit() {
    this.view$ = combineLatest([this.snapcastService.state$, this.speakerCatalog.speakers$]).pipe(
      map(([state, speakers]) => {
        if (!state?.server) {
          return null;
        }
        const groups = state.server.groups ?? [];
        return {
          online: groups.filter(isGroupOnline),
          offline: groups.filter(group => !isGroupOnline(group)),
          all: groups,
          streams: state.server.streams ?? [],
          speakers,
        };
      })
    );
  }

  startReorder(groups: Group[]): void {
    this.reorderGroups = [...groups];
    this.reorderMode = true;
  }

  cancelReorder(): void {
    this.reorderMode = false;
    this.reorderGroups = [];
  }

  onReorderEnd(event: ReorderEndCustomEvent): void {
    // complete() moves the item in the given array and returns it.
    this.reorderGroups = event.detail.complete([...this.reorderGroups]);
  }

  async saveReorder(): Promise<void> {
    await this.groupOrderService.saveGroupOrder(this.reorderGroups);
    this.cancelReorder();
  }

  trackByIndex(index: number): number {
    return index;
  }
}
