import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';

import { CourseListItem } from '../../../core/models/course';
import { CourseService } from '../../../core/services/course.service';
import { LookupService } from '../../../core/services/lookup.service';
import { CourseList } from './course-list';

const course = (
  pkid: number,
  title: string,
  extra: Partial<CourseListItem> = {},
): CourseListItem => ({
  pkid,
  displayOrder: pkid,
  courseId: `ID-${pkid}`,
  prodCourseId: `P-${pkid}`,
  title,
  partner: { pkid: 1, name: 'CompTIA' },
  courseGroup: { pkid: 2, description: '轉職培訓' },
  publishStatus: { pkid: 2, description: '上架中' },
  scheduleOn: '2026-01-05',
  scheduleOff: '2036-01-05',
  hour: 8,
  listPrice: 12500,
  learningCredit: 2.5,
  canRepeat: true,
  ...extra,
});

const NO_FILTERS = {
  keyword: null,
  partnerPkid: null,
  courseGroupPkid: null,
  publishStatusPkid: null,
  scheduleOnFrom: null,
  scheduleOnTo: null,
  scheduleOffFrom: null,
  scheduleOffTo: null,
  canRepeat: null,
};

describe('CourseList', () => {
  let service: jasmine.SpyObj<CourseService>;
  let messages: jasmine.SpyObj<MessageService>;
  let fixture: ComponentFixture<CourseList>;

  beforeEach(() => {
    sessionStorage.clear();
    service = jasmine.createSpyObj<CourseService>('CourseService', ['query', 'delete']);
    service.query.and.returnValue(
      of([
        course(1, 'Security+', {
          courseGroup: null,
          canRepeat: false,
          listPrice: 0,
          learningCredit: 0,
        }),
        course(3, 'MOS 全方位', { partner: { pkid: 2, name: 'Office' }, displayOrder: 0 }),
      ]),
    );
    const lookups = jasmine.createSpyObj<LookupService>('LookupService', [
      'getPartners',
      'getCourseGroups',
      'getPublishStatuses',
    ]);
    lookups.getPartners.and.returnValue(
      of([
        { pkid: 1, name: 'CompTIA' },
        { pkid: 2, name: 'Office' },
      ]),
    );
    lookups.getCourseGroups.and.returnValue(of([{ pkid: 2, description: '轉職培訓' }]));
    lookups.getPublishStatuses.and.returnValue(of([{ pkid: 2, description: '上架中' }]));
    messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    TestBed.configureTestingModule({
      imports: [CourseList],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: CourseService, useValue: service },
        { provide: LookupService, useValue: lookups },
        { provide: MessageService, useValue: messages },
      ],
    });
  });

  afterEach(() => {
    fixture.destroy();
    sessionStorage.clear();
  });

  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const render = async () => {
    fixture = TestBed.createComponent(CourseList);
    await settle();
  };
  const column = (index: number) =>
    Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('tbody tr')).map((row) =>
      row.children[index].textContent!.trim(),
    );
  // Drawer, select options and dialog are attached outside the component's own element.
  const clickButton = async (text: string) => {
    const buttons = Array.from(document.querySelectorAll('button'));
    buttons.find((b) => (b.textContent!.trim() || b.ariaLabel) === text)!.click();
    await settle();
  };
  const choose = async (field: string, label: string) => {
    const select = document.querySelector<HTMLElement>(`#${field}`)!;
    select.click();
    await settle();
    const list = document.getElementById(select.getAttribute('aria-controls')!)!;
    const options = Array.from(list.querySelectorAll<HTMLElement>('[role=option]'));
    options.find((option) => option.textContent!.trim() === label)!.click();
    await settle();
  };
  const type = async (id: string, value: string) => {
    const input = document.querySelector<HTMLInputElement>(`#${id}`)!;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: '0' })); // the date picker parses typed text only after a key press
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  };
  const saved = (key: string) => JSON.parse(sessionStorage.getItem(`course-list-${key}`)!);

  it('loads without filters and shows the joined names, formatted', async () => {
    await render();
    expect(service.query).toHaveBeenCalledOnceWith(NO_FILTERS);
    // Sorted by 顯示順序 ascending.
    expect(column(0)).toEqual(['3', '1']);
    expect(column(2)).toEqual(['ID-3', 'ID-1']);
    expect(column(3)).toEqual(['P-3', 'P-1']);
    expect(column(4)).toEqual(['MOS 全方位', 'Security+']);
    expect(column(5)).toEqual(['Office', 'CompTIA']);
    expect(column(6)).toEqual(['轉職培訓', '']);
    expect(column(7)).toEqual(['上架中', '上架中']);
    expect(column(8)).toEqual(['2026/01/05', '2026/01/05']);
    expect(column(9)).toEqual(['2036/01/05', '2036/01/05']);
    expect(column(10)).toEqual(['8', '8']);
    expect(column(11)).toEqual(['12,500', '0']);
    expect(column(12)).toEqual(['2.5', '0.0']);
    expect(column(13)).toEqual(['是', '否']);
  });

  it('searches from the drawer and remembers the filters, with the dates as yyyy-MM-dd', async () => {
    await render();
    await clickButton('搜尋條件');
    await type('keyword', '  sec ');
    await choose('partnerPkid', 'CompTIA');
    await choose('courseGroupPkid', '轉職培訓');
    await choose('publishStatusPkid', '上架中');
    await choose('canRepeat', '否');
    await type('scheduleOnFrom', '2026/03/01');
    await type('scheduleOffTo', '2036/12/31');
    service.query.and.returnValue(of([course(1, 'Security+')]));
    await clickButton('搜尋');

    const filters = {
      keyword: 'sec',
      partnerPkid: 1,
      courseGroupPkid: 2,
      publishStatusPkid: 2,
      scheduleOnFrom: '2026-03-01',
      scheduleOnTo: null,
      scheduleOffFrom: null,
      scheduleOffTo: '2036-12-31',
      canRepeat: false,
    };
    expect(service.query.calls.mostRecent().args).toEqual([filters]);
    expect(saved('filters')).toEqual(filters);
    expect(column(4)).toEqual(['Security+']);
  });

  it('restores the filters into the drawer, and clears them', async () => {
    sessionStorage.setItem(
      'course-list-filters',
      JSON.stringify({ ...NO_FILTERS, keyword: 'ora', scheduleOnFrom: '2026-03-01' }),
    );
    await render();
    expect(service.query.calls.mostRecent().args[0]).toEqual({
      ...NO_FILTERS,
      keyword: 'ora',
      scheduleOnFrom: '2026-03-01',
    });

    await clickButton('搜尋條件2'); // label + count of active filters
    expect(document.querySelector<HTMLInputElement>('#keyword')!.value).toBe('ora');
    expect(document.querySelector<HTMLInputElement>('#scheduleOnFrom')!.value).toBe('2026/03/01');
    await clickButton('清除');
    expect(service.query.calls.mostRecent().args[0]).toEqual(NO_FILTERS);
    expect(saved('filters')).toEqual(NO_FILTERS);
  });

  it('remembers the sort order, sorting by a joined name', async () => {
    await render();
    const headers = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('th'));
    headers.find((th) => th.textContent!.includes('原廠'))!.click();
    await settle();
    expect(saved('sort')).toEqual({ sortField: 'partner.name', sortOrder: 1 });
    expect(column(5)).toEqual(['CompTIA', 'Office']);
  });

  it('restores the sort order and page', async () => {
    service.query.and.returnValue(
      of(Array.from({ length: 25 }, (_, i) => course(i + 1, `C${i + 1}`))),
    );
    sessionStorage.setItem('course-list-sort', '{"sortField":"pkid","sortOrder":-1}');
    sessionStorage.setItem('course-list-page', '{"first":10,"rows":10}');
    await render();
    expect(column(0)).toEqual(['15', '14', '13', '12', '11', '10', '9', '8', '7', '6']);
    expect(saved('page')).toEqual({ first: 10, rows: 10 });
  });

  it('falls back to the last page when the remembered one no longer exists', async () => {
    sessionStorage.setItem('course-list-page', '{"first":40,"rows":20}');
    await render();
    expect(column(0)).toEqual(['3', '1']);
  });

  it('links to the view, edit and add pages', async () => {
    await render();
    const navigated: string[] = [];
    spyOn(TestBed.inject(Router), 'navigateByUrl').and.callFake((url) => {
      navigated.push(url.toString());
      return Promise.resolve(true);
    });
    await clickButton('檢視 MOS 全方位');
    await clickButton('編輯 MOS 全方位');
    await clickButton('新增');
    expect(navigated).toEqual(['/courses/3', '/courses/3/edit', '/courses/new']);
  });

  it('deletes only after confirmation, then reloads', async () => {
    service.delete.and.returnValue(of(undefined));
    await render();

    await clickButton('刪除 MOS 全方位');
    expect(document.querySelector('.p-confirmdialog')!.textContent).toContain(
      '確定要刪除主代碼 3「MOS 全方位」',
    );
    expect(service.delete).not.toHaveBeenCalled();

    await clickButton('刪除');
    expect(service.delete).toHaveBeenCalledOnceWith(3);
    expect(service.query).toHaveBeenCalledTimes(2);
  });

  it('shows the title as text, never as HTML, in the confirmation', async () => {
    service.query.and.returnValue(of([course(9, '<b id="injected">粗體</b>')]));
    await render();
    await clickButton('刪除 <b id="injected">粗體</b>');
    expect(document.querySelector('#injected')).toBeNull();
    expect(document.querySelector('.p-confirmdialog')!.textContent).toContain(
      '<b id="injected">粗體</b>',
    );
  });

  it('shows why a delete was refused', async () => {
    service.delete.and.returnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: { detail: '課程「ID-3 MOS 全方位」仍有 2 則問答，無法刪除' },
          }),
      ),
    );
    await render();
    await clickButton('刪除 MOS 全方位');
    await clickButton('刪除');
    expect(messages.add).toHaveBeenCalledWith(
      jasmine.objectContaining({
        severity: 'error',
        detail: '課程「ID-3 MOS 全方位」仍有 2 則問答，無法刪除',
      }),
    );
    expect(service.query).toHaveBeenCalledTimes(1);
  });

  it('reports a failed load', async () => {
    service.query.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    await render();
    expect(messages.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error' }));
    expect(fixture.nativeElement.textContent).toContain('查無資料');
  });
});
