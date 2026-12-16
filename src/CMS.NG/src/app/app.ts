import { Component, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ToastModule } from 'primeng/toast';

interface NavGroup {
  label: string;
  items: { label: string; icon: string; link: string }[];
}

@Component({
  selector: 'app-root',
  imports: [RouterLink, RouterLinkActive, RouterOutlet, ToastModule],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly navGroups: NavGroup[] = [
    {
      label: '系統管理 Admin',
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

  protected readonly menuHidden = signal(false);
}
