import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { healthRoutes } from './health.routes';

const url = `${document.location.origin}/api/health`;
const healthy = {
  status: 'healthy',
  databaseReachable: true,
  migrationsApplied: true,
  version: '1.2.3',
};

describe('healthRoutes', () => {
  async function openHealthPage() {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(healthRoutes),
        provideTranslations(() => 'en', sharedTranslations),
      ],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    const harness = await RouterTestingHarness.create('/');
    const page = harness.routeNativeElement as HTMLElement;
    return {
      harness,
      http: TestBed.inject(HttpTestingController),
      button: page.querySelector('button') as HTMLButtonElement,
      status: () => page.querySelector('[role=status]')?.textContent?.trim(),
    };
  }

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it("shows the API's answer once it arrives", async () => {
    const { harness, http, button, status } = await openHealthPage();
    expect(status()).toBe('Checking…');
    expect(button.getAttribute('aria-disabled')).toBe('true');

    http.expectOne(url).flush(healthy);
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(status()).toBe('Healthy');
    expect(button.hasAttribute('aria-disabled')).toBe(false);
  });

  it('asks the API again on "Check again" and shows the new answer', async () => {
    const { harness, http, button, status } = await openHealthPage();
    http.expectOne(url).error(new ProgressEvent('error'));
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(status()).toBe('Unhealthy');

    button.click();
    harness.detectChanges();
    http.expectOne(url).flush(healthy);
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(status()).toBe('Healthy');
  });
});
