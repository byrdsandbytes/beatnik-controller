import { Component, OnInit } from '@angular/core';
import { ReorderEndCustomEvent } from '@ionic/angular';
import { Observable } from 'rxjs';
import { Group, SnapCastServerStatusResponse } from 'src/app/model/snapcast.model';
import { GroupOrderService } from 'src/app/services/group-order.service';
import { SnapcastService } from 'src/app/services/snapcast.service';

@Component({
  selector: 'app-devices',
  templateUrl: './devices.page.html',
  styleUrls: ['./devices.page.scss'],
  standalone: false,
})
export class DevicesPage implements OnInit {

  serverState?: Observable<SnapCastServerStatusResponse | null>;

  // Reorder mode works on a snapshot so live server updates don't reshuffle the list mid-drag.
  reorderMode = false;
  reorderGroups: Group[] = [];

  constructor(
    private snapcastService: SnapcastService,
    private groupOrderService: GroupOrderService,
  ) { }

  ngOnInit() {
    this.serverState = this.snapcastService.state$;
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

  trackByGroup(index: number, group: Group): string {
    return group.id;
  }

}
