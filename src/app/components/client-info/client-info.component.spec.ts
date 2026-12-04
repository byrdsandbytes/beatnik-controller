import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { SimpleChange } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { Client } from 'src/app/model/snapcast.model';

import { ClientInfoComponent } from './client-info.component';

function client(host: Partial<Client['host']>): Client {
  return {
    id: 'client-1',
    connected: true,
    host: { arch: '', ip: '', mac: '', name: '', os: '', ...host },
    config: { instance: 1, latency: 0, name: '', volume: { muted: false, percent: 50 } },
    lastSeen: { sec: 0, usec: 0 },
    snapclient: { name: 'Snapclient', protocolVersion: 2, version: '0.31.0' },
  } as Client;
}

/** As reported by a Louder-ESP32 to the Snapcast server. */
const ESP32_HOST = { arch: 'xtensa', ip: '::ffff:192.168.1.72', mac: '28:05:A5:45:0D:E8', name: 'louder-esp32', os: 'esp32' };
const PI_HOST = { arch: 'aarch64', ip: '192.168.1.114', mac: 'dc:a6:32:00:00:01', name: 'beatnik-pi', os: 'Debian GNU/Linux 12 (bookworm)' };

describe('ClientInfoComponent', () => {
  let component: ClientInfoComponent;
  let fixture: ComponentFixture<ClientInfoComponent>;

  async function setClient(value: Client): Promise<void> {
    component.client = value;
    await component.ngOnChanges({ client: new SimpleChange(undefined, value, true) });
  }

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      declarations: [ClientInfoComponent],
      imports: [IonicModule.forRoot()],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(ClientInfoComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }));

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('shows the ESP32 DSP instead of the Beatnik-Pi tabs for an ESP32 client', async () => {
    await setClient(client(ESP32_HOST));

    expect(component.isEsp32).toBeTrue();
    expect(component.segment).toBe('esp32-dsp');
    // IPv4-mapped address from Snapcast is normalised for the device API
    expect(component.deviceHost).toBe('192.168.1.72');
    // No Beatnik API calls (port 3000) for ESP32 devices
    TestBed.inject(HttpTestingController).expectNone(() => true);
  });

  it('keeps the CamillaDSP tab for a Beatnik Pi client', async () => {
    await setClient(client(PI_HOST));

    expect(component.isEsp32).toBeFalse();
    expect(component.segment).toBe('camilla-dsp');
  });

  it('switches tabs when the selected client changes type', async () => {
    await setClient(client(ESP32_HOST));
    expect(component.segment).toBe('esp32-dsp');

    await setClient(client(PI_HOST));
    expect(component.segment).toBe('camilla-dsp');
  });
});
