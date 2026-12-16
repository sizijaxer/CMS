import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '@env/environment';
import { Observable } from 'rxjs';

import { MenuAuthorization, MenuAuthorizationRequest } from '../models/menu-authorization';

@Injectable({ providedIn: 'root' })
export class MenuAuthorizationService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/menu-authorizations`;

  get(): Observable<MenuAuthorization> {
    return this.http.get<MenuAuthorization>(this.url);
  }

  save(request: MenuAuthorizationRequest): Observable<void> {
    return this.http.put<void>(this.url, request);
  }
}
