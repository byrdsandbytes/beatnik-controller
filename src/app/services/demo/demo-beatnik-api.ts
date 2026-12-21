import { SUPPORTED_HATS } from 'src/app/constant/hat.constant';
import type { HardwareStatus, HatProfile } from '../beatnik-hardware.service';
import type { SnapcastStatus } from '../beatnik-snapcast.service';
import type { SystemInfo } from '../beatnik-system.service';
import type { UpdateOverview, UpdateStatus, UpdateTarget, VersionsResponse } from '../beatnik-update.service';
import { BEATNIK_API_PORTS } from '../beatnik-api.service';

/**
 * In-memory stand-in for the Beatnik API (`http://<host>:<port>/api/...`, see BEATNIK_API_PORTS) used in demo mode.
 * Every host gets its own demo device; changes (soundcard, default configs, snapcast on/off)
 * are kept for the session so the UI reacts like it would with a real device.
 */

export interface DemoApiResponse {
  status: number;
  body: unknown;
}

export const DEMO_PLAYBACK_CONFIGS = ['stereo-3-band-eq.yml', 'stereo-flat.yml', 'loudness.yml', 'bi-amp-crossover.yml'];
export const DEMO_PREAMP_CONFIGS = ['preamp-flat.yml', 'preamp-riaa.yml'];

const NOTE = 'Demo mode: nothing was changed on a real device.';

interface DemoDevice {
  hatId: string;
  prerelease: boolean; // Whether the last update included pre-releases
  playbackConfig: string;
  preampConfig: string | null;
  snapserverActive: boolean;
  snapserverEnabled: boolean;
  ledColor: [number, number, number];
}

function hatProfile(id: string): HatProfile {
  const hat = SUPPORTED_HATS[id] ?? Object.values(SUPPORTED_HATS)[0];
  const { testedbyBeatnik, testedByCommunity, ...profile } = hat as typeof hat;
  return profile as HatProfile;
}

/** Matches a Beatnik API URL on any port the app tries: `[1]` is the host, `[2]` the path below `/api/`. */
const API_URL_PATTERN = new RegExp(`^https?://([^/]+):(?:${BEATNIK_API_PORTS.join('|')})/api/([^?#]*)`);

/** Order in which an 'all' update runs */
const UPDATE_TARGETS: readonly UpdateTarget[] = ['bleno', 'controller', 'raspotify', 'api'];

export class DemoBeatnikApi {
  private readonly devices = new Map<string, DemoDevice>();

  /** Handles one request; `null` if the URL is not a Beatnik API URL. */
  handle(method: string, url: string, body: unknown): DemoApiResponse | null {
    const match = API_URL_PATTERN.exec(url);
    if (!match) {
      return null;
    }
    const host = match[1];
    const path = match[2].replace(/\/+$/, '');
    const query = new URLSearchParams(url.split('?')[1] ?? '');
    const device = this.device(host);
    const verb = method.toUpperCase();
    const ok = (payload: unknown): DemoApiResponse => ({ status: 200, body: payload });

    switch (`${verb} ${path}`) {
      // --- hardware ---
      case 'GET hardware/hats':
        return ok(Object.keys(SUPPORTED_HATS).map(hatProfile));
      case 'GET hardware/status':
        return ok(this.hardwareStatus(device));
      case 'GET hardware/camilla/configs':
        return ok({ configs: DEMO_PLAYBACK_CONFIGS });
      case 'GET hardware/camilla/configs/default':
        return ok({ fileName: device.playbackConfig });
      case 'PUT hardware/camilla/configs/default':
        device.playbackConfig = (body as { fileName?: string })?.fileName ?? device.playbackConfig;
        return ok({ status: 'ok', fileName: device.playbackConfig, camillaRestarted: true });
      case 'GET hardware/camilla/preamp/configs':
        return ok({ configs: DEMO_PREAMP_CONFIGS });
      case 'GET hardware/camilla/preamp/configs/default':
        return ok({ fileName: device.preampConfig });
      case 'PUT hardware/camilla/preamp/configs/default':
        device.preampConfig = (body as { fileName?: string })?.fileName ?? device.preampConfig;
        return ok({ status: 'ok', fileName: device.preampConfig, camillaRestarted: true });
      case 'POST hardware/apply':
        device.hatId = (body as { hatId?: string })?.hatId ?? device.hatId;
        return ok({ status: 'ok', message: NOTE, rebootRequired: false });
      case 'POST hardware/reboot':
      case 'POST system/reboot':
        return ok({ success: true, message: NOTE });

      // --- system ---
      case 'GET system/info':
        return ok(this.systemInfo(host));
      case 'POST system/led':
        return ok({ success: true, message: NOTE });

      // --- snapcast service ---
      case 'GET snapcast/status':
        return ok(this.snapcastStatus(device));
      case 'POST snapcast/enable':
        device.snapserverActive = device.snapserverEnabled = true;
        return ok({ ...this.snapcastStatus(device), success: true, message: NOTE });
      case 'POST snapcast/disable':
        device.snapserverActive = device.snapserverEnabled = false;
        return ok({ ...this.snapcastStatus(device), success: true, message: NOTE });
      case 'POST snapcast/restart-server':
      case 'POST snapcast/restart-client':
        return ok({ success: true, message: NOTE });

      // --- updates ---
      case 'GET update/status':
        return ok(this.updateStatus(device));
      case 'GET update/versions':
        return ok(this.versions());
    }
    const update = /^update\/(bleno|controller|api|raspotify|all)$/.exec(path);
    if (verb === 'POST' && update) {
      const targets: UpdateTarget[] = update[1] === 'all' ? [...UPDATE_TARGETS] : [update[1] as UpdateTarget];
      const prerelease = query.get('prerelease') === 'true';
      device.prerelease = prerelease;
      return ok({ success: true, message: `${NOTE} Everything is already up to date.`, targets, prerelease });
    }
    return { status: 404, body: { error: `Demo mode: ${verb} /api/${path} is not simulated.` } };
  }

  private device(host: string): DemoDevice {
    let device = this.devices.get(host);
    if (!device) {
      const hats = Object.keys(SUPPORTED_HATS);
      const seed = hostSeed(host);
      device = {
        hatId: hats[seed % hats.length],
        prerelease: false,
        playbackConfig: DEMO_PLAYBACK_CONFIGS[seed % DEMO_PLAYBACK_CONFIGS.length],
        preampConfig: seed % 3 === 0 ? DEMO_PREAMP_CONFIGS[0] : null,
        snapserverActive: seed % 4 === 0,
        snapserverEnabled: seed % 4 === 0,
        ledColor: [245, 243, 232],
      };
      this.devices.set(host, device);
    }
    return device;
  }

  private hardwareStatus(device: DemoDevice): HardwareStatus {
    const profile = hatProfile(device.hatId);
    return {
      currentConfig: profile,
      detectedHardware: profile,
      isMatch: true,
      eepromReadDisabled: false,
      camillaConfigFile: device.playbackConfig,
      preampConfigFile: device.preampConfig,
    };
  }

  private systemInfo(host: string): SystemInfo {
    const seed = hostSeed(host);
    const totalRam = 3796; // MB, like the API reports it
    return {
      hostname: `beatnik-${String(seed % 1000).padStart(3, '0')}`,
      ipAddresses: [/^\d+\.\d+\.\d+\.\d+$/.test(host) ? host : '192.168.1.150'],
      totalRam,
      freeRam: Math.round(totalRam * (0.55 + (seed % 20) / 100)),
      temperature: 44 + (seed % 9) + Math.round(Math.random() * 10) / 10,
      os: 'Debian GNU/Linux 12 (bookworm)',
      macAddress: `dc:a6:32:${hex(seed)}:${hex(seed >> 3)}:${hex(seed >> 5)}`,
      storageType: 'SD card',
      model: 'Raspberry Pi 4 Model B Rev 1.5',
      networkQuality: {
        interface: 'wlan0',
        ssid: 'Beatnik Demo',
        band: '5GHz',
        frequency: 5180,
        linkQuality: 70 + (seed % 25),
        signalLevel: -48 - (seed % 15),
        noiseLevel: -92,
      },
      versions: this.versions().versions,
    };
  }

  private snapcastStatus(device: DemoDevice): SnapcastStatus {
    return { active: device.snapserverActive, enabled: device.snapserverEnabled };
  }

  private updateStatus(device: DemoDevice): UpdateOverview {
    const finishedAt = new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString();
    return {
      busy: false,
      targets: UPDATE_TARGETS.map((target): UpdateStatus => ({
        target, state: 'success', finishedAt, message: 'Up to date (demo)',
        // Only the Debian packages from GitHub have a pre-release channel
        ...(target === 'bleno' || target === 'api' ? { prerelease: device.prerelease } : {}),
      })),
    };
  }

  private versions(): VersionsResponse {
    return {
      versions: [
        { target: 'bleno', installed: true, version: '1.4.2', updatable: true },
        { target: 'controller', installed: true, version: '0.9.0', updatable: true },
        { target: 'api', installed: true, version: '2.3.1', updatable: true },
        { target: 'raspotify', installed: true, version: '0.45.0', updatable: true },
        { target: 'snapserver', installed: true, version: '0.31.0', updatable: false },
        { target: 'snapclient', installed: true, version: '0.31.0', updatable: false },
      ],
    };
  }
}

function hostSeed(host: string): number {
  let hash = 0;
  for (const char of host) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  }
  return hash;
}

function hex(value: number): string {
  return (value & 0xff).toString(16).padStart(2, '0');
}
