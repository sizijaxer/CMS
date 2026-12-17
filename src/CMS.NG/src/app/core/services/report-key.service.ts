import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '@env/environment';
import { Observable } from 'rxjs';

import { CreatedReportKey, ReportKeyStatus } from '../models/report-key';

export const REPORT_KEY_URL = `${environment.apiUrl}/auth/report-key`;

/** The signed-in user's personal key for the Claude Code token usage hook. */
@Injectable({ providedIn: 'root' })
export class ReportKeyService {
  private readonly http = inject(HttpClient);

  status(): Observable<ReportKeyStatus> {
    return this.http.get<ReportKeyStatus>(REPORT_KEY_URL);
  }

  /** Creates a key, replacing any existing one at once. */
  create(): Observable<CreatedReportKey> {
    return this.http.post<CreatedReportKey>(REPORT_KEY_URL, null);
  }

  revoke(): Observable<void> {
    return this.http.delete<void>(REPORT_KEY_URL);
  }
}
