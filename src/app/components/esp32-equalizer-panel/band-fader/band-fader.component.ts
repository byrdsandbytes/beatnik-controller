import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';

/**
 * Vertical EQ band fader in the CamillaDSP style (thin track, light knob, 0 dB mark).
 *
 * Relative drag like the rotary knob: the value moves with the pointer from where the drag started,
 * so a tap on the track never jumps the band. Emits `preview` while dragging and `commit` on release
 * (and on keyboard / double-click reset), so the device gets one write per gesture.
 */
@Component({
  selector: 'app-band-fader',
  standalone: true,
  templateUrl: './band-fader.component.html',
  styleUrls: ['./band-fader.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BandFaderComponent {
  readonly value = input<number | null>(0);
  readonly min = input(-15);
  readonly max = input(15);
  readonly step = input(1);
  readonly defaultValue = input<number | undefined>(0);
  readonly label = input('');
  readonly unit = input('dB');
  readonly disabled = input(false);

  readonly preview = output<number>();
  readonly commit = output<number>();

  /** Value while dragging; null when idle (then the input value is shown). */
  private readonly dragValue = signal<number | null>(null);
  readonly shown = computed(() => this.dragValue() ?? this.value() ?? this.defaultValue() ?? this.min());

  readonly percent = computed(() => this.toPercent(this.shown()));
  /** Reference line: 0 if in range, else the minimum. */
  readonly zeroPercent = computed(() => this.toPercent(this.min() <= 0 && this.max() >= 0 ? 0 : this.min()));
  readonly fillBottom = computed(() => Math.min(this.percent(), this.zeroPercent()));
  readonly fillHeight = computed(() => Math.abs(this.percent() - this.zeroPercent()));

  readonly display = computed(() => {
    const v = this.shown();
    return `${v > 0 ? '+' : ''}${v}`;
  });

  private startY = 0;
  private startValue = 0;
  private trackHeight = 160;

  onPointerDown(event: PointerEvent): void {
    if (this.disabled()) {
      return;
    }
    const el = event.currentTarget as HTMLElement;
    el.setPointerCapture(event.pointerId);
    this.trackHeight = el.querySelector('.track')?.getBoundingClientRect().height || this.trackHeight;
    this.startY = event.clientY;
    this.startValue = this.shown();
    this.dragValue.set(this.startValue);
    event.preventDefault();
  }

  onPointerMove(event: PointerEvent): void {
    const el = event.currentTarget as HTMLElement;
    if (this.disabled() || !el.hasPointerCapture(event.pointerId)) {
      return;
    }
    const delta = ((this.startY - event.clientY) / this.trackHeight) * (this.max() - this.min());
    const next = this.clamp(this.startValue + delta);
    if (next !== this.dragValue()) {
      this.dragValue.set(next);
      this.preview.emit(next);
    }
  }

  onPointerUp(event: PointerEvent): void {
    const el = event.currentTarget as HTMLElement;
    if (el.hasPointerCapture(event.pointerId)) {
      el.releasePointerCapture(event.pointerId);
    }
    const final = this.dragValue();
    this.dragValue.set(null);
    if (final !== null && final !== this.startValue) {
      this.commit.emit(final);
    }
  }

  onKeydown(event: KeyboardEvent): void {
    if (this.disabled()) {
      return;
    }
    const deltas: Record<string, number> = {
      ArrowUp: this.step(), ArrowRight: this.step(), ArrowDown: -this.step(), ArrowLeft: -this.step(),
      PageUp: this.step() * 5, PageDown: -this.step() * 5,
    };
    let next: number;
    if (event.key === 'Home') {
      next = this.min();
    } else if (event.key === 'End') {
      next = this.max();
    } else if (event.key in deltas) {
      next = this.clamp(this.shown() + deltas[event.key]);
    } else {
      return;
    }
    event.preventDefault();
    if (next !== this.shown()) {
      this.commit.emit(next);
    }
  }

  reset(): void {
    const def = this.defaultValue();
    if (!this.disabled() && def !== undefined && def !== this.shown()) {
      this.commit.emit(def);
    }
  }

  private toPercent(v: number): number {
    const range = this.max() - this.min();
    return range > 0 ? ((v - this.min()) / range) * 100 : 0;
  }

  private clamp(v: number): number {
    const step = this.step() || 1;
    const stepped = Math.round((v - this.min()) / step) * step + this.min();
    return Math.min(this.max(), Math.max(this.min(), stepped));
  }
}
