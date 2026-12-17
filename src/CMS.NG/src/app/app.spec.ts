import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, Routes, provideRouter, withComponentInputBinding } from '@angular/router';
import { environment } from '@env/environment';
import { MessageService } from 'primeng/api';

import { App } from './app';
import { routes } from './app.routes';
import { authInterceptor } from './core/interceptors/auth.interceptor';
import { Menu } from './core/models/menu';
import {
  AuthService,
  CHANGE_PASSWORD_URL,
  LOGIN_URL,
  PROFILE_KEY,
  PROFILE_URL,
} from './core/services/auth.service';
import { MENU_URL } from './core/services/menu.service';
import { fakeToken, signIn } from './core/testing/fake-token';
import { ChangePassword } from './features/change-password/change-password';
import { NoPages } from './features/no-pages/no-pages';

@Component({ template: 'page' })
class Page {}

/** The lazy login page; replace it to keep the page loading. */
let loginChunk: Promise<void>;

/** The app's own routes and guards, with every guarded or public page replaced by a stub. */
const stubPages = (all: Routes): Routes =>
  all.map((route) => ({
    ...route,
    ...(route.children && { children: stubPages(route.children) }),
    // Home (the no-pages notice) and the change-password page are the real ones, without the wait for a lazy chunk.
    ...(route.loadComponent && {
      loadComponent: () =>
        route.path === 'login'
          ? loginChunk.then(() => Page)
          : route.path === 'change-password'
            ? ChangePassword
            : route.canActivate
              ? NoPages
              : Page,
    }),
  }));

const menu: Menu = {
  isAdmin: true,
  groups: [
    {
      pkid: 1,
      labelZh: '系統管理',
      labelEn: 'Admin',
      items: [
        { pkid: 1, labelZh: '角色', labelEn: 'AppRole', route: '/app-roles', icon: 'pi-id-card' },
      ],
    },
    {
      pkid: 2,
      labelZh: '課程管理',
      labelEn: 'Course',
      items: [
        {
          pkid: 4,
          labelZh: '合作廠商',
          labelEn: 'Partner',
          route: '/partners',
          icon: 'pi-building',
        },
        { pkid: 6, labelZh: '課程', labelEn: 'Course', route: '/courses', icon: 'pi-book' },
      ],
    },
  ],
};

describe('App', () => {
  let element: HTMLElement;
  let http: HttpTestingController;
  let detectChanges: () => void;

  const render = async (url = '/courses') => {
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(stubPages(routes), withComponentInputBinding()),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        MessageService,
      ],
    });
    http = TestBed.inject(HttpTestingController);
    spyOn(TestBed.inject(MessageService), 'add');
    const fixture = TestBed.createComponent(App);
    element = fixture.nativeElement;
    detectChanges = () => fixture.detectChanges();
    void TestBed.inject(Router).navigateByUrl(url);
    await settle();
  };

  /** Lets a navigation run as far as it can. Not whenStable(): that waits for the menu too. */
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    detectChanges();
  };

  const flushMenu = async (answer = menu) => {
    http.expectOne({ method: 'GET', url: MENU_URL }).flush(answer);
    await settle();
  };

  /** Signs in on the login page; with a null answer the menu request stays open. */
  const logIn = async (userId: string, answer: Menu | null = menu, returnUrl = '/courses') => {
    TestBed.inject(AuthService).login({ userId, password: 'x' }).subscribe();
    http
      .expectOne(LOGIN_URL)
      .flush({ userId, userName: userId, accessToken: fakeToken({ sub: userId }) });
    void TestBed.inject(Router).navigateByUrl(returnUrl);
    await settle();
    if (answer) await flushMenu(answer);
  };

  const url = () => TestBed.inject(Router).url;
  const page = () => element.querySelector('main')?.textContent?.trim();

  const texts = (selector: string) =>
    Array.from(element.querySelectorAll(selector)).map((item) => item.textContent!.trim());

  beforeEach(() => {
    sessionStorage.clear();
    loginChunk = Promise.resolve();
  });
  afterEach(() => sessionStorage.clear());

  describe('when signed in', () => {
    beforeEach(async () => {
      signIn();
      await render();
      await flushMenu();
    });

    it('lists the groups and items of the menu in order, with both labels', () => {
      expect(texts('.nav-heading')).toEqual(['系統管理 Admin', '課程管理 Course']);
      expect(texts('.nav-item')).toEqual(['角色 AppRole', '合作廠商 Partner', '課程 Course']);
      const links = Array.from(element.querySelectorAll('.nav-item'));
      expect(links.map((a) => a.getAttribute('href'))).toEqual([
        '/app-roles',
        '/partners',
        '/courses',
      ]);
    });

    it('shows each item with its icon', () => {
      expect(element.querySelector('.nav-item i')!.classList).toContain('pi');
      expect(element.querySelector('.nav-item i')!.classList).toContain('pi-id-card');
    });

    it('highlights the current page', () => {
      expect(texts('.nav-item.active')).toEqual(['課程 Course']);
    });

    it('hides the menu and brings it back', () => {
      const toggle = element.querySelector<HTMLButtonElement>('.menu-toggle')!;
      const visibility = () => getComputedStyle(element.querySelector('.sidebar')!).visibility;
      element.querySelector<HTMLElement>('.sidebar')!.style.transition = 'none';

      toggle.click();
      detectChanges();
      expect(visibility()).toBe('hidden');
      expect(toggle.ariaExpanded).toBe('false');

      toggle.click();
      detectChanges();
      expect(visibility()).toBe('visible');
      expect(toggle.ariaExpanded).toBe('true');
    });

    it('shows the signed-in user name', () => {
      expect(element.querySelector('.user-name')!.textContent).toBe('Helen');
    });

    it('logs out: clears session storage and opens the login page', async () => {
      sessionStorage.setItem('courses.filters', '{}');

      element.querySelector<HTMLButtonElement>('.logout')!.click();
      await settle();

      expect(sessionStorage.length).toBe(0);
      expect(url()).toBe('/login');
      expect(element.querySelector('.sidebar')).toBeNull();
    });
  });

  describe('with the default password', () => {
    const change = async () => {
      for (const [id, value] of [
        ['currentPassword', 'Test@1234'],
        ['newPassword', 'New-pass2'],
        ['confirmPassword', 'New-pass2'],
      ]) {
        const input = element.querySelector<HTMLInputElement>(`#${id}`)!;
        input.value = value;
        input.dispatchEvent(new Event('input'));
      }
      element.querySelector('app-password-form form')!.dispatchEvent(new Event('submit'));
      http.expectOne(CHANGE_PASSWORD_URL).flush({
        userId: 'helen',
        userName: 'Helen',
        accessToken: fakeToken({ jti: 'new' }),
        mustChangePassword: false,
      });
      await settle();
    };
    const onlyTheChangePage = () => {
      expect(element.querySelector('app-change-password')).not.toBeNull();
      expect(element.querySelector('.sidebar')).toBeNull();
      http.expectNone(MENU_URL);
    };

    it('opens only the change-password page after login, then the page asked for', async () => {
      await render('/login');
      TestBed.inject(AuthService).login({ userId: 'helen', password: 'Test@1234' }).subscribe();
      http.expectOne(LOGIN_URL).flush({
        userId: 'helen',
        userName: 'Helen',
        accessToken: fakeToken(),
        mustChangePassword: true,
      });
      void TestBed.inject(Router).navigateByUrl('/courses');
      await settle();

      expect(url()).toBe('/change-password?returnUrl=%2Fcourses');
      onlyTheChangePage();

      await change();
      await flushMenu();

      expect(url()).toBe('/courses');
      expect(page()).toBe('page');
      expect(texts('.nav-heading')).toEqual(['系統管理 Admin', '課程管理 Course']);
    });

    for (const path of ['/courses/5', '/profile', '/', '/no-such-page']) {
      it(`stays on the change-password page after a refresh at ${path}`, async () => {
        signIn({}, true);
        await render(path);

        expect(url()).toMatch(/^\/change-password/);
        onlyTheChangePage();
      });
    }

    it('can log out', async () => {
      signIn({}, true);
      await render('/');

      element.querySelector<HTMLButtonElement>('app-change-password .logout')!.click();
      await settle();

      expect(url()).toBe('/login');
      expect(sessionStorage.length).toBe(0);
    });

    it('is asked for when the API starts refusing a signed-in user', async () => {
      signIn();
      await render();
      http
        .expectOne(MENU_URL)
        .flush(
          { code: 'password_change_required', detail: 'x' },
          { status: 403, statusText: 'Forbidden' },
        );
      await settle();

      expect(url()).toBe('/change-password?returnUrl=%2Fcourses');
      onlyTheChangePage();
    });

    it('sends a user with their own password home from that page', async () => {
      signIn();
      await render('/change-password');
      await flushMenu();

      expect(url()).toBe('/app-roles');
    });
  });

  describe('loading the menu', () => {
    const alert = () => element.querySelector('.menu-error');
    const retry = () => element.querySelector<HTMLButtonElement>('.menu-error button')!;

    it('asks nothing on the login page, then loads the menu at sign-in', async () => {
      await render('/login');
      http.expectNone(MENU_URL);

      await logIn('helen');

      expect(texts('.nav-item')).toEqual(['角色 AppRole', '合作廠商 Partner', '課程 Course']);
    });

    it('forgets the menu on logout, so the next user never sees it', async () => {
      signIn();
      await render();
      await flushMenu();
      element.querySelector<HTMLButtonElement>('.logout')!.click();
      await settle();

      await logIn('olga', null);
      expect(texts('.nav-heading')).toEqual([]);

      await flushMenu({ isAdmin: false, groups: [menu.groups[1]] });
      expect(texts('.nav-heading')).toEqual(['課程管理 Course']);
    });

    it('ignores an answer that arrives after logout', async () => {
      signIn();
      await render();
      const pending = http.expectOne(MENU_URL);
      element.querySelector<HTMLButtonElement>('.logout')!.click();
      await settle();

      expect(pending.cancelled).toBeTrue();
    });

    it('does not load the menu again when the user changes their name', async () => {
      signIn();
      await render();
      await flushMenu();

      TestBed.inject(AuthService).updateProfile('Helen Chen').subscribe();
      http.expectOne(PROFILE_URL).flush({ userId: 'helen', userName: 'Helen Chen' });
      detectChanges();

      expect(texts('.user-name')).toEqual(['Helen Chen']);
      http.expectNone(MENU_URL);
    });

    it('keeps the user signed in after a failure, with an error and a retry', async () => {
      signIn();
      await render();
      http
        .expectOne(MENU_URL)
        .flush({ detail: '系統忙碌中' }, { status: 500, statusText: 'Server Error' });
      await settle();

      expect(alert()!.textContent).toContain('選單載入失敗');
      expect(alert()!.textContent).toContain('系統忙碌中');
      expect(texts('.nav-item')).toEqual([]);
      expect(texts('.user-name')).toEqual(['Helen']);
      expect(page()).toBe('');

      retry().click();
      await flushMenu();

      expect(alert()).toBeNull();
      expect(texts('.nav-item').length).toBe(3);
      expect(url()).toBe('/courses');
      expect(page()).toBe('page');
    });
  });

  describe('opening pages', () => {
    const add = () => TestBed.inject(MessageService).add as jasmine.Spy;
    /** Not an Admin; only the Course group. */
    const courseMenu: Menu = { isAdmin: false, groups: [menu.groups[1]] };

    const open = async (path: string, answer: Menu) => {
      signIn();
      await render(path);
      await flushMenu(answer);
    };

    for (const path of [
      '/courses',
      '/courses/new',
      '/courses/5/edit',
      '/courses/5?tab=1#top',
      '/courses;a=1',
    ]) {
      it(`opens ${path} for an assigned item`, async () => {
        await open(path, courseMenu);

        expect(url()).toBe(path);
        expect(page()).toBe('page');
        expect(add()).not.toHaveBeenCalled();
      });
    }

    for (const path of ['/app-roles', '/course-groups', '/publish-statuses/1/edit']) {
      it(`sends ${path} home with a no-permission toast`, async () => {
        await open(path, courseMenu);

        expect(url()).toBe('/partners');
        expect(page()).toBe('page');
        expect(add()).toHaveBeenCalledOnceWith(jasmine.objectContaining({ summary: '沒有權限' }));
      });
    }

    it('matches whole path segments', async () => {
      const item = { ...menu.groups[1].items[1], route: '/course' };
      await open('/courses', { isAdmin: false, groups: [{ ...menu.groups[1], items: [item] }] });

      expect(add()).toHaveBeenCalled();
    });

    it('checks the return link after login too', async () => {
      await render('/login');
      await logIn('olga', courseMenu, '/app-users/helen');

      expect(url()).toBe('/partners');
      expect(add()).toHaveBeenCalledOnceWith(jasmine.objectContaining({ summary: '沒有權限' }));
    });

    it('checks a link opened after the menu has loaded', async () => {
      await open('/courses', courseMenu);

      void TestBed.inject(Router).navigateByUrl('/app-roles');
      await settle();

      expect(url()).toBe('/partners');
    });

    it('opens every page for an Admin, with or without a menu item', async () => {
      await open('/featured-promo-items', menu);

      expect(url()).toBe('/featured-promo-items');
      expect(add()).not.toHaveBeenCalled();
    });

    for (const path of ['/', '/no-such-page']) {
      it(`opens the first menu item for ${path}`, async () => {
        await open(path, courseMenu);

        expect(url()).toBe('/partners');
        expect(add()).not.toHaveBeenCalled();
      });
    }

    it('skips a menu item whose page this version does not have', async () => {
      const [first, second] = menu.groups[1].items;
      const items = [{ ...first, route: '/not-released-yet' }, second];
      await open('/', { isAdmin: false, groups: [{ ...menu.groups[1], items }] });

      expect(url()).toBe('/courses');
    });

    it('shows a notice to a user with no items, who can still open the profile and log out', async () => {
      await open('/', { isAdmin: false, groups: [] });

      expect(url()).toBe('/');
      expect(page()).toContain('請聯絡系統管理員');

      element.querySelector<HTMLElement>('.user-link')!.click();
      await settle();
      expect(url()).toBe('/profile');

      element.querySelector<HTMLButtonElement>('.logout')!.click();
      await settle();
      expect(url()).toBe('/login');
    });

    it('opens the profile without waiting for the menu', async () => {
      signIn();
      await render('/profile');

      expect(url()).toBe('/profile');
      expect(page()).toBe('page');
      http.expectOne(MENU_URL);
    });

    it('shows the sidebar but no page while the menu loads', async () => {
      await render('/login');
      await logIn('olga', null);

      expect(texts('.user-name')).toEqual(['olga']);
      expect(page()).toBe('');
      await flushMenu(courseMenu);
      expect(url()).toBe('/courses');
      expect(page()).toBe('page');
    });

    it('never uses the previous menu when another user signs in without a logout', async () => {
      await open('/app-roles', menu);
      void TestBed.inject(Router).navigateByUrl('/login');
      await settle();

      await logIn('olga', courseMenu, '/app-roles');

      expect(url()).toBe('/partners');
    });

    it('keeps the sidebar when the user turns back before the login page has loaded', async () => {
      loginChunk = new Promise(() => {});
      await open('/courses', courseMenu);

      void TestBed.inject(Router).navigateByUrl('/login');
      await settle();
      void TestBed.inject(Router).navigateByUrl('/courses');
      await settle();

      expect(url()).toBe('/courses');
      expect(texts('.user-name')).toEqual(['Helen']);
      expect(page()).toBe('page');
    });

    it('shows the login page again when the user turns back to it before the menu has loaded', async () => {
      await render('/login');
      await logIn('olga', null);

      void TestBed.inject(Router).navigateByUrl('/login');
      await settle();

      expect(url()).toBe('/login');
      expect(element.querySelector('.sidebar')).toBeNull();
      expect(element.textContent).toContain('page');
    });

    it('goes to login, keeping the link, when signed out', async () => {
      await render('/courses/5');

      expect(url()).toBe('/login?returnUrl=%2Fcourses%2F5');
      http.expectNone(MENU_URL);
    });

    it('keeps the link when the API refuses several requests of one page', async () => {
      await open('/courses/5', courseMenu);
      loginChunk = new Promise((resolve) => setTimeout(resolve, 20));
      const client = TestBed.inject(HttpClient);
      for (const path of ['courses', 'lookups/partners'])
        client.get(`${environment.apiUrl}/${path}`).subscribe({ error: () => {} });

      for (const path of ['courses', 'lookups/partners']) {
        http
          .expectOne(`${environment.apiUrl}/${path}`)
          .flush(null, { status: 401, statusText: 'Unauthorized' });
        await Promise.resolve();
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
      await settle();

      expect(url()).toBe('/login?returnUrl=%2Fcourses%2F5');
    });

    it('keeps the link when the API refuses the token while the menu loads', async () => {
      signIn();
      await render('/courses/5');
      http.expectOne(MENU_URL).flush(null, { status: 401, statusText: 'Unauthorized' });
      await settle();

      expect(url()).toBe('/login?returnUrl=%2Fcourses%2F5');
    });
  });

  it('shows the login page without the sidebar', async () => {
    await render('/login');
    expect(sessionStorage.getItem(PROFILE_KEY)).toBeNull();
    expect(element.querySelector('.sidebar')).toBeNull();
    expect(element.textContent).toContain('page');
  });
});
