import { HttpErrorResponse } from '@angular/common/http';
import { MessageService } from 'primeng/api';

import { apiErrorMessage, showApiError } from './api-error.util';

describe('apiErrorMessage', () => {
  const message = (status: number, error: unknown) =>
    apiErrorMessage(new HttpErrorResponse({ status, error }));

  it('prefers field errors, then the problem detail', () => {
    expect(message(400, { errors: { RoleId: ['必填'], RoleName: ['太長'] } })).toBe('必填\n太長');
    expect(message(409, { detail: '已存在' })).toBe('已存在');
  });

  it('explains connection failures and falls back for anything else', () => {
    expect(message(0, new ProgressEvent('error'))).toBe('無法連線到伺服器');
    expect(message(500, null)).toContain('未預期');
    expect(apiErrorMessage(new Error('x'))).toContain('未預期');
  });
});

describe('showApiError', () => {
  it('shows a toast, except for a 5xx, which the interceptor already showed', () => {
    const messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);

    showApiError(messages, '儲存失敗', new HttpErrorResponse({ status: 500 }));
    expect(messages.add).not.toHaveBeenCalled();

    showApiError(
      messages,
      '儲存失敗',
      new HttpErrorResponse({ status: 409, error: { detail: '已存在' } }),
    );
    expect(messages.add).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ severity: 'error', summary: '儲存失敗', detail: '已存在' }),
    );
  });
});
