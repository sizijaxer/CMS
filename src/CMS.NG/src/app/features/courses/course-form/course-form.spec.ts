import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';

import { Course } from '../../../core/models/course';
import { CourseService } from '../../../core/services/course.service';
import { LookupService } from '../../../core/services/lookup.service';
import { provideRowAuditStub } from '../../../core/testing/row-audit-stub';
import { CourseForm } from './course-form';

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
  scheduleOff: '2026-06-30',
  hour: 8,
  listPrice: 12500,
  learningCredit: 2.5,
  canRepeat: true,
  officialTitle: 'CompTIA Security+',
  friendlyUrl: 'security-plus',
  material: '教材',
  objective: null,
  target: null,
  prerequisites: null,
  outline: '大綱',
  towardCertOrExam: null,
  note: null,
  otherInfo: null,
  certifications: [{ pkid: 1, title: 'Security+', partnerName: 'CompTIA' }],
  jobCategories: [{ pkid: 2, description: '資訊安全' }],
  faqCount: 0,
  relatedLinkCount: 0,
  hotCourseCount: 0,
};

describe('CourseForm', () => {
  let service: jasmine.SpyObj<CourseService>;
  let messages: jasmine.SpyObj<MessageService>;
  let navigate: jasmine.Spy;
  let fixture: ComponentFixture<CourseForm>;
  let element: HTMLElement;

  beforeEach(() => {
    service = jasmine.createSpyObj<CourseService>('CourseService', ['get', 'create', 'update']);
    service.get.and.returnValue(of(COURSE));
    service.create.and.returnValue(of({ ...COURSE, pkid: 3341 }));
    service.update.and.returnValue(of(undefined));
    const lookups = jasmine.createSpyObj<LookupService>('LookupService', [
      'getPartners',
      'getCourseGroups',
      'getPublishStatuses',
      'getCertifications',
      'getJobCategories',
    ]);
    lookups.getPartners.and.returnValue(
      of([
        { pkid: 1, name: 'CompTIA' },
        { pkid: 2, name: 'Office' },
      ]),
    );
    lookups.getCourseGroups.and.returnValue(
      of([
        { pkid: 2, description: '轉職培訓' },
        { pkid: 3, description: 'Oracle' },
      ]),
    );
    lookups.getPublishStatuses.and.returnValue(
      of([
        { pkid: 1, description: '草稿' },
        { pkid: 2, description: '上架中' },
      ]),
    );
    lookups.getCertifications.and.returnValue(
      of([
        { pkid: 1, title: 'Security+', partnerName: 'CompTIA' },
        { pkid: 2, title: 'MOS Expert', partnerName: 'Office' },
      ]),
    );
    lookups.getJobCategories.and.returnValue(
      of([
        { pkid: 1, description: '雲端技術' },
        { pkid: 2, description: '資訊安全' },
      ]),
    );
    messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    TestBed.configureTestingModule({
      imports: [CourseForm],
      providers: [
        provideRowAuditStub(),
        provideRouter([]),
        provideNoopAnimations(),
        { provide: CourseService, useValue: service },
        { provide: LookupService, useValue: lookups },
        { provide: MessageService, useValue: messages },
      ],
    });
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
  });

  afterEach(() => fixture.destroy());

  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const render = async (id?: string) => {
    fixture = TestBed.createComponent(CourseForm);
    if (id !== undefined) fixture.componentRef.setInput('id', id);
    await settle();
    element = fixture.nativeElement;
  };
  const field = (id: string) => element.querySelector<HTMLInputElement>(`#${id}`)!;
  const type = (id: string, value: string) => {
    field(id).value = value;
    field(id).dispatchEvent(new Event('input'));
  };
  const typeDate = async (id: string, value: string) => {
    field(id).dispatchEvent(new KeyboardEvent('keydown', { key: '0' })); // the picker parses typed text after a key press
    type(id, value);
    await settle();
  };
  // Select options are attached outside the component's own element.
  const choose = async (id: string, label: string) => {
    field(id).click();
    await settle();
    const list = document.getElementById(field(id).getAttribute('aria-controls')!)!;
    Array.from(list.querySelectorAll<HTMLElement>('[role=option]'))
      .find((option) => option.textContent!.trim() === label)!
      .click();
    await settle();
  };
  const submit = () => {
    element.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    fixture.detectChanges();
  };
  const errors = () => element.querySelectorAll('.error').length;

  /** Fills the required fields (the numbers start at 0). */
  const fillRequired = async () => {
    type('title', ' 新課程 ');
    type('courseId', ' NEW-1 ');
    type('prodCourseId', 'NEW');
    type('friendlyUrl', 'new');
    await choose('partnerPkid', 'Office');
    await choose('publishStatusPkid', '草稿');
    await typeDate('scheduleOn', '2026/03/09');
  };

  it('adds a course: the trimmed values, the dates as yyyy-MM-dd, then goes to the new pkid', async () => {
    await render();
    expect(element.querySelector('h1')!.textContent).toBe('新增課程');
    expect(field('pkid')).toBeNull();
    expect(service.get).not.toHaveBeenCalled();

    await fillRequired();
    type('note', '  備註 ');
    submit();

    expect(service.create).toHaveBeenCalledOnceWith({
      pkid: 0,
      title: '新課程',
      officialTitle: null,
      courseId: 'NEW-1',
      prodCourseId: 'NEW',
      friendlyUrl: 'new',
      displayOrder: 0,
      partnerPkid: 2,
      courseGroupPkid: null,
      publishStatusPkid: 1,
      scheduleOn: '2026-03-09',
      scheduleOff: '2036-03-09',
      hour: 0,
      listPrice: 0,
      learningCredit: 0,
      canRepeat: false,
      material: null,
      objective: null,
      target: null,
      prerequisites: null,
      outline: null,
      towardCertOrExam: null,
      note: '備註',
      otherInfo: null,
      certificationPkids: [],
      jobCategoryPkids: [],
    });
    expect(navigate).toHaveBeenCalledOnceWith(['/courses', 3341]);
  });

  it('sets the certifications and job categories chosen in the lists', async () => {
    await render();
    await fillRequired();
    const [certifications, jobCategories] = Array.from(element.querySelectorAll('p-multiselect'));
    for (const [select, label] of [
      [certifications, 'Office MOS Expert'],
      [jobCategories, '雲端技術'],
    ] as const) {
      (select as HTMLElement).click();
      await settle();
      Array.from(document.querySelectorAll<HTMLElement>('[role=option]'))
        .find((option) => option.textContent!.trim() === label)!
        .click();
      await settle();
      document.body.click();
      await settle();
    }
    submit();

    const request = service.create.calls.mostRecent().args[0];
    expect([request.certificationPkids, request.jobCategoryPkids]).toEqual([[2], [1]]);
  });

  it('does not submit an empty form and shows an error for each required field', async () => {
    await render();
    submit();
    expect(service.create).not.toHaveBeenCalled();
    // title, courseId, prodCourseId, friendlyUrl, partner, status, scheduleOn, scheduleOff
    expect(errors()).toBe(8);
  });

  const INVALID: [string, string, string][] = [
    ['a blank title', 'title', '   '],
    ['a title over 200 characters', 'title', 'x'.repeat(201)],
    ['a code over 50 bytes (26 Chinese characters)', 'courseId', '課'.repeat(26)],
    ['a product code over 50 bytes', 'prodCourseId', 'x'.repeat(51)],
    ['a friendly URL over 100 characters', 'friendlyUrl', 'x'.repeat(101)],
    ['an official title over 300 characters', 'officialTitle', 'x'.repeat(301)],
    ['a note over 4000 characters', 'note', 'x'.repeat(4001)],
    ['material over 500 characters', 'material', 'x'.repeat(501)],
  ];
  for (const [name, id, value] of INVALID) {
    it(`rejects ${name}`, async () => {
      await render();
      await fillRequired();
      type(id, value);
      submit();
      expect(service.create).not.toHaveBeenCalled();
      expect(errors()).toBeGreaterThanOrEqual(1);
    });
  }

  it('accepts a code of exactly 50 bytes and a long outline', async () => {
    await render();
    await fillRequired();
    type('courseId', '課'.repeat(25));
    type('outline', 'x'.repeat(9000));
    submit();
    expect(service.create).toHaveBeenCalledTimes(1);
  });

  it('suggests the off date ten years after the on date, until the off date is edited', async () => {
    await render();
    await typeDate('scheduleOn', '2026/03/09');
    expect(field('scheduleOff').value).toBe('2036/03/09');
    await typeDate('scheduleOn', '2027/05/01');
    expect(field('scheduleOff').value).toBe('2037/05/01');

    await typeDate('scheduleOff', '2030/01/01');
    await typeDate('scheduleOn', '2028/01/01');
    expect(field('scheduleOff').value).toBe('2030/01/01');
  });

  it('refuses an off date earlier than the on date', async () => {
    await render();
    await fillRequired();
    await typeDate('scheduleOff', '2026/03/08');
    submit();
    expect(service.create).not.toHaveBeenCalled();
    expect(element.textContent).toContain('下架日期不可早於上架日期');

    await typeDate('scheduleOff', '2026/03/09'); // the same day is allowed
    submit();
    expect(service.create).toHaveBeenCalledTimes(1);
  });

  it('edits an existing course, keeping its code read-only and its loaded off date', async () => {
    await render('29');
    expect(element.querySelector('h1')!.textContent).toBe('編輯課程');
    expect(service.get).toHaveBeenCalledOnceWith('29');
    expect(field('pkid').value).toBe('29');
    expect(field('courseId').value).toBe('SEC-1');
    expect(field('courseId').disabled).toBeTrue();
    expect(field('title').value).toBe('Security+');
    expect(field('scheduleOn').value).toBe('2026/01/05');
    expect(field('scheduleOff').value).toBe('2026/06/30');
    expect(element.querySelector('p-multiselect')!.textContent).toContain('CompTIA Security+');

    await typeDate('scheduleOn', '2026/02/01'); // must not move the loaded off date
    expect(field('scheduleOff').value).toBe('2026/06/30');
    type('title', 'Security+ 改');
    submit();

    expect(service.update).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({
        pkid: 29,
        title: 'Security+ 改',
        courseId: 'SEC-1',
        partnerPkid: 1,
        courseGroupPkid: 2,
        publishStatusPkid: 2,
        scheduleOn: '2026-02-01',
        scheduleOff: '2026-06-30',
        hour: 8,
        listPrice: 12500,
        learningCredit: 2.5,
        canRepeat: true,
        officialTitle: 'CompTIA Security+',
        outline: '大綱',
        certificationPkids: [1],
        jobCategoryPkids: [2],
      }),
    );
    expect(navigate).toHaveBeenCalledOnceWith(['/courses', 29]);
  });

  it('can clear the group and the optional text', async () => {
    await render('29');
    element
      .querySelector<HTMLElement>('#courseGroupPkid')!
      .closest('p-select')!
      .querySelector('.p-select-clear-icon')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await settle();
    type('officialTitle', '');
    submit();
    expect(service.update).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ courseGroupPkid: null, officialTitle: null }),
    );
  });

  it('stays on the form with the message when saving fails', async () => {
    service.update.and.returnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: { errors: { CourseId: ['簡介代碼建立後不可修改'] } },
          }),
      ),
    );
    await render('29');
    submit();
    expect(messages.add).toHaveBeenCalledWith(
      jasmine.objectContaining({ severity: 'error', detail: '簡介代碼建立後不可修改' }),
    );
    expect(navigate).not.toHaveBeenCalled();
    expect(element.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBeFalse();
  });

  it('cannot be saved when the course failed to load', async () => {
    service.get.and.returnValue(
      throwError(
        () => new HttpErrorResponse({ status: 404, error: { detail: '找不到課程「99」' } }),
      ),
    );
    await render('99');
    expect(element.textContent).toContain('找不到課程「99」');
    expect(element.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBeTrue();
  });
});
