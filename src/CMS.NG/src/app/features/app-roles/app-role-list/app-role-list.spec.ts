import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';

import { AppRole } from '../../../core/models/app-role';
import { AppRoleService } from '../../../core/services/app-role.service';
import { AppRoleList } from './app-role-list';

const role = (pkid: number, roleId: string, permissionLevel = 100): AppRole => ({
  pkid,
  roleId,
  roleName: `${roleId} name`,
  permissionLevel,
  description: null,
  userCount: pkid,
  users: [],
});

describe('AppRoleList', () => {
  let service: jasmine.SpyObj<AppRoleService>;
  let messages: jasmine.SpyObj<MessageService>;
  let fixture: ComponentFixture<AppRoleList>;

  beforeEach(() => {
    sessionStorage.clear();
    service = jasmine.createSpyObj<AppRoleService>('AppRoleService', ['query', 'delete']);
    service.query.and.returnValue(of([role(2, 'User'), role(1, 'Admin', 1)]));
    messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    TestBed.configureTestingModule({
      imports: [AppRoleList],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: AppRoleService, useValue: service },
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
    fixture = TestBed.createComponent(AppRoleList);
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
  const saved = (key: string) => JSON.parse(sessionStorage.getItem(`app-role-list-${key}`)!);

  it('loads without filters and shows the roles sorted by id', async () => {
    await render();
    expect(service.query).toHaveBeenCalledOnceWith({ keyword: null, permissionLevel: null });
    expect(column(1)).toEqual(['Admin', 'User']);
    expect(column(5)).toEqual(['1', '2']);
  });

  it('searches from the drawer and remembers the filters', async () => {
    await render();
    await clickButton('搜尋條件');
    type('#keyword', '  adm ');
    service.query.and.returnValue(of([role(1, 'Admin', 1)]));
    await clickButton('搜尋');

    const filters = { keyword: 'adm', permissionLevel: null };
    expect(service.query.calls.mostRecent().args).toEqual([filters]);
    expect(saved('filters')).toEqual(filters);
    expect(column(1)).toEqual(['Admin']);
  });

  it('clears the filters', async () => {
    sessionStorage.setItem('app-role-list-filters', '{"keyword":"adm","permissionLevel":1}');
    await render();
    expect(service.query.calls.mostRecent().args[0]).toEqual({ keyword: 'adm', permissionLevel: 1 });

    await clickButton('搜尋條件2'); // label + active filter count
    await clickButton('清除');
    expect(service.query.calls.mostRecent().args[0]).toEqual({ keyword: null, permissionLevel: null });
  });

  it('remembers the sort order', async () => {
    await render();
    fixture.nativeElement.querySelector('th').click(); // 主代碼
    await settle();
    expect(saved('sort')).toEqual({ sortField: 'pkid', sortOrder: 1 });
  });

  it('restores the sort order and page', async () => {
    service.query.and.returnValue(of(Array.from({ length: 25 }, (_, i) => role(i + 1, `R${i}`))));
    sessionStorage.setItem('app-role-list-sort', '{"sortField":"pkid","sortOrder":-1}');
    sessionStorage.setItem('app-role-list-page', '{"first":10,"rows":10}');
    await render();
    expect(column(0)).toEqual(['15', '14', '13', '12', '11', '10', '9', '8', '7', '6']);
    expect(saved('page')).toEqual({ first: 10, rows: 10 });
  });

  it('falls back to the last page when the remembered one no longer exists', async () => {
    sessionStorage.setItem('app-role-list-page', '{"first":40,"rows":20}');
    await render();
    expect(column(1)).toEqual(['Admin', 'User']);
  });

  it('links to the view and edit pages', async () => {
    await render();
    const navigated: string[] = [];
    spyOn(TestBed.inject(Router), 'navigateByUrl').and.callFake((url) => {
      navigated.push(url.toString());
      return Promise.resolve(true);
    });
    await clickButton('檢視 Admin');
    await clickButton('編輯 Admin');
    await clickButton('新增');
    expect(navigated).toEqual(['/app-roles/Admin', '/app-roles/Admin/edit', '/app-roles/new']);
  });

  it('deletes only after confirmation, then reloads', async () => {
    service.delete.and.returnValue(of(undefined));
    await render();

    await clickButton('刪除 User');
    expect(document.querySelector('.p-confirmdialog')!.textContent).toContain('確定要刪除主代碼 2「User」');
    expect(service.delete).not.toHaveBeenCalled();

    await clickButton('刪除');
    expect(service.delete).toHaveBeenCalledOnceWith('User');
    expect(service.query).toHaveBeenCalledTimes(2);
  });

  it('shows why a delete was refused', async () => {
    service.delete.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 409, error: { detail: '仍有使用者' } })),
    );
    await render();
    await clickButton('刪除 Admin');
    await clickButton('刪除');
    expect(messages.add).toHaveBeenCalledWith(
      jasmine.objectContaining({ severity: 'error', detail: '仍有使用者' }),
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
