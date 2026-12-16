import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';

import { CourseGroup } from '../../../core/models/course-group';
import { CourseGroupService } from '../../../core/services/course-group.service';
import { provideRowAuditStub } from '../../../core/testing/row-audit-stub';
import { CourseGroupForm } from './course-group-form';

describe('CourseGroupForm', () => {
  const career: CourseGroup = {
    pkid: 29,
    description: '轉職培訓',
    courseCount: 13,
    partnerCourseGroupCount: 1,
  };
  let service: jasmine.SpyObj<CourseGroupService>;
  let messages: jasmine.SpyObj<MessageService>;
  let navigate: jasmine.Spy;
  let fixture: ComponentFixture<CourseGroupForm>;
  let element: HTMLElement;

  beforeEach(() => {
    service = jasmine.createSpyObj<CourseGroupService>('CourseGroupService', [
      'get',
      'create',
      'update',
    ]);
    service.get.and.returnValue(of(career));
    service.create.and.returnValue(of({ ...career, pkid: 261 }));
    service.update.and.returnValue(of(undefined));
    messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    TestBed.configureTestingModule({
      imports: [CourseGroupForm],
      providers: [
        provideRowAuditStub(),
        provideRouter([]),
        provideNoopAnimations(),
        { provide: CourseGroupService, useValue: service },
        { provide: MessageService, useValue: messages },
      ],
    });
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
  });

  const render = async (id?: string) => {
    fixture = TestBed.createComponent(CourseGroupForm);
    if (id !== undefined) fixture.componentRef.setInput('id', id);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    element = fixture.nativeElement;
  };
  const field = (id: string) => element.querySelector<HTMLInputElement>(`#${id}`)!;
  const type = (value: string) => {
    field('description').value = value;
    field('description').dispatchEvent(new Event('input'));
  };
  const submit = () => {
    element.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    fixture.detectChanges();
  };

  it('adds a group with a trimmed name and goes to the pkid the API assigned', async () => {
    await render();
    expect(element.querySelector('h1')!.textContent).toBe('新增課程群組');
    expect(field('pkid')).toBeNull();
    expect(service.get).not.toHaveBeenCalled();

    type(' 新群組 ');
    submit();

    expect(service.create).toHaveBeenCalledOnceWith({ pkid: 0, description: '新群組' });
    expect(navigate).toHaveBeenCalledOnceWith(['/course-groups', 261]);
  });

  it('does not submit an empty form and shows the error', async () => {
    await render();
    submit();
    expect(service.create).not.toHaveBeenCalled();
    expect(element.querySelectorAll('.error').length).toBe(1);
  });

  for (const description of ['   ', 'x'.repeat(101)]) {
    it(`rejects the name "${description.slice(0, 5)}"`, async () => {
      await render();
      type(description);
      submit();
      expect(service.create).not.toHaveBeenCalled();
      expect(element.querySelectorAll('.error').length).toBe(1);
    });
  }

  it('accepts a name of exactly 100 characters', async () => {
    await render();
    type('x'.repeat(100));
    submit();
    expect(service.create).toHaveBeenCalledTimes(1);
  });

  it('edits an existing group, showing its key read-only', async () => {
    await render('29');
    expect(element.querySelector('h1')!.textContent).toBe('編輯課程群組');
    expect(service.get).toHaveBeenCalledOnceWith('29');
    expect(field('pkid').value).toBe('29');
    expect(field('pkid').disabled).toBeTrue();
    expect(field('description').value).toBe('轉職培訓');

    type('轉職培訓系列');
    submit();

    expect(service.update).toHaveBeenCalledOnceWith({ pkid: 29, description: '轉職培訓系列' });
    expect(navigate).toHaveBeenCalledOnceWith(['/course-groups', 29]);
  });

  it('stays on the form with the message when saving fails', async () => {
    service.update.and.returnValue(
      throwError(
        () => new HttpErrorResponse({ status: 404, error: { detail: '找不到課程群組「29」' } }),
      ),
    );
    await render('29');
    submit();
    expect(messages.add).toHaveBeenCalledWith(
      jasmine.objectContaining({ severity: 'error', detail: '找不到課程群組「29」' }),
    );
    expect(navigate).not.toHaveBeenCalled();
    expect(element.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBeFalse();
  });

  it('cannot be saved when the group failed to load', async () => {
    service.get.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 404, error: { detail: '找不到課程群組' } })),
    );
    await render('99');
    expect(element.textContent).toContain('找不到課程群組');
    expect(element.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBeTrue();
  });
});
