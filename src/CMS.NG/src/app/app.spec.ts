import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';

import { App } from './app';
import { Menu } from './core/models/menu';
import { AuthService, LOGIN_URL, PROFILE_KEY, PROFILE_URL } from './core/services/auth.service';
import { MENU_URL } from './core/services/menu.service';
import { fakeToken, signIn } from './core/testing/fake-token';

@Component({ template: 'page' })
class Page {}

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
  let whenStable: () => Promise<unknown>;

  const render = async (url = '/courses') => {
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([
          { path: 'login', component: Page },
          { path: '**', component: Page },
        ]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        MessageService,
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(App);
    element = fixture.nativeElement;
    detectChanges = () => fixture.detectChanges();
    whenStable = () => fixture.whenStable();
    await TestBed.inject(Router).navigateByUrl(url);
    detectChanges();
  };

  const flushMenu = (answer = menu) => {
    http.expectOne({ method: 'GET', url: MENU_URL }).flush(answer);
    detectChanges();
  };

  /** Signs in on the login page; with a null answer the menu request stays open. */
  const logIn = async (userId: string, answer: Menu | null = menu) => {
    TestBed.inject(AuthService).login({ userId, password: 'x' }).subscribe();
    http
      .expectOne(LOGIN_URL)
      .flush({ userId, userName: userId, accessToken: fakeToken({ sub: userId }) });
    await TestBed.inject(Router).navigateByUrl('/courses');
    detectChanges();
    if (answer) flushMenu(answer);
  };

  const texts = (selector: string) =>
    Array.from(element.querySelectorAll(selector)).map((item) => item.textContent!.trim());

  beforeEach(() => sessionStorage.clear());
  afterEach(() => sessionStorage.clear());

  describe('when signed in', () => {
    beforeEach(async () => {
      signIn();
      await render();
      flushMenu();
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
      await whenStable();
      detectChanges();

      expect(sessionStorage.length).toBe(0);
      expect(TestBed.inject(Router).url).toBe('/login');
      expect(element.querySelector('.sidebar')).toBeNull();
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
      flushMenu();
      element.querySelector<HTMLButtonElement>('.logout')!.click();
      await whenStable();
      detectChanges();

      await logIn('olga', null);
      expect(texts('.nav-heading')).toEqual([]);

      flushMenu({ isAdmin: false, groups: [menu.groups[1]] });
      expect(texts('.nav-heading')).toEqual(['課程管理 Course']);
    });

    it('ignores an answer that arrives after logout', async () => {
      signIn();
      await render();
      const pending = http.expectOne(MENU_URL);
      element.querySelector<HTMLButtonElement>('.logout')!.click();
      await whenStable();
      detectChanges();

      expect(pending.cancelled).toBeTrue();
    });

    it('does not load the menu again when the user changes their name', async () => {
      signIn();
      await render();
      flushMenu();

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
      detectChanges();

      expect(alert()!.textContent).toContain('選單載入失敗');
      expect(alert()!.textContent).toContain('系統忙碌中');
      expect(texts('.nav-item')).toEqual([]);
      expect(texts('.user-name')).toEqual(['Helen']);

      retry().click();
      flushMenu();

      expect(alert()).toBeNull();
      expect(texts('.nav-item').length).toBe(3);
    });
  });

  it('shows the login page without the sidebar', async () => {
    await render('/login');
    expect(sessionStorage.getItem(PROFILE_KEY)).toBeNull();
    expect(element.querySelector('.sidebar')).toBeNull();
    expect(element.textContent).toContain('page');
  });
});
