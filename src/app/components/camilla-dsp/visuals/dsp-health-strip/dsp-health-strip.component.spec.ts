import { ComponentFixture, TestBed } from '@angular/core/testing';
import { IonicModule } from '@ionic/angular';
import { DspHealth, DspHealthStripComponent } from './dsp-health-strip.component';

describe('DspHealthStripComponent', () => {
  let fixture: ComponentFixture<DspHealthStripComponent>;
  const health = (clippedSamples: number | null): DspHealth =>
    ({ clippedSamples, bufferLevel: 1000, processingLoad: 3, sampleRate: 48000 });
  const resetButton = () => fixture.nativeElement.querySelector('button.reset') as HTMLButtonElement | null;

  beforeEach(() => {
    TestBed.configureTestingModule({ declarations: [DspHealthStripComponent], imports: [IonicModule.forRoot()] });
    fixture = TestBed.createComponent(DspHealthStripComponent);
  });

  it('offers a reset only when samples were clipped', () => {
    fixture.componentRef.setInput('health', health(0));
    fixture.detectChanges();
    expect(resetButton()).toBeNull();

    fixture.componentRef.setInput('health', health(12));
    fixture.detectChanges();
    expect(resetButton()).not.toBeNull();
  });

  it('asks for the reset when tapped', () => {
    const reset = jasmine.createSpy('reset');
    fixture.componentInstance.resetClipped.subscribe(reset);
    fixture.componentRef.setInput('health', health(3));
    fixture.detectChanges();

    resetButton()!.click();
    expect(reset).toHaveBeenCalled();
  });
});
