import { Injectable, signal } from '@angular/core';
import { Preferences } from '@capacitor/preferences';
import { UserPreference } from '../enum/user-preference.enum';

export type ControlStyle = 'lines' | 'rotary';

/**
 * "Lines" (faders) or "Rotary" (knobs) for DSP controls. Stored in the same preference the
 * CamillaDSP component uses, so both DSP pages follow the user's choice.
 */
@Injectable({ providedIn: 'root' })
export class ControlStyleService {
  readonly style = signal<ControlStyle>('lines');

  constructor() {
    Preferences.get({ key: UserPreference.CONTROL_STYLE }).then(({ value }) => {
      if (value === 'lines' || value === 'rotary') {
        this.style.set(value);
      }
    });
  }

  setStyle(style: unknown): void {
    if (style !== 'lines' && style !== 'rotary') {
      return;
    }
    this.style.set(style);
    Preferences.set({ key: UserPreference.CONTROL_STYLE, value: style });
  }
}
