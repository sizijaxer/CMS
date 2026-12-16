import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MessageService } from 'primeng/api';
import { Subject, of, throwError } from 'rxjs';

import { MenuGroupItem, MenuGroupNode } from '../../../core/models/menu-group';
import { MenuGroupService } from '../../../core/services/menu-group.service';
import { MenuService } from '../../../core/services/menu.service';
import { provideRowAuditStub } from '../../../core/testing/row-audit-stub';
import { MenuEditor } from './menu-editor';

const item = (pkid: number, labelZh: string, labelEn: string, route: string): MenuGroupItem => ({
  pkid,
  labelZh,
  labelEn,
  route,
  icon: 'pi-book',
  displayOrder: pkid,
});

describe('MenuEditor', () => {
  const admin: MenuGroupNode = {
    pkid: 1,
    labelZh: '系統管理',
    labelEn: 'Admin',
    displayOrder: 1,
    items: [item(1, '角色', 'AppRole', '/app-roles'), item(2, '選單維護', 'Menu', '/menus')],
  };
  const course: MenuGroupNode = {
    pkid: 2,
    labelZh: '課程管理',
    labelEn: 'Course',
    displayOrder: 2,
    items: [item(3, '課程', 'Course', '/courses')],
  };
  const empty: MenuGroupNode = {
    pkid: 3,
    labelZh: '<b>空的</b>',
    labelEn: 'Empty',
    displayOrder: 3,
    items: [],
  };
  let service: jasmine.SpyObj<MenuGroupService>;
  let menu: jasmine.SpyObj<MenuService>;
  let messages: jasmine.SpyObj<MessageService>;
  let fixture: ComponentFixture<MenuEditor>;
  let element: HTMLElement;

  beforeEach(() => {
    service = jasmine.createSpyObj<MenuGroupService>('MenuGroupService', [
      'getAll',
      'create',
      'update',
      'move',
      'delete',
    ]);
    service.getAll.and.returnValue(of([admin, course, empty]));
    service.create.and.returnValue(of(empty));
    service.update.and.returnValue(of(undefined));
    service.move.and.returnValue(of(undefined));
    service.delete.and.returnValue(of(undefined));
    menu = jasmine.createSpyObj<MenuService>('MenuService', ['load']);
    messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    TestBed.configureTestingModule({
      imports: [MenuEditor],
      providers: [
        provideRowAuditStub([
          {
            dateTime: '2026-06-04T14:30:15',
            userName: 'alice',
            actionType: 'Update',
            actionDesc: 'LabelZh',
          },
        ]),
        provideNoopAnimations(),
        { provide: MenuGroupService, useValue: service },
        { provide: MenuService, useValue: menu },
        { provide: MessageService, useValue: messages },
      ],
    });
  });

  afterEach(() => fixture.destroy());

  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const render = async () => {
    fixture = TestBed.createComponent(MenuEditor);
    element = fixture.nativeElement;
    await settle();
  };
  // The dialogs are attached outside the component's own element.
  const button = (name: string) =>
    Array.from(document.querySelectorAll('button')).find(
      (b) => (b.ariaLabel || b.textContent!.trim()) === name,
    );
  const click = async (name: string) => {
    button(name)!.click();
    await settle();
  };
  const text = (e: Element) => e.textContent!.replace(/\s+/g, ' ').trim();
  const headings = () => Array.from(element.querySelectorAll('h2')).map(text);
  const dialog = () => document.querySelector<HTMLElement>('.p-dialog:not(.p-confirmdialog)');
  const field = (id: string) => document.querySelector<HTMLInputElement>(`#${id}`)!;
  const type = (id: string, value: string) => {
    field(id).value = value;
    field(id).dispatchEvent(new Event('input'));
  };
  const refuse = (status: number, detail: string) =>
    throwError(() => new HttpErrorResponse({ status, error: { detail } }));

  it('shows every group in order with its items, empty groups included', async () => {
    await render();

    expect(element.querySelector('h1')!.textContent).toBe('選單維護 Menu');
    expect(headings()).toEqual(['系統管理 Admin', '課程管理 Course', '<b>空的</b> Empty']);
    const groups = Array.from(element.querySelectorAll('section'));
    expect(Array.from(groups[0].querySelectorAll('li span')).map(text)).toEqual([
      '角色 AppRole',
      '/app-roles',
      '選單維護 Menu',
      '/menus',
    ]);
    expect(groups[0].querySelector('li i')!.classList).toContain('pi-book');
    expect(groups[2].querySelectorAll('li').length).toBe(0);
    expect(text(groups[2])).toContain('尚無選單項目');
  });

  it('shows the error when the tree cannot be loaded', async () => {
    service.getAll.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    await render();

    expect(element.querySelector('[role=alert]')!.textContent).toContain('無法連線到伺服器');
  });

  describe('adding and renaming', () => {
    it('adds a group with trimmed labels, then updates the tree and the sidebar', async () => {
      await render();
      await click('新增群組');
      expect(text(dialog()!)).toContain('新增群組');
      expect(dialog()!.querySelector('app-row-audit-badge')).toBeNull();

      type('labelZh', ' 報表 ');
      type('labelEn', ' Reports ');
      service.getAll.and.returnValue(
        of([admin, { ...empty, pkid: 4, labelZh: '報表', labelEn: 'Reports' }]),
      );
      await click('儲存');

      expect(service.create).toHaveBeenCalledOnceWith({ labelZh: '報表', labelEn: 'Reports' });
      expect(dialog()).toBeNull();
      expect(headings()).toEqual(['系統管理 Admin', '報表 Reports']);
      expect(menu.load).toHaveBeenCalledTimes(1);
    });

    it('renames a group, with its history in the dialog', async () => {
      await render();
      await click('編輯 課程管理 Course');
      expect(text(dialog()!)).toContain('編輯群組');
      expect(text(dialog()!.querySelector('app-row-audit-badge')!)).toContain('Update by alice');
      expect([field('labelZh').value, field('labelEn').value]).toEqual(['課程管理', 'Course']);

      type('labelZh', '課務');
      await click('儲存');

      expect(service.update).toHaveBeenCalledOnceWith({
        pkid: 2,
        labelZh: '課務',
        labelEn: 'Course',
      });
      expect(dialog()).toBeNull();
      expect(service.getAll).toHaveBeenCalledTimes(2);
      expect(menu.load).toHaveBeenCalledTimes(1);
    });

    it('starts each dialog afresh', async () => {
      await render();
      await click('編輯 課程管理 Course');
      type('labelZh', '改到一半');
      await click('取消');
      expect(dialog()).toBeNull();

      await click('編輯 課程管理 Course');
      expect(field('labelZh').value).toBe('課程管理');
      await click('取消');
      await click('新增群組');
      expect(field('labelZh').value).toBe('');
      expect(menu.load).not.toHaveBeenCalled();
    });

    for (const [name, value, message] of [
      ['an empty', '', '必填，最多 100 字'],
      ['a blank', '   ', '必填，最多 100 字'],
      ['a too long', 'x'.repeat(101), '必填，最多 100 字'],
    ]) {
      it(`does not save ${name} label and shows the errors`, async () => {
        await render();
        await click('新增群組');
        type('labelZh', value);
        type('labelEn', value);
        await click('儲存');

        expect(service.create).not.toHaveBeenCalled();
        expect(Array.from(dialog()!.querySelectorAll('.error')).map(text)).toEqual([
          message,
          message,
        ]);
        expect(field('labelZh').getAttribute('aria-invalid')).toBe('true');
      });
    }

    it('counts the characters that are saved, without the spaces around them', async () => {
      await render();
      await click('新增群組');
      type('labelZh', ` ${'字'.repeat(100)} `);
      type('labelEn', 'x');
      await click('儲存');

      expect(service.create).toHaveBeenCalledOnceWith({ labelZh: '字'.repeat(100), labelEn: 'x' });
    });

    it('keeps the dialog and its input when saving fails, and refreshes the tree', async () => {
      service.update.and.returnValue(refuse(404, '找不到選單群組「2」'));
      await render();
      await click('編輯 課程管理 Course');
      type('labelZh', '課務');
      service.getAll.and.returnValue(of([admin]));
      await click('儲存');

      expect(messages.add).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({
          severity: 'error',
          summary: '儲存失敗',
          detail: '找不到選單群組「2」',
        }),
      );
      expect(field('labelZh').value).toBe('課務');
      expect(headings()).toEqual(['系統管理 Admin']);
      expect(menu.load).not.toHaveBeenCalled();
      expect(button('儲存')!.disabled).toBeFalse();
    });

    it('saves once, and stays open until the answer arrives', async () => {
      const answer = new Subject<void>();
      service.update.and.returnValue(answer);
      await render();
      await click('編輯 課程管理 Course');
      const form = dialog()!.querySelector('form')!;
      form.requestSubmit();
      form.requestSubmit();
      await settle();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await settle();
      expect(service.update).toHaveBeenCalledTimes(1);
      expect(dialog()).not.toBeNull();

      answer.next();
      await settle();
      expect(dialog()).toBeNull();
    });
  });

  describe('moving', () => {
    it('moves a group down and up, then updates the tree and the sidebar', async () => {
      await render();
      service.getAll.and.returnValue(of([course, admin, empty]));
      await click('下移 系統管理 Admin');
      expect(service.move).toHaveBeenCalledOnceWith(1, 'down');
      expect(headings()[0]).toBe('課程管理 Course');

      await click('上移 系統管理 Admin');
      expect(service.move.calls.mostRecent().args).toEqual([1, 'up']);
      expect(menu.load).toHaveBeenCalledTimes(2);
    });

    it('cannot move the first group up or the last one down', async () => {
      await render();
      const disabled = Array.from(element.querySelectorAll('button'))
        .filter((b) => b.disabled)
        .map((b) => b.ariaLabel);
      expect(disabled).toEqual(['上移 系統管理 Admin', '下移 <b>空的</b> Empty']);
    });

    it('keeps the keyboard focus on the moved group, so it can be moved on', async () => {
      await render();
      button('上移 <b>空的</b> Empty')!.focus();
      service.getAll.and.returnValue(of([admin, empty, course]));
      await click('上移 <b>空的</b> Empty');
      expect(document.activeElement).toBe(button('上移 <b>空的</b> Empty')!);

      // At the top the button is disabled: the other one takes the focus.
      service.getAll.and.returnValue(of([empty, admin, course]));
      await click('上移 <b>空的</b> Empty');
      expect(document.activeElement).toBe(button('下移 <b>空的</b> Empty')!);
    });

    it('leaves the focus alone when the user has gone elsewhere meanwhile', async () => {
      const answer = new Subject<void>();
      service.move.and.returnValue(answer);
      await render();
      await click('下移 系統管理 Admin');
      button('編輯 課程管理 Course')!.focus();

      answer.next();
      await settle();
      expect(document.activeElement).toBe(button('編輯 課程管理 Course')!);
    });

    it('makes one move at a time', async () => {
      const answer = new Subject<void>();
      service.move.and.returnValue(answer);
      await render();
      await click('下移 系統管理 Admin');
      await click('下移 系統管理 Admin');
      expect(service.move).toHaveBeenCalledTimes(1);

      answer.next();
      await settle();
      await click('下移 系統管理 Admin');
      expect(service.move).toHaveBeenCalledTimes(2);
    });

    it('finishes quietly when the user leaves the page meanwhile', async () => {
      const answer = new Subject<void>();
      service.move.and.returnValue(answer);
      await render();
      await click('下移 系統管理 Admin');
      fixture.destroy();

      answer.next();
      expect(menu.load).toHaveBeenCalledTimes(1);
      // RxJS throws a subscriber's error in a timer; Jasmine fails the test on it.
      await new Promise((resolve) => setTimeout(resolve));
    });

    it('shows why a move failed, and refreshes the tree', async () => {
      service.move.and.returnValue(refuse(404, '找不到選單群組「2」'));
      await render();
      await click('上移 課程管理 Course');

      expect(messages.add).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({ summary: '移動失敗', detail: '找不到選單群組「2」' }),
      );
      expect(service.getAll).toHaveBeenCalledTimes(2);
      expect(menu.load).not.toHaveBeenCalled();
    });
  });

  describe('deleting', () => {
    it('deletes only after confirmation, then updates the tree and the sidebar', async () => {
      await render();
      await click('刪除 <b>空的</b> Empty');
      expect(text(document.querySelector('.p-confirmdialog')!)).toContain(
        '確定要刪除群組「<b>空的</b> Empty」？',
      );
      expect(service.delete).not.toHaveBeenCalled();

      service.getAll.and.returnValue(of([admin, course]));
      await click('刪除');

      expect(service.delete).toHaveBeenCalledOnceWith(3);
      expect(headings()).toEqual(['系統管理 Admin', '課程管理 Course']);
      expect(menu.load).toHaveBeenCalledTimes(1);
    });

    it('deletes after a move that is still under way', async () => {
      const answer = new Subject<void>();
      service.move.and.returnValue(answer);
      await render();
      await click('下移 系統管理 Admin');
      await click('刪除 <b>空的</b> Empty');
      await click('刪除');
      expect(service.delete).not.toHaveBeenCalled();

      answer.next();
      await settle();
      expect(service.delete).toHaveBeenCalledOnceWith(3);
      expect(messages.add).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({ summary: '已刪除' }),
      );
    });

    it('says why a group with items was not deleted', async () => {
      service.delete.and.returnValue(refuse(409, '此群組仍有選單項目，無法刪除'));
      await render();
      await click('刪除 課程管理 Course');
      await click('刪除');

      expect(messages.add).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({
          severity: 'error',
          summary: '刪除失敗',
          detail: '此群組仍有選單項目，無法刪除',
        }),
      );
      expect(headings().length).toBe(3);
      expect(menu.load).not.toHaveBeenCalled();
    });
  });
});
