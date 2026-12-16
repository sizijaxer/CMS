import { provideHttpClient } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';

import { App } from './app';
import { PROFILE_KEY } from './core/services/auth.service';
import { signIn } from './core/testing/fake-token';

@Component({ template: 'page' })
class Page {}

describe('App', () => {
  let element: HTMLElement;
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
        provideNoopAnimations(),
        MessageService,
      ],
    });
    const fixture = TestBed.createComponent(App);
    element = fixture.nativeElement;
    detectChanges = () => fixture.detectChanges();
    whenStable = () => fixture.whenStable();
    await TestBed.inject(Router).navigateByUrl(url);
    detectChanges();
  };

  const texts = (selector: string) =>
    Array.from(element.querySelectorAll(selector)).map((item) => item.textContent!.trim());

  beforeEach(() => sessionStorage.clear());
  afterEach(() => sessionStorage.clear());

  describe('for an Admin', () => {
    beforeEach(async () => {
      signIn({ role: ['Admin', 'User'] });
      await render();
    });

    it('shows 角色 AppRole under 系統管理 Admin', () => {
      expect(element.querySelector('.nav-heading')!.textContent).toBe('系統管理 Admin');
      const link = element.querySelector('.nav-item')!;
      expect(link.textContent).toContain('角色 AppRole');
      expect(link.getAttribute('href')).toBe('/app-roles');
    });

    it('lists every page under its group', () => {
      expect(texts('.nav-heading')).toEqual(['系統管理 Admin', '課程管理 Course', '首頁 Home']);
      expect(texts('.nav-item')).toEqual([
        '角色 AppRole',
        '使用者 AppUser',
        '發布狀態 PublishStatus',
        '合作廠商 Partner',
        '課程群組 CourseGroup',
        '課程 Course',
        '上稿作業 FeaturedPromoItem',
      ]);
      const links = Array.from(element.querySelectorAll('.nav-item')).map((a) =>
        a.getAttribute('href'),
      );
      expect(links).toEqual([
        '/app-roles',
        '/app-users',
        '/publish-statuses',
        '/partners',
        '/course-groups',
        '/courses',
        '/featured-promo-items',
      ]);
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

  for (const roles of [['User'], [], 'Guest_1', ['admin']]) {
    it(`hides 系統管理 Admin for roles ${JSON.stringify(roles)}`, async () => {
      signIn({ role: roles });
      await render();

      expect(texts('.nav-heading')).toEqual(['課程管理 Course', '首頁 Home']);
      expect(texts('.nav-item')).not.toContain('角色 AppRole');
    });
  }

  it('hides 系統管理 Admin when the token has no role claim', async () => {
    signIn();
    await render();
    expect(texts('.nav-heading')).not.toContain('系統管理 Admin');
  });

  it('shows the login page without the sidebar', async () => {
    await render('/login');
    expect(sessionStorage.getItem(PROFILE_KEY)).toBeNull();
    expect(element.querySelector('.sidebar')).toBeNull();
    expect(element.textContent).toContain('page');
  });
});
