import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BeatnikApiService } from './beatnik-api.service';
import { VersionInfo } from './beatnik-update.service';

export interface NetworkQuality {
  interface: string;
  ssid: string | null;
  band: '2.4GHz' | '5GHz' | '6GHz' | null;
  frequency: number | null; // MHz
  linkQuality: number | null; // percentage, 0-100
  signalLevel: number | null; // dBm
  noiseLevel: number | null; // dBm
}

export interface SystemInfo {
  hostname: string;
  ipAddresses: string[];
  totalRam: number;
  freeRam: number;
  temperature: number | null;
  os: string;
  macAddress: string | null;
  storageType: string | null;
  model: string;
  networkQuality: NetworkQuality | null;
  versions?: VersionInfo[]; // Same as GET /api/update/versions; missing on older APIs
}

export type LedCommand =
  | { command: 'set_color'; params: { r: number; g: number; b: number } }
  | {
      command: 'pulse';
      params: {
        on_color: [number, number, number];
        off_color?: [number, number, number];
        fade_in?: number;
        fade_out?: number;
      };
    }
  | { command: 'blink'; params: { color: [number, number, number]; on_time?: number; off_time?: number } }
  | { command: 'off' };

export interface GenericResponse {
  message?: string;
  error?: string;
  success?: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class BeatnikSystemService {
  constructor(private http: HttpClient, private api: BeatnikApiService) {}

  /**
   * Get current system information (hostname, IP, RAM, temp)
   */
  getInfo(host: string): Observable<SystemInfo> {
    return this.api.request(host, api => this.http.get<SystemInfo>(`${api}/system/info`));
  }

  /**
   * Send a command to the LED
   */
  setLedState(payload: LedCommand, host: string): Observable<GenericResponse> {
    return this.api.request(host, api => this.http.post<GenericResponse>(`${api}/system/led`, payload));
  }

  /**
   * Reboot the system via the system API
   */
  reboot(host: string): Observable<GenericResponse> {
    return this.api.request(host, api => this.http.post<GenericResponse>(`${api}/system/reboot`, {}));
  }
}
