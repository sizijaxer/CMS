import { Provider } from '@angular/core';
import { of } from 'rxjs';

import { RowAuditRecord } from '../models/row-audit';
import { RowAuditService } from '../services/row-audit.service';

/** For specs of pages that show a RowAuditBadge: answers every history request with `history`. */
export function provideRowAuditStub(history: RowAuditRecord[] = []): Provider {
  return { provide: RowAuditService, useValue: { history: () => of(history) } };
}
