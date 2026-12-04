import { HttpClient } from '@angular/common/http';
import { Component, Input, OnInit } from '@angular/core';
import { ModalController } from '@ionic/angular';
import { first, firstValueFrom } from 'rxjs';
import { Speaker } from 'src/app/model/speaker.model';
import { SnapcastService } from 'src/app/services/snapcast.service';

@Component({
  selector: 'app-choose-speakers',
  templateUrl: './choose-speakers.component.html',
  styleUrls: ['./choose-speakers.component.scss'],
  standalone: false
})
export class ChooseSpeakersComponent implements OnInit {

  @Input() clientId?: string;

  selectedId: string | undefined;
  speakers: Speaker[] = [];
  filteredSpeakers: Speaker[] = [];
  selectedSegment: string | undefined = 'All';
  types: string[] = [];

  constructor(
    private modalController: ModalController,
    private http: HttpClient,
    private snapcastService: SnapcastService
  ) { }

  ngOnInit() {
    this.loadSpeakerJson();
  }

  closeModal() {
    this.modalController.dismiss(null, null, 'choose-speakers-modal');
  }

  saveSelection() {
    if (this.selectedId) {
      console.log('Selected speaker ID:', this.selectedId);
      // Here you would typically save the selection to the server or state
      this.modalController.dismiss({ selectedId: this.selectedId }, 'save', 'choose-speakers-modal');
    } else {
      console.error('No speaker selected');
    }
  }

  async loadSpeakerJson() {
    //  get speaker data as promise
    try {
      const response = await firstValueFrom(
        this.http.get<{ speakers: Speaker[] }>('assets/speakers/speakers-data.json')
      );
      this.speakers = response.speakers.filter(speaker => !speaker.hidden); // hidden: not offered for new choices
      this.filteredSpeakers = [...this.speakers];
      console.log('Speakers loaded:', this.speakers);
      this.types = this.getTypesFromJson();
      this.selectedSegment = 'All';
      return this.speakers;
    } catch (error) {
      console.error('Error loading speakers:', error);
      return [];
    }
  }

  async selectSpeaker(speakerId: string) {
    // set speaker id as client name
    this.selectedId = speakerId;
    console.log('Selected speaker:', this.selectedId);
    this.snapcastService.setClientName(this.clientId, speakerId).subscribe({
      next: (response) => {
        console.log(`Successfully set speaker for client ${this.clientId} to ${speakerId}`, response);
      },
      error: (error) => {
        console.error(`Failed to set speaker for client ${this.clientId}`, error);
      }
    });
  }

  filterSpeakers(event: any) {
    const searchTerm = event.target.value.toLowerCase();

    if (!searchTerm) {
      this.filteredSpeakers = [...this.speakers];
      return;
    }

    this.filteredSpeakers = this.speakers.filter(speaker => {
      const matchManufacturer = speaker.manufacturer?.toLowerCase().includes(searchTerm);
      const matchModel = speaker.model?.toLowerCase().includes(searchTerm);
      return matchManufacturer || matchModel;
    });
  }



  getTypesFromJson(): string[] {
    const typesSet = new Set(this.speakers.map(speaker => speaker.type));
    return Array.from(typesSet);
  }
}
