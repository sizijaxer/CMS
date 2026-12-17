import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { map } from 'rxjs';

import { AuthService } from '../services/auth.service';
import { MenuService, canOpen, pagePath } from '../services/menu.service';
import { returnUrlParams } from '../utils/return-url.util';

/** Pages every signed-in user can open, whatever their menu: home and the profile. */
const ALWAYS_OPEN = ['/', '/profile'];

/**
 * App pages need a token in session storage (and not past its expiry); otherwise go to the login page. A user with the
 * system default password gets no page but the one to change it. A page must also be in the user's menu, so this waits
 * for the menu to load; otherwise go home with a toast.
 */
export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.token()) {
    auth.clear();
    return router.createUrlTree(['/login'], {
      queryParams: state.url && state.url !== '/' ? { returnUrl: state.url } : {},
    });
  }

  if (auth.mustChangePassword()) {
    return router.createUrlTree(['/change-password'], { queryParams: returnUrlParams(state.url) });
  }

  if (ALWAYS_OPEN.includes(pagePath(state.url))) return true;

  const messages = inject(MessageService);
  return inject(MenuService)
    .whenLoaded()
    .pipe(
      map((menu) => {
        if (canOpen(menu, state.url)) return true;
        messages.add({
          severity: 'warn',
          summary: '沒有權限',
          detail: '您沒有開啟此頁面的權限，已返回首頁',
          life: 6000,
        });
        return router.createUrlTree(['/']);
      }),
    );
};

/** The change-password page is only for a user who must change it; others use the profile page. */
export const changePasswordGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.token()) {
    auth.clear();
    return router.createUrlTree(['/login']);
  }
  return auth.mustChangePassword() || router.createUrlTree(['/']);
};

/**
 * Home is the first item in the user's menu. With no items, the route's own page opens: the no-pages notice.
 * Skips an item whose page this version of the app does not have (an old tab after a release): its URL would be
 * unknown and lead back home, forever.
 */
export const homeGuard: CanActivateFn = () => {
  const router = inject(Router);
  return inject(MenuService)
    .whenLoaded()
    .pipe(
      map((menu) => {
        const first = menu.groups
          .flatMap((group) => group.items)
          .find((item) => hasPage(router, item.route));
        return first ? router.parseUrl(first.route) : true;
      }),
    );
};

function hasPage(router: Router, route: string): boolean {
  return router.config.some((parent) => parent.children?.some((page) => `/${page.path}` === route));
}
