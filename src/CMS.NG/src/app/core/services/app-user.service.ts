import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '@env/environment';
import { Observable } from 'rxjs';

import { AppUser, AppUserQuery, AppUserRequest } from '../models/app-user';

@Injectable({ providedIn: 'root' })
export class AppUserService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/app-users`;

  getAll(): Observable<AppUser[]> {
    return this.http.get<AppUser[]>(this.url);
  }

  query(query: AppUserQuery): Observable<AppUser[]> {
    return this.http.post<AppUser[]>(`${this.url}/query`, query);
  }

  get(userId: string): Observable<AppUser> {
    return this.http.get<AppUser>(`${this.url}/${encodeURIComponent(userId)}`);
  }

  create(request: AppUserRequest): Observable<AppUser> {
    return this.http.post<AppUser>(this.url, request);
  }

  update(request: AppUserRequest): Observable<void> {
    return this.http.put<void>(this.url, request);
  }

  delete(userId: string): Observable<void> {
    return this.http.delete<void>(`${this.url}/${encodeURIComponent(userId)}`);
  }

  /** Admin only (403 otherwise). Sends only the UserId; the API sets the default password and returns nothing. */
  resetPassword(userId: string): Observable<void> {
    return this.http.post<void>(`${this.url}/${encodeURIComponent(userId)}/reset-password`, null);
  }
}
