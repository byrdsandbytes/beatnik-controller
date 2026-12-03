import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { provideRouter, Router } from '@angular/router';
import { AlertController, IonicModule } from '@ionic/angular';
import { of, throwError } from 'rxjs';
import { VolumePreset } from '../../model/volume-presets.model';
import { SnapcastService } from '../../services/snapcast.service';
import { VolumePresetsService } from '../../services/volume-presets.service';
import { VolumePresetEditPage } from './volume-preset-edit.page';

describe('VolumePresetEditPage', () => {
  let component: VolumePresetEditPage;
  let fixture: ComponentFixture<VolumePresetEditPage>;
  let snapcast: jasmine.SpyObj<SnapcastService>;

  const preset: VolumePreset = {
    id: 'p1',
    presetName: 'Evening',
    data: [{ clientId: 'kitchen', volumePercent: 30, groupId: 'g1', groupName: 'Kitchen' }],
  };
  const range = (value: number) => ({ detail: { value }, target: { value } });

  beforeEach(() => {
    snapcast = jasmine.createSpyObj<SnapcastService>('SnapcastService', ['setClientVolumePercent']);
    snapcast.setClientVolumePercent.and.returnValue(of(undefined));
    TestBed.configureTestingModule({
      declarations: [VolumePresetEditPage],
      imports: [IonicModule.forRoot(), FormsModule],
      providers: [
        { provide: SnapcastService, useValue: snapcast },
        { provide: VolumePresetsService, useValue: jasmine.createSpyObj('VolumePresetsService', ['capturePreset', 'savePreset']) },
        { provide: AlertController, useValue: jasmine.createSpyObj('AlertController', ['create']) },
        provideRouter([]),
      ],
    });
    spyOn(TestBed.inject(Router), 'getCurrentNavigation').and.returnValue({ extras: { state: { preset } } } as any);
    fixture = TestBed.createComponent(VolumePresetEditPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => component.ngOnDestroy());

  it('opens the preset for editing', () => {
    expect(component.isEditMode).toBeTrue();
    expect(component.caputredPreset.data[0].volumePercent).toBe(30);
  });

  it('changes the live volume while dragging (throttled, final value always sent)', fakeAsync(() => {
    const entry = component.caputredPreset.data[0];
    component.onKnobMoveStart(entry, range(30));
    component.onVolumeInput(entry, range(33));
    component.onVolumeInput(entry, range(36));
    component.onVolumeInput(entry, range(40));
    expect(entry.volumePercent).toBe(40);
    expect(snapcast.setClientVolumePercent).toHaveBeenCalledOnceWith('kitchen', 33);

    component.onKnobMoveEnd(entry, range(40));
    expect(snapcast.setClientVolumePercent).toHaveBeenCalledWith('kitchen', 40);
    tick(100);
  }));

  it('does not touch the live volume when the slider value is only set (page load)', () => {
    const entry = component.caputredPreset.data[0];
    component.onVolumeInput(entry, range(0));
    expect(snapcast.setClientVolumePercent).not.toHaveBeenCalled();
    expect(entry.volumePercent).toBe(30);
  });

  it('ignores a tap on the track (no sudden jump, live or in the preset)', () => {
    const entry = component.caputredPreset.data[0];
    const end = range(95);
    component.onKnobMoveStart(entry, range(30));
    component.onVolumeInput(entry, range(95));
    component.onKnobMoveEnd(entry, end);

    expect(snapcast.setClientVolumePercent).not.toHaveBeenCalled();
    expect(entry.volumePercent).toBe(30);
    expect(end.target.value).toBe(30);
  });

  it('keeps working when the speaker is not connected', () => {
    snapcast.setClientVolumePercent.and.returnValue(throwError(() => new Error('Client kitchen not found locally')));
    const entry = component.caputredPreset.data[0];
    component.onKnobMoveStart(entry, range(30));
    expect(() => component.onVolumeInput(entry, range(32))).not.toThrow();
    expect(entry.volumePercent).toBe(32);
  });
});
