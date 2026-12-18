import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of, throwError } from 'rxjs';

import { DailyTokenUsage } from '../../../core/models/token-usage';
import { TokenUsageService } from '../../../core/services/token-usage.service';
import { addDays, toIsoDate } from '../../../core/utils/date.util';
import { TokenUsageDashboard } from './token-usage-dashboard';

const usage = (
  usageDate: string,
  userId: string,
  project: string,
  model: string,
  totalInputTokens: number,
  outputTokens: number,
  costUsd: number | null,
): DailyTokenUsage => ({
  usageDate,
  userId,
  project,
  model,
  inputTokens: totalInputTokens,
  cacheCreationTokens: 0,
  cacheReadTokens: 0,
  outputTokens,
  totalInputTokens,
  costUsd,
  hasUnpricedUsage: costUsd === null,
});

const ROWS = [
  usage('2026-12-01', 'helen', 'sizijaxer/cms', 'claude-opus', 1000, 200, 3),
  usage('2026-12-01', 'amy', 'sizijaxer/cms', 'claude-haiku', 9000, 800, 1),
  usage('2026-12-03', 'helen', 'other', 'claude-opus', 500, 500, 6),
];

describe('TokenUsageDashboard', () => {
  let service: jasmine.SpyObj<TokenUsageService>;
  let fixture: ComponentFixture<TokenUsageDashboard>;

  beforeEach(() => {
    service = jasmine.createSpyObj<TokenUsageService>('TokenUsageService', ['query']);
    service.query.and.returnValue(of(ROWS));
    TestBed.configureTestingModule({
      imports: [TokenUsageDashboard],
      providers: [provideNoopAnimations(), { provide: TokenUsageService, useValue: service }],
    });
  });

  afterEach(() => fixture.destroy());

  const page = () => fixture.nativeElement as HTMLElement;
  const text = (element: Element) => element.textContent!.replace(/\s+/g, ' ').trim();
  const texts = (selector: string) => Array.from(page().querySelectorAll(selector)).map(text);
  /** The cells of each row, joined by a space. */
  const rowTexts = (selector: string) =>
    Array.from(page().querySelectorAll(selector)).map((row) =>
      Array.from(row.children).map(text).join(' '),
    );
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const render = async () => {
    fixture = TestBed.createComponent(TokenUsageDashboard);
    await settle();
  };
  const clickButton = async (label: string) => {
    // A select button's choices are not `button` elements; the innermost match takes the click.
    const buttons = Array.from(
      page().querySelectorAll<HTMLElement>('button, p-togglebutton, p-togglebutton *'),
    );
    buttons
      .filter((b) => b.textContent!.trim() === label)
      .at(-1)!
      .click();
    await settle();
  };
  /** Types a date the way `DateInput` reads it: on `change`. */
  const typeDate = (id: string, value: string) => {
    const field = page().querySelector<HTMLInputElement>(`#${id}`)!;
    field.value = value;
    field.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const searchRange = async (from: string, to: string) => {
    typeDate('dateFrom', from);
    typeDate('dateTo', to);
    await clickButton('查詢');
  };

  it('loads the last 30 days and shows the totals', async () => {
    await render();

    const today = new Date();
    expect(service.query).toHaveBeenCalledOnceWith({
      dateFrom: toIsoDate(addDays(today, -29)),
      dateTo: toIsoDate(today),
    });
    expect(texts('.tile-value')).toEqual(['$10.00', '10,500', '1,500', '2']);
    expect(page().textContent).toContain('依 API 牌價估算，不是帳單金額');
    expect(page().textContent).not.toContain('成本不完整');
  });

  it('asks for the dates typed and draws one bar for each of them', async () => {
    await render();
    await searchRange('2026/12/01', '2026/12/04');

    expect(service.query.calls.mostRecent().args).toEqual([
      { dateFrom: '2026-12-01', dateTo: '2026-12-04' },
    ]);
    const days = Array.from(page().querySelectorAll<HTMLElement>('.day'));
    expect(days.map((day) => day.title)).toEqual([
      '2026-12-01：$4.00',
      '2026-12-02：$0.00',
      '2026-12-03：$6.00',
      '2026-12-04：$0.00',
    ]);
    expect(days.map((day) => day.querySelector<HTMLElement>('.bar')!.style.height)).toEqual([
      jasmine.stringMatching(/^66\.6/),
      '0%',
      '100%',
      '0%',
    ]);
    expect(texts('.axis span')).toEqual(['2026-12-01', '單日最高 $6.00', '2026-12-04']);
  });

  it('breaks the cost down by user, project and model, largest first', async () => {
    await render();

    expect(texts('.breakdown h2')).toEqual(['依使用者', '依專案', '依模型']);
    expect(rowTexts('.breakdown tr')).toEqual([
      'helen $9.00 90.0%',
      'amy $1.00 10.0%',
      'other $6.00 60.0%',
      'sizijaxer/cms $4.00 40.0%',
      'claude-opus $9.00 90.0%',
      'claude-haiku $1.00 10.0%',
    ]);
  });

  it('measures tokens instead of cost when asked', async () => {
    await render();
    await searchRange('2026/12/01', '2026/12/03');
    await clickButton('Tokens');

    expect(texts('.axis span')[1]).toBe('單日最高 11,000');
    expect(rowTexts('.breakdown tr').slice(0, 2)).toEqual(['amy 9,800 81.7%', 'helen 2,200 18.3%']);
  });

  it('lists every row and marks a cost that is incomplete', async () => {
    service.query.and.returnValue(
      of([...ROWS, usage('2026-12-04', 'amy', 'other', 'new-model', 100, 10, null)]),
    );
    await render();

    const rows = rowTexts('p-table tbody tr');
    expect(rows.length).toBe(4);
    expect(rows[0]).toBe('2026-12-01 helen sizijaxer/cms claude-opus 1,000 0 0 200 $3.00');
    expect(rows[3]).toBe('2026-12-04 amy other new-model 100 0 0 10 — （不完整）');
    expect(page().textContent).toContain('部分用量尚無價格，成本不完整');
  });

  it('says so when the range has no usage', async () => {
    service.query.and.returnValue(of([]));
    await render();

    expect(page().textContent).toContain('此期間沒有用量資料');
    expect(page().querySelector('.chart')).toBeNull();
  });

  it('refuses a range the API would refuse, without asking it', async () => {
    await render();
    service.query.calls.reset();

    await searchRange('2026/12/05', '2026/12/01');
    expect(texts('.range .error')).toEqual(['結束日期不可早於起始日期']);

    await searchRange('2025/12/01', '2026/12/02');
    expect(texts('.range .error')).toEqual(['日期範圍不可超過 366 天']);

    typeDate('dateFrom', '');
    await clickButton('查詢');
    expect(texts('.range .error')).toEqual(['請輸入起始日期與結束日期']);

    expect(service.query).not.toHaveBeenCalled();

    await searchRange('2025/12/02', '2026/12/02');
    expect(texts('.range .error')).toEqual([]);
    expect(service.query).toHaveBeenCalledTimes(1);
  });

  it('shows a failed load in the page, drops the old numbers and loads again on 重試', async () => {
    await render();
    service.query.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 403, error: { detail: '沒有權限' } })),
    );
    await clickButton('查詢');

    expect(texts('.notice .error')).toEqual(['載入失敗：沒有權限']);
    expect(page().querySelector('.tile')).toBeNull();

    service.query.and.returnValue(of(ROWS));
    await clickButton('重試');
    expect(page().querySelector('.notice')).toBeNull();
    expect(texts('.tile-value')[0]).toBe('$10.00');
  });
});
