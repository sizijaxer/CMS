import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '@env/environment';
import { Observable } from 'rxjs';

import { CourseGroup, CourseGroupQuery, CourseGroupRequest } from '../models/course-group';

@Injectable({ providedIn: 'root' })
export class CourseGroupService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/course-groups`;

  getAll(): Observable<CourseGroup[]> {
    return this.http.get<CourseGroup[]>(this.url);
  }

  query(query: CourseGroupQuery): Observable<CourseGroup[]> {
    return this.http.post<CourseGroup[]>(`${this.url}/query`, query);
  }

  /** Takes the raw route parameter, so it is encoded. */
  get(pkid: string): Observable<CourseGroup> {
    return this.http.get<CourseGroup>(`${this.url}/${encodeURIComponent(pkid)}`);
  }

  /** Returns the new group, with the pkid the database assigned. */
  create(request: CourseGroupRequest): Observable<CourseGroup> {
    return this.http.post<CourseGroup>(this.url, request);
  }

  update(request: CourseGroupRequest): Observable<void> {
    return this.http.put<void>(this.url, request);
  }

  delete(pkid: number): Observable<void> {
    return this.http.delete<void>(`${this.url}/${pkid}`);
  }
}
