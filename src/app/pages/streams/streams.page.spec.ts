import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { StreamCardComponent } from 'src/app/components/stream-card/stream-card.component';
import { StreamsPage } from './streams.page';

describe('StreamsPage', () => {
  let component: StreamsPage;
  let fixture: ComponentFixture<StreamsPage>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      declarations: [StreamsPage],
      imports: [IonicModule.forRoot(), StreamCardComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    fixture = TestBed.createComponent(StreamsPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
