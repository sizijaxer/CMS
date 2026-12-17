import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { Course } from '../../../core/models/course';
import { CourseService } from '../../../core/services/course.service';
import { provideRowAuditStub } from '../../../core/testing/row-audit-stub';
import { CourseDetail } from './course-detail';

const COURSE: Course = {
  pkid: 29,
  displayOrder: 3,
  courseId: 'SEC-1',
  prodCourseId: 'SEC',
  title: 'Security+',
  partner: { pkid: 1, name: 'CompTIA' },
  courseGroup: { pkid: 2, description: '轉職培訓' },
  publishStatus: { pkid: 2, description: '上架中' },
  scheduleOn: '2026-01-05',
  scheduleOff: '2036-01-05',
  hour: 8,
  listPrice: 12500,
  learningCredit: 2.5,
  canRepeat: true,
  officialTitle: 'CompTIA Security+',
  friendlyUrl: 'security-plus',
  material: '教材',
  objective: '<script id="injected">alert(1)</script><b>目標</b>',
  target: null,
  prerequisites: null,
  outline: '第一行\n第二行',
  towardCertOrExam: null,
  note: null,
  otherInfo: null,
  certifications: [{ pkid: 1, title: 'Security+', partnerName: 'CompTIA' }],
  jobCategories: [
    { pkid: 1, description: '雲端技術' },
    { pkid: 2, description: '資訊安全' },
  ],
  faqCount: 2,
  relatedLinkCount: 1,
  hotCourseCount: 0,
};

describe('CourseDetail', () => {
  let service: jasmine.SpyObj<CourseService>;

  let print: jasmine.Spy;

  beforeEach(() => {
    jasmine.clock().install().mockDate(new Date(2026, 11, 17));
    print = spyOn(window, 'print');
    service = jasmine.createSpyObj<CourseService>('CourseService', ['get']);
    TestBed.configureTestingModule({
      imports: [CourseDetail],
      providers: [
        provideRowAuditStub(),
        provideRouter([]),
        { provide: CourseService, useValue: service },
      ],
    });
  });

  afterEach(() => jasmine.clock().uninstall());

  const render = (): HTMLElement => {
    const fixture = TestBed.createComponent(CourseDetail);
    fixture.componentRef.setInput('id', '29');
    fixture.detectChanges();
    return fixture.nativeElement;
  };
  const texts = (element: HTMLElement, selector: string) =>
    Array.from(element.querySelectorAll(selector)).map((item) => item.textContent!.trim());

  it('shows every field, formatted, with the links and counts', () => {
    service.get.and.returnValue(of(COURSE));
    const element = render();
    expect(service.get).toHaveBeenCalledOnceWith('29');

    const values = Object.fromEntries(
      texts(element, 'dt').map((label, i) => [label, texts(element, 'dd')[i]]),
    );
    expect(values).toEqual(
      jasmine.objectContaining({
        主代碼: '29',
        課程名稱: 'Security+',
        官方課程名稱: 'CompTIA Security+',
        簡介代碼: 'SEC-1',
        科目代碼: 'SEC',
        友善網址: 'security-plus',
        原廠: 'CompTIA',
        課程群組: '轉職培訓',
        上架狀態: '上架中',
        上架日期: '2026/01/05',
        下架日期: '2036/01/05',
        時數: '8',
        定價: '12,500',
        點數: '2.5',
        允許重聽: '是',
        教材: '教材',
        適合對象: '',
        課程問答: '2',
        相關連結: '1',
        熱門課程設定: '0',
      }),
    );
    expect(texts(element, '.tag')).toEqual(['CompTIA Security+', '雲端技術', '資訊安全']);
    expect(element.textContent).toContain('編輯');
  });

  it('links the partner, group and status, and keeps the line breaks of long text', () => {
    service.get.and.returnValue(of(COURSE));
    const element = render();
    const hrefs = Array.from(element.querySelectorAll('dd a')).map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/partners/1', '/course-groups/2', '/publish-statuses/2']);
    const outline = Array.from(element.querySelectorAll('.text')).find((d) =>
      d.textContent!.includes('第一行'),
    )!;
    expect(outline.textContent).toBe('第一行\n第二行');
  });

  it('shows stored markup as text and never runs it', () => {
    service.get.and.returnValue(of(COURSE));
    const element = render();
    expect(element.querySelector('#injected')).toBeNull();
    expect(element.querySelector('dd.text b')).toBeNull();
    expect(element.textContent).toContain('<script id="injected">alert(1)</script><b>目標</b>');
  });

  it('shows the QR code of the course page in 基本資料', () => {
    service.get.and.returnValue(of(COURSE));
    const card = Array.from(render().querySelectorAll('section.card')).find(
      (section) => section.querySelector('h2')!.textContent === '基本資料',
    )!;
    const qr = card.querySelector('app-course-qr-code')!;
    expect(qr.querySelector('canvas')).not.toBeNull();
    expect(qr.querySelector('figcaption a')!.getAttribute('href')).toBe(
      'https://www.uuu.com.tw/Course/Show/29/SEC-1',
    );
  });

  it('shows no group link for a course without a group', () => {
    service.get.and.returnValue(of({ ...COURSE, courseGroup: null }));
    const hrefs = Array.from(render().querySelectorAll('dd a')).map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/partners/1', '/publish-statuses/2']);
  });

  it('shows the error and no edit button when the course cannot be loaded', () => {
    service.get.and.returnValue(
      throwError(
        () => new HttpErrorResponse({ status: 404, error: { detail: '找不到課程「29」' } }),
      ),
    );
    const text = render().textContent;
    expect(text).toContain('找不到課程「29」');
    expect(text).not.toContain('編輯');
  });

  describe('匯出 PDF', () => {
    const exportButton = (element: HTMLElement) =>
      Array.from(element.querySelectorAll('button')).find((b) =>
        b.textContent!.includes('匯出 PDF'),
      );
    const hint = (element: HTMLElement) => texts(element, '.export-hint');

    it('prints once, with the sheet on the page, for a course on sale', () => {
      service.get.and.returnValue(of(COURSE));
      const element = render();
      const sheet = element.querySelector('app-course-print-sheet')!;
      expect(sheet.textContent).toContain('資料日期 As of 2026/12/17');
      expect(hint(element)).toEqual(['在列印視窗選擇「另存為 PDF」']);
      expect(print).not.toHaveBeenCalled();

      const button = exportButton(element)!;
      expect(button.disabled).toBeFalse();
      expect(button.type).toBe('button');
      button.click();
      expect(print).toHaveBeenCalledTimes(1);
    });

    it('is described by the line under it', () => {
      service.get.and.returnValue(of(COURSE));
      const element = render();
      const id = exportButton(element)!.getAttribute('aria-describedby')!;
      expect(element.querySelector('#' + id)!.className).toContain('export-hint');
    });

    const blocked: [name: string, changes: Partial<Course>, reason: string][] = [
      ['not 上架中', { publishStatus: { pkid: 1, description: '草稿' } }, '上架狀態為「草稿」'],
      ['not on sale yet', { scheduleOn: '2026-12-18' }, '上架日期 2026/12/18 尚未到'],
      ['no longer on sale', { scheduleOff: '2026-12-16' }, '已過下架日期 2026/12/16'],
    ];
    for (const [name, changes, reason] of blocked) {
      it(`is disabled, with the reason and no sheet, for a course ${name}`, () => {
        service.get.and.returnValue(of({ ...COURSE, ...changes }));
        const element = render();
        expect(exportButton(element)!.disabled).toBeTrue();
        expect(hint(element).length).toBe(1);
        expect(hint(element)[0]).toContain(reason);
        expect(element.querySelector('app-course-print-sheet')).toBeNull();
      });
    }

    it('is not there when the course cannot be loaded', () => {
      service.get.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      const element = render();
      expect(exportButton(element)).toBeUndefined();
      expect(hint(element)).toEqual([]);
      expect(element.querySelector('app-course-print-sheet')).toBeNull();
    });
  });
});
