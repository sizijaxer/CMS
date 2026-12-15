import { HttpErrorResponse } from '@angular/common/http';

/** Extracts a displayable message from an ASP.NET Core ProblemDetails response. */
export function apiErrorMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0) return '無法連線到伺服器';
    const fieldErrors = Object.values<string[]>(error.error?.errors ?? {}).flat();
    if (fieldErrors.length) return fieldErrors.join('\n');
    if (error.error?.detail) return error.error.detail;
  }
  return '發生未預期的錯誤，請稍後再試';
}
