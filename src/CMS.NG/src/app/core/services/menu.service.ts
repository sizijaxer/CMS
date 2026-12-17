import { HttpClient } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { environment } from '@env/environment';
import { Observable, Subscription, filter, map, of, take } from 'rxjs';

import { Menu } from '../models/menu';
import { apiErrorMessage } from '../utils/api-error.util';
import { AuthService } from './auth.service';

export const MENU_URL = `${environment.apiUrl}/menu`;

/**
 * The signed-in user's menu: the sidebar, the home page and which pages open. Loads at sign-in and when the app
 * starts (a refresh), and is forgotten on logout. It hides pages, it does not protect their data.
 */
@Injectable({ providedIn: 'root' })
export class MenuService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  /** Changes at sign-in and logout, but not when the user edits their name. */
  private readonly accessToken = computed(() => this.auth.profile()?.accessToken);

  /** Kept with the token it was loaded for, so it is never used for the next user. */
  private readonly loaded = signal<{ token: string | undefined; menu: Menu } | null>(null);
  private readonly errorState = signal<string | null>(null);
  private request?: Subscription;

  /** Null until it has loaded. */
  readonly menu = computed(() => {
    const loaded = this.loaded();
    return loaded && loaded.token === this.accessToken() ? loaded.menu : null;
  });
  private readonly menu$ = toObservable(this.menu);

  /** Why the last load failed; null while loading and after a success. */
  readonly error = this.errorState.asReadonly();

  constructor() {
    effect(() => {
      this.accessToken();
      const locked = this.auth.mustChangePassword();
      untracked(() => {
        this.request?.unsubscribe();
        this.loaded.set(null);
        this.errorState.set(null);
        // token() is null for an expired one: the route guard then goes to the login page.
        // The API refuses the menu until the default password is changed.
        if (this.auth.token() && !locked) this.load();
      });
    });
  }

  /** Loads the menu (again). The current one stays until the answer arrives. */
  load(): void {
    const token = this.accessToken();
    this.request?.unsubscribe();
    this.errorState.set(null);
    this.request = this.http.get<Menu>(MENU_URL).subscribe({
      next: (menu) => this.loaded.set({ token, menu }),
      error: (error: unknown) => this.errorState.set(apiErrorMessage(error)),
    });
  }

  /** The menu, once it has loaded. A failed load keeps waiting: the user can retry from the sidebar. */
  whenLoaded(): Observable<Menu> {
    const menu = this.menu();
    if (menu) return of(menu);
    // Read the signal again: menu$ lags behind it, and could replay the previous user's menu.
    return this.menu$.pipe(
      map(() => untracked(this.menu)),
      filter((loaded) => loaded !== null),
      take(1),
    );
  }
}

/** The page part of a router URL: no matrix or query parameters, no fragment. */
export function pagePath(url: string): string {
  return url.split(/[;?#]/)[0];
}

/** Whether the menu lets the user open the URL: an Admin any page, others their items and those items' sub-pages. */
export function canOpen(menu: Menu, url: string): boolean {
  const path = pagePath(url);
  return (
    menu.isAdmin ||
    menu.groups.some((group) =>
      group.items.some((item) => path === item.route || path.startsWith(`${item.route}/`)),
    )
  );
}
