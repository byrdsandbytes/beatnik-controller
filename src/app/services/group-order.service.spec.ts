import { SnapCastServerStatusResponse } from '../model/snapcast.model';
import { applyGroupOrder } from './group-order.service';

function stateWith(groups: { id: string; clients: string[] }[]): SnapCastServerStatusResponse {
  return {
    server: {
      groups: groups.map(g => ({ id: g.id, clients: g.clients.map(id => ({ id })) })),
      streams: [],
    },
  } as unknown as SnapCastServerStatusResponse;
}

const groupIds = (s: SnapCastServerStatusResponse | null) => s!.server.groups.map(g => g.id);

describe('applyGroupOrder', () => {
  const state = stateWith([
    { id: 'g1', clients: ['kitchen'] },
    { id: 'g2', clients: ['living'] },
    { id: 'g3', clients: ['bath'] },
  ]);

  it('returns the state unchanged when no order is saved', () => {
    expect(applyGroupOrder(state, [])).toBe(state);
  });

  it('sorts groups by the saved client order', () => {
    expect(groupIds(applyGroupOrder(state, ['bath', 'kitchen', 'living']))).toEqual(['g3', 'g1', 'g2']);
  });

  it('puts unknown clients last, keeping server order', () => {
    expect(groupIds(applyGroupOrder(state, ['living']))).toEqual(['g2', 'g1', 'g3']);
  });

  it('ranks a group by its highest-ranked client and sorts clients within it', () => {
    const grouped = stateWith([
      { id: 'g1', clients: ['kitchen'] },
      { id: 'g2', clients: ['living', 'bath'] },
    ]);
    const result = applyGroupOrder(grouped, ['bath', 'kitchen', 'living'])!;
    expect(groupIds(result)).toEqual(['g2', 'g1']);
    expect(result.server.groups[0].clients.map(c => c.id)).toEqual(['bath', 'living']);
  });

  it('does not mutate the input state', () => {
    applyGroupOrder(state, ['bath', 'kitchen', 'living']);
    expect(groupIds(state)).toEqual(['g1', 'g2', 'g3']);
  });
});
