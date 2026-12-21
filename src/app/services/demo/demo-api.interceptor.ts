import { HttpErrorResponse, HttpEvent, HttpHandler, HttpInterceptor, HttpRequest, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { delay, Observable, throwError, timer, switchMap } from 'rxjs';
import { DemoBeatnikApi } from './demo-beatnik-api';
import { DemoModeService } from './demo-mode.service';

/** Simulated network latency, so loading states show up like with a real device. */
const DEMO_LATENCY_MS = 250;

/**
 * In demo mode, answers Beatnik API requests (`http://<host>:<port>/api/...`) from DemoBeatnikApi
 * instead of the network. All other requests (assets, Snapcast, …) pass through unchanged.
 */
@Injectable()
export class DemoApiInterceptor implements HttpInterceptor {
  private readonly demoMode = inject(DemoModeService);
  private readonly api = new DemoBeatnikApi();

  intercept(request: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    if (!this.demoMode.enabled()) {
      return next.handle(request);
    }
    const response = this.api.handle(request.method, request.urlWithParams, request.body);
    if (!response) {
      return next.handle(request);
    }
    if (response.status >= 400) {
      return timer(DEMO_LATENCY_MS).pipe(switchMap(() => throwError(() => new HttpErrorResponse({
        status: response.status, statusText: 'Demo', url: request.url, error: response.body,
      }))));
    }
    return new Observable<HttpEvent<unknown>>(subscriber => {
      subscriber.next(new HttpResponse({ status: response.status, body: response.body, url: request.url }));
      subscriber.complete();
    }).pipe(delay(DEMO_LATENCY_MS));
  }
}
