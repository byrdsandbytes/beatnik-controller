/**
 * Whether a Snapcast client runs on an ESP32 (e.g. Louder-ESP32 with esparagus-snapclient), based on what
 * it reports to the Snapcast server: `"os": "esp32"`, `"arch": "xtensa"`. Such devices have no Beatnik API.
 */
export function isEsp32Host(host: { os?: string; arch?: string } | null | undefined): boolean {
  const os = (host?.os ?? '').trim().toLowerCase();
  const arch = (host?.arch ?? '').trim().toLowerCase();
  return os.startsWith('esp32') || arch === 'xtensa';
}
