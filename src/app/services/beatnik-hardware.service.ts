import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BeatnikApiService } from './beatnik-api.service';

// Interfaces matching the API types
export interface HatProfile {
  id: string;
  name: string;
  overlay: string;
  eepromMatch?: string;
  camilla: {
    device: string;
    format: string;
    channels?: number;
  };
}

export interface HardwareStatus {
  currentConfig: HatProfile | null;
  detectedHardware: HatProfile | null;
  isMatch: boolean;
  eepromReadDisabled: boolean;
  camillaConfigFile: string | null; // Active playback (default) config
  preampConfigFile: string | null; // Active line-in (preamp) config, null if no preamp is set up
}

export interface ApplyResponse {
  status: string;
  message: string;
  rebootRequired: boolean;
}

export interface CamillaConfigListResponse {
  configs: string[];
}

export interface CamillaDefaultConfigResponse {
  fileName: string | null;
}

export interface SetCamillaDefaultConfigRequest {
  fileName: string;
}

export interface SetCamillaDefaultConfigResponse {
  status: string;
  fileName: string;
  camillaRestarted: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class BeatnikHardwareService {

  constructor(private http: HttpClient, private api: BeatnikApiService) {}

  /**
   * Get a list of all supported HATs
   */
  getHats(host: string): Observable<HatProfile[]> {
    return this.api.request(host, api => this.http.get<HatProfile[]>(`${api}/hardware/hats`));
  }

  /**
   * Get the current system status (configured vs detected hardware)
   */
  getStatus(host: string): Observable<HardwareStatus> {
    return this.api.request(host, api => this.http.get<HardwareStatus>(`${api}/hardware/status`));
  }

  /**
   * Get all available CamillaDSP config files
   */
  getCamillaConfigs(host: string): Observable<CamillaConfigListResponse> {
    return this.api.request(host, api => this.http.get<CamillaConfigListResponse>(`${api}/hardware/camilla/configs`));
  }

  /**
   * Get the active default CamillaDSP config file
   */
  getDefaultCamillaConfig(host: string): Observable<CamillaDefaultConfigResponse> {
    return this.api.request(host, api => this.http.get<CamillaDefaultConfigResponse>(`${api}/hardware/camilla/configs/default`));
  }

  /**
   * Set the default CamillaDSP config file
   */
  setDefaultCamillaConfig(fileName: string, host: string): Observable<SetCamillaDefaultConfigResponse> {
    return this.api.request(host, api => this.http.put<SetCamillaDefaultConfigResponse>(
      `${api}/hardware/camilla/configs/default`,
      { fileName } satisfies SetCamillaDefaultConfigRequest
    ));
  }

  // Line in (preamp CamillaDSP instance). These calls fail if no preamp is set up.

  /**
   * List the available line-in (preamp) configs
   */
  getLineInConfigs(host: string): Observable<CamillaConfigListResponse> {
    return this.api.request(host, api => this.http.get<CamillaConfigListResponse>(`${api}/hardware/camilla/preamp/configs`));
  }

  /**
   * Get the active line-in (preamp) config
   */
  getLineInDefaultConfig(host: string): Observable<CamillaDefaultConfigResponse> {
    return this.api.request(host, api => this.http.get<CamillaDefaultConfigResponse>(`${api}/hardware/camilla/preamp/configs/default`));
  }

  /**
   * Set the active line-in (preamp) config (restarts the preamp CamillaDSP service)
   */
  setLineInDefaultConfig(fileName: string, host: string): Observable<SetCamillaDefaultConfigResponse> {
    return this.api.request(host, api => this.http.put<SetCamillaDefaultConfigResponse>(
      `${api}/hardware/camilla/preamp/configs/default`,
      { fileName } satisfies SetCamillaDefaultConfigRequest
    ));
  }

  /**
   * Apply a new hardware configuration
   * This will update config.txt and the playback CamillaDSP config
   */
  applyConfiguration(hatId: string, host: string): Observable<ApplyResponse> {
    return this.api.request(host, api => this.http.post<ApplyResponse>(`${api}/hardware/apply`, { hatId }));
  }

  /**
   * Trigger a system reboot
   */
  reboot(host: string): Observable<void> {
    return this.api.request(host, api => this.http.post<void>(`${api}/hardware/reboot`, {}));
  }
}
