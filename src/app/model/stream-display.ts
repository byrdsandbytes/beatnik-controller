import { Group, Stream } from './snapcast.model';

/**
 * Display helpers for Snapcast streams, shared by the stream card and the stream details page.
 */

/** Sources we have an icon for in assets/streams/. */
const SOURCE_ICONS = ['airplay', 'spotify', 'pipe'];

const SOURCE_LABELS: Record<string, string> = {
  airplay: 'AirPlay', spotify: 'Spotify', librespot: 'Spotify', alsa: 'Line in', pipe: 'Pipe',
  file: 'File', process: 'Process', tcp: 'TCP', meta: 'Meta stream',
};

/** The name in the stream URI, else the stream id. */
export function streamName(stream: Stream): string {
  return stream.uri?.query?.name || stream.id;
}

export function sourceLabel(stream: Stream): string {
  const scheme = stream.uri?.scheme ?? '';
  return SOURCE_LABELS[scheme.toLowerCase()] ?? scheme;
}

export function sourceIcon(stream: Stream): string | null {
  const scheme = (stream.uri?.scheme ?? '').toLowerCase();
  return SOURCE_ICONS.includes(scheme) ? `assets/streams/${scheme}.svg` : null;
}

/** "Playing", "Idle", … */
export function statusLabel(stream: Stream): string {
  const status = stream.status || 'unknown';
  return status.charAt(0).toUpperCase() + status.slice(1);
}

export function artistText(stream: Stream): string {
  const artist = stream.properties?.metadata?.artist as string[] | string | undefined;
  return Array.isArray(artist) ? artist.filter(Boolean).join(', ') : (artist ?? '');
}

/** "5:51" from seconds, '' if unknown. */
export function formatDuration(seconds: unknown): string {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value <= 0) {
    return '';
  }
  const total = Math.round(value);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

export function streamDuration(stream: Stream): string {
  return formatDuration((stream.properties?.metadata as { duration?: number } | undefined)?.duration);
}

/** "44100:16:2" → "44.1 kHz · 16 bit · 2 ch". */
export function formatSampleFormat(format: string | undefined): string {
  const [rate, bits, channels] = (format ?? '').split(':').map(Number);
  if (!rate) {
    return format ?? '';
  }
  return [`${Number((rate / 1000).toFixed(1))} kHz`, bits ? `${bits} bit` : '', channels ? `${channels} ch` : '']
    .filter(Boolean).join(' · ');
}

/** Group display name: its name, else its clients' names. */
export function groupName(group: Group): string {
  return group.name
    || group.clients?.map(c => c.config?.name || c.host?.name).filter(Boolean).join(', ')
    || 'Unnamed group';
}

export function isGroupOnline(group: Group): boolean {
  return group.clients?.some(c => c.connected) ?? false;
}
