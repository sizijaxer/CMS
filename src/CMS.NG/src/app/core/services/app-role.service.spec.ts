import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '@env/environment';

import { AppRoleRequest } from '../models/app-role';
import { AppRoleService } from './app-role.service';
import { LookupService } from './lookup.service';

describe('AppRole data services', () => {
  const url = `${environment.apiUrl}/app-roles`;
  const request: AppRoleRequest = {
    roleId: 'Editor',
    roleName: '編輯',
    permissionLevel: 50,
    description: null,
    userIds: ['helen'],
  };
  let service: AppRoleService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AppRoleService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('getAll GETs the collection', () => {
    let count = -1;
    service.getAll().subscribe((roles) => (count = roles.length));
    http.expectOne({ method: 'GET', url }).flush([]);
    expect(count).toBe(0);
  });

  it('query POSTs the filters', () => {
    const query = { keyword: 'adm', permissionLevel: 1 };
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

  it('create POSTs and update PUTs to the collection with the key in the body', () => {
    service.create(request).subscribe();
    const create = http.expectOne({ method: 'POST', url });
    expect(create.request.body).toEqual(request);
    create.flush({});

    service.update(request).subscribe();
    const update = http.expectOne({ method: 'PUT', url });
    expect(update.request.body).toEqual(request);
    update.flush(null);
  });

  it('getAppUsers GETs the user lookup', () => {
    TestBed.inject(LookupService).getAppUsers().subscribe();
    http.expectOne({ method: 'GET', url: `${environment.apiUrl}/lookups/app-users` }).flush([]);
  });
});
