import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';

import { CourseGroup } from '../../../core/models/course-group';
import { CourseGroupService } from '../../../core/services/course-group.service';
import { CourseGroupList } from './course-group-list';

const group = (pkid: number, description: string): CourseGroup => ({
  pkid,
  description,
  courseCount: pkid * 2,
  partnerCourseGroupCount: pkid,
});

describe('CourseGroupList', () => {
  let service: jasmine.SpyObj<CourseGroupService>;
  let messages: jasmine.SpyObj<MessageService>;
  let fixture: ComponentFixture<CourseGroupList>;

  beforeEach(() => {
    sessionStorage.clear();
    service = jasmine.createSpyObj<CourseGroupService>('CourseGroupService', ['query', 'delete']);
    service.query.and.returnValue(of([group(1, '轉職培訓'), group(3, 'Oracle')]));
    messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    TestBed.configureTestingModule({
      imports: [CourseGroupList],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: CourseGroupService, useValue: service },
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
    fixture = TestBed.createComponent(CourseGroupList);
    await settle();
  };
  const column = (index: number) =>
    Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('tbody tr')).map((row) =>
      row.children[index].textContent!.trim(),
    );
  // Drawer and dialog are attached outside the component's own element.
  const clickButton = async (text: string) => {
    const buttons = Array.from(document.querySelectorAll('button'));
    buttons.find((b) => (b.textContent!.trim() || b.ariaLabel) === text)!.click();
    await settle();
  };
  const saved = (key: string) => JSON.parse(sessionStorage.getItem(`course-group-list-${key}`)!);

  it('loads without filters and shows the groups newest first with their counts', async () => {
    await render();
    expect(service.query).toHaveBeenCalledOnceWith({ keyword: null });
    expect(column(0)).toEqual(['3', '1']);
    expect(column(1)).toEqual(['Oracle', '轉職培訓']);
    expect(column(2)).toEqual(['6', '2']);
    expect(column(3)).toEqual(['3', '1']);
  });

  it('searches from the drawer and remembers the filter', async () => {
    await render();
    await clickButton('搜尋條件');
    const keyword = document.querySelector<HTMLInputElement>('#keyword')!;
    keyword.value = '  oracle ';
    keyword.dispatchEvent(new Event('input'));
    service.query.and.returnValue(of([group(3, 'Oracle')]));
    await clickButton('搜尋');

    expect(service.query.calls.mostRecent().args).toEqual([{ keyword: 'oracle' }]);
    expect(saved('filters')).toEqual({ keyword: 'oracle' });
    expect(column(1)).toEqual(['Oracle']);
  });

  it('restores and clears the filter', async () => {
    sessionStorage.setItem('course-group-list-filters', '{"keyword":"ora"}');
    await render();
    expect(service.query.calls.mostRecent().args[0]).toEqual({ keyword: 'ora' });

    await clickButton('搜尋條件1'); // label + active filter count
    await clickButton('清除');
    expect(service.query.calls.mostRecent().args[0]).toEqual({ keyword: null });
  });

  it('remembers the sort order', async () => {
    await render();
    fixture.nativeElement.querySelectorAll('th')[2].click(); // 課程數
    await settle();
    expect(saved('sort')).toEqual({ sortField: 'courseCount', sortOrder: 1 });
    expect(column(0)).toEqual(['1', '3']);
  });

  it('restores the sort order and page', async () => {
    service.query.and.returnValue(of(Array.from({ length: 25 }, (_, i) => group(i + 1, `G${i}`))));
    sessionStorage.setItem('course-group-list-sort', '{"sortField":"pkid","sortOrder":1}');
    sessionStorage.setItem('course-group-list-page', '{"first":10,"rows":10}');
    await render();
    expect(column(0)).toEqual(['11', '12', '13', '14', '15', '16', '17', '18', '19', '20']);
    expect(saved('page')).toEqual({ first: 10, rows: 10 });
  });

  it('falls back to the last page when the remembered one no longer exists', async () => {
    sessionStorage.setItem('course-group-list-page', '{"first":40,"rows":20}');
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
    await clickButton('檢視 轉職培訓');
    await clickButton('編輯 轉職培訓');
    await clickButton('新增');
    expect(navigated).toEqual(['/course-groups/1', '/course-groups/1/edit', '/course-groups/new']);
  });

  it('deletes only after confirmation, then reloads', async () => {
    service.delete.and.returnValue(of(undefined));
    await render();

    await clickButton('刪除 轉職培訓');
    expect(document.querySelector('.p-confirmdialog')!.textContent).toContain(
      '確定要刪除主代碼 1「轉職培訓」',
    );
    expect(service.delete).not.toHaveBeenCalled();

    await clickButton('刪除');
    expect(service.delete).toHaveBeenCalledOnceWith(1);
    expect(service.query).toHaveBeenCalledTimes(2);
  });

  it('shows why a delete was refused', async () => {
    service.delete.and.returnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: { detail: '課程群組「Oracle」仍有 6 門課程、3 個合作廠商課程群組，無法刪除' },
          }),
      ),
    );
    await render();
    await clickButton('刪除 Oracle');
    await clickButton('刪除');
    expect(messages.add).toHaveBeenCalledWith(
      jasmine.objectContaining({
        severity: 'error',
        detail: '課程群組「Oracle」仍有 6 門課程、3 個合作廠商課程群組，無法刪除',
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
