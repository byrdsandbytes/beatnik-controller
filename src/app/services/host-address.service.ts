import { Injectable } from '@angular/core';
import { Preferences } from '@capacitor/preferences';
import { UserPreference } from 'src/app/enum/user-preference.enum';
import { Host } from 'src/app/model/snapcast.model';

export type HostLike = Pick<Host, 'ip' | 'name'>;

const IPV4_PATTERN = /^\d{1,3}(\.\d{1,3}){3}$/;
// Addresses a client on the server itself reports (loopback, docker bridge)
const LOCAL_ADDRESSES = ['127.0.0.1', '172.18.0.1', 'localhost'];

/**
 * Turns the addresses Snapcast reports for its hosts into ones this app can connect to.
 *
 * Snapcast reports the address a client used to connect, which is not always usable from here:
 * - IPv4-mapped IPv6 (`::ffff:192.168.1.114`) -> `192.168.1.114`
 * - IPv6 link-local with zone id (`fe80::…%wlan0`) -> only valid on the server's interface and
 *   breaks URLs, so we fall back to the mDNS hostname (`<name>.local`)
 * - loopback / docker bridge -> the client runs on the server, so the configured server URL is used
 */
@Injectable({
  providedIn: 'root'
})
export class HostAddressService {

  /**
   * Synchronous normalisation, e.g. for display. Does not replace local addresses,
   * use {@link resolve} before connecting to a device.
   */
  getAddress(host: HostLike | undefined | null): string {
    const ip = (host?.ip ?? '').trim().replace(/^::ffff:/i, '');
    const name = (host?.name ?? '').trim();

    if (!ip || IPV4_PATTERN.test(ip)) {
      return ip || this.toMdnsName(name);
    }
    if (ip === '::1') {
      return 'localhost';
    }
    // Any other IPv6: prefer the hostname, it resolves on every device in the network
    if (name) {
      return this.toMdnsName(name);
    }
    // Last resort: drop the zone id and bracket it so it can be used in a URL
    return `[${ip.split('%')[0]}]`;
  }

  /**
   * Address to connect to for a Snapcast host or a plain IP / hostname.
   * Local addresses are replaced by the configured server URL.
   */
  async resolve(host: HostLike | string | undefined | null): Promise<string> {
    const address = typeof host === 'string' ? host.trim() : this.getAddress(host);
    if (this.isLocalAddress(address)) {
      return await this.getServerUrl();
    }
    return address;
  }

  isLocalAddress(address: string): boolean {
    return LOCAL_ADDRESSES.includes(address);
  }

  private async getServerUrl(): Promise<string> {
    const result = await Preferences.get({ key: UserPreference.SERVER_URL });
    return result.value ?? '';
  }

  private toMdnsName(name: string): string {
    if (!name) {
      return '';
    }
    return name.endsWith('.local') ? name : `${name}.local`;
  }
}
