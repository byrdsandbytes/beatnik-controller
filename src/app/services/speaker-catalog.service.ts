import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, of, shareReplay } from 'rxjs';
import { Speaker } from '../model/speaker.model';
import { Group } from '../model/snapcast.model';

export const GENERIC_SPEAKER_IMAGE = 'assets/speakers/img/Beatnik_Generic_Black.webp';

/**
 * Speaker photos and models from assets/speakers/speakers-data.json, loaded once.
 * A client is matched by its Snapcast config name (e.g. "sp.1"), like on the dashboard.
 */
@Injectable({ providedIn: 'root' })
export class SpeakerCatalogService {
  private readonly http = inject(HttpClient);

  readonly speakers$: Observable<Speaker[]> = this.http
    .get<{ speakers: Speaker[] }>('assets/speakers/speakers-data.json')
    .pipe(
      map(response => response.speakers ?? []),
      catchError(err => {
        console.error('SpeakerCatalogService: could not load speaker data', err);
        return of([]);
      }),
      shareReplay(1),
    );
}

/** The speaker of a group's first client that has a catalog entry. */
export function speakerForGroup(group: Group, speakers: Speaker[]): Speaker | undefined {
  for (const client of group.clients ?? []) {
    const speaker = speakers.find(s => s.id === client.config?.name);
    if (speaker) {
      return speaker;
    }
  }
  return undefined;
}
