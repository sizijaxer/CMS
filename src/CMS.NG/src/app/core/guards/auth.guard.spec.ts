import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  Router,
  RouterStateSnapshot,
  UrlTree,
  provideRouter,
} from '@angular/router';

import { AuthService } from '../services/auth.service';
import { signIn } from '../testing/fake-token';
import { authGuard, changePasswordGuard } from './auth.guard';

/** Signing in. Which pages open for a signed-in user is in app.spec.ts, with the shell and the menu. */
describe('authGuard', () => {
  const run = (url: string) =>
    TestBed.runInInjectionContext(() =>
      authGuard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot),
    );
  const setUp = () =>
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient()] });
  const serialize = (tree: unknown) => TestBed.inject(Router).serializeUrl(tree as UrlTree);

  beforeEach(() => sessionStorage.clear());
  afterEach(() => sessionStorage.clear());

  it('redirects to the login page, with the return URL, when there is no token', () => {
    setUp();

    const result = run('/courses/5');

    expect(result).toBeInstanceOf(UrlTree);
    expect(serialize(result)).toBe('/login?returnUrl=%2Fcourses%2F5');
  });

  it('treats an expired token as none and clears the session', () => {
    signIn({ exp: Math.floor(Date.now() / 1000) - 60 });
    sessionStorage.setItem('courses.filters', '{}');
    setUp();

    expect(serialize(run('/courses'))).toBe('/login?returnUrl=%2Fcourses');
    expect(sessionStorage.length).toBe(0);
    expect(TestBed.inject(AuthService).profile()).toBeNull();
  });

  it('sends a user who must change the password to that page, with the return URL', () => {
    signIn({}, true);
    setUp();

    expect(serialize(run('/courses/5'))).toBe('/change-password?returnUrl=%2Fcourses%2F5');
    expect(serialize(run('/profile'))).toBe('/change-password?returnUrl=%2Fprofile');
    expect(serialize(run('/'))).toBe('/change-password');
  });

  describe('changePasswordGuard', () => {
    const open = () =>
      TestBed.runInInjectionContext(() =>
        changePasswordGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
      );

    it('opens only for a user who must change the password', () => {
      signIn({}, true);
      setUp();
      expect(open()).toBeTrue();
    });

    it('sends other signed-in users home', () => {
      signIn();
      setUp();
      expect(serialize(open())).toBe('/');
    });

    it('sends a signed-out user to the login page', () => {
      setUp();
      expect(serialize(open())).toBe('/login');
    });
  });

  it('treats an unreadable token as none', () => {
    sessionStorage.setItem(
      'auth.profile',
      JSON.stringify({ userId: 'helen', userName: 'Helen', accessToken: 'garbage' }),
    );
    setUp();

    expect(run('/courses')).toBeInstanceOf(UrlTree);
  });
});
