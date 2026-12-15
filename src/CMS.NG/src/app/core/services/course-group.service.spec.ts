import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '@env/environment';

import { CourseGroupRequest } from '../models/course-group';
import { CourseGroupService } from './course-group.service';
import { LookupService } from './lookup.service';

describe('CourseGroup data services', () => {
  const url = `${environment.apiUrl}/course-groups`;
  const request: CourseGroupRequest = { pkid: 0, description: '轉職培訓' };
  let service: CourseGroupService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(CourseGroupService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('getAll GETs the collection', () => {
    let count = -1;
    service.getAll().subscribe((groups) => (count = groups.length));
    http.expectOne({ method: 'GET', url }).flush([]);
    expect(count).toBe(0);
  });

  it('query POSTs the filters', () => {
    service.query({ keyword: 'Oracle' }).subscribe();
    const call = http.expectOne({ method: 'POST', url: `${url}/query` });
    expect(call.request.body).toEqual({ keyword: 'Oracle' });
    call.flush([]);
  });

  it('get and delete put the key in the URL', () => {
    let groups = 0;
    service.get('29').subscribe(() => groups++);
    http.expectOne({ method: 'GET', url: `${url}/29` }).flush({});
    service.get('a/b').subscribe(() => groups++);
    http.expectOne({ method: 'GET', url: `${url}/a%2Fb` }).flush({});
    service.delete(29).subscribe();
    http.expectOne({ method: 'DELETE', url: `${url}/29` }).flush(null);
    expect(groups).toBe(2);
  });

  it('create POSTs and update PUTs to the collection with the request in the body', () => {
    let created = 0;
    service.create(request).subscribe((group) => (created = group.pkid));
    const create = http.expectOne({ method: 'POST', url });
    expect(create.request.body).toEqual(request);
    create.flush({
      pkid: 261,
      description: '轉職培訓',
      courseCount: 0,
      partnerCourseGroupCount: 0,
    });
    expect(created).toBe(261);

    service.update(request).subscribe();
    const update = http.expectOne({ method: 'PUT', url });
    expect(update.request.body).toEqual(request);
    update.flush(null);
  });

  it('getCourseGroups GETs the lookup', () => {
    let count = -1;
    TestBed.inject(LookupService)
      .getCourseGroups()
      .subscribe((groups) => (count = groups.length));
    http.expectOne({ method: 'GET', url: `${environment.apiUrl}/lookups/course-groups` }).flush([]);
    expect(count).toBe(0);
  });
});
