import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of, throwError } from 'rxjs';

import { RowAuditRecord } from '../../models/row-audit';
import { RowAuditService } from '../../services/row-audit.service';
import { RowAuditBadge } from './row-audit-badge';

describe('RowAuditBadge', () => {
  const trail: RowAuditRecord[] = [
    {
      dateTime: '2026-06-04T14:30:15',
      userName: 'alice',
      actionType: 'Update',
      actionDesc: 'Title,Note',
    },
    {
      dateTime: '2026-06-01T09:00:00',
      userName: 'bob',
      actionType: 'Insert',
      actionDesc: 'SEC101',
    },
  ];
  let service: jasmine.SpyObj<RowAuditService>;
  let fixture: ComponentFixture<RowAuditBadge>;

  beforeEach(() => {
    service = jasmine.createSpyObj<RowAuditService>('RowAuditService', ['history']);
    TestBed.configureTestingModule({
      imports: [RowAuditBadge],
      providers: [provideNoopAnimations(), { provide: RowAuditService, useValue: service }],
    });
  });

  afterEach(() => fixture?.destroy());

  const render = async (): Promise<HTMLElement> => {
    fixture = TestBed.createComponent(RowAuditBadge);
    fixture.componentRef.setInput('tableName', 'Course');
    fixture.componentRef.setInput('pkid', 12);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement;
  };

  const latestText = (element: HTMLElement) =>
    element.querySelector('[data-testid="latest"]')!.textContent!.replace(/\s+/g, ' ').trim();

  /** The dialog is appended to <body>. */
  const openDialog = async (element: HTMLElement): Promise<HTMLElement> => {
    element.querySelector<HTMLButtonElement>('button.row-audit-badge')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return document.body.querySelector<HTMLElement>('.p-dialog')!;
  };

  it('loads the history of its record and shows the latest change inline', async () => {
    service.history.and.returnValue(of(trail));
    const element = await render();

    expect(service.history).toHaveBeenCalledOnceWith('Course', 12);
    expect(element.textContent).toContain('異動紀錄 History');
    expect(latestText(element)).toBe('Update by alice · 2026-06-04 14:30');
  });

  it('is a non-submitting button, so it can sit in a form header', async () => {
    service.history.and.returnValue(of(trail));
    const button = (await render()).querySelector('button')!;
    expect(button.type).toBe('button');
  });

  it('opens a dialog with the full trail, newest first, reloaded on open', async () => {
    service.history.and.returnValue(of(trail));
    const dialog = await openDialog(await render());

    expect(service.history).toHaveBeenCalledTimes(2);
    expect(dialog.textContent).toContain('異動紀錄 History');
    const rows = Array.from(dialog.querySelectorAll('tbody tr')).map((row) =>
      Array.from(row.querySelectorAll('td')).map((cell) => cell.textContent!.trim()),
    );
    expect(rows).toEqual([
      ['2026-06-04 14:30:15', 'alice', 'Update', 'Title,Note'],
      ['2026-06-01 09:00:00', 'bob', 'Insert', 'SEC101'],
    ]);
  });

  it('shows the no-history state on the badge and in the dialog', async () => {
    service.history.and.returnValue(of([]));
    const element = await render();
    expect(latestText(element)).toBe('尚無紀錄 No history');

    const dialog = await openDialog(element);
    expect(dialog.querySelectorAll('tbody tr').length).toBe(1);
    expect(dialog.textContent).toContain('尚無異動紀錄 No history yet');
  });

  it('says the history is unavailable when it cannot be loaded', async () => {
    service.history.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 500, error: { detail: '伺服器錯誤' } })),
    );
    const element = await render();
    expect(latestText(element)).toBe('無法載入 Unavailable');

    expect((await openDialog(element)).textContent).toContain('伺服器錯誤');
  });

  it('reloads when it is given another record', async () => {
    service.history.and.returnValue(of(trail));
    await render();
    service.history.and.returnValue(of([]));

    fixture.componentRef.setInput('pkid', 13);
    fixture.detectChanges();

    expect(service.history).toHaveBeenCalledWith('Course', 13);
    expect(latestText(fixture.nativeElement)).toBe('尚無紀錄 No history');
  });
});
