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

  it('shows 發布狀態 PublishStatus after it in the same group', () => {
    expect(element.querySelectorAll('.nav-heading').length).toBe(1);
    const link = element.querySelectorAll('.nav-item')[1];
    expect(link.textContent).toContain('發布狀態 PublishStatus');
    expect(link.getAttribute('href')).toBe('/publish-statuses');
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
