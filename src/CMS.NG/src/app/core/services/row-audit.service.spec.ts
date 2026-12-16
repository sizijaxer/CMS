import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '@env/environment';

import { RowAuditService } from './row-audit.service';

describe('RowAuditService', () => {
  it('history GETs the rows of one record', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const http = TestBed.inject(HttpTestingController);

    let count = -1;
    TestBed.inject(RowAuditService)
      .history('Course', 12)
      .subscribe((rows) => (count = rows.length));
    http
      .expectOne({
        method: 'GET',
        url: `${environment.apiUrl}/row-audits?tableName=Course&pkid=12`,
      })
      .flush([]);

    expect(count).toBe(0);
    http.verify();
  });
});
