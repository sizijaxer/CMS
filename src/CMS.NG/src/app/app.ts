import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { ToastModule } from 'primeng/toast';

import { AuthService } from './core/services/auth.service';

interface NavGroup {
  label: string;
  /** Shown only to users with the Admin role. */
  adminOnly?: boolean;
  items: { label: string; icon: string; link: string }[];
}

@Component({
  selector: 'app-root',
  imports: [RouterLink, RouterLinkActive, RouterOutlet, ToastModule],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  private readonly router = inject(Router);
  protected readonly auth = inject(AuthService);

  private readonly allNavGroups: NavGroup[] = [
    {
      label: '系統管理 Admin',
      adminOnly: true,
      items: [
        { label: '角色 AppRole', icon: 'pi pi-id-card', link: '/app-roles' },
        { label: '使用者 AppUser', icon: 'pi pi-users', link: '/app-users' },
        { label: '發布狀態 PublishStatus', icon: 'pi pi-flag', link: '/publish-statuses' },
      ],
    },
    {
      label: '課程管理 Course',
      items: [
        { label: '合作廠商 Partner', icon: 'pi pi-building', link: '/partners' },
        { label: '課程群組 CourseGroup', icon: 'pi pi-sitemap', link: '/course-groups' },
        { label: '課程 Course', icon: 'pi pi-book', link: '/courses' },
      ],
    },
    {
      label: '首頁 Home',
      items: [
        {
          label: '上稿作業 FeaturedPromoItem',
          icon: 'pi pi-calendar',
          link: '/featured-promo-items',
        },
      ],
    },
  ];

  /** Roles come from the stored token; this hides menu items, it does not protect the pages. */
  protected readonly navGroups = computed(() =>
    this.allNavGroups.filter((group) => !group.adminOnly || this.auth.isAdmin()),
  );

  private readonly onLoginPage = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects.startsWith('/login')),
    ),
    { initialValue: true },
  );

  /** The sidebar layout, for a signed-in user anywhere but the login page. */
  protected readonly showShell = computed(() => !!this.auth.profile() && !this.onLoginPage());

  protected readonly menuHidden = signal(false);
}
