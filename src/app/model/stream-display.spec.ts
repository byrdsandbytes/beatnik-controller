import { Group, Stream } from './snapcast.model';
import {
  artistText, formatDuration, formatSampleFormat, groupName, isGroupOnline, sourceIcon, sourceLabel, statusLabel, streamName,
} from './stream-display';

function stream(partial: Partial<Stream> & { scheme?: string; name?: string; artist?: unknown } = {}): Stream {
  return {
    id: 'Spotify',
    status: partial.status ?? 'playing',
    uri: { scheme: partial.scheme ?? 'spotify', query: { name: partial.name ?? 'Spotify' } } as Stream['uri'],
    properties: { metadata: { artist: partial.artist ?? ['A', 'B'] } } as unknown as Stream['properties'],
  } as Stream;
}

describe('stream-display', () => {
  it('names streams by their URI name, else id', () => {
    expect(streamName(stream({ name: 'Kitchen Radio' }))).toBe('Kitchen Radio');
    expect(streamName(stream({ name: '' }))).toBe('Spotify');
  });

  it('labels sources and only offers icons that exist', () => {
    expect(sourceLabel(stream({ scheme: 'airplay' }))).toBe('AirPlay');
    expect(sourceLabel(stream({ scheme: 'alsa' }))).toBe('Line in');
    expect(sourceIcon(stream({ scheme: 'spotify' }))).toBe('assets/streams/spotify.svg');
    expect(sourceIcon(stream({ scheme: 'alsa' }))).toBeNull();
  });

  it('capitalises the status', () => {
    expect(statusLabel(stream({ status: 'idle' }))).toBe('Idle');
  });

  it('joins artists', () => {
    expect(artistText(stream())).toBe('A, B');
    expect(artistText(stream({ artist: 'Solo' }))).toBe('Solo');
  });

  it('formats durations', () => {
    expect(formatDuration(350.56)).toBe('5:51');
    expect(formatDuration(3725)).toBe('1:02:05');
    expect(formatDuration(undefined)).toBe('');
  });

  it('formats Snapcast sample formats', () => {
    expect(formatSampleFormat('44100:16:2')).toBe('44.1 kHz · 16 bit · 2 ch');
    expect(formatSampleFormat('48000:24:2')).toBe('48 kHz · 24 bit · 2 ch');
    expect(formatSampleFormat('*:16:*')).toBe('*:16:*');
  });

  it('names groups by name, else by client names', () => {
    const client = (name: string, connected: boolean) =>
      ({ config: { name }, host: { name: 'host' }, connected }) as unknown as Group['clients'][number];
    const group = { name: '', clients: [client('sp.1', false), client('sp.2', true)] } as unknown as Group;
    expect(groupName(group)).toBe('sp.1, sp.2');
    expect(groupName({ ...group, name: 'Office' })).toBe('Office');
    expect(isGroupOnline(group)).toBeTrue();
  });
});
