import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import Aura from '@primeuix/themes/aura';
import { MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';
import { of, throwError } from 'rxjs';

import { Course, CourseListItem } from '../../../core/models/course';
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
    service = jasmine.createSpyObj<CourseService>('CourseService', [
      'query',
      'delete',
      'get',
      'update',
    ]);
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
    lookups.getPublishStatuses.and.returnValue(
      of([
        { pkid: 2, description: '上架中' },
        { pkid: 3, description: '已下架' },
      ]),
    );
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
    input.value = value;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('change', { bubbles: true })); // sent by the browser on leaving the field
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

  describe('in-place editing', () => {
    // Rows, sorted by 顯示順序: 0 is course 3 (MOS 全方位), 1 is course 1 (Security+).
    // Columns: 0 主代碼, 1 顯示順序, 2 簡介代碼, 3 科目代碼, 4 課程名稱, 5 原廠, 6 課程群組,
    // 7 上架狀態, 8 上架日期, 9 下架日期, 10 時數, 11 定價, 12 點數, 13 允許重聽.
    const full: Course = {
      ...course(3, 'MOS 全方位', { partner: { pkid: 2, name: 'Office' }, displayOrder: 0 }),
      officialTitle: null,
      friendlyUrl: 'mos',
      material: null,
      objective: '<p>目標</p>',
      target: null,
      prerequisites: null,
      outline: '<ol><li>Word</li></ol>',
      towardCertOrExam: null,
      note: null,
      otherInfo: null,
      certifications: [{ pkid: 7, title: 'MOS Word', partnerName: 'Office' }],
      jobCategories: [{ pkid: 4, description: '行政' }],
      faqCount: 0,
      relatedLinkCount: 0,
      hotCourseCount: 0,
    };

    const cell = (row: number, col: number) =>
      fixture.nativeElement.querySelectorAll('tbody tr')[row].children[col] as HTMLElement;
    const editor = (row: number, col: number) =>
      cell(row, col).querySelector<HTMLInputElement>('input');
    const dblclick = async (row: number, col: number) => {
      cell(row, col).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      await settle();
    };
    const enter = async (row: number, col: number, value: string) => {
      const input = editor(row, col)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      await settle();
    };
    /** Moves focus out of the cell, as clicking elsewhere does. */
    const blur = async (row: number, col: number) => {
      const input = editor(row, col)!;
      if (document.activeElement === input) input.blur();
      else input.dispatchEvent(new FocusEvent('blur'));
      await settle();
    };
    // PrimeNG's date picker reads keyCode.
    const key = async (row: number, col: number, name: 'Escape' | 'Enter') => {
      const keyCode = name === 'Escape' ? 27 : 13;
      editor(row, col)!.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: name,
          code: name,
          keyCode,
          bubbles: true,
          cancelable: true,
        }),
      );
      await settle();
    };
    const error = (row: number, col: number) =>
      cell(row, col).querySelector('.error')?.textContent!.trim() ?? null;
    /** Enters a value and leaves the cell. */
    const change = async (row: number, col: number, value: string) => {
      await dblclick(row, col);
      await enter(row, col, value);
      await blur(row, col);
    };
    /** A date editor: its calendar opens on focus, so close it (Escape) before leaving. */
    const changeDate = async (row: number, col: number, value: string) => {
      await dblclick(row, col);
      await enter(row, col, value);
      await key(row, col, 'Escape');
      await blur(row, col);
    };

    beforeEach(() => {
      service.get.and.returnValue(of(full));
      service.update.and.returnValue(of(undefined));
    });

    it('opens an editor on double-click, not on a single click', async () => {
      await render();
      cell(0, 4).click();
      await settle();
      expect(editor(0, 4)).toBeNull();

      await dblclick(0, 4);
      expect(editor(0, 4)!.value).toBe('MOS 全方位');
      expect(document.activeElement).toBe(editor(0, 4));
    });

    it('uses an editor that matches each column', async () => {
      await render();
      const editors: [number, string][] = [
        [1, 'input[type=number]'],
        [3, 'input[pInputText]:not([type=number])'],
        [4, 'input[pInputText]:not([type=number])'],
        [7, 'p-select'],
        [8, 'p-datepicker'],
        [9, 'p-datepicker'],
        [10, 'input[type=number]'],
        [11, 'input[type=number]'],
        [12, 'input[type=number]'],
        [13, 'p-checkbox'],
      ];
      for (const [col, selector] of editors) {
        await dblclick(0, col);
        expect(cell(0, col).querySelector(selector)).withContext(`column ${col}`).not.toBeNull();
        cell(0, col).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await settle();
        expect(cell(0, col).querySelector(selector)).withContext(`column ${col}`).toBeNull();
      }
      expect(service.update).not.toHaveBeenCalled();
    });

    it('keeps the column widths while a cell is edited, with or without an error', async () => {
      // The widths depend on the editors' styling, so use the app's theme.
      TestBed.configureTestingModule({
        providers: [
          providePrimeNG({ theme: { preset: Aura, options: { darkModeSelector: false } } }),
        ],
      });
      await render();
      const widths = () =>
        Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('thead th')).map((th) =>
          Math.round(th.getBoundingClientRect().width),
        );
      const before = widths();

      for (const col of [1, 3, 4, 7, 8, 9, 10, 11, 12, 13]) {
        await dblclick(0, col);
        expect(fixture.nativeElement.querySelector('td.editing')).not.toBeNull();
        expect(widths()).withContext(`editing column ${col}`).toEqual(before);
        cell(0, col).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await settle();
      }

      await change(0, 10, '-1');
      expect(error(0, 10)).toBe('時數不可為負數');
      expect(widths()).withContext('with an error').toEqual(before);
    });

    it('does not edit 主代碼, 簡介代碼, 原廠 or 課程群組', async () => {
      await render();
      for (const col of [0, 2, 5, 6]) {
        await dblclick(0, col);
        expect(cell(0, col).querySelector('input, p-select, p-datepicker'))
          .withContext(`column ${col}`)
          .toBeNull();
      }
      expect(fixture.nativeElement.querySelector('td.editing')).toBeNull();
    });

    it('saves the whole course with the change when the editor loses focus', async () => {
      await render();
      await change(0, 4, '  MOS 2026 ');

      expect(service.get).toHaveBeenCalledOnceWith('3');
      expect(service.update).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({
          pkid: 3,
          title: 'MOS 2026',
          courseId: 'ID-3',
          partnerPkid: 2,
          courseGroupPkid: 2,
          publishStatusPkid: 2,
          objective: '<p>目標</p>',
          outline: '<ol><li>Word</li></ol>',
          certificationPkids: [7],
          jobCategoryPkids: [4],
        }),
      );
      expect(editor(0, 4)).toBeNull();
      expect(cell(0, 4).textContent!.trim()).toBe('MOS 2026');
      expect(messages.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ severity: 'success', detail: 'MOS 2026' }),
      );
    });

    it('saves numbers, dates and the check box in their API form', async () => {
      await render();
      await change(0, 12, '3.5');
      expect(service.update.calls.mostRecent().args[0].learningCredit).toBe(3.5);

      await changeDate(0, 9, '2030/06/30');
      expect(service.update.calls.mostRecent().args[0].scheduleOff).toBe('2030-06-30');
      expect(cell(0, 9).textContent!.trim()).toBe('2030/06/30');

      await dblclick(1, 13); // Security+: 否
      editor(1, 13)!.click();
      await blur(1, 13);
      expect(service.update.calls.mostRecent().args[0].canRepeat).toBeTrue();
      expect(cell(1, 13).textContent!.trim()).toBe('是');
      expect(service.update).toHaveBeenCalledTimes(3);
    });

    it('does not save when the value is unchanged', async () => {
      await render();
      await change(0, 10, '8');
      expect(editor(0, 10)).toBeNull();
      expect(service.update).not.toHaveBeenCalled();
    });

    it('keeps a required field from being cleared', async () => {
      await render();
      await change(0, 4, '   ');
      expect(error(0, 4)).toBe('課程名稱為必填');
      expect(editor(0, 4)).not.toBeNull();

      await key(0, 4, 'Escape');
      await change(0, 3, '');
      expect(error(0, 3)).toBe('科目代碼為必填');
      expect(service.update).not.toHaveBeenCalled();
    });

    it('accepts only valid, non-negative numbers', async () => {
      await render();
      const cases: [number, string, string][] = [
        [10, '-1', '時數不可為負數'],
        [10, '', '時數須為數字'],
        [10, '1.5', '時數須為整數'],
        [11, '-100', '定價不可為負數'],
        [11, '99.9', '定價須為整數'],
        [12, '-0.5', '點數不可為負數'],
        [12, '0.25', '點數最多 1 位小數'],
        [12, '', '點數須為數字'],
        [1, '2.5', '顯示順序須為整數'],
      ];
      for (const [col, value, message] of cases) {
        await change(0, col, value);
        expect(error(0, col)).withContext(`${col}: "${value}"`).toBe(message);
        expect(editor(0, col)).withContext(`${col}: "${value}"`).not.toBeNull();
        await key(0, col, 'Escape');
      }
      expect(service.update).not.toHaveBeenCalled();
    });

    it('requires a valid date, with 上架日期 not after 下架日期', async () => {
      await render();
      await changeDate(0, 8, '');
      expect(error(0, 8)).toBe('請輸入有效的上架日期');
      await key(0, 8, 'Escape');

      await changeDate(0, 8, '2036/01/06');
      expect(error(0, 8)).toBe('上架日期不可晚於下架日期');
      await key(0, 8, 'Escape');

      await changeDate(0, 9, '2026/01/04');
      expect(error(0, 9)).toBe('下架日期不可早於上架日期');
      await key(0, 9, 'Escape');
      expect(service.update).not.toHaveBeenCalled();

      // The same day for both is allowed.
      await changeDate(0, 9, '2026/01/05');
      expect(error(0, 9)).toBeNull();
      expect(service.update.calls.mostRecent().args[0].scheduleOff).toBe('2026-01-05');
    });

    it('does not open another cell while one is invalid', async () => {
      await render();
      await change(0, 10, '-1');
      await dblclick(0, 11);
      expect(editor(0, 11)).toBeNull();
      expect(editor(0, 10)).not.toBeNull();
    });

    it('reverts the cell and shows why when the save fails', async () => {
      service.update.and.returnValue(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 400,
              error: { errors: { ProdCourseId: ['科目代碼不可超過 50 位元組'] } },
            }),
        ),
      );
      await render();
      await change(0, 3, 'NEW-CODE');

      expect(service.update).toHaveBeenCalledTimes(1);
      expect(cell(0, 3).textContent!.trim()).toBe('P-3');
      expect(messages.add).toHaveBeenCalledWith(
        jasmine.objectContaining({
          severity: 'error',
          summary: '儲存失敗',
          detail: '科目代碼不可超過 50 位元組',
        }),
      );
    });

    it('reverts when the course cannot be read before saving', async () => {
      service.get.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      await render();
      await change(0, 10, '16');
      expect(service.update).not.toHaveBeenCalled();
      expect(cell(0, 10).textContent!.trim()).toBe('8');
      expect(messages.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error' }));
    });
  });

  it('reports a failed load', async () => {
    service.query.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    await render();
    expect(messages.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error' }));
    expect(fixture.nativeElement.textContent).toContain('查無資料');
  });
});
