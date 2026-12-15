import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '@env/environment';

import { CourseRequest } from '../models/course';
import { CourseService } from './course.service';
import { LookupService } from './lookup.service';

describe('Course data services', () => {
  const url = `${environment.apiUrl}/courses`;
  const request = { pkid: 0, title: '課程' } as CourseRequest;
  let service: CourseService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(CourseService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('getAll GETs the collection', () => {
    let count = -1;
    service.getAll().subscribe((courses) => (count = courses.length));
    http.expectOne({ method: 'GET', url }).flush([]);
    expect(count).toBe(0);
  });

  it('query POSTs the filters', () => {
    const query = {
      keyword: 'a',
      partnerPkid: 1,
      courseGroupPkid: null,
      publishStatusPkid: null,
      scheduleOnFrom: '2026-01-01',
      scheduleOnTo: null,
      scheduleOffFrom: null,
      scheduleOffTo: null,
      canRepeat: false,
    };
    service.query(query).subscribe();
    const call = http.expectOne({ method: 'POST', url: `${url}/query` });
    expect(call.request.body).toEqual(query);
    call.flush([]);
  });

  it('get and delete put the key in the URL', () => {
    let courses = 0;
    service.get('29').subscribe(() => courses++);
    http.expectOne({ method: 'GET', url: `${url}/29` }).flush({});
    service.get('a/b').subscribe(() => courses++);
    http.expectOne({ method: 'GET', url: `${url}/a%2Fb` }).flush({});
    service.delete(29).subscribe();
    http.expectOne({ method: 'DELETE', url: `${url}/29` }).flush(null);
    expect(courses).toBe(2);
  });

  it('create POSTs and update PUTs to the collection with the request in the body', () => {
    let created = 0;
    service.create(request).subscribe((course) => (created = course.pkid));
    const create = http.expectOne({ method: 'POST', url });
    expect(create.request.body).toEqual(request);
    create.flush({ pkid: 3341 });
    expect(created).toBe(3341);

    service.update(request).subscribe();
    const update = http.expectOne({ method: 'PUT', url });
    expect(update.request.body).toEqual(request);
    update.flush(null);
  });

  it('the certification and job category lookups GET their lists', () => {
    const lookups = TestBed.inject(LookupService);
    const counts: number[] = [];
    lookups.getCertifications().subscribe((items) => counts.push(items.length));
    lookups.getJobCategories().subscribe((items) => counts.push(items.length));
    http
      .expectOne({ method: 'GET', url: `${environment.apiUrl}/lookups/certifications` })
      .flush([{}]);
    http
      .expectOne({ method: 'GET', url: `${environment.apiUrl}/lookups/job-categories` })
      .flush([{}, {}]);
    expect(counts).toEqual([1, 2]);
  });
});
