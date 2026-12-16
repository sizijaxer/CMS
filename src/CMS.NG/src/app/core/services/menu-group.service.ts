import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '@env/environment';
import { Observable } from 'rxjs';

import {
  MenuLabels,
  MenuGroupNode,
  MenuGroupUpdateRequest,
  MoveDirection,
} from '../models/menu-group';

/** The menu editor's tree and groups. The sidebar's own menu is in `MenuService`. */
@Injectable({ providedIn: 'root' })
export class MenuGroupService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/menu-groups`;

  /** The whole tree in menu order, empty groups included. */
  getAll(): Observable<MenuGroupNode[]> {
    return this.http.get<MenuGroupNode[]>(this.url);
  }

  get(pkid: number): Observable<MenuGroupNode> {
    return this.http.get<MenuGroupNode>(`${this.url}/${pkid}`);
  }

  create(request: MenuLabels): Observable<MenuGroupNode> {
    return this.http.post<MenuGroupNode>(this.url, request);
  }

  update(request: MenuGroupUpdateRequest): Observable<void> {
    return this.http.put<void>(this.url, request);
  }

  move(pkid: number, direction: MoveDirection): Observable<void> {
    return this.http.put<void>(`${this.url}/${pkid}/move`, { direction });
  }

  delete(pkid: number): Observable<void> {
    return this.http.delete<void>(`${this.url}/${pkid}`);
  }
}
