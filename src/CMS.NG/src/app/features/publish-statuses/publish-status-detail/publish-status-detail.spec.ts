import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { PublishStatusService } from '../../../core/services/publish-status.service';
import { provideRowAuditStub } from '../../../core/testing/row-audit-stub';
import { PublishStatusDetail } from './publish-status-detail';

describe('PublishStatusDetail', () => {
  let service: jasmine.SpyObj<PublishStatusService>;

  beforeEach(() => {
    service = jasmine.createSpyObj<PublishStatusService>('PublishStatusService', ['get']);
    TestBed.configureTestingModule({
      imports: [PublishStatusDetail],
      providers: [
        provideRowAuditStub(),
        provideRouter([]),
        { provide: PublishStatusService, useValue: service },
      ],
    });
  });

  const render = (): HTMLElement => {
    const fixture = TestBed.createComponent(PublishStatusDetail);
    fixture.componentRef.setInput('id', '2');
    fixture.detectChanges();
    return fixture.nativeElement;
  };

  it('shows every field', () => {
    service.get.and.returnValue(
      of({
        pkid: 2,
        description: '上架中',
        isDraft: false,
        isPublished: true,
        isDiscontinued: false,
      }),
    );
    const element = render();
    expect(service.get).toHaveBeenCalledOnceWith('2');
    const texts = (selector: string) =>
      Array.from(element.querySelectorAll(selector)).map((item) => item.textContent);
    expect(texts('dt')).toEqual(['主代碼', '狀態說明', '草稿', '已發布', '已下架']);
    expect(texts('dd')).toEqual(['2', '上架中', '否', '是', '否']);
    expect(element.textContent).toContain('編輯');
  });

  it('shows the error and no edit button when the status cannot be loaded', () => {
    service.get.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 404, error: { detail: '找不到發布狀態' } })),
    );
    const text = render().textContent;
    expect(text).toContain('找不到發布狀態');
    expect(text).not.toContain('編輯');
    expect(text).not.toContain('異動紀錄');
  });

  it('shows the history badge of the status in the page header', () => {
    service.get.and.returnValue(
      of({
        pkid: 2,
        description: '上架中',
        isDraft: false,
        isPublished: true,
        isDiscontinued: false,
      }),
    );
    const badge = render().querySelector('.page-header app-row-audit-badge');
    expect(badge?.textContent).toContain('異動紀錄 History');
    expect(badge?.textContent).toContain('尚無紀錄 No history');
  });
});
