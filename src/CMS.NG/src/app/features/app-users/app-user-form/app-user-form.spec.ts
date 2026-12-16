import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';

import { AppUser } from '../../../core/models/app-user';
import { AppUserService } from '../../../core/services/app-user.service';
import { AuthService } from '../../../core/services/auth.service';
import { LookupService } from '../../../core/services/lookup.service';
import { provideRowAuditStub } from '../../../core/testing/row-audit-stub';
import { AppUserForm } from './app-user-form';

describe('AppUserForm', () => {
  const admin = { roleId: 'Admin', roleName: 'Administrator' };
  const user = { roleId: 'User', roleName: 'User' };
  const helen: AppUser = {
    pkid: 1,
    userId: 'helen',
    userName: 'Helen',
    isActive: false,
    passwordUpdatedTime: '2026-03-16T15:57:00',
    roles: [admin],
  };
  let service: jasmine.SpyObj<AppUserService>;
  let messages: jasmine.SpyObj<MessageService>;
  let navigate: jasmine.Spy;
  let fixture: ComponentFixture<AppUserForm>;
  let element: HTMLElement;
  const isAdmin = signal(true);

  beforeEach(() => {
    service = jasmine.createSpyObj<AppUserService>('AppUserService', [
      'get',
      'create',
      'update',
      'resetPassword',
    ]);
    service.resetPassword.and.returnValue(of(undefined));
    isAdmin.set(true);
    service.get.and.returnValue(of(helen));
    service.create.and.returnValue(of(helen));
    service.update.and.returnValue(of(undefined));
    messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    TestBed.configureTestingModule({
      imports: [AppUserForm],
      providers: [
        provideRowAuditStub(),
        provideRouter([]),
        provideNoopAnimations(),
        { provide: AppUserService, useValue: service },
        { provide: LookupService, useValue: { getAppRoles: () => of([admin, user]) } },
        { provide: MessageService, useValue: messages },
        { provide: AuthService, useValue: { isAdmin } },
      ],
    });
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
  });

  const render = async (id?: string) => {
    fixture = TestBed.createComponent(AppUserForm);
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
  };
  const submit = () => {
    element.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    fixture.detectChanges();
  };

  it('adds an active user with trimmed values and no password', async () => {
    await render();
    expect(element.querySelector('h1')!.textContent).toBe('新增使用者');
    expect(service.get).not.toHaveBeenCalled();
    expect(element.textContent).toContain('系統預設密碼');
    expect(element.querySelector('input[type=password], [formcontrolname*=assword]')).toBeNull();

    type('userId', ' nora ');
    type('userName', ' Nora ');
    submit();

    expect(service.create).toHaveBeenCalledOnceWith({
      userId: 'nora',
      userName: 'Nora',
      isActive: true,
      roleIds: [],
    });
    expect(navigate).toHaveBeenCalledOnceWith(['/app-users', 'nora']);
  });

  it('does not submit an invalid form and shows the errors', async () => {
    await render();
    submit();
    expect(service.create).not.toHaveBeenCalled();
    expect(element.querySelectorAll('.error').length).toBe(2); // userId, userName
  });

  for (const userId of ['   ', 'a/b', '.', '..', 'x'.repeat(201)]) {
    it(`rejects user id "${userId.slice(0, 5)}"`, async () => {
      await render();
      type('userId', userId);
      type('userName', 'x');
      submit();
      expect(service.create).not.toHaveBeenCalled();
    });
  }

  it('edits an existing user with the key locked and its roles kept', async () => {
    await render('helen');
    expect(element.querySelector('h1')!.textContent).toBe('編輯使用者');
    expect(service.get).toHaveBeenCalledOnceWith('helen');
    expect(field('userId').value).toBe('helen');
    expect(field('userId').disabled).toBeTrue();
    expect(element.textContent).not.toContain('系統預設密碼');
    expect(element.querySelector('p-multiselect')!.textContent).toContain('Administrator');

    type('userName', 'Helen Wu');
    submit();

    expect(service.update).toHaveBeenCalledOnceWith({
      userId: 'helen',
      userName: 'Helen Wu',
      isActive: false,
      roleIds: ['Admin'],
    });
    expect(navigate).toHaveBeenCalledOnceWith(['/app-users', 'helen']);
  });

  it('stays on the form with the message when saving fails', async () => {
    service.update.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 400, error: { detail: '角色不存在' } })),
    );
    await render('helen');
    submit();
    expect(messages.add).toHaveBeenCalledWith(
      jasmine.objectContaining({ severity: 'error', detail: '角色不存在' }),
    );
    expect(navigate).not.toHaveBeenCalled();
    expect(element.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBeFalse();
  });

  it('cannot be saved when the user failed to load', async () => {
    service.get.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 404, error: { detail: '找不到使用者' } })),
    );
    await render('nope');
    expect(element.textContent).toContain('找不到使用者');
    expect(element.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBeTrue();
  });

  describe('reset password to default', () => {
    const resetButton = () => element.querySelector<HTMLButtonElement>('.reset-password');
    /** The form's own ConfirmationService (a component provider), answering the dialog with accept or reject. */
    const answer = (accept: boolean) => {
      const confirmation = fixture.debugElement.injector.get(ConfirmationService);
      return spyOn(confirmation, 'confirm').and.callFake((options) => {
        if (accept) options.accept?.();
        else options.reject?.();
        return confirmation;
      });
    };

    it('shows the button to an Admin editing a user', async () => {
      await render('helen');
      expect(resetButton()).not.toBeNull();
      expect(resetButton()!.textContent).toContain('重設為預設密碼');
    });

    it('hides the button from users without the Admin role', async () => {
      isAdmin.set(false);
      await render('helen');
      expect(resetButton()).toBeNull();
    });

    it('hides the button when adding a user, even for an Admin', async () => {
      await render();
      expect(resetButton()).toBeNull();
    });

    it('asks first, then sends only the UserId', async () => {
      await render('helen');
      const confirm = answer(true);

      resetButton()!.click();
      fixture.detectChanges();

      expect(confirm).toHaveBeenCalled();
      expect(service.resetPassword).toHaveBeenCalledOnceWith('helen');
      expect(messages.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ severity: 'success', detail: 'helen' }),
      );
      expect(service.update).not.toHaveBeenCalled();
    });

    it('does nothing when the confirmation is declined', async () => {
      await render('helen');
      answer(false);

      resetButton()!.click();

      expect(service.resetPassword).not.toHaveBeenCalled();
    });

    it('explains a 403', async () => {
      service.resetPassword.and.returnValue(
        throwError(() => new HttpErrorResponse({ status: 403 })),
      );
      await render('helen');
      answer(true);

      resetButton()!.click();

      expect(messages.add).toHaveBeenCalledWith(
        jasmine.objectContaining({
          severity: 'error',
          detail: '只有系統管理員 (Admin) 可以重設密碼',
        }),
      );
    });

    it('shows the user in the confirmation as text, not HTML', async () => {
      service.get.and.returnValue(of({ ...helen, userName: '<img src=x onerror=alert(1)>' }));
      await render('helen');

      resetButton()!.click();
      fixture.detectChanges();
      await fixture.whenStable();

      const dialog = document.querySelector('.p-confirmdialog');
      expect(dialog?.textContent).toContain('<img src=x onerror=alert(1)>');
      expect(dialog?.querySelector('img')).toBeNull();
      expect(service.resetPassword).not.toHaveBeenCalled();
    });
  });
});
