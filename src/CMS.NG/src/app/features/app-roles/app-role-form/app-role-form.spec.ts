import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';

import { AppRole } from '../../../core/models/app-role';
import { AppRoleService } from '../../../core/services/app-role.service';
import { LookupService } from '../../../core/services/lookup.service';
import { provideRowAuditStub } from '../../../core/testing/row-audit-stub';
import { AppRoleForm } from './app-role-form';

describe('AppRoleForm', () => {
  const helen = { userId: 'helen', userName: 'Helen', isActive: true };
  const miles = { userId: 'miles', userName: 'Miles', isActive: false };
  const admin: AppRole = {
    pkid: 1,
    roleId: 'Admin',
    roleName: 'Administrator',
    permissionLevel: 1,
    description: '系統管理員',
    userCount: 1,
    users: [helen],
  };
  let service: jasmine.SpyObj<AppRoleService>;
  let messages: jasmine.SpyObj<MessageService>;
  let navigate: jasmine.Spy;
  let fixture: ComponentFixture<AppRoleForm>;
  let element: HTMLElement;

  beforeEach(() => {
    service = jasmine.createSpyObj<AppRoleService>('AppRoleService', ['get', 'create', 'update']);
    service.get.and.returnValue(of(admin));
    service.create.and.returnValue(of(admin));
    service.update.and.returnValue(of(undefined));
    messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    TestBed.configureTestingModule({
      imports: [AppRoleForm],
      providers: [
        provideRowAuditStub(),
        provideRouter([]),
        provideNoopAnimations(),
        { provide: AppRoleService, useValue: service },
        { provide: LookupService, useValue: { getAppUsers: () => of([helen, miles]) } },
        { provide: MessageService, useValue: messages },
      ],
    });
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
  });

  const render = async (id?: string) => {
    fixture = TestBed.createComponent(AppRoleForm);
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

  it('adds a role with trimmed values and the default permission level', async () => {
    await render();
    expect(element.querySelector('h1')!.textContent).toBe('新增角色');
    expect(service.get).not.toHaveBeenCalled();

    type('roleId', ' Editor ');
    type('roleName', '編輯');
    type('description', '  ');
    submit();

    expect(service.create).toHaveBeenCalledOnceWith({
      roleId: 'Editor',
      roleName: '編輯',
      permissionLevel: 100,
      description: null,
      userIds: [],
    });
    expect(navigate).toHaveBeenCalledOnceWith(['/app-roles', 'Editor']);
  });

  it('does not submit an invalid form and shows the errors', async () => {
    await render();
    submit();
    expect(service.create).not.toHaveBeenCalled();
    expect(element.querySelectorAll('.error').length).toBe(2); // roleId, roleName
  });

  for (const roleId of ['   ', 'a/b', '.', '..', 'x'.repeat(201)]) {
    it(`rejects role id "${roleId.slice(0, 5)}"`, async () => {
      await render();
      type('roleId', roleId);
      type('roleName', 'x');
      submit();
      expect(service.create).not.toHaveBeenCalled();
    });
  }

  it('edits an existing role with the key locked and its users kept', async () => {
    await render('Admin');
    expect(element.querySelector('h1')!.textContent).toBe('編輯角色');
    expect(service.get).toHaveBeenCalledOnceWith('Admin');
    expect(field('roleId').value).toBe('Admin');
    expect(field('roleId').disabled).toBeTrue();
    expect(element.querySelector('p-multiselect')!.textContent).toContain('Helen (helen)');

    type('roleName', 'Boss');
    submit();

    expect(service.update).toHaveBeenCalledOnceWith({
      roleId: 'Admin',
      roleName: 'Boss',
      permissionLevel: 1,
      description: '系統管理員',
      userIds: ['helen'],
    });
    expect(navigate).toHaveBeenCalledOnceWith(['/app-roles', 'Admin']);
  });

  it('stays on the form with the message when saving fails', async () => {
    service.update.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 400, error: { detail: '使用者不存在' } })),
    );
    await render('Admin');
    submit();
    expect(messages.add).toHaveBeenCalledWith(
      jasmine.objectContaining({ severity: 'error', detail: '使用者不存在' }),
    );
    expect(navigate).not.toHaveBeenCalled();
    expect(element.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBeFalse();
  });

  it('cannot be saved when the role failed to load', async () => {
    service.get.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 404, error: { detail: '找不到角色' } })),
    );
    await render('Nope');
    expect(element.textContent).toContain('找不到角色');
    expect(element.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBeTrue();
  });
});
