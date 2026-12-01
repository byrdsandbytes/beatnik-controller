import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AlertController, NavController, ToastController } from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import { HouseholdService } from 'src/app/services/household.service';
import { SnapcastService } from 'src/app/services/snapcast.service';

/** Create (route id "new") or edit a household. */
@Component({
  selector: 'app-household-detail',
  templateUrl: './household-detail.page.html',
  styleUrls: ['./household-detail.page.scss'],
  standalone: false,
})
export class HouseholdDetailPage implements OnInit {

  householdId: string | null = null;
  isNew = false;
  isActive = false;
  canDelete = false;
  loaded = false;

  name = '';
  serverUrl = '';

  constructor(
    private route: ActivatedRoute,
    private navController: NavController,
    private householdService: HouseholdService,
    private snapcastService: SnapcastService,
    private alertController: AlertController,
    private toastController: ToastController,
  ) { }

  get canSave(): boolean {
    return this.name.trim().length > 0;
  }

  async ngOnInit() {
    const id = this.route.snapshot.paramMap.get('id');
    this.isNew = id === 'new';
    if (this.isNew) {
      this.loaded = true;
      return;
    }
    const household = id ? await this.householdService.getHousehold(id) : undefined;
    if (!household) {
      return;
    }
    this.householdId = household.id;
    this.name = household.name;
    this.serverUrl = household.serverUrl;
    await this.refreshFlags();
    this.loaded = true;
  }

  async save(): Promise<void> {
    if (!this.canSave) {
      return;
    }
    if (this.isNew) {
      await this.householdService.add(this.name, this.serverUrl);
      await this.showToast(`Household "${this.name.trim()}" added`);
      this.navController.back();
      return;
    }
    if (!this.householdId) {
      return;
    }
    const serverChanged = await this.householdService.update(this.householdId, {
      name: this.name,
      serverUrl: this.serverUrl,
    });
    if (serverChanged) {
      this.snapcastService.connect();
    }
    await this.showToast('Household saved');
  }

  async switchTo(): Promise<void> {
    if (!this.householdId) {
      return;
    }
    await this.householdService.activate(this.householdId);
    this.snapcastService.connect();
    await this.refreshFlags();
    await this.showToast(`Switched to "${this.name}"`);
  }

  reconnect(): void {
    this.snapcastService.connect();
    this.showToast('Reconnecting...');
  }

  async confirmDelete(): Promise<void> {
    const alert = await this.alertController.create({
      header: 'Delete household?',
      message: `"${this.name}" will be removed from this device. Your speakers and server are not affected.`,
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        { text: 'Delete', role: 'destructive', handler: () => { this.delete(); } },
      ],
    });
    await alert.present();
  }

  private async delete(): Promise<void> {
    if (!this.householdId) {
      return;
    }
    const serverChanged = await this.householdService.remove(this.householdId);
    if (serverChanged) {
      this.snapcastService.connect();
    }
    this.navController.back();
  }

  private async refreshFlags(): Promise<void> {
    const [active, households] = await Promise.all([
      this.householdService.getActiveHousehold(),
      firstValueFrom(this.householdService.households$),
    ]);
    this.isActive = active?.id === this.householdId;
    this.canDelete = households.length > 1;
  }

  private async showToast(message: string): Promise<void> {
    const toast = await this.toastController.create({ message, duration: 2000, color: 'success' });
    await toast.present();
  }
}
