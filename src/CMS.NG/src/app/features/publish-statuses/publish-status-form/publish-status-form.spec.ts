import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';

import { RowAuditBadge } from '../../../core/components/row-audit-badge/row-audit-badge';
import { PublishStatus } from '../../../core/models/publish-status';
import { PublishStatusService } from '../../../core/services/publish-status.service';
import { provideRowAuditStub } from '../../../core/testing/row-audit-stub';
import { PublishStatusForm } from './publish-status-form';

describe('PublishStatusForm', () => {
  const draft: PublishStatus = {
    pkid: 1,
    description: '草稿',
    isDraft: true,
    isPublished: false,
    isDiscontinued: false,
  };
  let service: jasmine.SpyObj<PublishStatusService>;
  let messages: jasmine.SpyObj<MessageService>;
  let navigate: jasmine.Spy;
  let fixture: ComponentFixture<PublishStatusForm>;
  let element: HTMLElement;

  beforeEach(() => {
    service = jasmine.createSpyObj<PublishStatusService>('PublishStatusService', [
      'get',
      'create',
      'update',
    ]);
    service.get.and.returnValue(of(draft));
    service.create.and.returnValue(of(draft));
    service.update.and.returnValue(of(undefined));
    messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    TestBed.configureTestingModule({
      imports: [PublishStatusForm],
      providers: [
        provideRowAuditStub(),
        provideRouter([]),
        provideNoopAnimations(),
        { provide: PublishStatusService, useValue: service },
        { provide: MessageService, useValue: messages },
      ],
    });
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
  });

  const render = async (id?: string) => {
    fixture = TestBed.createComponent(PublishStatusForm);
    if (id !== undefined) fixture.componentRef.setInput('id', id);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    element = fixture.nativeElement;
  };
  const field = (id: string) => element.querySelector<HTMLInputElement>(`#${id}`)!;
  const type = (id: string, value: string) => {
    field(id).value = value;
    field(id).dispatchEvent(new Event('input'));
    field(id).dispatchEvent(new Event('blur')); // p-inputNumber reads its value on blur
  };
  const submit = () => {
    element.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    fixture.detectChanges();
  };

  it('adds a status with the entered key, trimmed text and the chosen flags', async () => {
    await render();
    expect(element.querySelector('h1')!.textContent).toBe('新增發布狀態');
    expect(service.get).not.toHaveBeenCalled();

    type('pkid', '4');
    type('description', ' 審核中 ');
    field('isPublished').click();
    submit();

    expect(service.create).toHaveBeenCalledOnceWith({
      pkid: 4,
      description: '審核中',
      isDraft: false,
      isPublished: true,
      isDiscontinued: false,
    });
    expect(navigate).toHaveBeenCalledOnceWith(['/publish-statuses', 4]);
  });

  it('accepts 0 as the key', async () => {
    await render();
    type('pkid', '0');
    type('description', 'x');
    submit();
    expect(service.create.calls.mostRecent().args[0].pkid).toBe(0);
  });

  it('does not submit an empty form and shows the errors', async () => {
    await render();
    submit();
    expect(service.create).not.toHaveBeenCalled();
    expect(element.querySelectorAll('.error').length).toBe(2); // pkid, description
  });

  for (const description of ['   ', 'x'.repeat(51)]) {
    it(`rejects the description "${description.slice(0, 5)}"`, async () => {
      await render();
      type('pkid', '4');
      type('description', description);
      submit();
      expect(service.create).not.toHaveBeenCalled();
      expect(element.querySelectorAll('.error').length).toBe(1);
    });
  }

  it('edits an existing status with the key locked', async () => {
    await render('1');
    expect(element.querySelector('h1')!.textContent).toBe('編輯發布狀態');
    expect(service.get).toHaveBeenCalledOnceWith('1');
    expect(field('pkid').value).toBe('1');
    expect(field('pkid').disabled).toBeTrue();
    expect(field('isDraft').checked).toBeTrue();

    type('description', '編輯中');
    field('isDraft').click();
    submit();

    expect(service.update).toHaveBeenCalledOnceWith({
      pkid: 1,
      description: '編輯中',
      isDraft: false,
      isPublished: false,
      isDiscontinued: false,
    });
    expect(navigate).toHaveBeenCalledOnceWith(['/publish-statuses', 1]);
  });

  it('stays on the form with the message when saving fails', async () => {
    service.create.and.returnValue(
      throwError(
        () => new HttpErrorResponse({ status: 409, error: { detail: '主代碼「1」已存在' } }),
      ),
    );
    await render();
    type('pkid', '1');
    type('description', 'x');
    submit();
    expect(messages.add).toHaveBeenCalledWith(
      jasmine.objectContaining({ severity: 'error', detail: '主代碼「1」已存在' }),
    );
    expect(navigate).not.toHaveBeenCalled();
    expect(element.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBeFalse();
  });

  it('cannot be saved when the status failed to load', async () => {
    service.get.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 404, error: { detail: '找不到發布狀態' } })),
    );
    await render('99');
    expect(element.textContent).toContain('找不到發布狀態');
    expect(element.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBeTrue();
  });

  it('shows the history badge of the status being edited, but not when adding', async () => {
    await render('1');
    const badge = fixture.debugElement.query(By.directive(RowAuditBadge));
    expect(badge.componentInstance.tableName()).toBe('PublishStatus');
    expect(badge.componentInstance.pkid()).toBe(1);
    expect(element.querySelector('.page-header app-row-audit-badge')).not.toBeNull();

    await render();
    expect(element.querySelector('app-row-audit-badge')).toBeNull();
  });
});
