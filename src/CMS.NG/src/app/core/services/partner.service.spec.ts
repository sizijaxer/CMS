import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '@env/environment';

import { PartnerRequest } from '../models/partner';
import { LookupService } from './lookup.service';
import { PartnerService } from './partner.service';

describe('Partner data services', () => {
  const url = `${environment.apiUrl}/partners`;
  const request: PartnerRequest = {
    pkid: 0,
    name: 'CompTIA',
    appKey: 'CompTIA',
    nameOnPartnerMenu: 'CompTIA',
    nameOnCourseDetailPage: 'CompTIA',
    displayOrder: 3,
    imageFilename: null,
  };
  let service: PartnerService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(PartnerService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('getAll GETs the collection', () => {
    let count = -1;
    service.getAll().subscribe((partners) => (count = partners.length));
    http.expectOne({ method: 'GET', url }).flush([]);
    expect(count).toBe(0);
  });

  it('query POSTs the filters', () => {
    service.query({ keyword: 'Office' }).subscribe();
    const call = http.expectOne({ method: 'POST', url: `${url}/query` });
    expect(call.request.body).toEqual({ keyword: 'Office' });
    call.flush([]);
  });

  it('get and delete put the key in the URL', () => {
    let partners = 0;
    service.get('12').subscribe(() => partners++);
    http.expectOne({ method: 'GET', url: `${url}/12` }).flush({});
    service.get('a/b').subscribe(() => partners++);
    http.expectOne({ method: 'GET', url: `${url}/a%2Fb` }).flush({});
    service.delete(12).subscribe();
    http.expectOne({ method: 'DELETE', url: `${url}/12` }).flush(null);
    expect(partners).toBe(2);
  });

  it('create POSTs and update PUTs to the collection with the request in the body', () => {
    let created = 0;
    service.create(request).subscribe((partner) => (created = partner.pkid));
    const create = http.expectOne({ method: 'POST', url });
    expect(create.request.body).toEqual(request);
    create.flush({ ...request, pkid: 67 });
    expect(created).toBe(67);

    service.update(request).subscribe();
    const update = http.expectOne({ method: 'PUT', url });
    expect(update.request.body).toEqual(request);
    update.flush(null);
  });

  it('getPartners GETs the lookup', () => {
    let count = -1;
    TestBed.inject(LookupService)
      .getPartners()
      .subscribe((partners) => (count = partners.length));
    http.expectOne({ method: 'GET', url: `${environment.apiUrl}/lookups/partners` }).flush([]);
    expect(count).toBe(0);
  });
});
