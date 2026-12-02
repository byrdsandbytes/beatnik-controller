import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { firstValueFrom, of } from 'rxjs';
import { DeviceCardComponent } from 'src/app/components/device-card/device-card.component';
import { SnapCastServerStatusResponse } from 'src/app/model/snapcast.model';
import { GroupOrderService } from 'src/app/services/group-order.service';
import { SnapcastService } from 'src/app/services/snapcast.service';
import { SpeakerCatalogService } from 'src/app/services/speaker-catalog.service';
import { DevicesPage } from './devices.page';

const client = (connected: boolean) => ({ id: 'c', connected, config: { name: 'sp.1', volume: { muted: false, percent: 50 } }, host: {} });

const STATE = {
  server: {
    streams: [],
    groups: [
      { id: 'g1', name: 'Living Room', stream_id: 'x', clients: [client(true)] },
      { id: 'g2', name: 'Garage', stream_id: 'x', clients: [client(false)] },
      { id: 'g3', name: 'Kitchen', stream_id: 'x', clients: [client(false), client(true)] },
    ],
  },
} as unknown as SnapCastServerStatusResponse;

describe('DevicesPage', () => {
  let component: DevicesPage;
  let fixture: ComponentFixture<DevicesPage>;
  let groupOrder: jasmine.SpyObj<GroupOrderService>;

  beforeEach(() => {
    groupOrder = jasmine.createSpyObj<GroupOrderService>('GroupOrderService', ['saveGroupOrder']);
    groupOrder.saveGroupOrder.and.resolveTo();

    TestBed.configureTestingModule({
      declarations: [DevicesPage],
      imports: [IonicModule.forRoot(), DeviceCardComponent],
      providers: [
        provideRouter([]),
        { provide: SnapcastService, useValue: { state$: of(STATE), serverHost: null } },
        { provide: SpeakerCatalogService, useValue: { speakers$: of([]) } },
        { provide: GroupOrderService, useValue: groupOrder },
      ],
    });
    fixture = TestBed.createComponent(DevicesPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('splits rooms into online and offline, keeping their order', async () => {
    const view = (await firstValueFrom(component.view$!))!;

    expect(view.online.map(g => g.name)).toEqual(['Living Room', 'Kitchen']);
    expect(view.offline.map(g => g.name)).toEqual(['Garage']);
  });

  it('saves the new order from reorder mode', async () => {
    const view = (await firstValueFrom(component.view$!))!;
    component.startReorder(view.all);
    component.reorderGroups.reverse();

    await component.saveReorder();

    expect(groupOrder.saveGroupOrder).toHaveBeenCalledWith(jasmine.arrayContaining(view.all));
    expect((groupOrder.saveGroupOrder.calls.mostRecent().args[0] as { name: string }[]).map(g => g.name))
      .toEqual(['Kitchen', 'Garage', 'Living Room']);
    expect(component.reorderMode).toBeFalse();
  });
});
