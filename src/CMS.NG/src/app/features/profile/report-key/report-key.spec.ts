import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';

import { authInterceptor } from '../../../core/interceptors/auth.interceptor';
import { ReportKeyStatus } from '../../../core/models/report-key';
import { REPORT_KEY_URL } from '../../../core/services/report-key.service';
import { signIn } from '../../../core/testing/fake-token';
import { ReportKey } from './report-key';

describe('ReportKey', () => {
  let fixture: ComponentFixture<ReportKey>;
  let element: HTMLElement;
  let backend: HttpTestingController;
  let add: jasmine.Spy;

  const none: ReportKeyStatus = { exists: false, createdTime: null, lastUsedTime: null };
  const existing: ReportKeyStatus = {
    exists: true,
    createdTime: '2026-12-01T09:30:00',
    lastUsedTime: '2026-12-16T18:05:00',
  };

  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const render = async (status: ReportKeyStatus | 'fail' = none) => {
    signIn();
    TestBed.configureTestingModule({
      imports: [ReportKey],
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        MessageService,
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    add = spyOn(TestBed.inject(MessageService), 'add');
    fixture = TestBed.createComponent(ReportKey);
    element = fixture.nativeElement;
    fixture.detectChanges();
    const request = backend.expectOne({ method: 'GET', url: REPORT_KEY_URL });
    if (status === 'fail') {
      request.flush({ detail: '找不到使用者，或帳號已停用' }, { status: 404, statusText: 'Not Found' });
    } else {
      request.flush(status);
    }
    await settle();
  };

  const text = () => element.textContent!.replace(/\s+/g, ' ');
  const button = (label: string) =>
    Array.from(document.querySelectorAll('button')).find(
      (b) => (b.textContent!.trim() || b.ariaLabel) === label,
    );
  const click = async (label: string) => {
    button(label)!.click();
    await settle();
  };
  const shownKey = () => element.querySelector<HTMLInputElement>('#report-key-value');

  beforeEach(() => sessionStorage.clear());
  afterEach(() => {
    backend.verify();
    sessionStorage.clear();
  });

  it('says when there is no key and offers to create one', async () => {
    await render();

    expect(text()).toContain('尚未建立回報金鑰');
    expect(button('建立金鑰')).toBeDefined();
    expect(button('重新產生')).toBeUndefined();
    expect(button('撤銷')).toBeUndefined();
  });

  it('shows when an existing key was created and last used, never the key', async () => {
    await render(existing);

    expect(text()).toContain('2026-12-01 09:30');
    expect(text()).toContain('2026-12-16 18:05');
    expect(shownKey()).toBeNull();
    expect(button('重新產生')).toBeDefined();
    expect(button('撤銷')).toBeDefined();
  });

  it('says a key has not been used yet', async () => {
    await render({ ...existing, lastUsedTime: null });

    expect(text()).toContain('尚未使用');
  });

  it('creates a key and shows it once, with a warning', async () => {
    await render();

    await click('建立金鑰');
    backend
      .expectOne({ method: 'POST', url: REPORT_KEY_URL })
      .flush({ key: 'cmsrk_secret', createdTime: '2026-12-17T10:00:00' });
    await settle();

    expect(shownKey()!.value).toBe('cmsrk_secret');
    expect(shownKey()!.readOnly).toBeTrue();
    expect(text()).toContain('只會顯示這一次');
    expect(text()).toContain('2026-12-17 10:00');
    expect(button('複製')).toBeDefined();
    expect(button('重新產生')).toBeDefined();
  });

  it('copies the new key', async () => {
    const write = spyOn(navigator.clipboard, 'writeText').and.resolveTo();
    await render();
    await click('建立金鑰');
    backend
      .expectOne(REPORT_KEY_URL)
      .flush({ key: 'cmsrk_secret', createdTime: '2026-12-17T10:00:00' });
    await settle();

    await click('複製');

    expect(write).toHaveBeenCalledOnceWith('cmsrk_secret');
    expect(add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success', summary: '已複製' }));
  });

  it('says so when the browser cannot copy, as over plain HTTP', async () => {
    spyOnProperty(navigator, 'clipboard').and.returnValue(undefined as unknown as Clipboard);
    await render();
    await click('建立金鑰');
    backend
      .expectOne(REPORT_KEY_URL)
      .flush({ key: 'cmsrk_secret', createdTime: '2026-12-17T10:00:00' });
    await settle();

    await click('複製');

    expect(add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error', summary: '複製失敗' }));
    expect(shownKey()!.value).toBe('cmsrk_secret');
  });

  it('replaces an existing key only after confirmation', async () => {
    await render(existing);

    await click('重新產生');
    expect(document.querySelector('.p-confirmdialog')!.textContent).toContain('舊金鑰會立即失效');
    backend.expectNone(REPORT_KEY_URL);

    await click('產生新金鑰');
    backend
      .expectOne({ method: 'POST', url: REPORT_KEY_URL })
      .flush({ key: 'cmsrk_new', createdTime: '2026-12-17T10:00:00' });
    await settle();

    expect(shownKey()!.value).toBe('cmsrk_new');
  });

  it('revokes the key only after confirmation', async () => {
    await render(existing);

    await click('撤銷');
    expect(document.querySelector('.p-confirmdialog')!.textContent).toContain('使用此金鑰的電腦將無法再回報');
    backend.expectNone(REPORT_KEY_URL);

    await click('撤銷金鑰');
    backend.expectOne({ method: 'DELETE', url: REPORT_KEY_URL }).flush(null, { status: 204, statusText: 'No Content' });
    await settle();

    expect(text()).toContain('尚未建立回報金鑰');
    expect(add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success', summary: '已撤銷' }));
  });

  it('keeps nothing on cancel', async () => {
    await render(existing);

    await click('撤銷');
    await click('取消');

    backend.expectNone(REPORT_KEY_URL);
    expect(button('撤銷')).toBeDefined();
  });

  it('toasts a failed create', async () => {
    await render();

    await click('建立金鑰');
    backend
      .expectOne(REPORT_KEY_URL)
      .flush({ detail: '找不到使用者，或帳號已停用' }, { status: 404, statusText: 'Not Found' });
    await settle();

    expect(add).toHaveBeenCalledWith(
      jasmine.objectContaining({ severity: 'error', detail: '找不到使用者，或帳號已停用' }),
    );
    expect(shownKey()).toBeNull();
  });

  it('toasts a failed load', async () => {
    await render('fail');

    expect(add).toHaveBeenCalledWith(
      jasmine.objectContaining({ severity: 'error', detail: '找不到使用者，或帳號已停用' }),
    );
    expect(button('建立金鑰')).toBeUndefined();
  });
});
