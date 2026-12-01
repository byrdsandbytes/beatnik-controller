import { Injectable } from '@angular/core';
import { Preferences } from '@capacitor/preferences';
import { BehaviorSubject } from 'rxjs';
import { UserPreference } from '../enum/user-preference.enum';
import { Group, SnapCastServerStatusResponse } from '../model/snapcast.model';

/**
 * Keeps a user-defined display order for Snapcast groups.
 *
 * Snapcast has no ordering concept, and group IDs change whenever clients are regrouped,
 * so the order is stored as a list of (stable) client IDs. A group is ranked by its
 * highest-ranked client. The order is stored on this device, per Snapcast server.
 */
@Injectable({ providedIn: 'root' })
export class GroupOrderService {
  private readonly _order = new BehaviorSubject<string[]>([]);
  public readonly order$ = this._order.asObservable();

  private storageKey: string | null = null;

  /** Loads the saved order for the given server host. Call whenever the server changes. */
  async load(host: string): Promise<void> {
    this.storageKey = `${UserPreference.GROUP_ORDER}:${host}`;
    let order: string[] = [];
    try {
      const { value } = await Preferences.get({ key: this.storageKey });
      const parsed = value ? JSON.parse(value) : [];
      if (Array.isArray(parsed)) {
        order = parsed.filter((id): id is string => typeof id === 'string');
      }
    } catch (err) {
      console.error('GroupOrderService: Failed to load group order', err);
    }
    this._order.next(order);
  }

  /** Saves a new order, given the groups in their desired display order. */
  async saveGroupOrder(groups: Group[]): Promise<void> {
    const order = groups.flatMap(group => group.clients.map(client => client.id));
    this._order.next(order);
    if (!this.storageKey) {
      console.warn('GroupOrderService: No server loaded, order is not persisted.');
      return;
    }
    await Preferences.set({ key: this.storageKey, value: JSON.stringify(order) });
  }
}

/**
 * Returns a copy of the state with groups (and clients within each group) sorted by the
 * given client ID order. Clients not in the order keep their server order, after the known ones.
 * Never mutates the input.
 */
export function applyGroupOrder(
  state: SnapCastServerStatusResponse | null,
  order: string[]
): SnapCastServerStatusResponse | null {
  if (!state?.server?.groups || order.length === 0) {
    return state;
  }

  const rankOf = new Map(order.map((id, index) => [id, index]));
  const clientRank = (id: string) => rankOf.get(id) ?? Number.MAX_SAFE_INTEGER;

  const groups = state.server.groups
    .map(group => ({
      ...group,
      // Array.prototype.sort is stable, so unknown clients keep their server order.
      clients: [...group.clients].sort((a, b) => clientRank(a.id) - clientRank(b.id)),
    }))
    .sort((a, b) => groupRank(a) - groupRank(b));

  function groupRank(group: Group): number {
    return group.clients.length ? clientRank(group.clients[0].id) : Number.MAX_SAFE_INTEGER;
  }

  return { ...state, server: { ...state.server, groups } };
}
