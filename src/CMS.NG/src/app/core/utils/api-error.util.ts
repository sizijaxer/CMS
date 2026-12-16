import { HttpErrorResponse } from '@angular/common/http';
import { MessageService } from 'primeng/api';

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

/** A 5xx answer. `authInterceptor` shows the toast for these, whichever page made the call. */
export function isServerError(error: unknown): error is HttpErrorResponse {
  return error instanceof HttpErrorResponse && error.status >= 500;
}

/** The error toast of a failed action. Does nothing for a 5xx, which already has the interceptor's toast. */
export function showApiError(
  messages: MessageService,
  summary: string,
  error: unknown,
  detail = apiErrorMessage(error),
): void {
  if (isServerError(error)) return;
  messages.add({ severity: 'error', summary, detail, life: 6000 });
}
