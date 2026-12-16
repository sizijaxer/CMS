import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { environment } from '@env/environment';

import { AuthService, LOGIN_URL, PROFILE_KEY } from '../services/auth.service';
import { signIn } from '../testing/fake-token';
import { authInterceptor } from './auth.interceptor';

describe('authInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let navigate: jasmine.Spy;

  const setUp = () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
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
});
