import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  NavigationEnd,
  NavigationError,
  NavigationSkipped,
  NavigationStart,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { filter, map } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { ToastModule } from 'primeng/toast';

import { AuthService } from './core/services/auth.service';
import { MenuService } from './core/services/menu.service';

@Component({
  selector: 'app-root',
  imports: [ButtonModule, RouterLink, RouterLinkActive, RouterOutlet, ToastModule],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  private readonly router = inject(Router);
  protected readonly auth = inject(AuthService);
  protected readonly menu = inject(MenuService);

  /**
   * Whether the router is heading for the login page, or is on it. A navigation that is skipped (back to the current
   * page while another is under way) or fails leaves the router where it was.
   */
  private readonly toLoginPage = toSignal(
    this.router.events.pipe(
      filter(
        (event) =>
          event instanceof NavigationStart ||
          event instanceof NavigationSkipped ||
          event instanceof NavigationError,
      ),
      map((event) => (event instanceof NavigationStart ? event.url : this.router.url)),
      map((url) => url.startsWith('/login')),
    ),
    { initialValue: true },
  );

  private readonly onLoginPage = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects.startsWith('/login')),
    ),
    { initialValue: true },
  );

  /**
   * The sidebar layout, for a signed-in user anywhere but the login page. It shows as soon as the user leaves that
   * page, not on arrival: the first page waits for the menu, whose error and retry button are in the sidebar.
   */
  protected readonly showShell = computed(() => !!this.auth.profile() && !this.toLoginPage());

  /** Until the first page opens, the router still holds the login page: keep it out of the layout. */
  protected readonly showPage = computed(() => !this.onLoginPage());

  protected readonly menuHidden = signal(false);
}
