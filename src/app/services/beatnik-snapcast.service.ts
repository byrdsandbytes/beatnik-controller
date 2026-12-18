import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BeatnikApiService } from './beatnik-api.service';

export interface SnapcastStatus {
  active: boolean;  // Is the service currently running (systemctl is-active)
  enabled: boolean; // Is the service set to start on boot (systemctl is-enabled)
}

export interface SnapcastActionResponse extends SnapcastStatus {
  success: boolean;
  message: string;
}

@Injectable({
  providedIn: 'root'
})
export class BeatnikSnapcastService {

  constructor(private http: HttpClient, private api: BeatnikApiService) {}

  /**
   * Check if Snapserver is running and enabled
   */
  getStatus(host: string): Observable<SnapcastStatus> {
    return this.api.request(host, api => this.http.get<SnapcastStatus>(`${api}/snapcast/status`));
  }

  /**
   * Enable Snapserver (starts immediately and enables on boot)
   */
  enable(host: string): Observable<SnapcastActionResponse> {
    return this.api.request(host, api => this.http.post<SnapcastActionResponse>(`${api}/snapcast/enable`, {}));
  }

  /**
   * Disable Snapserver (stops immediately and disables on boot)
   */
  disable(host: string): Observable<SnapcastActionResponse> {
    return this.api.request(host, api => this.http.post<SnapcastActionResponse>(`${api}/snapcast/disable`, {}));
  }

  /**
   * Restart Snapserver
   */
  restartServer(host: string): Observable<{ success: boolean; message: string }> {
    return this.api.request(host, api => this.http.post<{ success: boolean; message: string }>(`${api}/snapcast/restart-server`, {}));
  }

  /**
   * Restart Snapclient
   */
  restartClient(host: string): Observable<{ success: boolean; message: string }> {
    return this.api.request(host, api => this.http.post<{ success: boolean; message: string }>(`${api}/snapcast/restart-client`, {}));
  }
}
