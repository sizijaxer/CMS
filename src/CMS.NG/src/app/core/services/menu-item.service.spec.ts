import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '@env/environment';

import { LookupService } from './lookup.service';
import { MenuItemService } from './menu-item.service';

describe('MenuItemService', () => {
  const url = `${environment.apiUrl}/menu-items`;

  it('calls the menu item API and the page list', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const service = TestBed.inject(MenuItemService);
    const http = TestBed.inject(HttpTestingController);
    const item = {
      menuGroupPkid: 2,
      labelZh: '課程',
      labelEn: 'Course',
      route: '/courses',
      icon: 'pi-book',
    };

    service.get(4).subscribe();
    http.expectOne({ method: 'GET', url: `${url}/4` });

    service.create(item).subscribe();
    expect(http.expectOne({ method: 'POST', url }).request.body).toEqual(item);

    service.update({ pkid: 4, ...item }).subscribe();
    expect(http.expectOne({ method: 'PUT', url }).request.body).toEqual({ pkid: 4, ...item });

    service.move(4, 'up').subscribe();
    expect(http.expectOne({ method: 'PUT', url: `${url}/4/move` }).request.body).toEqual({
      direction: 'up',
    });

    service.delete(4).subscribe();
    http.expectOne({ method: 'DELETE', url: `${url}/4` });

    TestBed.inject(LookupService).getMenuPages().subscribe();
    http.expectOne({ method: 'GET', url: `${environment.apiUrl}/lookups/menu-pages` });
    http.verify();
  });
});
