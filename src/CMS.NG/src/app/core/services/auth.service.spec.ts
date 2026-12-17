import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { fakeToken, signIn } from '../testing/fake-token';
import {
  AuthService,
  CHANGE_PASSWORD_URL,
  LOGIN_URL,
  PROFILE_KEY,
  decodeToken,
} from './auth.service';

describe('AuthService', () => {
  const setUp = () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    return TestBed.inject(AuthService);
  };

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.removeItem(PROFILE_KEY);
  });
  afterEach(() => sessionStorage.clear());

  it('posts the credentials and keeps the profile in session storage, not local storage', () => {
    const auth = setUp();
    sessionStorage.setItem('app-roles.filters', '{"keyword":"old user"}');
    const profile = {
      userId: 'helen',
      userName: 'Helen',
      accessToken: fakeToken(),
      mustChangePassword: false,
    };

    auth.login({ userId: 'helen', password: 'secret' }).subscribe();
    const request = TestBed.inject(HttpTestingController).expectOne(LOGIN_URL);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ userId: 'helen', password: 'secret' });
    request.flush(profile);

    expect(JSON.parse(sessionStorage.getItem(PROFILE_KEY)!)).toEqual(profile);
    expect(sessionStorage.getItem('app-roles.filters')).toBeNull();
    expect(localStorage.getItem(PROFILE_KEY)).toBeNull();
    expect(auth.userName()).toBe('Helen');
    expect(auth.token()).toBe(profile.accessToken);
  });

  it('goes on with the new token after a password change, keeping the rest of the session', () => {
    const before = signIn({}, true);
    sessionStorage.setItem('courses.filters', '{}');
    const auth = setUp();
    expect(auth.mustChangePassword()).toBeTrue();
    const after = { ...before, accessToken: fakeToken({ jti: 'new' }), mustChangePassword: false };

    auth
      .changePassword({ currentPassword: 'a', newPassword: 'b', confirmPassword: 'b' })
      .subscribe();
    TestBed.inject(HttpTestingController).expectOne(CHANGE_PASSWORD_URL).flush(after);

    expect(auth.token()).toBe(after.accessToken);
    expect(auth.mustChangePassword()).toBeFalse();
    expect(JSON.parse(sessionStorage.getItem(PROFILE_KEY)!)).toEqual(after);
    expect(sessionStorage.getItem('courses.filters')).toBe('{}');
  });

  it('reads the roles from the token', () => {
    signIn({ role: ['Admin', 'User'] });
    const auth = setUp();
    expect(auth.roles()).toEqual(['Admin', 'User']);
    expect(auth.isAdmin()).toBeTrue();
  });

  it('accepts a single role written as a string', () => {
    signIn({ role: 'Admin' });
    expect(setUp().isAdmin()).toBeTrue();
  });

  it('is not Admin without the Admin role, or with none', () => {
    signIn({ role: ['admin', 'User'] });
    expect(setUp().isAdmin()).toBeFalse();
  });

  it('decodes UTF-8 claims', () => {
    expect(decodeToken(fakeToken({ name: '王小明' }))?.['name']).toBe('王小明');
    expect(decodeToken('not-a-token')).toBeNull();
  });

  it('logout clears session storage and goes to the login page', () => {
    signIn();
    sessionStorage.setItem('courses.page', '{}');
    const auth = setUp();
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

    auth.logout();

    expect(sessionStorage.length).toBe(0);
    expect(auth.profile()).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: {} });
  });
});
