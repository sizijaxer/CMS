import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { UserProfile } from '../../core/models/auth';
import { AuthService } from '../../core/services/auth.service';
import { Login } from './login';

describe('Login', () => {
  let auth: jasmine.SpyObj<AuthService>;
  let navigateByUrl: jasmine.Spy;
  let fixture: ComponentFixture<Login>;
  let element: HTMLElement;
  const profile: UserProfile = {
    userId: 'helen',
    userName: 'Helen',
    accessToken: 't',
    mustChangePassword: false,
  };

  beforeEach(() => {
    auth = jasmine.createSpyObj<AuthService>('AuthService', ['login']);
    TestBed.configureTestingModule({
      imports: [Login],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: AuthService, useValue: auth },
      ],
    });
    navigateByUrl = spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);
    fixture = TestBed.createComponent(Login);
    element = fixture.nativeElement;
  });

  const fill = (userId: string, password: string) => {
    for (const [id, value] of [
      ['userId', userId],
      ['password', password],
    ]) {
      const input = element.querySelector<HTMLInputElement>(`#${id}`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
  };
  const submit = () => {
    element.querySelector('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  };

  it('signs in and opens the return URL', () => {
    auth.login.and.returnValue(of(profile));
    fixture.componentRef.setInput('returnUrl', '/courses/5');
    fixture.detectChanges();

    fill('helen', 'secret');
    submit();

    expect(auth.login).toHaveBeenCalledWith({ userId: 'helen', password: 'secret' });
    expect(navigateByUrl).toHaveBeenCalledWith('/courses/5');
  });

  for (const returnUrl of [undefined, 'https://evil.example', '//evil.example', '/login']) {
    it(`opens the home page for return URL ${returnUrl}`, () => {
      auth.login.and.returnValue(of(profile));
      if (returnUrl) fixture.componentRef.setInput('returnUrl', returnUrl);
      fixture.detectChanges();

      fill('helen', 'secret');
      submit();

      expect(navigateByUrl).toHaveBeenCalledWith('/');
    });
  }

  it('shows one message for wrong credentials and clears the password', () => {
    auth.login.and.returnValue(throwError(() => new HttpErrorResponse({ status: 401 })));
    fixture.detectChanges();

    fill('helen', 'wrong');
    submit();

    expect(element.querySelector('[role=alert]')!.textContent).toContain('帳號或密碼錯誤');
    expect(element.querySelector<HTMLInputElement>('#password')!.value).toBe('');
    expect(navigateByUrl).not.toHaveBeenCalled();
  });

  it('shows a connection error', () => {
    auth.login.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    fixture.detectChanges();

    fill('helen', 'secret');
    submit();

    expect(element.querySelector('[role=alert]')!.textContent).toContain('無法連線到伺服器');
  });

  it('requires both fields', () => {
    fixture.detectChanges();

    submit();

    expect(auth.login).not.toHaveBeenCalled();
    expect(element.querySelectorAll('small.error').length).toBe(2);
  });
});
