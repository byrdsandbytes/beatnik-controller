import { TestBed } from '@angular/core/testing';
import { Preferences } from '@capacitor/preferences';
import { firstValueFrom } from 'rxjs';
import { UserPreference } from '../enum/user-preference.enum';
import { HouseholdService } from './household.service';

describe('HouseholdService', () => {
  let service: HouseholdService;

  const serverUrl = async () => (await Preferences.get({ key: UserPreference.SERVER_URL })).value;

  beforeEach(async () => {
    await Preferences.clear();
    TestBed.configureTestingModule({});
    service = TestBed.inject(HouseholdService);
  });

  afterAll(async () => {
    await Preferences.clear();
  });

  it('migrates the existing server into a first household called "Home"', async () => {
    await Preferences.set({ key: UserPreference.SERVER_URL, value: '192.168.1.10' });

    const active = await service.getActiveHousehold();

    expect(active?.name).toBe('Home');
    expect(active?.serverUrl).toBe('192.168.1.10');
    expect((await firstValueFrom(service.households$)).length).toBe(1);
  });

  it('mirrors the active household server into SERVER_URL when switching', async () => {
    await Preferences.set({ key: UserPreference.SERVER_URL, value: 'home.local' });
    const holiday = await service.add('Holiday Flat', '10.0.0.5');

    const changed = await service.activate(holiday.id);

    expect(changed).toBeTrue();
    expect(await serverUrl()).toBe('10.0.0.5');
    expect((await service.getActiveHousehold())?.id).toBe(holiday.id);
  });

  it('updates the active household when the server is set from setup flows', async () => {
    await service.setActiveServerUrl('192.168.1.99');

    expect((await service.getActiveHousehold())?.serverUrl).toBe('192.168.1.99');
    expect(await serverUrl()).toBe('192.168.1.99');
  });

  it('does not touch SERVER_URL when editing an inactive household', async () => {
    await Preferences.set({ key: UserPreference.SERVER_URL, value: 'home.local' });
    const other = await service.add('Office', '10.0.0.1');

    const changed = await service.update(other.id, { serverUrl: '10.0.0.2' });

    expect(changed).toBeFalse();
    expect(await serverUrl()).toBe('home.local');
  });

  it('refuses to remove the last household', async () => {
    const only = await service.getActiveHousehold();
    await expectAsync(service.remove(only!.id)).toBeRejected();
  });

  it('activates another household when the active one is removed', async () => {
    await Preferences.set({ key: UserPreference.SERVER_URL, value: 'home.local' });
    const home = await service.getActiveHousehold();
    const office = await service.add('Office', '10.0.0.1');

    const changed = await service.remove(home!.id);

    expect(changed).toBeTrue();
    expect((await service.getActiveHousehold())?.id).toBe(office.id);
    expect(await serverUrl()).toBe('10.0.0.1');
  });

  it('restores households and the active one after a restart', async () => {
    const office = await service.add('Office', '10.0.0.1');
    await service.activate(office.id);

    const restarted = new HouseholdService();

    expect((await restarted.getActiveHousehold())?.id).toBe(office.id);
    expect((await firstValueFrom(restarted.households$)).length).toBe(2);
  });

  it('moves pre-household presets to the first household and scopes new ones per household', async () => {
    await Preferences.set({ key: UserPreference.VOLUME_PRESETS, value: '[{"id":"old"}]' });
    const home = await service.getActiveHousehold();
    const office = await service.add('Office', '10.0.0.1');

    expect(await service.scopedKey(UserPreference.VOLUME_PRESETS)).toBe(`volumePresets:${home!.id}`);
    expect((await Preferences.get({ key: `volumePresets:${home!.id}` })).value).toBe('[{"id":"old"}]');
    expect((await Preferences.get({ key: UserPreference.VOLUME_PRESETS })).value).toBeNull();

    await service.activate(office.id);
    expect(await service.scopedKey(UserPreference.VOLUME_PRESETS)).toBe(`volumePresets:${office.id}`);
  });

  it('removes a household\'s presets when the household is deleted', async () => {
    const office = await service.add('Office', '10.0.0.1');
    await Preferences.set({ key: `streamPresets:${office.id}`, value: '[]' });

    await service.remove(office.id);

    expect((await Preferences.get({ key: `streamPresets:${office.id}` })).value).toBeNull();
  });
});
