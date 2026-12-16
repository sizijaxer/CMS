import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '@env/environment';

import { FeaturedPromoItemService } from './featured-promo-item.service';
import { LookupService } from './lookup.service';

describe('FeaturedPromoItem data services', () => {
  const url = `${environment.apiUrl}/featured-promo-items`;
  const content = { promotionPkid: 3, topic: 'T', description: 'D' };
  let service: FeaturedPromoItemService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(FeaturedPromoItemService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('query POSTs the center and the week', () => {
    const query = { trainingCenterPkid: 1, weekOf: '2026-03-16' };
    let count = -1;
    service.query(query).subscribe((items) => (count = items.length));
    const call = http.expectOne({ method: 'POST', url: `${url}/query` });
    expect(call.request.body).toEqual(query);
    call.flush([]);
    expect(count).toBe(0);
  });

  it('create POSTs and update PUTs to the collection', () => {
    const created = { scheduleOn: '2026-03-16', trainingCenterPkid: 1, slot: 2, ...content };
    service.create(created).subscribe();
    const create = http.expectOne({ method: 'POST', url });
    expect(create.request.body).toEqual(created);
    create.flush({});

    service.update({ pkid: 9, ...content }).subscribe();
    const update = http.expectOne({ method: 'PUT', url });
    expect(update.request.body).toEqual({ pkid: 9, ...content });
    update.flush(null);
  });

  it('move PUTs the slot, and delete DELETEs the item', () => {
    service.move(9, 2).subscribe();
    const move = http.expectOne({ method: 'PUT', url: `${url}/9/slot` });
    expect(move.request.body).toEqual({ slot: 2 });
    move.flush(null);

    let deleted = false;
    service.delete(9).subscribe(() => (deleted = true));
    http.expectOne({ method: 'DELETE', url: `${url}/9` }).flush(null);
    expect(deleted).toBeTrue();
  });

  it('the lookups GET the centers, and the promotions by encoded PromoCode', () => {
    const lookups = TestBed.inject(LookupService);
    const counts: number[] = [];
    lookups.getTrainingCenters().subscribe((items) => counts.push(items.length));
    http.expectOne(`${environment.apiUrl}/lookups/training-centers`).flush([{}]);
    lookups.getPromotions('a&b+c').subscribe((items) => counts.push(items.length));
    http.expectOne(`${environment.apiUrl}/lookups/promotions?promoCode=a%26b%2Bc`).flush([{}, {}]);
    expect(counts).toEqual([1, 2]);
  });
});
