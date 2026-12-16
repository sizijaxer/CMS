import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '@env/environment';
import { Observable } from 'rxjs';

import { RowAuditRecord } from '../models/row-audit';

@Injectable({ providedIn: 'root' })
export class RowAuditService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/row-audits`;

  /** The record's change history, newest first. `tableName` is the database table, e.g. `Course`. */
  history(tableName: string, pkid: number): Observable<RowAuditRecord[]> {
    return this.http.get<RowAuditRecord[]>(this.url, { params: { tableName, pkid } });
  }
}
