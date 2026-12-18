import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '@env/environment';
import { Observable } from 'rxjs';

import { DailyTokenUsage, TokenUsageQuery } from '../models/token-usage';

@Injectable({ providedIn: 'root' })
export class TokenUsageService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/token-usages`;

  /** Admin only. The rows come oldest date first. */
  query(query: TokenUsageQuery): Observable<DailyTokenUsage[]> {
    return this.http.get<DailyTokenUsage[]>(this.url, { params: { ...query } });
  }
}
