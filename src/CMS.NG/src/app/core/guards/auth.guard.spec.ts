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
import { authGuard, homeRedirect } from './auth.guard';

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

  it('lets a signed-in user through', () => {
    signIn();
    setUp();

    expect(run('/courses')).toBeTrue();
  });

  it('treats an expired token as none and clears the session', () => {
    signIn({ exp: Math.floor(Date.now() / 1000) - 60 });
    sessionStorage.setItem('courses.filters', '{}');
    setUp();

    expect(serialize(run('/courses'))).toBe('/login?returnUrl=%2Fcourses');
    expect(sessionStorage.length).toBe(0);
    expect(TestBed.inject(AuthService).profile()).toBeNull();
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

describe('homeRedirect', () => {
  const run = () =>
    TestBed.runInInjectionContext(() => homeRedirect({} as Parameters<typeof homeRedirect>[0]));
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient()] });
  });
  afterEach(() => sessionStorage.clear());

  it('opens 角色 AppRole for an Admin', () => {
    signIn({ role: ['Admin', 'User'] });
    expect(run()).toBe('/app-roles');
  });

  it('opens the first visible page for other users', () => {
    signIn({ role: ['User'] });
    expect(run()).toBe('/partners');
  });

  it('goes to the login page when signed out', () => {
    expect(run()).toBe('/login');
  });
});
