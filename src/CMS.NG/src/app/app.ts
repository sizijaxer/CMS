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
        { label: '發布狀態 PublishStatus', icon: 'pi pi-flag', link: '/publish-statuses' },
      ],
    },
  ];

  protected readonly menuHidden = signal(false);
}
