import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';

import { PublishStatus } from '../../../core/models/publish-status';
import { PublishStatusService } from '../../../core/services/publish-status.service';
import { PublishStatusList } from './publish-status-list';

const status = (pkid: number, description: string): PublishStatus => ({
  pkid,
  description,
  isDraft: pkid === 1,
  isPublished: pkid === 2,
  isDiscontinued: false,
});
const NO_FILTERS = { keyword: null, isDraft: null, isPublished: null, isDiscontinued: null };

describe('PublishStatusList', () => {
  let service: jasmine.SpyObj<PublishStatusService>;
  let messages: jasmine.SpyObj<MessageService>;
  let fixture: ComponentFixture<PublishStatusList>;

  beforeEach(() => {
    sessionStorage.clear();
    service = jasmine.createSpyObj<PublishStatusService>('PublishStatusService', [
      'query',
      'delete',
    ]);
    service.query.and.returnValue(of([status(2, '上架中'), status(1, '草稿')]));
    messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    TestBed.configureTestingModule({
      imports: [PublishStatusList],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: PublishStatusService, useValue: service },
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
    fixture = TestBed.createComponent(PublishStatusList);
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
  const saved = (key: string) => JSON.parse(sessionStorage.getItem(`publish-status-list-${key}`)!);

  it('loads without filters and shows the statuses sorted by key', async () => {
    await render();
    expect(service.query).toHaveBeenCalledOnceWith(NO_FILTERS);
    expect(column(0)).toEqual(['1', '2']);
    expect(column(1)).toEqual(['草稿', '上架中']);
    expect(column(2)).toEqual(['是', '否']);
    expect(column(3)).toEqual(['否', '是']);
    expect(column(4)).toEqual(['否', '否']);
  });

  it('searches from the drawer and remembers the filters', async () => {
    await render();
    await clickButton('搜尋條件');
    const keyword = document.querySelector<HTMLInputElement>('#keyword')!;
    keyword.value = '  架 ';
    keyword.dispatchEvent(new Event('input'));
    await choose('isPublished', '是');
    await choose('isDraft', '否');
    await clickButton('搜尋');

    const filters = { keyword: '架', isDraft: false, isPublished: true, isDiscontinued: null };
    expect(service.query.calls.mostRecent().args).toEqual([filters]);
    expect(saved('filters')).toEqual(filters);
  });

  it('restores the filters, counting 否 as active, and clears them', async () => {
    const filters = { ...NO_FILTERS, keyword: '架', isDraft: false };
    sessionStorage.setItem('publish-status-list-filters', JSON.stringify(filters));
    await render();
    expect(service.query.calls.mostRecent().args[0]).toEqual(filters);

    await clickButton('搜尋條件2'); // label + active filter count
    await clickButton('清除');
    expect(service.query.calls.mostRecent().args[0]).toEqual(NO_FILTERS);
    expect(saved('filters')).toEqual(NO_FILTERS);
  });

  it('remembers the sort order', async () => {
    await render();
    fixture.nativeElement.querySelectorAll('th')[1].click(); // 狀態說明
    await settle();
    expect(saved('sort')).toEqual({ sortField: 'description', sortOrder: 1 });
  });

  it('restores the sort order and page', async () => {
    service.query.and.returnValue(of(Array.from({ length: 25 }, (_, i) => status(i + 1, `S${i}`))));
    sessionStorage.setItem('publish-status-list-sort', '{"sortField":"pkid","sortOrder":-1}');
    sessionStorage.setItem('publish-status-list-page', '{"first":10,"rows":10}');
    await render();
    expect(column(0)).toEqual(['15', '14', '13', '12', '11', '10', '9', '8', '7', '6']);
    expect(saved('page')).toEqual({ first: 10, rows: 10 });
  });

  it('falls back to the last page when the remembered one no longer exists', async () => {
    sessionStorage.setItem('publish-status-list-page', '{"first":40,"rows":20}');
    await render();
    expect(column(0)).toEqual(['1', '2']);
  });

  it('links to the view, edit and add pages', async () => {
    await render();
    const navigated: string[] = [];
    spyOn(TestBed.inject(Router), 'navigateByUrl').and.callFake((url) => {
      navigated.push(url.toString());
      return Promise.resolve(true);
    });
    await clickButton('檢視 草稿');
    await clickButton('編輯 草稿');
    await clickButton('新增');
    expect(navigated).toEqual([
      '/publish-statuses/1',
      '/publish-statuses/1/edit',
      '/publish-statuses/new',
    ]);
  });

  it('deletes only after confirmation, then reloads', async () => {
    service.delete.and.returnValue(of(undefined));
    await render();

    await clickButton('刪除 上架中');
    expect(document.querySelector('.p-confirmdialog')!.textContent).toContain(
      '確定要刪除主代碼 2「上架中」',
    );
    expect(service.delete).not.toHaveBeenCalled();

    await clickButton('刪除');
    expect(service.delete).toHaveBeenCalledOnceWith(2);
    expect(service.query).toHaveBeenCalledTimes(2);
  });

  it('shows why a delete was refused', async () => {
    service.delete.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 409, error: { detail: '仍被使用' } })),
    );
    await render();
    await clickButton('刪除 草稿');
    await clickButton('刪除');
    expect(messages.add).toHaveBeenCalledWith(
      jasmine.objectContaining({ severity: 'error', detail: '仍被使用' }),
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
