import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '@env/environment';

import { AppUserRequest } from '../models/app-user';
import { AppUserService } from './app-user.service';
import { LookupService } from './lookup.service';

describe('AppUser data services', () => {
  const url = `${environment.apiUrl}/app-users`;
  const request: AppUserRequest = {
    userId: 'nora',
    userName: 'Nora',
    isActive: true,
    roleIds: ['Admin'],
  };
  let service: AppUserService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AppUserService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('getAll GETs the collection', () => {
    let count = -1;
    service.getAll().subscribe((users) => (count = users.length));
    http.expectOne({ method: 'GET', url }).flush([]);
    expect(count).toBe(0);
  });

  it('query POSTs the filters', () => {
    const query = { keyword: 'nor', isActive: true, roleId: 'Admin' };
    service.query(query).subscribe();
    const call = http.expectOne({ method: 'POST', url: `${url}/query` });
    expect(call.request.body).toEqual(query);
    call.flush([]);
  });

  it('get and delete encode the string key', () => {
    service.get('a b?#').subscribe();
    http.expectOne({ method: 'GET', url: `${url}/a%20b%3F%23` }).flush({});
    service.delete('a b?#').subscribe();
    http.expectOne({ method: 'DELETE', url: `${url}/a%20b%3F%23` }).flush(null);
  });

  it('create POSTs and update PUTs to the collection, with nothing about passwords in the body', () => {
    service.create(request).subscribe();
    const create = http.expectOne({ method: 'POST', url });
    expect(create.request.body).toEqual(request);
    expect(JSON.stringify(create.request.body)).not.toMatch(/password/i);
    create.flush({});

    service.update(request).subscribe();
    const update = http.expectOne({ method: 'PUT', url });
    expect(update.request.body).toEqual(request);
    update.flush(null);
  });

  it('getAppRoles GETs the role lookup', () => {
    TestBed.inject(LookupService).getAppRoles().subscribe();
    http.expectOne({ method: 'GET', url: `${environment.apiUrl}/lookups/app-roles` }).flush([]);
  });
});
