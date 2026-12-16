import { inject } from '@angular/core';
import { CanActivateFn, RedirectFunction, Router } from '@angular/router';

import { AuthService } from '../services/auth.service';

/** App pages need a token in session storage (and not past its expiry); otherwise go to the login page. */
export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  if (auth.token()) return true;

  auth.clear();
  return inject(Router).createUrlTree(['/login'], {
    queryParams: state.url && state.url !== '/' ? { returnUrl: state.url } : {},
  });
};

/** The first page in the menu (系統管理 Admin is hidden without the Admin role), or the login page. */
export const homeRedirect: RedirectFunction = () => {
  const auth = inject(AuthService);
  if (!auth.token()) return '/login';
  return auth.isAdmin() ? '/app-roles' : '/partners';
};
