import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';

import { authInterceptor } from '../../core/interceptors/auth.interceptor';
import { CHANGE_PASSWORD_URL, PROFILE_KEY } from '../../core/services/auth.service';
import { REPORT_KEY_URL } from '../../core/services/report-key.service';
import { fakeToken, signIn } from '../../core/testing/fake-token';
import { PASSWORD_POLICY_MESSAGE } from '../../core/utils/password.util';
import { Profile } from './profile';

describe('Profile: change password', () => {
  let fixture: ComponentFixture<Profile>;
  let element: HTMLElement;
  let backend: HttpTestingController;
  let add: jasmine.Spy;

  beforeEach(() => {
    sessionStorage.clear();
    signIn();
    TestBed.configureTestingModule({
      imports: [Profile],
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        MessageService,
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    add = spyOn(TestBed.inject(MessageService), 'add');
    fixture = TestBed.createComponent(Profile);
    element = fixture.nativeElement;
    fixture.detectChanges();
    backend
      .expectOne(REPORT_KEY_URL)
      .flush({ exists: false, createdTime: null, lastUsedTime: null });
  });

  afterEach(() => {
    backend.verify();
    sessionStorage.clear();
  });

  const input = (id: string) => element.querySelector<HTMLInputElement>(`#${id}`)!;
  const error = (id: string) => element.querySelector(`#${id}-error`)?.textContent?.trim() ?? null;
  const type = (id: string, value: string) => {
    input(id).value = value;
    input(id).dispatchEvent(new Event('input'));
    input(id).dispatchEvent(new Event('blur'));
    fixture.detectChanges();
  };
  const fill = (current: string, next: string, confirm = next) => {
    type('currentPassword', current);
    type('newPassword', next);
    type('confirmPassword', confirm);
  };
  const submit = () => {
    element
      .querySelector('form[aria-labelledby=password-heading]')!
      .dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  };

  it('has three password inputs and shows the rule up front', () => {
    for (const id of ['currentPassword', 'newPassword', 'confirmPassword']) {
      expect(input(id).type).withContext(id).toBe('password');
    }
    expect(input('currentPassword').autocomplete).toBe('current-password');
    expect(input('newPassword').autocomplete).toBe('new-password');
    expect(element.querySelector('.hint')!.textContent).toContain(PASSWORD_POLICY_MESSAGE);
  });

  it('requires every field and sends nothing', () => {
    submit();

    expect(error('currentPassword')).toBe('必填');
    expect(error('newPassword')).toBe('必填');
    expect(error('confirmPassword')).toBe('必填');
    backend.expectNone(CHANGE_PASSWORD_URL);
  });

  for (const weak of ['Ab1!xyz', 'abcdefgh', 'abcdefg1', 'abcd efg1', '密碼密碼密碼a1']) {
    it(`rejects the weak new password ${JSON.stringify(weak)} with the bilingual message`, () => {
      fill('Old-pass1', weak);
      submit();

      expect(error('newPassword')).toBe(PASSWORD_POLICY_MESSAGE);
      expect(PASSWORD_POLICY_MESSAGE).toContain('大寫英文／小寫英文／數字／符號');
      expect(PASSWORD_POLICY_MESSAGE).toContain('at least 8 characters');
      backend.expectNone(CHANGE_PASSWORD_URL);
    });
  }

  it('accepts a complex new password', () => {
    type('newPassword', 'Abcdefg1');
    expect(error('newPassword')).toBeNull();
  });

  it('rejects a confirmation that does not match, and clears the error once it does', () => {
    fill('Old-pass1', 'New-pass2', 'New-pass3');
    expect(error('confirmPassword')).toBe('新密碼與確認新密碼不一致');

    submit();
    backend.expectNone(CHANGE_PASSWORD_URL);

    type('confirmPassword', 'New-pass2');
    expect(error('confirmPassword')).toBeNull();
  });

  it('sends the three plain fields only, then clears the form and goes on with the new token', () => {
    const renewed = {
      userId: 'helen',
      userName: 'Helen',
      accessToken: fakeToken({ jti: 'new' }),
      mustChangePassword: false,
    };
    fill('Old-pass1', 'New-pass2');
    submit();

    const request = backend.expectOne(CHANGE_PASSWORD_URL);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      currentPassword: 'Old-pass1',
      newPassword: 'New-pass2',
      confirmPassword: 'New-pass2',
    });
    expect(JSON.stringify(request.request.body)).not.toMatch(/hash/i);
    request.flush(renewed);
    fixture.detectChanges();

    expect(input('currentPassword').value).toBe('');
    expect(input('newPassword').value).toBe('');
    expect(error('currentPassword')).toBeNull();
    expect(add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success' }));
    expect(JSON.parse(sessionStorage.getItem(PROFILE_KEY)!)).toEqual(renewed);
  });

  it('shows a wrong current password under that field, stays signed in, and clears it on typing', () => {
    fill('Wrong-pass1', 'New-pass2');
    submit();

    backend
      .expectOne(CHANGE_PASSWORD_URL)
      .flush(
        { status: 400, errors: { CurrentPassword: ['目前密碼不正確'] } },
        { status: 400, statusText: 'Bad Request' },
      );
    fixture.detectChanges();

    expect(error('currentPassword')).toBe('目前密碼不正確');
    expect(input('currentPassword').getAttribute('aria-invalid')).toBe('true');
    expect(sessionStorage.getItem(PROFILE_KEY)).not.toBeNull();

    type('currentPassword', 'Old-pass1');
    expect(error('currentPassword')).toBeNull();
  });

  it('shows the API policy message under the new password', () => {
    fill('Old-pass1', 'New-pass2');
    submit();

    backend
      .expectOne(CHANGE_PASSWORD_URL)
      .flush(
        { status: 400, errors: { NewPassword: [PASSWORD_POLICY_MESSAGE] } },
        { status: 400, statusText: 'Bad Request' },
      );
    fixture.detectChanges();

    expect(error('newPassword')).toBe(PASSWORD_POLICY_MESSAGE);
  });

  it('reports other failures in a toast', () => {
    fill('Old-pass1', 'New-pass2');
    submit();

    backend
      .expectOne(CHANGE_PASSWORD_URL)
      .flush({ detail: '找不到使用者，或帳號已停用' }, { status: 404, statusText: 'Not Found' });

    expect(add).toHaveBeenCalledWith(
      jasmine.objectContaining({ severity: 'error', detail: '找不到使用者，或帳號已停用' }),
    );
  });
});
