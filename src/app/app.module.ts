import { NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { RouteReuseStrategy } from '@angular/router';

import { IonicModule, IonicRouteStrategy } from '@ionic/angular';

import { AppRoutingModule } from './app-routing.module';
import { AppComponent } from './app.component';
import { HTTP_INTERCEPTORS, HttpClientModule } from '@angular/common/http';
import { DemoApiInterceptor } from './services/demo/demo-api.interceptor';

@NgModule({
  declarations: [AppComponent],
  imports: [BrowserModule, HttpClientModule,  IonicModule.forRoot(
    {
      mode: 'ios', // Set the mode to 'ios' for iOS style
      swipeBackEnabled: false, // Disable swipe back gesture
      
    }
  ), AppRoutingModule],
  providers: [
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    // Demo mode: answers Beatnik API requests from a simulated device
    { provide: HTTP_INTERCEPTORS, useClass: DemoApiInterceptor, multi: true },
  ],
  bootstrap: [AppComponent],
})
export class AppModule {}
