import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';

import { Course } from '../../../core/models/course';
import { CoursePrintSheet } from './course-print-sheet';

const COURSE: Course = {
  pkid: 29,
  displayOrder: 987,
  courseId: 'SEC-1',
  prodCourseId: 'PROD-X',
  title: 'Security+ 認證班',
  partner: { pkid: 1, name: 'CompTIA' },
  courseGroup: { pkid: 2, description: '轉職培訓' },
  publishStatus: { pkid: 2, description: '上架中' },
  scheduleOn: '2026-01-05',
  scheduleOff: '2036-02-06',
  hour: 40,
  listPrice: 12500,
  learningCredit: 7.5,
  canRepeat: true,
  officialTitle: 'CompTIA Security+',
  friendlyUrl: 'friendly-x',
  material: '原廠教材',
  objective: '<ul><li>目標一</li><li>目標二</li></ul>',
  target: '工程師',
  prerequisites: '網路基礎',
  outline: '第一章\n第二章',
  towardCertOrExam: '技能',
  note: '內部備註',
  otherInfo: '內部資訊',
  certifications: [
    { pkid: 1, title: 'Security+', partnerName: 'CompTIA' },
    { pkid: 2, title: 'CySA+', partnerName: 'CompTIA' },
  ],
  jobCategories: [
    { pkid: 1, description: '雲端技術' },
    { pkid: 2, description: '資訊安全' },
  ],
  faqCount: 0,
  relatedLinkCount: 0,
  hotCourseCount: 0,
};

describe('CoursePrintSheet', () => {
  let fixture: ComponentFixture<CoursePrintSheet>;
  let title: Title;

  beforeEach(() => {
    title = TestBed.inject(Title);
    title.setTitle('CMS');
  });

  const render = (changes: Partial<Course> = {}): HTMLElement => {
    fixture = TestBed.createComponent(CoursePrintSheet);
    fixture.componentRef.setInput('course', { ...COURSE, ...changes });
    fixture.componentRef.setInput('asOf', '2026-12-17');
    fixture.detectChanges();
    return fixture.nativeElement;
  };
  const texts = (element: HTMLElement, selector: string) =>
    Array.from(element.querySelectorAll(selector)).map((item) => item.textContent!.trim());

  it('prints the customer fields in order, with the labels of the public page', () => {
    const element = render();
    expect(texts(element, 'h1')).toEqual(['Security+ 認證班']);
    expect(texts(element, '.subtitle')).toEqual(['CompTIA Security+']);
    expect(texts(element, '.fact')).toEqual([
      '簡介代碼 Course ID：SEC-1',
      '原廠 Vendor：CompTIA',
      '時數 Duration：40 小時 hours',
      '費用 List Price：NT$ 12,500',
    ]);
    const values = texts(element, '.text');
    expect(texts(element, 'h2').map((label, i) => [label, values[i]])).toEqual([
      ['教材 Materials', '原廠教材'],
      ['課程目標 Objectives', '• 目標一\n• 目標二'],
      ['適合對象 Target Audience', '工程師'],
      ['預備知識 Prerequisites', '網路基礎'],
      ['課程內容 Course Outline', '第一章\n第二章'],
      ['學會技能 Skills You Will Gain', '技能'],
      ['認證 Certifications', 'CompTIA Security+、CompTIA CySA+'],
      ['職務類別 Job Categories', '雲端技術、資訊安全'],
    ]);
    expect(element.querySelector('figcaption')!.textContent).toContain(
      'https://www.uuu.com.tw/Course/Show/29/SEC-1',
    );
  });

  it('shows the date beside the price and in the closing line', () => {
    const element = render();
    expect(texts(element, '.as-of')).toEqual(['資料日期 As of 2026/12/17']);
    expect(texts(element, '.closing')[0].replace(/\s+/g, ' ')).toBe(
      '資料日期 As of 2026/12/17 價格與內容以課程網頁為準。See the course page for the current price and content.',
    );
  });

  it('leaves out the internal fields', () => {
    const text = render().textContent!;
    for (const value of [
      'PROD-X',
      'friendly-x',
      '987',
      '轉職培訓',
      '上架中',
      '2026/01/05',
      '2036/02/06',
      '7.5',
      '內部備註',
      '內部資訊',
    ]) {
      expect(text).not.toContain(value);
    }
  });

  it('leaves out empty fields with their labels', () => {
    const element = render({
      hour: 0,
      listPrice: 0,
      officialTitle: ' ',
      material: null,
      objective: '<p>&nbsp;</p>',
      target: '',
      prerequisites: ' ',
      outline: '<ul><li></li></ul>',
      towardCertOrExam: null,
      certifications: [],
      jobCategories: [],
    });
    expect(texts(element, '.fact')).toEqual(['簡介代碼 Course ID：SEC-1', '原廠 Vendor：CompTIA']);
    expect(element.querySelector('.subtitle')).toBeNull();
    expect(element.querySelector('h2')).toBeNull();
    expect(element.querySelector('.closing')).not.toBeNull();
  });

  it('leaves out an official title equal to the title', () => {
    expect(render({ officialTitle: ' Security+ 認證班 ' }).querySelector('.subtitle')).toBeNull();
  });

  it('shows stored markup as text only', () => {
    const element = render({ outline: '&lt;b id="x"&gt;A&lt;/b&gt;<img src="y">' });
    expect(element.querySelector('#x, .text img')).toBeNull();
    expect(element.textContent).toContain('<b id="x">A</b>');
  });

  describe('page title', () => {
    const before = () => window.dispatchEvent(new Event('beforeprint'));
    const after = () => window.dispatchEvent(new Event('afterprint'));

    it('is the CourseId while printing, and is put back', () => {
      render();
      before();
      expect(title.getTitle()).toBe('SEC-1');
      after();
      expect(title.getTitle()).toBe('CMS');
    });

    it('is put back after two beforeprint events, and only once', () => {
      render();
      before();
      before();
      after();
      expect(title.getTitle()).toBe('CMS');
      title.setTitle('其他');
      after();
      expect(title.getTitle()).toBe('其他');
    });

    it('is put back when the sheet goes away while printing', () => {
      render();
      before();
      fixture.destroy();
      expect(title.getTitle()).toBe('CMS');
    });

    it('is left alone when the sheet goes away at another time', () => {
      render();
      title.setTitle('其他');
      fixture.destroy();
      expect(title.getTitle()).toBe('其他');
    });
  });
});
