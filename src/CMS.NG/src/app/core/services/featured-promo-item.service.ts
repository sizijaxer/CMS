import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '@env/environment';
import { Observable } from 'rxjs';

import {
  FeaturedPromoItem,
  FeaturedPromoItemCreateRequest,
  FeaturedPromoItemQuery,
  FeaturedPromoItemUpdateRequest,
} from '../models/featured-promo-item';

@Injectable({ providedIn: 'root' })
export class FeaturedPromoItemService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/featured-promo-items`;

  query(query: FeaturedPromoItemQuery): Observable<FeaturedPromoItem[]> {
    return this.http.post<FeaturedPromoItem[]>(`${this.url}/query`, query);
  }

  create(request: FeaturedPromoItemCreateRequest): Observable<FeaturedPromoItem> {
    return this.http.post<FeaturedPromoItem>(this.url, request);
  }

  update(request: FeaturedPromoItemUpdateRequest): Observable<void> {
    return this.http.put<void>(this.url, request);
  }

  /** Moves the item within its day, swapping with the item already in the slot. */
  move(pkid: number, slot: number): Observable<void> {
    return this.http.put<void>(`${this.url}/${pkid}/slot`, { slot });
  }

  delete(pkid: number): Observable<void> {
    return this.http.delete<void>(`${this.url}/${pkid}`);
  }
}
