import { Injectable } from '@angular/core';
import { Preferences } from '@capacitor/preferences';
import { BehaviorSubject, combineLatest, map, Observable } from 'rxjs';
import { UserPreference } from '../enum/user-preference.enum';
import { Household } from '../model/household.model';

/**
 * Manages the user's households (one Snapcast server each) and which one is active.
 *
 * The active household's server is mirrored into `UserPreference.SERVER_URL`, which the rest
 * of the app (SnapcastService, HostAddressService, ...) keeps reading as "the current server".
 * Code that changes the current server should go through `setActiveServerUrl()` so the
 * household stays in sync.
 *
 * Switching households only persists the choice; callers reconnect via `SnapcastService.connect()`.
 */
/**
 * Preferences that belong to a household (they reference that server's client/group/stream IDs).
 * They are stored per household as `<key>:<householdId>`.
 */
export const HOUSEHOLD_SCOPED_KEYS = [UserPreference.VOLUME_PRESETS, UserPreference.STREAM_PRESETS] as const;
export type HouseholdScopedKey = typeof HOUSEHOLD_SCOPED_KEYS[number];

@Injectable({ providedIn: 'root' })
export class HouseholdService {
  private readonly _households = new BehaviorSubject<Household[]>([]);
  private readonly _activeId = new BehaviorSubject<string | null>(null);

  public readonly households$ = this._households.asObservable();
  public readonly activeHousehold$: Observable<Household | null> = combineLatest([
    this._households,
    this._activeId,
  ]).pipe(map(([households, activeId]) => households.find(h => h.id === activeId) ?? null));

  private loaded?: Promise<void>;

  /** Loads households from storage (once). Every public method awaits this. */
  ensureLoaded(): Promise<void> {
    if (!this.loaded) {
      this.loaded = this.load().catch(err => {
        this.loaded = undefined;
        throw err;
      });
    }
    return this.loaded;
  }

  async getHousehold(id: string): Promise<Household | undefined> {
    await this.ensureLoaded();
    return this._households.value.find(h => h.id === id);
  }

  async getActiveHousehold(): Promise<Household | null> {
    await this.ensureLoaded();
    return this._households.value.find(h => h.id === this._activeId.value) ?? null;
  }

  /** Makes the given household active. Returns true if the active server changed. */
  async activate(id: string): Promise<boolean> {
    await this.ensureLoaded();
    const household = this._households.value.find(h => h.id === id);
    if (!household) {
      throw new Error(`Household ${id} not found`);
    }
    const previous = await this.getActiveHousehold();
    this._activeId.next(id);
    await Preferences.set({ key: UserPreference.ACTIVE_HOUSEHOLD_ID, value: id });
    await this.syncServerUrl(household);
    return previous?.serverUrl !== household.serverUrl;
  }

  async add(name: string, serverUrl: string): Promise<Household> {
    await this.ensureLoaded();
    const household: Household = { id: this.generateId(), name: name.trim(), serverUrl: serverUrl.trim() };
    await this.saveHouseholds([...this._households.value, household]);
    return household;
  }

  /** Updates name and/or server of a household. Returns true if the active server changed. */
  async update(id: string, changes: Partial<Omit<Household, 'id'>>): Promise<boolean> {
    await this.ensureLoaded();
    const existing = this._households.value.find(h => h.id === id);
    if (!existing) {
      throw new Error(`Household ${id} not found`);
    }
    const updated: Household = {
      ...existing,
      ...(changes.name !== undefined ? { name: changes.name.trim() } : {}),
      ...(changes.serverUrl !== undefined ? { serverUrl: changes.serverUrl.trim() } : {}),
    };
    await this.saveHouseholds(this._households.value.map(h => (h.id === id ? updated : h)));

    if (id === this._activeId.value) {
      await this.syncServerUrl(updated);
      return existing.serverUrl !== updated.serverUrl;
    }
    return false;
  }

  /**
   * Removes a household. The last household cannot be removed.
   * If the active one is removed, the first remaining household becomes active.
   * Returns true if the active server changed.
   */
  async remove(id: string): Promise<boolean> {
    await this.ensureLoaded();
    const households = this._households.value;
    if (households.length <= 1) {
      throw new Error('The last household cannot be removed');
    }
    const remaining = households.filter(h => h.id !== id);
    await this.saveHouseholds(remaining);
    await Promise.all(HOUSEHOLD_SCOPED_KEYS.map(key => Preferences.remove({ key: `${key}:${id}` })));
    if (id === this._activeId.value) {
      return this.activate(remaining[0].id);
    }
    return false;
  }

  /**
   * Storage key for a household-scoped preference of the active household.
   * Data saved under the legacy global key (before households existed) is moved to the first household.
   */
  async scopedKey(key: HouseholdScopedKey): Promise<string> {
    await this.ensureLoaded();
    await this.migrateLegacyScopedKey(key);
    const activeId = this._activeId.value ?? this._households.value[0].id;
    return `${key}:${activeId}`;
  }

  /** Sets the server of the active household (used by setup / zeroconf / scan flows). */
  async setActiveServerUrl(serverUrl: string): Promise<void> {
    await this.ensureLoaded();
    const activeId = this._activeId.value;
    if (activeId) {
      await this.update(activeId, { serverUrl });
    } else {
      await Preferences.set({ key: UserPreference.SERVER_URL, value: serverUrl });
    }
  }

  // --- internals ---

  private async load(): Promise<void> {
    const [stored, activeId] = await Promise.all([
      Preferences.get({ key: UserPreference.HOUSEHOLDS }),
      Preferences.get({ key: UserPreference.ACTIVE_HOUSEHOLD_ID }),
    ]);

    let households = this.parseHouseholds(stored.value);
    if (households.length === 0) {
      households = [await this.createInitialHousehold()];
      await Preferences.set({ key: UserPreference.HOUSEHOLDS, value: JSON.stringify(households) });
    }
    this._households.next(households);

    const active = households.find(h => h.id === activeId.value) ?? households[0];
    this._activeId.next(active.id);
    await Preferences.set({ key: UserPreference.ACTIVE_HOUSEHOLD_ID, value: active.id });
    await this.syncServerUrl(active);
  }

  private async migrateLegacyScopedKey(key: HouseholdScopedKey): Promise<void> {
    const legacy = await Preferences.get({ key });
    if (legacy.value === null) {
      return;
    }
    // Pre-household data belongs to the first household (the one migrated from the old setup).
    const target = `${key}:${this._households.value[0].id}`;
    const existing = await Preferences.get({ key: target });
    if (existing.value === null) {
      await Preferences.set({ key: target, value: legacy.value });
    }
    await Preferences.remove({ key });
  }

  /** Migration: turn the existing single-server setup into the first household. */
  private async createInitialHousehold(): Promise<Household> {
    const serverUrl = await Preferences.get({ key: UserPreference.SERVER_URL });
    // The dashboard shows "<username>s <household name>", so the default is just "Home".
    return { id: this.generateId(), name: 'Home', serverUrl: serverUrl.value ?? '' };
  }

  private parseHouseholds(value: string | null): Household[] {
    if (!value) {
      return [];
    }
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed)
        ? parsed.filter((h): h is Household =>
            typeof h?.id === 'string' && typeof h?.name === 'string' && typeof h?.serverUrl === 'string')
        : [];
    } catch (err) {
      console.error('HouseholdService: Failed to parse households', err);
      return [];
    }
  }

  private async saveHouseholds(households: Household[]): Promise<void> {
    this._households.next(households);
    await Preferences.set({ key: UserPreference.HOUSEHOLDS, value: JSON.stringify(households) });
  }

  private async syncServerUrl(household: Household): Promise<void> {
    if (household.serverUrl) {
      await Preferences.set({ key: UserPreference.SERVER_URL, value: household.serverUrl });
    } else {
      await Preferences.remove({ key: UserPreference.SERVER_URL });
    }
  }

  private generateId(): string {
    return typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}
