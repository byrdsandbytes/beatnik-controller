import { Component, OnInit, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Esp32DspTab } from 'src/app/components/esp32-dsp/esp32-dsp.component';
import { DEFAULT_ESP32_DEVICE_IP } from 'src/app/services/louder-esp32-device.service';

/**
 * Hidden developer route for the Louder-ESP32 DSP UI: `/esp32-eq/<ip>[?tab=eq]` (not linked in the app).
 * Users reach the same UI through the client details of an ESP32 Snapcast client.
 * Without an IP it falls back to DEFAULT_ESP32_DEVICE_IP; nothing is saved.
 */
@Component({
  selector: 'app-esp32-eq',
  templateUrl: './esp32-eq.page.html',
  styleUrls: ['./esp32-eq.page.scss'],
  standalone: false,
})
export class Esp32EqPage implements OnInit {

  readonly host = signal('');
  readonly initialTab = signal<Esp32DspTab>('dsp');

  constructor(private route: ActivatedRoute) { }

  ngOnInit() {
    if (this.route.snapshot.queryParamMap.get('tab') === 'eq') {
      this.initialTab.set('eq');
    }
    this.host.set(this.route.snapshot.paramMap.get('ip') || DEFAULT_ESP32_DEVICE_IP);
  }
}
