import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '@env/environment';
import { Observable } from 'rxjs';

import { PublishStatus, PublishStatusQuery, PublishStatusRequest } from '../models/publish-status';

@Injectable({ providedIn: 'root' })
export class PublishStatusService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/publish-statuses`;

  getAll(): Observable<PublishStatus[]> {
    return this.http.get<PublishStatus[]>(this.url);
  }

  query(query: PublishStatusQuery): Observable<PublishStatus[]> {
    return this.http.post<PublishStatus[]>(`${this.url}/query`, query);
  }

  /** Takes the raw route parameter, so it is encoded. */
  get(pkid: string): Observable<PublishStatus> {
    return this.http.get<PublishStatus>(`${this.url}/${encodeURIComponent(pkid)}`);
  }

  create(request: PublishStatusRequest): Observable<PublishStatus> {
    return this.http.post<PublishStatus>(this.url, request);
  }

  update(request: PublishStatusRequest): Observable<void> {
    return this.http.put<void>(this.url, request);
  }

  delete(pkid: number): Observable<void> {
    return this.http.delete<void>(`${this.url}/${pkid}`);
  }
}
