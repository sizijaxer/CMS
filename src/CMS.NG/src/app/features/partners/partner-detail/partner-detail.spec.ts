import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { PartnerService } from '../../../core/services/partner.service';
import { provideRowAuditStub } from '../../../core/testing/row-audit-stub';
import { PartnerDetail } from './partner-detail';

describe('PartnerDetail', () => {
  let service: jasmine.SpyObj<PartnerService>;

  beforeEach(() => {
    service = jasmine.createSpyObj<PartnerService>('PartnerService', ['get']);
    TestBed.configureTestingModule({
      imports: [PartnerDetail],
      providers: [
        provideRowAuditStub(),
        provideRouter([]),
        { provide: PartnerService, useValue: service },
      ],
    });
  });

  const render = (): HTMLElement => {
    const fixture = TestBed.createComponent(PartnerDetail);
    fixture.componentRef.setInput('id', '61');
    fixture.detectChanges();
    return fixture.nativeElement;
  };
  const texts = (element: HTMLElement, selector: string) =>
    Array.from(element.querySelectorAll(selector)).map((item) => item.textContent);

  it('shows every field', () => {
    service.get.and.returnValue(
      of({
        pkid: 61,
        name: '恆逸Office商業應用',
        appKey: 'Office',
        nameOnPartnerMenu: '恆逸Office商業應用',
        nameOnCourseDetailPage: 'Office商業應用',
        displayOrder: 501,
        imageFilename: null,
      }),
    );
    const element = render();
    expect(service.get).toHaveBeenCalledOnceWith('61');
    expect(texts(element, 'dt')).toEqual([
      '主代碼',
      '廠商名稱',
      '關鍵字',
      '選單顯示名稱',
      '課程頁顯示名稱',
      '顯示順序',
      '圖片檔名',
    ]);
    expect(texts(element, 'dd')).toEqual([
      '61',
      '恆逸Office商業應用',
      'Office',
      '恆逸Office商業應用',
      'Office商業應用',
      '501',
      '—',
    ]);
    expect(element.textContent).toContain('編輯');
  });

  it('shows the error and no edit button when the partner cannot be loaded', () => {
    service.get.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 404, error: { detail: '找不到合作廠商' } })),
    );
    const text = render().textContent;
    expect(text).toContain('找不到合作廠商');
    expect(text).not.toContain('編輯');
  });
});
