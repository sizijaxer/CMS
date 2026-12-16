import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MessageService } from 'primeng/api';
import { Subject, of, throwError } from 'rxjs';

import { MenuGroupItem, MenuGroupNode } from '../../../core/models/menu-group';
import { LookupService } from '../../../core/services/lookup.service';
import { MenuGroupService } from '../../../core/services/menu-group.service';
import { MenuItemService } from '../../../core/services/menu-item.service';
import { MenuService } from '../../../core/services/menu.service';
import { RowAuditBadge } from '../../../core/components/row-audit-badge/row-audit-badge';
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
  let items: jasmine.SpyObj<MenuItemService>;
  let lookups: jasmine.SpyObj<LookupService>;
  let menu: jasmine.SpyObj<MenuService>;
  let messages: jasmine.SpyObj<MessageService>;
  let fixture: ComponentFixture<MenuEditor>;
  let element: HTMLElement;

  beforeEach(() => {
    service = jasmine.createSpyObj<MenuGroupService>('MenuGroupService', [
      'getAll',
      'get',
      'create',
      'update',
      'move',
      'delete',
    ]);
    service.getAll.and.returnValue(of([admin, course, empty]));
    service.get.and.callFake((pkid) => of([admin, course, empty].find((g) => g.pkid === pkid)!));
    service.create.and.returnValue(of(empty));
    service.update.and.returnValue(of(undefined));
    service.move.and.returnValue(of(undefined));
    service.delete.and.returnValue(of(undefined));
    items = jasmine.createSpyObj<MenuItemService>('MenuItemService', [
      'get',
      'create',
      'update',
      'move',
      'delete',
    ]);
    items.get.and.callFake((pkid) => {
      const group = [admin, course].find((g) => g.items.some((i) => i.pkid === pkid))!;
      return of({ ...group.items.find((i) => i.pkid === pkid)!, menuGroupPkid: group.pkid });
    });
    items.create.and.returnValue(of({}));
    items.update.and.returnValue(of(undefined));
    items.move.and.returnValue(of(undefined));
    items.delete.and.returnValue(of(undefined));
    lookups = jasmine.createSpyObj<LookupService>('LookupService', ['getMenuPages']);
    lookups.getMenuPages.and.returnValue(
      of([
        { route: '/app-roles', adminOnly: true },
        { route: '/app-users', adminOnly: true },
        { route: '/menus', adminOnly: true },
        { route: '/partners', adminOnly: false },
        { route: '/courses', adminOnly: false },
      ]),
    );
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
        { provide: MenuItemService, useValue: items },
        { provide: LookupService, useValue: lookups },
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
    expect(Array.from(groups[0].querySelectorAll('li > span')).map(text)).toEqual([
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

    it('edits the group as it is now, not as the tree last showed it', async () => {
      service.get.and.returnValue(of({ ...course, labelZh: '課務' }));
      await render();
      await click('編輯 課程管理 Course');

      expect(field('labelZh').value).toBe('課務');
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
      expect(disabled.filter((name) => !name!.includes('項目'))).toEqual([
        '上移 系統管理 Admin',
        '下移 <b>空的</b> Empty',
      ]);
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

  describe('items', () => {
    const select = (id: string) => document.querySelector<HTMLElement>(`#${id}`)!;
    const shown = (id: string) => text(select(id).closest('p-select')!);
    const options = () => Array.from(document.querySelectorAll<HTMLElement>('[role=option]'));
    const open = async (id: string) => {
      select(id).click();
      await settle();
    };
    const search = async (name: string) => {
      const filter = document.querySelector<HTMLInputElement>('.p-select-filter')!;
      filter.value = name;
      filter.dispatchEvent(new Event('input'));
      await settle();
    };
    const choose = async (id: string, name: string) => {
      if (!options().length) await open(id);
      options()
        .find((o) => text(o) === name)!
        .click();
      await settle();
    };
    const errors = () => Array.from(dialog()!.querySelectorAll('.error')).map(text);

    it('adds an item to the group it was opened from, with trimmed labels', async () => {
      await render();
      await click('新增項目 課程管理 Course');
      expect(text(dialog()!)).toContain('新增選單項目');
      expect(dialog()!.querySelector('app-row-audit-badge')).toBeNull();
      expect(shown('menuGroupPkid')).toBe('課程管理 Course');

      type('labelZh', ' 合作廠商 ');
      type('labelEn', ' Partner ');
      await choose('route', '/partners');
      await open('icon');
      await search('pi-building');
      await choose('icon', 'pi-building');
      await click('儲存');

      expect(items.create).toHaveBeenCalledOnceWith({
        menuGroupPkid: 2,
        labelZh: '合作廠商',
        labelEn: 'Partner',
        route: '/partners',
        icon: 'pi-building',
      });
      expect(dialog()).toBeNull();
      expect(service.getAll).toHaveBeenCalledTimes(2);
      expect(menu.load).toHaveBeenCalledTimes(1);
    });

    it('edits an item, with its history in the dialog, and can give it another group', async () => {
      await render();
      await click('編輯項目 課程 Course');
      expect(text(dialog()!)).toContain('編輯選單項目');
      expect(text(dialog()!.querySelector('app-row-audit-badge')!)).toContain('Update by alice');
      const badge = fixture.debugElement.query(By.directive(RowAuditBadge))
        .componentInstance as RowAuditBadge;
      expect([badge.tableName(), badge.pkid()]).toEqual(['MenuItem', 3]);
      expect([field('labelZh').value, field('labelEn').value]).toEqual(['課程', 'Course']);
      expect([shown('menuGroupPkid'), shown('route'), shown('icon')]).toEqual([
        '課程管理 Course',
        '/courses',
        'pi-book',
      ]);

      await choose('menuGroupPkid', '<b>空的</b> Empty');
      await click('儲存');

      expect(items.update).toHaveBeenCalledOnceWith({
        pkid: 3,
        menuGroupPkid: 3,
        labelZh: '課程',
        labelEn: 'Course',
        route: '/courses',
        icon: 'pi-book',
      });
      expect(service.update).not.toHaveBeenCalled();
      expect(menu.load).toHaveBeenCalledTimes(1);
    });

    it('edits the item as it is now, not as the tree last showed it', async () => {
      const now = { ...course.items[0], labelZh: '課', icon: 'pi-tag', menuGroupPkid: 1 };
      const answer = new Subject<typeof now>();
      items.get.and.returnValue(answer);
      await render();
      await click('編輯項目 課程 Course');
      expect(items.get).toHaveBeenCalledOnceWith(3);
      expect(dialog()).toBeNull();

      answer.next(now);
      await settle();
      expect(field('labelZh').value).toBe('課');
      expect([shown('menuGroupPkid'), shown('icon')]).toEqual(['系統管理 Admin', 'pi-tag']);
    });

    it('says when the item to edit is gone, and refreshes the tree', async () => {
      items.get.and.returnValue(refuse(404, '找不到選單項目「3」'));
      await render();
      await click('編輯項目 課程 Course');

      expect(dialog()).toBeNull();
      expect(messages.add).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({ summary: '載入失敗', detail: '找不到選單項目「3」' }),
      );
      expect(service.getAll).toHaveBeenCalledTimes(2);
    });

    it('offers the pages of the API, but not those of other items', async () => {
      await render();
      await click('編輯項目 課程 Course');
      await open('route');

      expect(options().map((o) => [text(o), o.classList.contains('p-disabled')])).toEqual([
        ['/app-roles（僅限 Admin）（已在選單中）', true],
        ['/app-users（僅限 Admin）', false],
        ['/menus（僅限 Admin）（已在選單中）', true],
        ['/partners', false],
        ['/courses', false],
      ]);
    });

    it('finds icons by name and previews them', async () => {
      await render();
      await click('新增項目 課程管理 Course');
      await open('icon');
      await search('calendar');

      const names = options().map(text);
      expect(names).toContain('pi-calendar-plus');
      expect(names.every((name) => name.includes('calendar'))).toBeTrue();
      expect(options()[0].querySelector('i.pi')!.classList).toContain(names[0]);
    });

    it('keeps an icon that PrimeNG does not list', async () => {
      items.get.and.returnValue(of({ ...course.items[0], icon: 'pi-signature', menuGroupPkid: 2 }));
      await render();
      await click('編輯項目 課程 Course');

      expect(shown('icon')).toBe('pi-signature');
    });

    it('shows the errors of an empty form and does not save', async () => {
      await render();
      await click('新增項目 課程管理 Course');
      type('labelZh', 'x'.repeat(101));
      await click('儲存');

      expect(items.create).not.toHaveBeenCalled();
      expect(errors()).toEqual(['必填，最多 100 字', '必填，最多 100 字', '必填', '必填']);
    });

    it('keeps the dialog and its input when saving fails', async () => {
      items.update.and.returnValue(refuse(409, '此項目已指派給角色，不可改為僅限 Admin 的頁面'));
      await render();
      await click('編輯項目 課程 Course');
      await choose('route', '/app-users（僅限 Admin）');
      await click('儲存');

      expect(messages.add).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({
          severity: 'error',
          summary: '儲存失敗',
          detail: '此項目已指派給角色，不可改為僅限 Admin 的頁面',
        }),
      );
      expect(shown('route')).toBe('/app-users（僅限 Admin）');
      expect(menu.load).not.toHaveBeenCalled();
    });

    it('says when the page list cannot be loaded', async () => {
      lookups.getMenuPages.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
      await render();
      await click('新增項目 課程管理 Course');

      expect(messages.add).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({ severity: 'error', summary: '頁面清單載入失敗' }),
      );
    });

    it('moves an item within its group and keeps the keyboard focus on it', async () => {
      await render();
      expect(button('上移項目 角色 AppRole')!.disabled).toBeTrue();
      expect(button('下移項目 選單維護 Menu')!.disabled).toBeTrue();
      expect(button('上移項目 課程 Course')!.disabled).toBeTrue();
      expect(button('下移項目 課程 Course')!.disabled).toBeTrue();

      button('上移項目 選單維護 Menu')!.focus();
      service.getAll.and.returnValue(
        of([{ ...admin, items: [admin.items[1], admin.items[0]] }, course, empty]),
      );
      await click('上移項目 選單維護 Menu');

      expect(items.move).toHaveBeenCalledOnceWith(2, 'up');
      expect(service.move).not.toHaveBeenCalled();
      expect(menu.load).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(button('下移項目 選單維護 Menu')!);
    });

    it('deletes after a confirmation that says the role assignments go too', async () => {
      await render();
      await click('刪除項目 課程 Course');
      const confirmation = text(document.querySelector('.p-confirmdialog')!);
      expect(confirmation).toContain('確定要刪除選單項目「課程 Course」？');
      expect(confirmation).toContain('各角色對此項目的權限也會一併移除。');
      expect(items.delete).not.toHaveBeenCalled();

      await click('刪除');

      expect(items.delete).toHaveBeenCalledOnceWith(3);
      expect(service.delete).not.toHaveBeenCalled();
      expect(menu.load).toHaveBeenCalledTimes(1);
    });
  });
});
