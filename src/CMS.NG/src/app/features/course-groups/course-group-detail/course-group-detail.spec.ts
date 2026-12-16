import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { CourseGroupService } from '../../../core/services/course-group.service';
import { provideRowAuditStub } from '../../../core/testing/row-audit-stub';
import { CourseGroupDetail } from './course-group-detail';

describe('CourseGroupDetail', () => {
  let service: jasmine.SpyObj<CourseGroupService>;

  beforeEach(() => {
    service = jasmine.createSpyObj<CourseGroupService>('CourseGroupService', ['get']);
    TestBed.configureTestingModule({
      imports: [CourseGroupDetail],
      providers: [
        provideRowAuditStub(),
        provideRouter([]),
        { provide: CourseGroupService, useValue: service },
      ],
    });
  });

  const render = (): HTMLElement => {
    const fixture = TestBed.createComponent(CourseGroupDetail);
    fixture.componentRef.setInput('id', '29');
    fixture.detectChanges();
    return fixture.nativeElement;
  };
  const texts = (element: HTMLElement, selector: string) =>
    Array.from(element.querySelectorAll(selector)).map((item) => item.textContent);

  it('shows every field and the usage counts', () => {
    service.get.and.returnValue(
      of({ pkid: 29, description: '轉職培訓', courseCount: 13, partnerCourseGroupCount: 1 }),
    );
    const element = render();
    expect(service.get).toHaveBeenCalledOnceWith('29');
    expect(texts(element, 'dt')).toEqual(['主代碼', '群組名稱', '課程數', '合作廠商課程群組數']);
    expect(texts(element, 'dd')).toEqual(['29', '轉職培訓', '13', '1']);
    expect(element.textContent).toContain('編輯');
  });

  it('shows the error and no edit button when the group cannot be loaded', () => {
    service.get.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 404, error: { detail: '找不到課程群組' } })),
    );
    const text = render().textContent;
    expect(text).toContain('找不到課程群組');
    expect(text).not.toContain('編輯');
  });
});
