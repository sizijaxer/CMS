import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '@env/environment';
import { Observable } from 'rxjs';

import { MoveDirection } from '../models/menu-group';
import { MenuItemDetail, MenuItemRequest, MenuItemUpdateRequest } from '../models/menu-item';

/** The menu editor's items. `MenuGroupService` reads the tree they are shown in. */
@Injectable({ providedIn: 'root' })
export class MenuItemService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/menu-items`;

  get(pkid: number): Observable<MenuItemDetail> {
    return this.http.get<MenuItemDetail>(`${this.url}/${pkid}`);
  }

  create(request: MenuItemRequest): Observable<unknown> {
    return this.http.post(this.url, request);
  }

  update(request: MenuItemUpdateRequest): Observable<void> {
    return this.http.put<void>(this.url, request);
  }

  move(pkid: number, direction: MoveDirection): Observable<void> {
    return this.http.put<void>(`${this.url}/${pkid}/move`, { direction });
  }

  delete(pkid: number): Observable<void> {
    return this.http.delete<void>(`${this.url}/${pkid}`);
  }
}
