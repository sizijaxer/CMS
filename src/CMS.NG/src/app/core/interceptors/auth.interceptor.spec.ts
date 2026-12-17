import {
  HttpClient,
  HttpErrorResponse,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { environment } from '@env/environment';
import { MessageService } from 'primeng/api';

import { AuthService, LOGIN_URL, PROFILE_KEY } from '../services/auth.service';
import { signIn } from '../testing/fake-token';
import { authInterceptor } from './auth.interceptor';

describe('authInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let navigate: jasmine.Spy;
  let toast: jasmine.Spy;

  const setUp = () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        MessageService,
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    toast = spyOn(TestBed.inject(MessageService), 'add');
  };

  beforeEach(() => sessionStorage.clear());
  afterEach(() => {
    backend.verify();
    sessionStorage.clear();
  });

  it('attaches the stored token as a Bearer header to API requests', () => {
    const profile = signIn();
    setUp();

    http.get(`${environment.apiUrl}/app-roles`).subscribe();

    const request = backend.expectOne(`${environment.apiUrl}/app-roles`);
    expect(request.request.headers.get('Authorization')).toBe(`Bearer ${profile.accessToken}`);
    request.flush([]);
  });

  it('sends no header without a token', () => {
    setUp();

    http.get(`${environment.apiUrl}/app-roles`).subscribe();

    const request = backend.expectOne(`${environment.apiUrl}/app-roles`);
    expect(request.request.headers.has('Authorization')).toBeFalse();
    request.flush([]);
  });

  it('never sends the token to another host', () => {
    signIn();
    setUp();

    http.get('https://example.com/data').subscribe();

    const request = backend.expectOne('https://example.com/data');
    expect(request.request.headers.has('Authorization')).toBeFalse();
    request.flush({});
  });

  it('on 401 clears session storage and goes to the login page', () => {
    signIn();
    sessionStorage.setItem('app-roles.filters', '{}');
    setUp();
    let failed = false;

    http.get(`${environment.apiUrl}/app-roles`).subscribe({ error: () => (failed = true) });
    backend
      .expectOne(`${environment.apiUrl}/app-roles`)
      .flush(null, { status: 401, statusText: 'Unauthorized' });

    expect(failed).toBeTrue();
    expect(sessionStorage.length).toBe(0);
    expect(TestBed.inject(AuthService).profile()).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/login'], jasmine.anything());
    expect(toast).not.toHaveBeenCalled();
  });

  it('signs out once, when the page sends another request after the 401', () => {
    signIn();
    setUp();
    const url = `${environment.apiUrl}/app-roles`;

    http.get(url).subscribe({ error: () => http.get(url).subscribe({ error: () => undefined }) });
    backend.expectOne(url).flush(null, { status: 401, statusText: 'Unauthorized' });
    backend.expectOne(url).flush(null, { status: 401, statusText: 'Unauthorized' });

    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('leaves a 401 from login itself to the login page', () => {
    setUp();
    sessionStorage.setItem('other', '1');

    http.post(LOGIN_URL, {}).subscribe({ error: () => undefined });
    backend.expectOne(LOGIN_URL).flush(null, { status: 401, statusText: 'Unauthorized' });

    expect(sessionStorage.getItem('other')).toBe('1');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('keeps the session on other errors', () => {
    signIn();
    setUp();

    http.get(`${environment.apiUrl}/app-roles`).subscribe({ error: () => undefined });
    backend
      .expectOne(`${environment.apiUrl}/app-roles`)
      .flush(null, { status: 500, statusText: 'Server Error' });

    expect(sessionStorage.getItem(PROFILE_KEY)).not.toBeNull();
    expect(navigate).not.toHaveBeenCalled();
  });

  /** Sends a GET, answers it, and returns the error the caller got. */
  const fail = (url: string, status: number, body: object | string | null) => {
    let caught: unknown;
    http.get(url).subscribe({ error: (error: unknown) => (caught = error) });
    backend.expectOne(url).flush(body, { status, statusText: 'Failed' });
    return caught as HttpErrorResponse;
  };
  const api = `${environment.apiUrl}/app-roles`;

  it('on 500 shows one toast with the safe message and still fails the call', () => {
    signIn();
    setUp();

    const error = fail(api, 500, { status: 500, detail: '發生未預期的錯誤' });

    expect(error.status).toBe(500);
    expect(toast).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ severity: 'error', detail: '發生未預期的錯誤' }),
    );
    expect(navigate).not.toHaveBeenCalled();
  });

  it('shows its own message for a 5xx without a usable body, never the raw body', () => {
    setUp();

    fail(api, 502, '<html>Bad Gateway nginx</html>');

    expect(toast).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ detail: '發生未預期的錯誤，請稍後再試' }),
    );
  });

  it('leaves validation and business errors to the page', () => {
    setUp();

    expect(fail(api, 400, { errors: { RoleId: ['必填'] } }).error.errors.RoleId).toEqual(['必填']);
    for (const status of [403, 404, 409]) fail(api, status, { detail: 'x' });

    expect(toast).not.toHaveBeenCalled();
  });

  it('on 403 password_change_required keeps the session and goes to the change-password page', () => {
    signIn();
    setUp();

    const error = fail(api, 403, { code: 'password_change_required', detail: 'x' });
    fail(api, 403, { code: 'password_change_required', detail: 'x' });

    expect(error.status).toBe(403);
    expect(navigate).toHaveBeenCalledOnceWith(['/change-password'], { queryParams: {} });
    expect(JSON.parse(sessionStorage.getItem(PROFILE_KEY)!).mustChangePassword).toBeTrue();
    expect(toast).not.toHaveBeenCalled();
  });

  it('leaves any other 403 alone', () => {
    signIn();
    setUp();

    fail(api, 403, null);

    expect(navigate).not.toHaveBeenCalled();
    expect(TestBed.inject(AuthService).mustChangePassword()).toBeFalse();
  });

  it('ignores a 500 from another host', () => {
    setUp();

    fail('https://example.com/data', 500, null);

    expect(toast).not.toHaveBeenCalled();
  });
});
