import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { environment } from '@env/environment';
import { MessageService } from 'primeng/api';
import { catchError, throwError } from 'rxjs';

import { AuthService, LOGIN_URL } from '../services/auth.service';
import { apiErrorMessage, isServerError } from '../utils/api-error.util';

/**
 * Adds `Authorization: Bearer <token>` to CMS.API requests (never to other hosts). A 401 from the API ends the
 * session and goes to the login page, except from login itself, where it means wrong credentials.
 * A 403 with the code `password_change_required` goes to the change-password page.
 * A 5xx shows an error toast with the API's safe message. Every error still reaches the caller.
 */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  if (!request.url.startsWith(`${environment.apiUrl}/`)) return next(request);

  const auth = inject(AuthService);
  const router = inject(Router);
  const messages = inject(MessageService);
  const token = auth.profile()?.accessToken;
  const sent = token
    ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : request;

  return next(sent).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 401 && request.url !== LOGIN_URL) {
        // Already signed out, or signed in again: a page's other requests fail too, after the first one did this.
        if (!token || auth.profile()?.accessToken !== token) return throwError(() => error);
        auth.logout(currentUrl(router));
      } else if (isPasswordChangeRequired(error)) {
        if (auth.profile()?.accessToken === token) auth.requirePasswordChange(currentUrl(router));
      } else if (isServerError(error)) {
        messages.add({
          severity: 'error',
          summary: '系統錯誤',
          detail: apiErrorMessage(error),
          life: 6000,
        });
      }
      return throwError(() => error);
    }),
  );
};

/** During a navigation (the menu loads before the first page), where it is going; otherwise the current page. */
function currentUrl(router: Router): string {
  const target = router.getCurrentNavigation()?.extractedUrl;
  return target ? router.serializeUrl(target) : router.url;
}

function isPasswordChangeRequired(error: unknown): boolean {
  return (
    error instanceof HttpErrorResponse &&
    error.status === 403 &&
    error.error?.code === 'password_change_required'
  );
}
