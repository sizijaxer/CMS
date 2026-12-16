import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '@env/environment';

import { MenuGroupService } from './menu-group.service';

describe('MenuGroupService', () => {
  const url = `${environment.apiUrl}/menu-groups`;

  it('calls the menu group API', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const service = TestBed.inject(MenuGroupService);
    const http = TestBed.inject(HttpTestingController);
    const labels = { labelZh: '報表', labelEn: 'Reports' };

    service.getAll().subscribe();
    http.expectOne({ method: 'GET', url }).flush([]);

    service.get(4).subscribe();
    http.expectOne({ method: 'GET', url: `${url}/4` });

    service.create(labels).subscribe();
    expect(http.expectOne({ method: 'POST', url }).request.body).toEqual(labels);

    service.update({ pkid: 4, ...labels }).subscribe();
    expect(http.expectOne({ method: 'PUT', url }).request.body).toEqual({ pkid: 4, ...labels });

    service.move(4, 'up').subscribe();
    expect(http.expectOne({ method: 'PUT', url: `${url}/4/move` }).request.body).toEqual({
      direction: 'up',
    });

    service.delete(4).subscribe();
    http.expectOne({ method: 'DELETE', url: `${url}/4` });
    http.verify();
  });
});
