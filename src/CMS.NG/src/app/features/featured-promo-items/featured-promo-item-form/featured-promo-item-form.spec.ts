import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MessageService } from 'primeng/api';
import { Subject, of, throwError } from 'rxjs';

import {
  FeaturedPromoItem,
  FeaturedPromoItemContent,
} from '../../../core/models/featured-promo-item';
import { FeaturedPromoItemService } from '../../../core/services/featured-promo-item.service';
import { LookupService } from '../../../core/services/lookup.service';
import { provideRowAuditStub } from '../../../core/testing/row-audit-stub';
import { FeaturedPromoItemForm } from './featured-promo-item-form';

describe('FeaturedPromoItemForm', () => {
  const place = { scheduleOn: '2026-03-26', trainingCenterPkid: 5, slot: 1 };
  const content: FeaturedPromoItemContent = {
    promotionPkid: 3,
    promoCode: '20251215_n8n',
    topic: 'n8n自動化三部曲',
    description: '學習路徑',
  };
  const google = { pkid: 7, promoCode: '251211_GoogleAI', topic: 'Google AI工具' };
  let service: jasmine.SpyObj<FeaturedPromoItemService>;
  let lookups: jasmine.SpyObj<LookupService>;
  let messages: jasmine.SpyObj<MessageService>;
  let fixture: ComponentFixture<FeaturedPromoItemForm>;
  let element: HTMLElement;
  let saved: jasmine.Spy;
  let cancelled: jasmine.Spy;
  let failed: jasmine.Spy;

  beforeEach(() => {
    service = jasmine.createSpyObj<FeaturedPromoItemService>('FeaturedPromoItemService', [
      'create',
      'update',
    ]);
    service.create.and.returnValue(of({} as FeaturedPromoItem));
    service.update.and.returnValue(of(undefined));
    lookups = jasmine.createSpyObj<LookupService>('LookupService', ['getPromotions']);
    lookups.getPromotions.and.returnValue(of([google]));
    messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    TestBed.configureTestingModule({
      imports: [FeaturedPromoItemForm],
      providers: [
        provideRowAuditStub(),
        provideNoopAnimations(),
        { provide: FeaturedPromoItemService, useValue: service },
        { provide: LookupService, useValue: lookups },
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
  const render = async (pkid: number | null, initial: FeaturedPromoItemContent | null) => {
    fixture = TestBed.createComponent(FeaturedPromoItemForm);
    fixture.componentRef.setInput('place', place);
    fixture.componentRef.setInput('pkid', pkid);
    fixture.componentRef.setInput('initial', initial);
    saved = jasmine.createSpy('saved');
    cancelled = jasmine.createSpy('cancelled');
    failed = jasmine.createSpy('failed');
    fixture.componentInstance.saved.subscribe(saved);
    fixture.componentInstance.cancelled.subscribe(cancelled);
    fixture.componentInstance.failed.subscribe(failed);
    element = fixture.nativeElement;
    await settle();
  };
  const field = (id: string) => element.querySelector<HTMLInputElement>(`#${id}`)!;
  const type = async (id: string, value: string) => {
    field(id).value = value;
    field(id).dispatchEvent(new Event('input'));
    await settle();
  };
  const submit = async () => {
    element.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    await settle();
  };
  const errors = () =>
    Array.from(element.querySelectorAll('.error')).map((e) => e.textContent!.trim());

  it('New: starts empty and requires every field', async () => {
    await render(null, null);
    expect(['promoCode', 'topic', 'description'].map((id) => field(id).value)).toEqual([
      '',
      '',
      '',
    ]);

    await submit();
    expect(errors()).toEqual(['必填', '必填，最多 100 字', '必填，最多 300 字']);
    expect(service.create).not.toHaveBeenCalled();
    expect(saved).not.toHaveBeenCalled();
  });

  it('New: looks the PromoCode up, and saves the pkid of the picked promotion', async () => {
    await render(null, null);
    await type('promoCode', 'google');
    await new Promise((resolve) => setTimeout(resolve, 350)); // the box waits for a pause in typing
    await settle();
    expect(lookups.getPromotions).toHaveBeenCalledOnceWith('google');
    // The options are attached outside the component's own element.
    const option = document.querySelector<HTMLElement>('[role=option]')!;
    expect(option.textContent).toContain('251211_GoogleAI');
    option.click();
    await settle();
    expect(field('promoCode').value).toBe('251211_GoogleAI');

    await type('topic', ' 主題 ');
    await type('description', ' 說明 ');
    await submit();
    expect(service.create).toHaveBeenCalledOnceWith({
      ...place,
      promotionPkid: 7,
      topic: '主題',
      description: '說明',
    });
    expect(saved).toHaveBeenCalledTimes(1);
  });

  it('accepts a PromoCode typed in full without picking it', async () => {
    await render(null, content);
    await type('promoCode', ' 251211_googleai ');
    await submit();
    expect(service.create.calls.mostRecent().args[0].promotionPkid).toBe(7);
    expect(saved).toHaveBeenCalledTimes(1);
  });

  it('refuses a PromoCode that does not exist, until it is corrected', async () => {
    await render(9, content);
    await type('promoCode', 'google');
    await submit();
    expect(errors()).toEqual(['找不到此 PromoCode']);
    expect(service.update).not.toHaveBeenCalled();

    await type('promoCode', '251211_GoogleAI');
    expect(errors()).toEqual([]);
    await submit();
    expect(service.update.calls.mostRecent().args[0].promotionPkid).toBe(7);
  });

  it('Paste: shows the copied values and adds a new item', async () => {
    await render(null, content);
    expect(field('promoCode').value).toBe('20251215_n8n');
    await submit();
    expect(service.create).toHaveBeenCalledOnceWith({
      ...place,
      promotionPkid: 3,
      topic: 'n8n自動化三部曲',
      description: '學習路徑',
    });
    expect(lookups.getPromotions).not.toHaveBeenCalled();
  });

  it('Edit: shows the existing values and updates the item', async () => {
    await render(9, content);
    expect(['promoCode', 'topic', 'description'].map((id) => field(id).value)).toEqual([
      '20251215_n8n',
      'n8n自動化三部曲',
      '學習路徑',
    ]);
    await type('topic', '新主題');
    await submit();
    expect(service.update).toHaveBeenCalledOnceWith({
      pkid: 9,
      promotionPkid: 3,
      topic: '新主題',
      description: '學習路徑',
    });
    expect(service.create).not.toHaveBeenCalled();
    expect(saved).toHaveBeenCalledTimes(1);
  });

  it('rejects blank and over-long text', async () => {
    await render(9, content);
    await type('topic', 'x'.repeat(101));
    await type('description', '   ');
    await submit();
    expect(errors()).toEqual(['必填，最多 100 字', '必填，最多 300 字']);
    expect(service.update).not.toHaveBeenCalled();
  });

  it('keeps the input and shows why when saving fails', async () => {
    service.create.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 409, error: { detail: '已有資料' } })),
    );
    await render(null, content);
    await submit();
    expect(messages.add).toHaveBeenCalledWith(
      jasmine.objectContaining({ severity: 'error', detail: '已有資料' }),
    );
    expect(saved).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledTimes(1); // the list may be out of date
    expect(field('topic').value).toBe('n8n自動化三部曲');
  });

  it('does not report a failure when saving works or the input is invalid', async () => {
    await render(null, content);
    await submit();
    expect(saved).toHaveBeenCalledTimes(1);

    await render(null, null);
    await submit(); // required fields empty
    expect(failed).not.toHaveBeenCalled();
  });

  it('does not save twice while a save is running', async () => {
    const response = new Subject<void>();
    service.update.and.returnValue(response);
    await render(9, content);
    const form = element.querySelector('form')!;
    form.dispatchEvent(new Event('submit'));
    form.dispatchEvent(new Event('submit'));
    expect(service.update).toHaveBeenCalledTimes(1);
    response.next();
    expect(saved).toHaveBeenCalledTimes(1);
  });

  it('cancels without saving', async () => {
    await render(9, content);
    Array.from(element.querySelectorAll('button'))
      .find((b) => b.textContent!.trim() === '取消')!
      .click();
    expect(cancelled).toHaveBeenCalledTimes(1);
    expect(service.update).not.toHaveBeenCalled();
  });
});
