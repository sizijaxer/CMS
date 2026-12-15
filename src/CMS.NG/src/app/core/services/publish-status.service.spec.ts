import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '@env/environment';

import { PublishStatusRequest } from '../models/publish-status';
import { LookupService } from './lookup.service';
import { PublishStatusService } from './publish-status.service';

describe('PublishStatus data services', () => {
  const url = `${environment.apiUrl}/publish-statuses`;
  const request: PublishStatusRequest = {
    pkid: 4,
    description: '審核中',
    isDraft: true,
    isPublished: false,
    isDiscontinued: false,
  };
  let service: PublishStatusService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(PublishStatusService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('getAll GETs the collection', () => {
    let count = -1;
    service.getAll().subscribe((statuses) => (count = statuses.length));
    http.expectOne({ method: 'GET', url }).flush([]);
    expect(count).toBe(0);
  });

  it('query POSTs the filters', () => {
    const query = { keyword: '架', isDraft: null, isPublished: true, isDiscontinued: false };
    service.query(query).subscribe();
    const call = http.expectOne({ method: 'POST', url: `${url}/query` });
    expect(call.request.body).toEqual(query);
    call.flush([]);
  });

  it('get and delete put the key in the URL', () => {
    service.get('4').subscribe();
    http.expectOne({ method: 'GET', url: `${url}/4` }).flush({});
    service.get('a/b').subscribe();
    http.expectOne({ method: 'GET', url: `${url}/a%2Fb` }).flush({});
    service.delete(0).subscribe();
    http.expectOne({ method: 'DELETE', url: `${url}/0` }).flush(null);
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

  it('getPublishStatuses GETs the lookup', () => {
    TestBed.inject(LookupService).getPublishStatuses().subscribe();
    http
      .expectOne({ method: 'GET', url: `${environment.apiUrl}/lookups/publish-statuses` })
      .flush([]);
  });
});
