import { HttpErrorResponse } from '@angular/common/http';

import { apiErrorMessage } from './api-error.util';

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
