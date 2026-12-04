import { Component, effect, inject, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { LouderEsp32DeviceService } from 'src/app/services/louder-esp32-device.service';

/** Device address + connection status for the Louder-ESP32 pages. The parent decides what "connect" loads. */
@Component({
  selector: 'app-esp32-device-card',
  standalone: true,
  imports: [IonicModule, FormsModule],
  templateUrl: './esp32-device-card.component.html',
  styleUrls: ['./esp32-device-card.component.scss'],
})
export class Esp32DeviceCardComponent {
  readonly device = inject(LouderEsp32DeviceService);

  readonly loading = input(false);
  readonly saving = input(false);
  readonly connected = input(false);
  readonly error = input<string | null>(null);
  /** Address comes from elsewhere (e.g. Snapcast) and is shown read-only. */
  readonly lockHost = input(false);

  /** Emits the entered address when the user taps connect / refresh. */
  readonly connect = output<string>();

  ipInput = this.device.deviceIp();

  constructor() {
    // Keep the field in sync when the device changes from outside (route param, last used device).
    effect(() => { this.ipInput = this.device.deviceIp(); });
  }

  submit(): void {
    this.connect.emit(this.ipInput);
  }
}
