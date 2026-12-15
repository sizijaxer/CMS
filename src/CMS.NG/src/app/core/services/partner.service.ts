import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '@env/environment';
import { Observable } from 'rxjs';

import { Partner, PartnerQuery, PartnerRequest } from '../models/partner';

@Injectable({ providedIn: 'root' })
export class PartnerService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/partners`;

  getAll(): Observable<Partner[]> {
    return this.http.get<Partner[]>(this.url);
  }

  query(query: PartnerQuery): Observable<Partner[]> {
    return this.http.post<Partner[]>(`${this.url}/query`, query);
  }

  /** Takes the raw route parameter, so it is encoded. */
  get(pkid: string): Observable<Partner> {
    return this.http.get<Partner>(`${this.url}/${encodeURIComponent(pkid)}`);
  }

  /** Returns the new partner, with the pkid the database assigned. */
  create(request: PartnerRequest): Observable<Partner> {
    return this.http.post<Partner>(this.url, request);
  }

  update(request: PartnerRequest): Observable<void> {
    return this.http.put<void>(this.url, request);
  }

  delete(pkid: number): Observable<void> {
    return this.http.delete<void>(`${this.url}/${pkid}`);
  }
}
