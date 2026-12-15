import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';

import { AppUser } from '../../../core/models/app-user';
import { AppUserService } from '../../../core/services/app-user.service';
import { LookupService } from '../../../core/services/lookup.service';
import { AppUserList } from './app-user-list';

const user = (pkid: number, userId: string, isActive = true): AppUser => ({
  pkid,
  userId,
  userName: `${userId} name`,
  isActive,
  passwordUpdatedTime: pkid === 1 ? '2026-03-16T15:57:00' : null,
  roles: pkid === 1 ? [{ roleId: 'Admin', roleName: 'Administrator' }] : [],
});

describe('AppUserList', () => {
  let service: jasmine.SpyObj<AppUserService>;
  let messages: jasmine.SpyObj<MessageService>;
  let fixture: ComponentFixture<AppUserList>;
  const noFilters = { keyword: null, isActive: null, roleId: null };

  beforeEach(() => {
    sessionStorage.clear();
    service = jasmine.createSpyObj<AppUserService>('AppUserService', ['query', 'delete']);
    service.query.and.returnValue(of([user(2, 'miles', false), user(1, 'helen')]));
    messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    TestBed.configureTestingModule({
      imports: [AppUserList],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: AppUserService, useValue: service },
        {
          provide: LookupService,
          useValue: { getAppRoles: () => of([{ roleId: 'Admin', roleName: 'Administrator' }]) },
        },
        { provide: MessageService, useValue: messages },
      ],
    });
  });

  afterEach(() => {
    fixture.destroy();
    sessionStorage.clear();
  });

  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const render = async () => {
    fixture = TestBed.createComponent(AppUserList);
    await settle();
  };
  const column = (index: number) =>
    Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('tbody tr')).map((row) =>
      row.children[index].textContent!.trim(),
    );
  // Drawer and dialog are attached outside the component's own element.
  const clickButton = async (text: string) => {
    const buttons = Array.from(document.querySelectorAll('button'));
    buttons.find((b) => (b.textContent!.trim() || b.ariaLabel) === text)!.click();
    await settle();
  };
  const type = (selector: string, value: string) => {
    const field = document.querySelector<HTMLInputElement>(selector)!;
    field.value = value;
    field.dispatchEvent(new Event('input'));
  };
  const saved = (key: string) => JSON.parse(sessionStorage.getItem(`app-user-list-${key}`)!);

  it('loads without filters and shows the users, their roles and the password time', async () => {
    await render();
    expect(service.query).toHaveBeenCalledOnceWith(noFilters);
    expect(column(1)).toEqual(['helen', 'miles']);
    expect(column(3)).toEqual(['是', '否']);
    expect(column(4)).toEqual(['Administrator', '']);
    expect(column(5)).toEqual(['2026/03/16 15:57', '']);
  });

  it('never shows a password column', async () => {
    await render();
    expect(fixture.nativeElement.querySelector('thead').textContent).not.toMatch(
      /密碼(?!更新時間)/,
    );
    expect(fixture.nativeElement.textContent).not.toMatch(/hash/i);
  });

  it('searches from the drawer and remembers the filters', async () => {
    await render();
    await clickButton('搜尋條件');
    type('#keyword', '  hel ');
    service.query.and.returnValue(of([user(1, 'helen')]));
    await clickButton('搜尋');

    const filters = { keyword: 'hel', isActive: null, roleId: null };
    expect(service.query.calls.mostRecent().args).toEqual([filters]);
    expect(saved('filters')).toEqual(filters);
    expect(column(1)).toEqual(['helen']);
  });

  it('restores and clears the active and role filters', async () => {
    sessionStorage.setItem(
      'app-user-list-filters',
      '{"keyword":"hel","isActive":true,"roleId":"Admin"}',
    );
    await render();
    expect(service.query.calls.mostRecent().args[0]).toEqual({
      keyword: 'hel',
      isActive: true,
      roleId: 'Admin',
    });

    await clickButton('搜尋條件3'); // label + active filter count
    await clickButton('清除');
    expect(service.query.calls.mostRecent().args[0]).toEqual(noFilters);
  });

  it('remembers the sort order', async () => {
    await render();
    fixture.nativeElement.querySelector('th').click(); // 主代碼
    await settle();
    expect(saved('sort')).toEqual({ sortField: 'pkid', sortOrder: 1 });
  });

  it('restores the sort order and page', async () => {
    service.query.and.returnValue(of(Array.from({ length: 25 }, (_, i) => user(i + 1, `U${i}`))));
    sessionStorage.setItem('app-user-list-sort', '{"sortField":"pkid","sortOrder":-1}');
    sessionStorage.setItem('app-user-list-page', '{"first":10,"rows":10}');
    await render();
    expect(column(0)).toEqual(['15', '14', '13', '12', '11', '10', '9', '8', '7', '6']);
    expect(saved('page')).toEqual({ first: 10, rows: 10 });
  });

  it('falls back to the last page when the remembered one no longer exists', async () => {
    sessionStorage.setItem('app-user-list-page', '{"first":40,"rows":20}');
    await render();
    expect(column(1)).toEqual(['helen', 'miles']);
  });

  it('links to the view and edit pages', async () => {
    await render();
    const navigated: string[] = [];
    spyOn(TestBed.inject(Router), 'navigateByUrl').and.callFake((url) => {
      navigated.push(url.toString());
      return Promise.resolve(true);
    });
    await clickButton('檢視 helen');
    await clickButton('編輯 helen');
    await clickButton('新增');
    expect(navigated).toEqual(['/app-users/helen', '/app-users/helen/edit', '/app-users/new']);
  });

  it('deletes only after confirmation, then reloads', async () => {
    service.delete.and.returnValue(of(undefined));
    await render();

    await clickButton('刪除 miles');
    expect(document.querySelector('.p-confirmdialog')!.textContent).toContain(
      '確定要刪除使用者 miles「miles name」',
    );
    expect(service.delete).not.toHaveBeenCalled();

    await clickButton('刪除');
    expect(service.delete).toHaveBeenCalledOnceWith('miles');
    expect(service.query).toHaveBeenCalledTimes(2);
  });

  it('shows why a delete was refused', async () => {
    service.delete.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 409, error: { detail: '仍有角色' } })),
    );
    await render();
    await clickButton('刪除 helen');
    await clickButton('刪除');
    expect(messages.add).toHaveBeenCalledWith(
      jasmine.objectContaining({ severity: 'error', detail: '仍有角色' }),
    );
    expect(service.query).toHaveBeenCalledTimes(1);
  });

  it('reports a failed load', async () => {
    service.query.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    await render();
    expect(messages.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error' }));
    expect(fixture.nativeElement.textContent).toContain('查無資料');
  });
});
