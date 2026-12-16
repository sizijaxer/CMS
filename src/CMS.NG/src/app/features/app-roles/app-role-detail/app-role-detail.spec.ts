import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { AppRoleService } from '../../../core/services/app-role.service';
import { provideRowAuditStub } from '../../../core/testing/row-audit-stub';
import { AppRoleDetail } from './app-role-detail';

describe('AppRoleDetail', () => {
  let service: jasmine.SpyObj<AppRoleService>;

  beforeEach(() => {
    service = jasmine.createSpyObj<AppRoleService>('AppRoleService', ['get']);
    TestBed.configureTestingModule({
      imports: [AppRoleDetail],
      providers: [
        provideRowAuditStub(),
        provideRouter([]),
        { provide: AppRoleService, useValue: service },
      ],
    });
  });

  const render = (): string => {
    const fixture = TestBed.createComponent(AppRoleDetail);
    fixture.componentRef.setInput('id', 'Admin');
    fixture.detectChanges();
    return fixture.nativeElement.textContent;
  };

  it('shows the role and its users', () => {
    service.get.and.returnValue(
      of({
        pkid: 1,
        roleId: 'Admin',
        roleName: 'Administrator',
        permissionLevel: 1,
        description: '系統管理員',
        userCount: 2,
        users: [
          { userId: 'helen', userName: 'Helen', isActive: true },
          { userId: 'miles', userName: 'Miles', isActive: false },
        ],
      }),
    );
    const text = render();
    expect(service.get).toHaveBeenCalledOnceWith('Admin');
    for (const expected of [
      'Administrator',
      '系統管理員',
      'Helen (helen)',
      'Miles (miles)（停用）',
      '編輯',
    ]) {
      expect(text).toContain(expected);
    }
  });

  it('shows the error and no edit button when the role cannot be loaded', () => {
    service.get.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 404, error: { detail: '找不到角色' } })),
    );
    const text = render();
    expect(text).toContain('找不到角色');
    expect(text).not.toContain('編輯');
  });
});
