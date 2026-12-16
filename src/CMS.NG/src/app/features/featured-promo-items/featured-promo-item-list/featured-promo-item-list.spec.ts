import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';

import { FeaturedPromoItem } from '../../../core/models/featured-promo-item';
import { FeaturedPromoItemService } from '../../../core/services/featured-promo-item.service';
import { LookupService } from '../../../core/services/lookup.service';
import { provideRowAuditStub } from '../../../core/testing/row-audit-stub';
import { FeaturedPromoItemList } from './featured-promo-item-list';

const item = (
  pkid: number,
  scheduleOn: string,
  slot: number,
  promoCode: string,
): FeaturedPromoItem => ({
  pkid,
  scheduleOn,
  trainingCenterPkid: 1,
  slot,
  promotionPkid: pkid * 10,
  promoCode,
  topic: `${promoCode} 主題`,
  description: `${promoCode} 說明`,
});

describe('FeaturedPromoItemList', () => {
  const FILTERS_KEY = 'featured-promo-item-list-filters';
  let service: jasmine.SpyObj<FeaturedPromoItemService>;
  let lookups: jasmine.SpyObj<LookupService>;
  let messages: jasmine.SpyObj<MessageService>;
  let fixture: ComponentFixture<FeaturedPromoItemList>;
  let element: HTMLElement;

  beforeEach(() => {
    sessionStorage.clear();
    sessionStorage.setItem(FILTERS_KEY, '{"trainingCenterPkid":1,"weekOf":"2026-03-18"}');
    service = jasmine.createSpyObj<FeaturedPromoItemService>('FeaturedPromoItemService', [
      'query',
      'create',
      'update',
      'move',
      'delete',
    ]);
    service.query.and.returnValue(
      of([
        item(1, '2026-03-16', 1, 'AI'),
        item(2, '2026-03-16', 2, 'n8n'),
        item(3, '2026-03-22', 3, 'SUN'),
      ]),
    );
    service.create.and.returnValue(of({} as FeaturedPromoItem));
    service.move.and.returnValue(of(undefined));
    service.delete.and.returnValue(of(undefined));
    lookups = jasmine.createSpyObj<LookupService>('LookupService', [
      'getTrainingCenters',
      'getPromotions',
    ]);
    lookups.getTrainingCenters.and.returnValue(
      of([
        { pkid: 1, name: '台北' },
        { pkid: 5, name: '高雄' },
      ]),
    );
    messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    TestBed.configureTestingModule({
      imports: [FeaturedPromoItemList],
      providers: [
        provideRowAuditStub(),
        provideNoopAnimations(),
        { provide: FeaturedPromoItemService, useValue: service },
        { provide: LookupService, useValue: lookups },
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
    fixture = TestBed.createComponent(FeaturedPromoItemList);
    element = fixture.nativeElement;
    await settle();
  };
  // The dialog is attached outside the component's own element.
  const button = (name: string) =>
    Array.from(document.querySelectorAll('button')).find(
      (b) => (b.ariaLabel || b.textContent!.trim()) === name,
    );
  const click = async (name: string) => {
    button(name)!.click();
    await settle();
  };
  const tab = (name: string) =>
    Array.from(element.querySelectorAll<HTMLElement>('[role=tab]')).find(
      (t) => t.textContent!.trim() === name,
    )!;
  const texts = (selector: string) =>
    Array.from(element.querySelectorAll(selector)).map((e) => e.textContent!.trim());
  const lastQuery = () => service.query.calls.mostRecent().args[0];
  const field = (id: string) => element.querySelector<HTMLInputElement>(`#${id}`)!;

  it('shows a tab per center and the week from Monday to Sunday, with three slots a day', async () => {
    await render();
    expect(texts('[role=tab]')).toEqual(['台北', '高雄']);
    expect(service.query).toHaveBeenCalledOnceWith({ trainingCenterPkid: 1, weekOf: '2026-03-16' });
    expect(texts('.week span')).toContain('3/16 – 3/22');
    expect(texts('.day')).toEqual([
      '3/16 (一)',
      '3/17 (二)',
      '3/18 (三)',
      '3/19 (四)',
      '3/20 (五)',
      '3/21 (六)',
      '3/22 (日)',
    ]);
    expect(texts('td.slot').length).toBe(21);
    expect(texts('td.slot').slice(0, 4)).toEqual(['1', '2', '3', '1']);
    const codes = texts('td.code');
    expect(codes.slice(0, 3)).toEqual(['AI', 'n8n', '']);
    expect(codes[20]).toBe('SUN');
    expect(texts('td.topic')[0]).toBe('AI 主題');
    expect(texts('.slot-row')[0]).toContain('AI 說明');
  });

  it('starts with the first center and the current week when nothing is remembered', async () => {
    sessionStorage.clear();
    jasmine.clock().withMock(() => {
      jasmine.clock().mockDate(new Date(2026, 2, 22, 23, 30)); // Sunday
      fixture = TestBed.createComponent(FeaturedPromoItemList);
      fixture.detectChanges();
    });
    expect(lastQuery()).toEqual({ trainingCenterPkid: 1, weekOf: '2026-03-16' });
  });

  it('filters by the clicked center, keeping the week, and remembers it', async () => {
    await render();
    tab('高雄').click();
    await settle();
    expect(service.query).toHaveBeenCalledTimes(2);
    expect(lastQuery()).toEqual({ trainingCenterPkid: 5, weekOf: '2026-03-16' });
    expect(JSON.parse(sessionStorage.getItem(FILTERS_KEY)!)).toEqual(lastQuery());
  });

  it('moves a week back and forward', async () => {
    await render();
    await click('上一週');
    expect(lastQuery()).toEqual({ trainingCenterPkid: 1, weekOf: '2026-03-09' });
    await click('下一週');
    await click('下一週');
    expect(lastQuery()).toEqual({ trainingCenterPkid: 1, weekOf: '2026-03-23' });
    expect(texts('.week span')).toContain('3/23 – 3/29');
  });

  it('moves an item down with + and up with −, then reloads', async () => {
    await render();
    await click('3/16 版位 1 下移');
    expect(service.move).toHaveBeenCalledOnceWith(1, 2);
    await click('3/16 版位 2 上移');
    expect(service.move.calls.mostRecent().args).toEqual([2, 1]);
    expect(service.query).toHaveBeenCalledTimes(3);
  });

  it('cannot move past the first or last slot, or move an empty slot', async () => {
    await render();
    for (const name of [
      '3/16 版位 1 上移',
      '3/22 版位 3 下移',
      '3/17 版位 2 上移',
      '3/17 版位 2 下移',
    ]) {
      expect(button(name)!.disabled).withContext(name).toBeTrue();
    }
  });

  it('edits in place with the existing values, locking the rest until cancelled', async () => {
    await render();
    await click('3/16 版位 2 編輯');
    expect(['promoCode', 'topic', 'description'].map((id) => field(id).value)).toEqual([
      'n8n',
      'n8n 主題',
      'n8n 說明',
    ]);
    expect(button('3/16 版位 1 刪除')!.disabled).toBeTrue();
    expect(button('下一週')!.disabled).toBeTrue();
    tab('高雄').click();
    await settle();
    expect(service.query).toHaveBeenCalledTimes(1);

    await click('取消');
    expect(element.querySelector('app-featured-promo-item-form')).toBeNull();
    expect(button('下一週')!.disabled).toBeFalse();
  });

  it('opens an empty form on an empty slot', async () => {
    await render();
    await click('3/17 版位 1 編輯');
    expect(['promoCode', 'topic', 'description'].map((id) => field(id).value)).toEqual([
      '',
      '',
      '',
    ]);
  });

  it('pastes a copied item into an empty slot of another center, and reloads once saved', async () => {
    await render();
    expect(button('3/17 版位 3 貼上')!.disabled).toBeTrue(); // nothing copied yet
    expect(button('3/16 版位 1 貼上')).toBeUndefined(); // only empty slots take a paste

    await click('3/16 版位 1 複製');
    tab('高雄').click();
    await settle();
    await click('3/17 版位 3 貼上');
    expect(field('promoCode').value).toBe('AI');
    await click('儲存');

    expect(service.create).toHaveBeenCalledOnceWith({
      scheduleOn: '2026-03-17',
      trainingCenterPkid: 5,
      slot: 3,
      promotionPkid: 10,
      topic: 'AI 主題',
      description: 'AI 說明',
    });
    expect(service.query).toHaveBeenCalledTimes(3);
    expect(element.querySelector('app-featured-promo-item-form')).toBeNull();
  });

  describe('when saving is refused because someone else filled the slot', () => {
    const conflict = () =>
      throwError(
        () =>
          new HttpErrorResponse({ status: 409, error: { detail: '2026/03/17 的版位 3 已有資料' } }),
      );
    const withTheOtherItem = [
      item(1, '2026-03-16', 1, 'AI'),
      item(2, '2026-03-16', 2, 'n8n'),
      item(4, '2026-03-17', 3, 'RACE'),
    ];
    const pasteIntoEmptySlot = async () => {
      await render();
      await click('3/16 版位 1 複製');
      await click('3/17 版位 3 貼上');
      service.create.and.callFake(conflict);
    };

    it('reloads the week behind the open form, which keeps its input', async () => {
      await pasteIntoEmptySlot();
      service.query.and.returnValue(of(withTheOtherItem));

      await click('儲存');

      expect(messages.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ summary: '儲存失敗', detail: '2026/03/17 的版位 3 已有資料' }),
      );
      expect(service.query).toHaveBeenCalledTimes(2);
      expect(element.querySelector('app-featured-promo-item-form')).not.toBeNull();
      expect(['promoCode', 'topic', 'description'].map((id) => field(id).value)).toEqual([
        'AI',
        'AI 主題',
        'AI 說明',
      ]);

      await click('取消');
      expect(element.textContent).toContain('RACE'); // the slot shows what is really there
      expect(button('3/17 版位 3 編輯')).toBeDefined();
      expect(button('3/17 版位 3 貼上')).toBeUndefined();
    });

    it('keeps the form and the list when the reload fails as well', async () => {
      await pasteIntoEmptySlot();
      service.query.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 })));

      await click('儲存');

      expect(service.query).toHaveBeenCalledTimes(2);
      expect(element.querySelector('app-featured-promo-item-form')).not.toBeNull();
      expect(field('topic').value).toBe('AI 主題');
      expect(element.querySelector('table')).not.toBeNull(); // not replaced by the load error
      expect(button('儲存')!.disabled).toBeFalse();
    });
  });

  it('deletes only after confirmation, then reloads', async () => {
    await render();
    await click('3/16 版位 2 刪除');
    expect(document.querySelector('.p-confirmdialog')!.textContent).toContain(
      '確定要刪除 2026-03-16 版位 2 的 n8n n8n 主題？',
    );
    expect(service.delete).not.toHaveBeenCalled();

    await click('刪除');
    expect(service.delete).toHaveBeenCalledOnceWith(2);
    expect(service.query).toHaveBeenCalledTimes(2);
  });

  it('shows why a move or delete failed, and reloads', async () => {
    service.move.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 404, error: { detail: '找不到' } })),
    );
    await render();
    await click('3/16 版位 1 下移');
    expect(messages.add).toHaveBeenCalledWith(
      jasmine.objectContaining({ severity: 'error', summary: '移動失敗', detail: '找不到' }),
    );
    expect(service.query).toHaveBeenCalledTimes(2);
    expect(button('3/16 版位 1 下移')!.disabled).toBeFalse();
  });

  it('shows the error instead of empty slots when the week cannot be loaded', async () => {
    service.query.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    await render();
    expect(element.querySelector('[role=alert]')!.textContent).toContain('無法連線到伺服器');
    expect(element.querySelector('table')).toBeNull();
    expect(button('下一週')!.disabled).toBeFalse(); // still possible to go elsewhere
  });

  it('shows the error when the centers cannot be loaded', async () => {
    lookups.getTrainingCenters.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 0 })),
    );
    await render();
    expect(element.querySelector('[role=alert]')).not.toBeNull();
    expect(service.query).not.toHaveBeenCalled();
  });
});
