import { Injectable } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { defer, Observable, throwError } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';
import { MdnsService } from '@byrds/capacitor-mdns';

/** Port the Beatnik Hardware API listens on. */
export const BEATNIK_API_PORT = 4410;

/**
 * Port the Hardware API listened on before 4410.
 * @deprecated Remove it from {@link BEATNIK_API_PORTS} once every device runs an API on 4410.
 */
export const LEGACY_BEATNIK_API_PORT = 3000;

/** Ports to try for a Beatnik API, in this order. */
export const BEATNIK_API_PORTS: readonly number[] = [BEATNIK_API_PORT, LEGACY_BEATNIK_API_PORT];

/**
 * Finds the port the Beatnik Hardware API of a device answers on.
 *
 * Devices found via mDNS (`_beatnik._tcp.`) advertise their port, so {@link setPort} records it.
 * The self-hosted Docker controller cannot broadcast mDNS, and most hosts come from Snapcast
 * without a port anyway, so {@link request} probes {@link BEATNIK_API_PORTS} in order and
 * remembers the port that answered.
 */
@Injectable({
  providedIn: 'root'
})
export class BeatnikApiService {
  /** Port known to work, by host */
  private readonly ports = new Map<string, number>();

  /** Remember the port a device advertises (via mDNS) or answered on. */
  setPort(host: string, port: number): void {
    const key = this.key(host);
    if (key && Number.isInteger(port) && port > 0) {
      this.ports.set(key, port);
    }
  }

  /**
   * Remember the port of a `_beatnik._tcp.` service found via mDNS, under each address the
   * device is reachable by (IPs and `<name>.local`), since hosts from Snapcast come in either form.
   */
  rememberService(service: Pick<MdnsService, 'port' | 'hosts' | 'hostname'>): void {
    for (const host of [...(service.hosts ?? []), service.hostname ?? '']) {
      this.setPort(host, service.port);
    }
  }

  /** The port known to work for `host`, if any. */
  getPort(host: string): number | undefined {
    return this.ports.get(this.key(host));
  }

  /** Base URL of the API for `host`: `http://<host>:<port>/api`. */
  apiUrl(host: string, port: number): string {
    return `http://${host}:${port}/api`;
  }

  /**
   * Run `send` against the API of `host`. `send` gets the base URL (`http://<host>:<port>/api`).
   * The known port is tried first, then the other {@link BEATNIK_API_PORTS}. The next port is
   * tried only when nothing answered on the current one (status 0); an HTTP error means the API
   * is there, so it is passed on unchanged. A request is never sent twice to the same port.
   */
  request<T>(host: string, send: (apiUrl: string) => Observable<T>): Observable<T> {
    return defer(() => {
      const ports = this.candidatePorts(host);
      const attempt = (index: number): Observable<T> => {
        const port = ports[index];
        return send(this.apiUrl(host, port)).pipe(
          tap(() => this.setPort(host, port)),
          catchError((error: unknown) => {
            if (index + 1 < ports.length && this.isUnreachable(error)) {
              return attempt(index + 1);
            }
            return throwError(() => error);
          })
        );
      };
      return attempt(0);
    });
  }

  private candidatePorts(host: string): number[] {
    const known = this.getPort(host);
    return known === undefined
      ? [...BEATNIK_API_PORTS]
      : [known, ...BEATNIK_API_PORTS.filter(port => port !== known)];
  }

  /** Nothing listened on the port (connection refused, timeout) or the response was blocked. */
  private isUnreachable(error: unknown): boolean {
    return error instanceof HttpErrorResponse && error.status === 0;
  }

  /** `192.168.1.5`, `beatnik.local.` and `[fe80::1]` all map to the same key as their plain form. */
  private key(host: string): string {
    return (host ?? '').trim().toLowerCase().replace(/\.$/, '').replace(/^\[(.*)\]$/, '$1');
  }
}
