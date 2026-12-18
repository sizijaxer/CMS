import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '@env/environment';

import { DailyTokenUsage } from '../models/token-usage';
import { TokenUsageService } from './token-usage.service';

describe('TokenUsageService', () => {
  let service: TokenUsageService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(TokenUsageService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('query GETs the date range as query parameters', () => {
    let rows: DailyTokenUsage[] | undefined;
    service.query({ dateFrom: '2026-12-01', dateTo: '2026-12-31' }).subscribe((r) => (rows = r));

    const call = http.expectOne(
      `${environment.apiUrl}/token-usages?dateFrom=2026-12-01&dateTo=2026-12-31`,
    );
    expect(call.request.method).toBe('GET');
    call.flush([]);
    expect(rows).toEqual([]);
  });
});
