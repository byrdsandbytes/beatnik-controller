import { Host } from 'src/app/model/snapcast.model';

const IPV4_PATTERN = /^\d{1,3}(\.\d{1,3}){3}$/;

/**
 * Turns the address Snapcast reports for a host into one we can actually connect to.
 *
 * Snapcast reports the address the client used to connect, which is not always IPv4:
 * - IPv4-mapped IPv6 (`::ffff:192.168.1.114`) -> `192.168.1.114`
 * - IPv6 link-local with zone id (`fe80::…%wlan0`) -> only valid on the server's interface and
 *   breaks URLs, so we fall back to the mDNS hostname (`<name>.local`)
 * - IPv6 loopback (`::1`) -> `localhost`, so the "client runs on the server" handling still applies
 */
export function getHostAddress(host: Pick<Host, 'ip' | 'name'> | undefined | null): string {
  const ip = (host?.ip ?? '').trim().replace(/^::ffff:/i, '');
  const name = (host?.name ?? '').trim();

  if (!ip || IPV4_PATTERN.test(ip)) {
    return ip || toMdnsName(name);
  }
  if (ip === '::1') {
    return 'localhost';
  }
  // Any other IPv6: prefer the hostname, it resolves on every device in the network
  if (name) {
    return toMdnsName(name);
  }
  // Last resort: drop the zone id and bracket it so it can be used in a URL
  return `[${ip.split('%')[0]}]`;
}

function toMdnsName(name: string): string {
  if (!name) {
    return '';
  }
  return name.endsWith('.local') ? name : `${name}.local`;
}
