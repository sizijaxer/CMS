import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '@env/environment';

import { MenuAuthorizationService } from './menu-authorization.service';

describe('MenuAuthorizationService', () => {
  const url = `${environment.apiUrl}/menu-authorizations`;

  it('GETs the grid and PUTs the changes', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const service = TestBed.inject(MenuAuthorizationService);
    const http = TestBed.inject(HttpTestingController);

    service.get().subscribe();
    http.expectOne({ method: 'GET', url }).flush({ roles: [], groups: [], assignments: [] });

    const request = { add: [{ roleId: 'User', menuItemPkid: 3 }], remove: [] };
    service.save(request).subscribe();
    const save = http.expectOne({ method: 'PUT', url });
    expect(save.request.body).toEqual(request);
    save.flush(null);
    http.verify();
  });
});
