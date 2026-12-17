import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';

import { App } from '../../app';
import { authInterceptor } from '../../core/interceptors/auth.interceptor';
import { PROFILE_KEY, PROFILE_URL } from '../../core/services/auth.service';
import { MENU_URL } from '../../core/services/menu.service';
import { REPORT_KEY_URL } from '../../core/services/report-key.service';
import { signIn } from '../../core/testing/fake-token';
import { Profile } from './profile';

describe('Profile', () => {
  let fixture: ComponentFixture<App>;
  let element: HTMLElement;
  let backend: HttpTestingController;
  let add: jasmine.Spy;
  let token: string;

  /** The whole shell, on /profile, so a save can be checked in the sidebar too. */
  const render = async (roles: string[] = ['Admin', 'User']) => {
    token = signIn({ role: roles }).accessToken;
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([{ path: 'profile', component: Profile }]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        MessageService,
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    add = spyOn(TestBed.inject(MessageService), 'add');
    fixture = TestBed.createComponent(App);
    element = fixture.nativeElement;
    await TestBed.inject(Router).navigateByUrl('/profile');
    fixture.detectChanges();
    backend.expectOne(MENU_URL).flush({ isAdmin: false, groups: [] });
    backend
      .expectOne(REPORT_KEY_URL)
      .flush({ exists: false, createdTime: null, lastUsedTime: null });
  };

  const input = (id: string) => element.querySelector<HTMLInputElement>(`#${id}`)!;
  const saveButton = () =>
    element.querySelector<HTMLButtonElement>('app-profile button[type=submit]')!;
  const type = (value: string) => {
    input('userName').value = value;
    input('userName').dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const submit = () => {
    element.querySelector('app-profile form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  };
  const stored = () => JSON.parse(sessionStorage.getItem(PROFILE_KEY)!);

  beforeEach(() => sessionStorage.clear());
  afterEach(() => {
    backend.verify();
    sessionStorage.clear();
  });

  it('shows UserId and roles read-only, and UserName editable', async () => {
    await render();

    expect(input('userId').value).toBe('helen');
    expect(input('userId').readOnly).toBeTrue();
    expect(input('userId').disabled).toBeTrue();
    expect(input('userId').hasAttribute('formcontrolname')).toBeFalse();
    expect(input('userName').value).toBe('Helen');
    expect(input('userName').disabled).toBeFalse();

    const roles = Array.from(element.querySelectorAll('.roles p-tag')).map((t) =>
      t.textContent!.trim(),
    );
    expect(roles).toEqual(['Admin', 'User']);
    expect(element.querySelector('.roles input, .roles select, .roles button')).toBeNull();
  });

  it('shows （無） for a user without roles', async () => {
    await render([]);
    expect(element.querySelector('.roles')!.textContent).toContain('（無）');
  });

  it('saves the trimmed name and updates the shell and session storage', async () => {
    await render();
    expect(element.querySelector('.user-name')!.textContent).toBe('Helen');

    type('  Helen Chen  ');
    submit();
    const request = backend.expectOne(PROFILE_URL);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ userName: 'Helen Chen' });
    expect(request.request.headers.get('Authorization')).toBe(`Bearer ${token}`);
    request.flush({ userId: 'helen', userName: 'Helen Chen' });
    fixture.detectChanges();

    expect(element.querySelector('.user-name')!.textContent).toBe('Helen Chen');
    expect(stored()).toEqual({
      userId: 'helen',
      userName: 'Helen Chen',
      accessToken: token,
      mustChangePassword: false,
    });
    expect(input('userName').value).toBe('Helen Chen');
    expect(saveButton().disabled).toBeTrue();
    expect(add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success' }));
  });

  it('sends only the name, never a UserId or roles', async () => {
    await render();

    type('New');
    submit();
    const request = backend.expectOne(PROFILE_URL);
    expect(Object.keys(request.request.body)).toEqual(['userName']);
    request.flush({ userId: 'helen', userName: 'New' });
  });

  for (const value of ['', '   ']) {
    it(`does not save ${JSON.stringify(value)}`, async () => {
      await render();

      type(value);
      submit();

      backend.expectNone(PROFILE_URL);
      expect(element.querySelector('app-profile small.error')).not.toBeNull();
      expect(stored().userName).toBe('Helen');
    });
  }

  it('keeps the old name everywhere when the save fails', async () => {
    await render();

    type('New');
    submit();
    backend
      .expectOne(PROFILE_URL)
      .flush({ detail: '找不到使用者，或帳號已停用' }, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();

    expect(element.querySelector('.user-name')!.textContent).toBe('Helen');
    expect(stored().userName).toBe('Helen');
    expect(add).toHaveBeenCalledWith(
      jasmine.objectContaining({ severity: 'error', detail: '找不到使用者，或帳號已停用' }),
    );
  });

  it('shows one toast, not two, when the save fails with a 500', async () => {
    await render();

    type('New');
    submit();
    backend
      .expectOne(PROFILE_URL)
      .flush({ detail: '發生未預期的錯誤' }, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(add).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ severity: 'error', detail: '發生未預期的錯誤' }),
    );
    expect(saveButton().disabled).toBeFalse();
  });

  it('is linked from the user name in the sidebar', async () => {
    await render();
    const link = element.querySelector('.user-link')!;
    expect(link.getAttribute('href')).toBe('/profile');
    expect(link.getAttribute('aria-current')).toBe('page');
    expect(link.textContent).toContain('My Profile');
  });
});
