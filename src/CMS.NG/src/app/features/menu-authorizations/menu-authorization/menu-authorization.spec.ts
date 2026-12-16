import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MessageService } from 'primeng/api';
import { Subject, of, throwError } from 'rxjs';

import { MenuAuthorization } from '../../../core/models/menu-authorization';
import { MenuAuthorizationService } from '../../../core/services/menu-authorization.service';
import { MenuService } from '../../../core/services/menu.service';
import { MenuAuthorizationPage } from './menu-authorization';

const item = (
  pkid: number,
  labelZh: string,
  labelEn: string,
  route: string,
  adminOnly = false,
) => ({
  pkid,
  labelZh,
  labelEn,
  route,
  adminOnly,
});

const USER = { roleId: 'User', roleName: '一般使用者', isAdmin: false };

/** User has 課程, and Guest_1 has 合作廠商. */
const grid = (): MenuAuthorization => ({
  roles: [
    { roleId: 'Admin', roleName: 'Administrator', isAdmin: true },
    { roleId: 'Guest_1', roleName: 'Guest_1', isAdmin: false },
    USER,
  ],
  groups: [
    {
      pkid: 1,
      labelZh: '系統管理',
      labelEn: 'Admin',
      items: [
        item(11, '角色', 'AppRole', '/app-roles', true),
        item(12, '發布狀態', 'PublishStatus', '/publish-statuses'),
      ],
    },
    {
      pkid: 2,
      labelZh: '課程管理',
      labelEn: 'Course',
      items: [item(21, '合作廠商', 'Partner', '/partners'), item(22, '課程', 'Course', '/courses')],
    },
  ],
  assignments: [
    { roleId: 'User', menuItemPkid: 22 },
    { roleId: 'Guest_1', menuItemPkid: 21 },
  ],
});

describe('MenuAuthorizationPage', () => {
  let service: jasmine.SpyObj<MenuAuthorizationService>;
  let menu: jasmine.SpyObj<MenuService>;
  let messages: jasmine.SpyObj<MessageService>;
  let fixture: ComponentFixture<MenuAuthorizationPage>;
  let element: HTMLElement;

  beforeEach(() => {
    service = jasmine.createSpyObj<MenuAuthorizationService>('MenuAuthorizationService', [
      'get',
      'save',
    ]);
    service.get.and.callFake(() => of(grid()));
    service.save.and.returnValue(of(undefined));
    menu = jasmine.createSpyObj<MenuService>('MenuService', ['load']);
    messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    TestBed.configureTestingModule({
      imports: [MenuAuthorizationPage],
      providers: [
        provideNoopAnimations(),
        { provide: MenuAuthorizationService, useValue: service },
        { provide: MenuService, useValue: menu },
        { provide: MessageService, useValue: messages },
      ],
    });
  });

  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const render = async () => {
    fixture = TestBed.createComponent(MenuAuthorizationPage);
    element = fixture.nativeElement;
    await settle();
  };
  const texts = (selector: string) =>
    Array.from(element.querySelectorAll(selector)).map((e) =>
      e.textContent!.replace(/\s+/g, ' ').trim(),
    );
  const boxes = () =>
    Array.from(element.querySelectorAll<HTMLInputElement>('input[type=checkbox]'));
  /** The checkbox by its accessible name, e.g. `User：課程 Course`. */
  const box = (name: string) => {
    const found = boxes().find((b) => b.ariaLabel === name);
    if (!found) throw new Error(`No checkbox "${name}"`);
    return found;
  };
  const click = async (name: string) => {
    box(name).click();
    await settle();
  };
  const saveButton = () =>
    Array.from(element.querySelectorAll('button')).find((b) => b.textContent!.trim() === '儲存')!;
  const save = async () => {
    saveButton().click();
    await settle();
  };
  const failure = (status: number, detail: string) =>
    throwError(() => new HttpErrorResponse({ status, error: { detail } }));

  it('shows items as rows under their groups, in menu order, and roles as columns', async () => {
    await render();

    expect(texts('thead th.role')).toEqual(['Admin Administrator', 'Guest_1', 'User 一般使用者']);
    expect(texts('tbody th')).toEqual([
      '系統管理 Admin',
      '角色 AppRole 僅限 Admin',
      '發布狀態 PublishStatus',
      '課程管理 Course',
      '合作廠商 Partner',
      '課程 Course',
    ]);
    expect(boxes().length).toBe(12);
    expect(box('User：課程 Course').checked).toBeTrue();
    expect(box('User：合作廠商 Partner').checked).toBeFalse();
    expect(box('Guest_1：合作廠商 Partner').checked).toBeTrue();
    expect(box('Guest_1：課程 Course').checked).toBeFalse();
  });

  it('ticks and locks the Admin column, and locks Admin-only pages for the other roles', async () => {
    await render();

    for (const name of [
      '角色 AppRole',
      '發布狀態 PublishStatus',
      '合作廠商 Partner',
      '課程 Course',
    ]) {
      expect(box(`Admin：${name}`).checked)
        .withContext(name)
        .toBeTrue();
      expect(box(`Admin：${name}`).disabled)
        .withContext(name)
        .toBeTrue();
    }
    for (const role of ['Guest_1', 'User']) {
      expect(box(`${role}：角色 AppRole`).checked).toBeFalse();
      expect(box(`${role}：角色 AppRole`).disabled).toBeTrue();
      expect(box(`${role}：發布狀態 PublishStatus`).disabled).toBeFalse();
    }
  });

  it('saves only the changed boxes, then reloads the grid and the menu', async () => {
    await render();
    expect(saveButton().disabled).toBeTrue();

    await click('User：發布狀態 PublishStatus');
    await click('User：課程 Course');
    await click('Guest_1：課程 Course'); // and back: not a change
    await click('Guest_1：課程 Course');
    expect(texts('[role=status]')).toEqual(['2 項變更尚未儲存']);
    expect(menu.load).not.toHaveBeenCalled();
    // Meanwhile another Admin has unticked a box.
    service.get.and.callFake(() =>
      of({ ...grid(), assignments: [{ roleId: 'User', menuItemPkid: 12 }] }),
    );
    await save();

    expect(service.save).toHaveBeenCalledOnceWith({
      add: [{ roleId: 'User', menuItemPkid: 12 }],
      remove: [{ roleId: 'User', menuItemPkid: 22 }],
    });
    expect(messages.add).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ severity: 'success', summary: '已儲存' }),
    );
    expect(menu.load).toHaveBeenCalledTimes(1);
    expect(box('User：發布狀態 PublishStatus').checked).toBeTrue();
    expect(box('User：課程 Course').checked).toBeFalse();
    expect(box('Guest_1：合作廠商 Partner').checked).toBeFalse();
    expect(saveButton().disabled).toBeTrue();
  });

  it('shows the saved boxes even if the reload after saving fails', async () => {
    await render();
    await click('User：發布狀態 PublishStatus');
    await click('User：課程 Course');
    service.get.and.returnValue(failure(500, '錯誤'));
    await save();

    expect(box('User：發布狀態 PublishStatus').checked).toBeTrue();
    expect(box('User：課程 Course').checked).toBeFalse();
    expect(saveButton().disabled).toBeTrue();
  });

  it('locks the grid while saving', async () => {
    const answer = new Subject<void>();
    service.save.and.returnValue(answer);
    await render();
    await click('User：課程 Course');
    await save();

    expect(boxes().every((b) => b.disabled)).toBeTrue();
    expect(saveButton().disabled).toBeTrue();

    answer.next();
    await settle();
    expect(box('User：課程 Course').disabled).toBeFalse();
  });

  it('keeps the ticks and shows the message when saving fails, and can save again', async () => {
    await render();
    await click('User：發布狀態 PublishStatus');
    await click('User：課程 Course');
    service.save.and.returnValue(failure(400, '不可指派'));
    await save();

    expect(messages.add).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ severity: 'error', summary: '儲存失敗', detail: '不可指派' }),
    );
    expect(menu.load).not.toHaveBeenCalled();
    expect(box('User：發布狀態 PublishStatus').checked).toBeTrue();
    expect(box('User：課程 Course').checked).toBeFalse();

    service.save.and.returnValue(of(undefined));
    await save();
    expect(service.save.calls.mostRecent().args).toEqual(service.save.calls.first().args);
    expect(menu.load).toHaveBeenCalledTimes(1);
  });

  it('keeps the ticks when saving and the reload both fail', async () => {
    await render();
    await click('User：發布狀態 PublishStatus');
    service.save.and.returnValue(failure(500, '錯誤'));
    service.get.and.returnValue(failure(500, '錯誤'));
    await save();

    expect(messages.add).not.toHaveBeenCalled(); // the interceptor shows the toast for a 5xx
    expect(box('User：發布狀態 PublishStatus').checked).toBeTrue();
    expect(saveButton().disabled).toBeFalse();
  });

  it('drops the changes of a role deleted meanwhile, so the rest can be saved', async () => {
    await render();
    await click('Guest_1：課程 Course');
    await click('User：發布狀態 PublishStatus');
    service.save.and.returnValue(failure(400, '角色「Guest_1」不存在'));
    service.get.and.callFake(() => of({ ...grid(), roles: [USER] }));
    await save();

    expect(texts('thead th.role')).toEqual(['User 一般使用者']);
    service.save.and.returnValue(of(undefined));
    await save();
    expect(service.save.calls.mostRecent().args[0]).toEqual({
      add: [{ roleId: 'User', menuItemPkid: 12 }],
      remove: [],
    });
  });

  it('shows an error instead of the grid when it cannot load', async () => {
    service.get.and.returnValue(failure(500, '讀取失敗'));
    await render();

    expect(texts('[role=alert]')).toEqual(['讀取失敗']);
    expect(boxes().length).toBe(0);
    expect(saveButton().disabled).toBeTrue();
  });
});
