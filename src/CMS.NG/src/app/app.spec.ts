import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';

import { App } from './app';

describe('App', () => {
  let element: HTMLElement;
  let detectChanges: () => void;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([]), provideNoopAnimations(), MessageService],
    });
    const fixture = TestBed.createComponent(App);
    element = fixture.nativeElement;
    detectChanges = () => fixture.detectChanges();
    detectChanges();
  });

  it('shows 角色 AppRole under 系統管理 Admin', () => {
    expect(element.querySelector('.nav-heading')!.textContent).toBe('系統管理 Admin');
    const link = element.querySelector('.nav-item')!;
    expect(link.textContent).toContain('角色 AppRole');
    expect(link.getAttribute('href')).toBe('/app-roles');
  });

  it('lists every page under its group', () => {
    const texts = (selector: string) =>
      Array.from(element.querySelectorAll(selector)).map((item) => item.textContent!.trim());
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
});
