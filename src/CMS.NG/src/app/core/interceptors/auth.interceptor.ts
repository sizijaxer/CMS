import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { environment } from '@env/environment';
import { catchError, throwError } from 'rxjs';

import { AuthService, LOGIN_URL } from '../services/auth.service';

/**
 * Adds `Authorization: Bearer <token>` to CMS.API requests (never to other hosts). A 401 from the API ends the
 * session and goes to the login page, except from login itself, where it means wrong credentials.
 */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  if (!request.url.startsWith(`${environment.apiUrl}/`)) return next(request);

  const auth = inject(AuthService);
  const router = inject(Router);
  const token = auth.profile()?.accessToken;
  const sent = token
    ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : request;

  return next(sent).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 401 && request.url !== LOGIN_URL) {
        auth.logout(router.url);
      }
      return throwError(() => error);
    }),
  );
};
