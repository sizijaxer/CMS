import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';

import { Partner } from '../../../core/models/partner';
import { PartnerService } from '../../../core/services/partner.service';
import { provideRowAuditStub } from '../../../core/testing/row-audit-stub';
import { PartnerForm } from './partner-form';

describe('PartnerForm', () => {
  const office: Partner = {
    pkid: 61,
    name: '恆逸Office商業應用',
    appKey: 'Office',
    nameOnPartnerMenu: '恆逸Office商業應用',
    nameOnCourseDetailPage: 'Office商業應用',
    displayOrder: 501,
    imageFilename: 'Office.svg',
  };
  let service: jasmine.SpyObj<PartnerService>;
  let messages: jasmine.SpyObj<MessageService>;
  let navigate: jasmine.Spy;
  let fixture: ComponentFixture<PartnerForm>;
  let element: HTMLElement;

  beforeEach(() => {
    service = jasmine.createSpyObj<PartnerService>('PartnerService', ['get', 'create', 'update']);
    service.get.and.returnValue(of(office));
    service.create.and.returnValue(of({ ...office, pkid: 135 }));
    service.update.and.returnValue(of(undefined));
    messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    TestBed.configureTestingModule({
      imports: [PartnerForm],
      providers: [
        provideRowAuditStub(),
        provideRouter([]),
        provideNoopAnimations(),
        { provide: PartnerService, useValue: service },
        { provide: MessageService, useValue: messages },
      ],
    });
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
  });

  const render = async (id?: string) => {
    fixture = TestBed.createComponent(PartnerForm);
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
  const fillRequired = () => {
    type('name', ' Fortinet資安 ');
    type('appKey', ' 資安專家課 '); // 10 bytes once trimmed
    type('nameOnPartnerMenu', 'Fortinet資安專家認證課程');
    type('nameOnCourseDetailPage', 'Fortinet');
  };
  const submit = () => {
    element.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    fixture.detectChanges();
  };
  const errors = () =>
    Array.from(element.querySelectorAll('.error')).map((error) =>
      error.closest('.field')!.querySelector('label')!.getAttribute('for'),
    );

  it('adds a partner with trimmed text and goes to the pkid the API assigned', async () => {
    await render();
    expect(element.querySelector('h1')!.textContent).toBe('新增合作廠商');
    expect(field('pkid')).toBeNull();
    expect(service.get).not.toHaveBeenCalled();

    fillRequired();
    type('imageFilename', '   ');
    submit();

    expect(service.create).toHaveBeenCalledOnceWith({
      pkid: 0,
      name: 'Fortinet資安',
      appKey: '資安專家課',
      nameOnPartnerMenu: 'Fortinet資安專家認證課程',
      nameOnCourseDetailPage: 'Fortinet',
      displayOrder: 0,
      imageFilename: null,
    });
    expect(navigate).toHaveBeenCalledOnceWith(['/partners', 135]);
  });

  it('does not submit an empty form and shows the errors', async () => {
    await render();
    type('displayOrder', '');
    submit();
    expect(service.create).not.toHaveBeenCalled();
    expect(errors()).toEqual([
      'name',
      'appKey',
      'nameOnPartnerMenu',
      'nameOnCourseDetailPage',
      'displayOrder',
    ]);
  });

  it('counts bytes for the key and the image file name', async () => {
    await render();
    fillRequired();
    type('appKey', '資安專家課程'); // 12 bytes
    type('imageFilename', `${'圖'.repeat(23)}.png`); // 50 bytes
    submit();
    expect(errors()).toEqual(['appKey']);

    type('imageFilename', `${'圖'.repeat(24)}.png`); // 52 bytes
    type('appKey', 'ABCDEFGHIJ');
    submit();
    expect(errors()).toEqual(['imageFilename']);
    expect(service.create).not.toHaveBeenCalled();
  });

  it('rejects text over the character limits', async () => {
    await render();
    fillRequired();
    type('name', 'x'.repeat(51));
    type('nameOnPartnerMenu', 'x'.repeat(201));
    type('nameOnCourseDetailPage', 'x'.repeat(51));
    submit();
    expect(errors()).toEqual(['name', 'nameOnPartnerMenu', 'nameOnCourseDetailPage']);
  });

  it('edits an existing partner, showing its key read-only', async () => {
    await render('61');
    expect(element.querySelector('h1')!.textContent).toBe('編輯合作廠商');
    expect(service.get).toHaveBeenCalledOnceWith('61');
    expect(field('pkid').value).toBe('61');
    expect(field('pkid').disabled).toBeTrue();
    expect(field('appKey').value).toBe('Office');
    expect(field('displayOrder').value).toBe('501');

    type('name', '恆逸Office');
    type('displayOrder', '7');
    submit();

    expect(service.update).toHaveBeenCalledOnceWith({
      ...office,
      name: '恆逸Office',
      displayOrder: 7,
    });
    expect(navigate).toHaveBeenCalledOnceWith(['/partners', 61]);
  });

  it('stays on the form with the message when saving fails', async () => {
    service.update.and.returnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: { errors: { AppKey: ['關鍵字不可超過 10 位元組'] } },
          }),
      ),
    );
    await render('61');
    submit();
    expect(messages.add).toHaveBeenCalledWith(
      jasmine.objectContaining({ severity: 'error', detail: '關鍵字不可超過 10 位元組' }),
    );
    expect(navigate).not.toHaveBeenCalled();
    expect(element.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBeFalse();
  });

  it('cannot be saved when the partner failed to load', async () => {
    service.get.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 404, error: { detail: '找不到合作廠商' } })),
    );
    await render('99');
    expect(element.textContent).toContain('找不到合作廠商');
    expect(element.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBeTrue();
  });
});
