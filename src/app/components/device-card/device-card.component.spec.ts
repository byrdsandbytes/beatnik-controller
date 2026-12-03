import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { Group, Stream } from 'src/app/model/snapcast.model';
import { SnapcastService } from 'src/app/services/snapcast.service';
import { DeviceCardComponent } from './device-card.component';

function client(name: string, connected = true, muted = false, percent = 50) {
  return { id: `id-${name}`, connected, config: { name, volume: { muted, percent } }, host: { name: `${name}-host` } };
}

function group(partial: Partial<Group> = {}): Group {
  return { id: 'g1', name: 'Living Room', muted: false, stream_id: 'AirPlay', clients: [client('sp.1')], ...partial } as unknown as Group;
}

const STREAMS = [
  { id: 'AirPlay', status: 'playing', uri: { scheme: 'airplay', query: { name: 'AirPlay' } },
    properties: { metadata: { title: 'A Man In Need', artist: ['Richard & Linda Thompson'] } } },
  { id: 'Line', status: 'idle', uri: { scheme: 'alsa', query: { name: 'Turntable' } }, properties: { metadata: {} } },
] as unknown as Stream[];

const SPEAKERS = [{ id: 'sp.1', image: 'assets/speakers/img/KEF_Concerto_1971.webp', manufacturer: 'KEF', model: 'Concerto', year: 1971, type: '' }];

describe('DeviceCardComponent', () => {
  let fixture: ComponentFixture<DeviceCardComponent>;
  let card: DeviceCardComponent;

  function render(g: Group): void {
    fixture.componentRef.setInput('group', g);
    fixture.componentRef.setInput('streams', STREAMS);
    fixture.componentRef.setInput('speakers', SPEAKERS);
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [IonicModule.forRoot(), DeviceCardComponent],
      providers: [provideRouter([]), { provide: SnapcastService, useValue: { serverHost: '10.0.0.2' } }],
    });
    fixture = TestBed.createComponent(DeviceCardComponent);
    card = fixture.componentInstance;
  });

  it('shows the room, its stream and the matching speaker', () => {
    render(group());

    expect(card.status()).toBe('playing');
    expect(card.nowPlaying()).toBe('A Man In Need — Richard & Linda Thompson');
    expect(card.speakerModel()).toBe('KEF Concerto');
    expect(card.speakerImage()).toContain('KEF_Concerto');
  });

  it('is idle when its stream is not playing', () => {
    render(group({ stream_id: 'Line' }));

    expect(card.status()).toBe('idle');
    expect(card.nowPlaying()).toBe('');
  });

  it('is muted when the group or all connected speakers are muted', () => {
    render(group({ muted: true }));
    expect(card.status()).toBe('muted');

    render(group({ clients: [client('a', true, true), client('b', false, false)] } as never));
    expect(card.status()).toBe('muted');
  });

  it('is offline when no speaker is connected', () => {
    render(group({ clients: [client('sp.1', false)] } as never));

    expect(card.status()).toBe('offline');
  });

  it('falls back to the generic speaker image for unknown speakers', () => {
    render(group({ clients: [client('unknown')] } as never));

    expect(card.speakerModel()).toBe('');
    expect(card.speakerImage()).toContain('Beatnik_Generic_Black');
  });

  it('labels speaker chips with the hostname, not the configured name', () => {
    render(group());

    expect(card.clientName(client('sp.1') as never)).toBe('sp.1-host');
    expect(card.clientName({ id: 'no-host', config: { name: 'Kitchen' } } as never)).toBe('no-host');
  });
});
