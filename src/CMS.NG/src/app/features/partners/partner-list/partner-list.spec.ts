import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';

import { Partner } from '../../../core/models/partner';
import { PartnerService } from '../../../core/services/partner.service';
import { PartnerList } from './partner-list';

const partner = (pkid: number, name: string, displayOrder: number): Partner => ({
  pkid,
  name,
  appKey: `K${pkid}`,
  nameOnPartnerMenu: `${name} 選單`,
  nameOnCourseDetailPage: `${name} 課程頁`,
  displayOrder,
  imageFilename: pkid === 1 ? null : `${pkid}.svg`,
});

describe('PartnerList', () => {
  let service: jasmine.SpyObj<PartnerService>;
  let messages: jasmine.SpyObj<MessageService>;
  let fixture: ComponentFixture<PartnerList>;

  beforeEach(() => {
    sessionStorage.clear();
    service = jasmine.createSpyObj<PartnerService>('PartnerService', ['query', 'delete']);
    service.query.and.returnValue(of([partner(2, 'Office', 1), partner(1, 'CompTIA', 3)]));
    messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    TestBed.configureTestingModule({
      imports: [PartnerList],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: PartnerService, useValue: service },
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
    fixture = TestBed.createComponent(PartnerList);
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
  const saved = (key: string) => JSON.parse(sessionStorage.getItem(`partner-list-${key}`)!);

  it('loads without filters and shows every column, sorted by display order', async () => {
    await render();
    expect(service.query).toHaveBeenCalledOnceWith({ keyword: null });
    expect(column(0)).toEqual(['2', '1']);
    expect(
      Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('tbody tr')[1].children)
        .slice(0, 7)
        .map((cell) => cell.textContent!.trim()),
    ).toEqual(['1', 'CompTIA', 'K1', 'CompTIA 選單', 'CompTIA 課程頁', '3', '']);
  });

  it('searches from the drawer and remembers the filter', async () => {
    await render();
    await clickButton('搜尋條件');
    const keyword = document.querySelector<HTMLInputElement>('#keyword')!;
    keyword.value = '  office ';
    keyword.dispatchEvent(new Event('input'));
    service.query.and.returnValue(of([partner(2, 'Office', 1)]));
    await clickButton('搜尋');

    expect(service.query.calls.mostRecent().args).toEqual([{ keyword: 'office' }]);
    expect(saved('filters')).toEqual({ keyword: 'office' });
    expect(column(1)).toEqual(['Office']);
  });

  it('restores and clears the filter', async () => {
    sessionStorage.setItem('partner-list-filters', '{"keyword":"comp"}');
    await render();
    expect(service.query.calls.mostRecent().args[0]).toEqual({ keyword: 'comp' });

    await clickButton('搜尋條件1'); // label + active filter count
    await clickButton('清除');
    expect(service.query.calls.mostRecent().args[0]).toEqual({ keyword: null });
  });

  it('remembers the sort order', async () => {
    await render();
    fixture.nativeElement.querySelectorAll('th')[1].click(); // 廠商名稱
    await settle();
    expect(saved('sort')).toEqual({ sortField: 'name', sortOrder: 1 });
    expect(column(1)).toEqual(['CompTIA', 'Office']);
  });

  it('restores the sort order and page', async () => {
    service.query.and.returnValue(
      of(Array.from({ length: 25 }, (_, i) => partner(i + 1, `P${i}`, 0))),
    );
    sessionStorage.setItem('partner-list-sort', '{"sortField":"pkid","sortOrder":-1}');
    sessionStorage.setItem('partner-list-page', '{"first":10,"rows":10}');
    await render();
    expect(column(0)).toEqual(['15', '14', '13', '12', '11', '10', '9', '8', '7', '6']);
    expect(saved('page')).toEqual({ first: 10, rows: 10 });
  });

  it('falls back to the last page when the remembered one no longer exists', async () => {
    sessionStorage.setItem('partner-list-page', '{"first":40,"rows":20}');
    await render();
    expect(column(0)).toEqual(['2', '1']);
  });

  it('links to the view, edit and add pages', async () => {
    await render();
    const navigated: string[] = [];
    spyOn(TestBed.inject(Router), 'navigateByUrl').and.callFake((url) => {
      navigated.push(url.toString());
      return Promise.resolve(true);
    });
    await clickButton('檢視 CompTIA');
    await clickButton('編輯 CompTIA');
    await clickButton('新增');
    expect(navigated).toEqual(['/partners/1', '/partners/1/edit', '/partners/new']);
  });

  it('deletes only after confirmation, then reloads', async () => {
    service.delete.and.returnValue(of(undefined));
    await render();

    await clickButton('刪除 Office');
    expect(document.querySelector('.p-confirmdialog')!.textContent).toContain(
      '確定要刪除主代碼 2「Office」',
    );
    expect(service.delete).not.toHaveBeenCalled();

    await clickButton('刪除');
    expect(service.delete).toHaveBeenCalledOnceWith(2);
    expect(service.query).toHaveBeenCalledTimes(2);
  });

  it('shows why a delete was refused', async () => {
    service.delete.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 409, error: { detail: '仍被課程使用' } })),
    );
    await render();
    await clickButton('刪除 CompTIA');
    await clickButton('刪除');
    expect(messages.add).toHaveBeenCalledWith(
      jasmine.objectContaining({ severity: 'error', detail: '仍被課程使用' }),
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
