import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AlertController, IonicModule, ToastController } from '@ionic/angular';
import { of } from 'rxjs';
import { BeatnikSnapcastService, ShairportConfig } from 'src/app/services/beatnik-snapcast.service';
import { DEMO_SHAIRPORT_EDITABLE } from 'src/app/services/demo/demo-beatnik-api';
import { buildSections, parseSetting, rangeText, ShairportSettingsComponent } from './shairport-settings.component';

describe('ShairportSettingsComponent', () => {
  const config = (): ShairportConfig => ({
    path: '/etc/shairport-snapcast.conf', exists: true,
    settings: { name: '%H', ignore_volume_control: 'yes', volume_range_db: 60 },
    editable: DEMO_SHAIRPORT_EDITABLE,
  });

  describe('parseSetting', () => {
    it('treats empty as the default (remove the setting)', () => {
      expect(parseSetting({ type: 'int', min: 30, max: 150, description: '' }, ' ')).toEqual({ value: null });
    });

    it('checks enums, whole numbers and ranges', () => {
      const enumSpec = { type: 'enum' as const, values: ['yes', 'no'], description: '' };
      expect(parseSetting(enumSpec, 'yes')).toEqual({ value: 'yes' });
      expect('error' in parseSetting(enumSpec, 'maybe')).toBeTrue();

      const intSpec = { type: 'int' as const, min: 30, max: 150, description: '' };
      expect(parseSetting(intSpec, '60')).toEqual({ value: 60 });
      expect('error' in parseSetting(intSpec, '60.5')).toBeTrue();
      expect('error' in parseSetting(intSpec, '20')).toBeTrue();
      expect('error' in parseSetting(intSpec, '200')).toBeTrue();

      const floatSpec = { type: 'float' as const, min: -10, max: 10, description: '' };
      expect(parseSetting(floatSpec, '-0.25')).toEqual({ value: -0.25 });
      expect('error' in parseSetting(floatSpec, 'abc')).toBeTrue();
    });

    it('describes ranges', () => {
      expect(rangeText({ type: 'int', min: 30, max: 150, description: '' })).toBe('30 to 150');
      expect(rangeText({ type: 'float', min: 0, description: '' })).toBe('≥ 0');
    });
  });

  it('groups the editable settings, unknown ones under "Other", without the sync settings', () => {
    const sections = buildSections({ ...DEMO_SHAIRPORT_EDITABLE, future_setting: { type: 'int', description: 'New' } });
    expect(sections.map(s => s.title)).toEqual(['Volume', 'Playback', 'Other']);
    expect(sections[0].fields[0].key).toBe('ignore_volume_control');
    expect(sections[2].fields.map(f => f.label)).toEqual(['future_setting']);
    expect(sections.flatMap(s => s.fields).some(f => f.key === 'drift_tolerance_in_seconds')).toBeFalse();
  });

  describe('form', () => {
    let fixture: ComponentFixture<ShairportSettingsComponent>;
    let component: ShairportSettingsComponent;
    let api: jasmine.SpyObj<BeatnikSnapcastService>;

    beforeEach(async () => {
      api = jasmine.createSpyObj<BeatnikSnapcastService>('BeatnikSnapcastService', ['getShairportConfig', 'updateShairportConfig']);
      api.getShairportConfig.and.returnValue(of(config()));
      TestBed.configureTestingModule({
        declarations: [ShairportSettingsComponent],
        imports: [IonicModule.forRoot()],
        providers: [
          { provide: BeatnikSnapcastService, useValue: api },
          { provide: AlertController, useValue: jasmine.createSpyObj('AlertController', ['create']) },
          { provide: ToastController, useValue: { create: () => Promise.resolve({ present: () => Promise.resolve() }) } },
        ],
      });
      fixture = TestBed.createComponent(ShairportSettingsComponent);
      component = fixture.componentInstance;
      fixture.componentRef.setInput('host', '192.168.1.20');
      fixture.detectChanges();
      await component.load();
      fixture.detectChanges();
    });

    it('loads the settings from the server', () => {
      expect(api.getShairportConfig).toHaveBeenCalledWith('192.168.1.20');
      expect(component.state).toBe('ready');
      expect(component.draft['volume_range_db']).toBe('60');
      expect(component.draft['volume_max_db']).toBe('');
      expect(component.hasChanges).toBeFalse();
    });

    it('sends only what changed, null for settings cleared to the default', async () => {
      const field = (key: string) => component.sections.flatMap(s => s.fields).find(f => f.key === key)!;
      component.onInput(field('volume_range_db'), '');
      component.onInput(field('playback_mode'), 'mono');
      component.onInput(field('ignore_volume_control'), 'yes'); // same as before
      expect(component.changes).toEqual({ volume_range_db: null, playback_mode: 'mono' });

      api.updateShairportConfig.and.returnValue(of({
        status: 'success', settings: { name: '%H', ignore_volume_control: 'yes', playback_mode: 'mono' }, snapserverRestarted: true,
      }));
      await component.save();
      expect(api.updateShairportConfig).toHaveBeenCalledWith('192.168.1.20', { volume_range_db: null, playback_mode: 'mono' });
      expect(component.hasChanges).toBeFalse();
    });

    it('blocks saving while a value is invalid', () => {
      const field = component.sections.flatMap(s => s.fields).find(f => f.key === 'volume_range_db')!;
      component.onInput(field, '10');
      expect(component.hasErrors).toBeTrue();
      expect(component.errors['volume_range_db']).toContain('30');
    });
  });
});
