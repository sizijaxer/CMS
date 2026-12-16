import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { AppUserService } from '../../../core/services/app-user.service';
import { provideRowAuditStub } from '../../../core/testing/row-audit-stub';
import { AppUserDetail } from './app-user-detail';

describe('AppUserDetail', () => {
  let service: jasmine.SpyObj<AppUserService>;

  beforeEach(() => {
    service = jasmine.createSpyObj<AppUserService>('AppUserService', ['get']);
    TestBed.configureTestingModule({
      imports: [AppUserDetail],
      providers: [
        provideRowAuditStub(),
        provideRouter([]),
        { provide: AppUserService, useValue: service },
      ],
    });
  });

  const render = () => {
    const fixture = TestBed.createComponent(AppUserDetail);
    fixture.componentRef.setInput('id', 'helen');
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  it('shows the user and links each role to its page', () => {
    service.get.and.returnValue(
      of({
        pkid: 1,
        userId: 'helen',
        userName: 'Helen',
        isActive: false,
        passwordUpdatedTime: '2026-03-16T15:57:00',
        roles: [{ roleId: 'Admin', roleName: 'Administrator' }],
      }),
    );
    const element = render();
    const text = element.textContent!;
    expect(service.get).toHaveBeenCalledOnceWith('helen');
    for (const expected of ['Helen', '否', '2026/03/16 15:57', 'Administrator (Admin)', '編輯']) {
      expect(text).toContain(expected);
    }
    expect(text).not.toMatch(/hash/i);
    expect(element.querySelector('.users a')!.getAttribute('href')).toBe('/app-roles/Admin');
  });

  it('shows dashes and no roles when there is nothing to show', () => {
    service.get.and.returnValue(
      of({
        pkid: 2,
        userId: 'miles',
        userName: 'Miles',
        isActive: true,
        passwordUpdatedTime: null,
        roles: [],
      }),
    );
    const text = render().textContent!;
    expect(text).toContain('—');
    expect(text).toContain('尚未指派角色');
  });

  it('shows the error and no edit button when the user cannot be loaded', () => {
    service.get.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 404, error: { detail: '找不到使用者' } })),
    );
    const text = render().textContent!;
    expect(text).toContain('找不到使用者');
    expect(text).not.toContain('編輯');
  });
});
