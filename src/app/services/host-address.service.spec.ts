import { TestBed } from '@angular/core/testing';
import { Preferences } from '@capacitor/preferences';
import { UserPreference } from 'src/app/enum/user-preference.enum';

import { HostAddressService } from './host-address.service';

describe('HostAddressService', () => {
  let service: HostAddressService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(HostAddressService);
  });

  describe('getAddress', () => {
    it('keeps plain IPv4', () => {
      expect(service.getAddress({ ip: '192.168.1.114', name: 'beatnik-client' })).toBe('192.168.1.114');
    });

    it('strips the IPv4-mapped IPv6 prefix', () => {
      expect(service.getAddress({ ip: '::ffff:192.168.1.114', name: 'beatnik-client' })).toBe('192.168.1.114');
    });

    it('uses the mDNS hostname for link-local IPv6', () => {
      expect(service.getAddress({ ip: 'fe80::5656:e5db:ad83:82%wlan0', name: 'beatnik-client' })).toBe('beatnik-client.local');
    });

    it('does not append .local twice', () => {
      expect(service.getAddress({ ip: 'fe80::1', name: 'beatnik-client.local' })).toBe('beatnik-client.local');
    });

    it('brackets IPv6 without zone id when there is no hostname', () => {
      expect(service.getAddress({ ip: 'fe80::1%wlan0', name: '' })).toBe('[fe80::1]');
    });

    it('maps IPv6 loopback to localhost', () => {
      expect(service.getAddress({ ip: '::1', name: 'beatnik-server' })).toBe('localhost');
    });

    it('falls back to the hostname without an IP', () => {
      expect(service.getAddress({ ip: '', name: 'beatnik-client' })).toBe('beatnik-client.local');
    });

    it('returns an empty string without a host', () => {
      expect(service.getAddress(undefined)).toBe('');
    });
  });

  describe('resolve', () => {
    let previousServerUrl: string | null;

    beforeEach(async () => {
      previousServerUrl = (await Preferences.get({ key: UserPreference.SERVER_URL })).value;
      await Preferences.set({ key: UserPreference.SERVER_URL, value: 'beatnik-server.local' });
    });

    afterEach(async () => {
      if (previousServerUrl === null) {
        await Preferences.remove({ key: UserPreference.SERVER_URL });
      } else {
        await Preferences.set({ key: UserPreference.SERVER_URL, value: previousServerUrl });
      }
    });

    it('replaces local addresses with the configured server', async () => {
      expect(await service.resolve({ ip: '127.0.0.1', name: 'beatnik-server' })).toBe('beatnik-server.local');
      expect(await service.resolve({ ip: '::1', name: 'beatnik-server' })).toBe('beatnik-server.local');
      expect(await service.resolve('localhost')).toBe('beatnik-server.local');
    });

    it('passes through remote addresses', async () => {
      expect(await service.resolve({ ip: '::ffff:192.168.1.114', name: 'x' })).toBe('192.168.1.114');
      expect(await service.resolve(' 192.168.1.20 ')).toBe('192.168.1.20');
    });
  });
});
