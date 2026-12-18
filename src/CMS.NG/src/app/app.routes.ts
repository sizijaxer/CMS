import { Routes } from '@angular/router';

import { authGuard, changePasswordGuard, homeGuard } from './core/guards/auth.guard';

export const routes: Routes = [
  {
    path: 'login',
    title: '登入',
    loadComponent: () => import('./features/login/login').then((m) => m.Login),
  },
  {
    path: 'change-password',
    title: '變更密碼',
    canActivate: [changePasswordGuard],
    loadComponent: () =>
      import('./features/change-password/change-password').then((m) => m.ChangePassword),
  },
  {
    // Every app page needs a token in session storage and, but for home and the profile, a menu item.
    path: '',
    canActivateChild: [authGuard],
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: '首頁',
        canActivate: [homeGuard],
        loadComponent: () => import('./features/no-pages/no-pages').then((m) => m.NoPages),
      },
      {
        path: 'profile',
        title: '我的資料 My Profile',
        loadComponent: () => import('./features/profile/profile').then((m) => m.Profile),
      },
      {
        path: 'app-roles',
        children: [
          {
            path: '',
            title: '角色 AppRole',
            loadComponent: () =>
              import('./features/app-roles/app-role-list/app-role-list').then((m) => m.AppRoleList),
          },
          {
            path: 'new',
            title: '新增角色',
            loadComponent: () =>
              import('./features/app-roles/app-role-form/app-role-form').then((m) => m.AppRoleForm),
          },
          {
            path: ':id',
            title: '檢視角色',
            loadComponent: () =>
              import('./features/app-roles/app-role-detail/app-role-detail').then(
                (m) => m.AppRoleDetail,
              ),
          },
          {
            path: ':id/edit',
            title: '編輯角色',
            loadComponent: () =>
              import('./features/app-roles/app-role-form/app-role-form').then((m) => m.AppRoleForm),
          },
        ],
      },
      {
        path: 'app-users',
        children: [
          {
            path: '',
            title: '使用者 AppUser',
            loadComponent: () =>
              import('./features/app-users/app-user-list/app-user-list').then((m) => m.AppUserList),
          },
          {
            path: 'new',
            title: '新增使用者',
            loadComponent: () =>
              import('./features/app-users/app-user-form/app-user-form').then((m) => m.AppUserForm),
          },
          {
            path: ':id',
            title: '檢視使用者',
            loadComponent: () =>
              import('./features/app-users/app-user-detail/app-user-detail').then(
                (m) => m.AppUserDetail,
              ),
          },
          {
            path: ':id/edit',
            title: '編輯使用者',
            loadComponent: () =>
              import('./features/app-users/app-user-form/app-user-form').then((m) => m.AppUserForm),
          },
        ],
      },
      {
        path: 'menus',
        title: '選單維護 Menu',
        loadComponent: () =>
          import('./features/menus/menu-editor/menu-editor').then((m) => m.MenuEditor),
      },
      {
        path: 'menu-authorizations',
        title: '選單權限 Menu Authorization',
        loadComponent: () =>
          import('./features/menu-authorizations/menu-authorization/menu-authorization').then(
            (m) => m.MenuAuthorizationPage,
          ),
      },
      {
        path: 'token-usages',
        title: '用量儀表板 Token Usage',
        loadComponent: () =>
          import('./features/token-usages/token-usage-dashboard/token-usage-dashboard').then(
            (m) => m.TokenUsageDashboard,
          ),
      },
      {
        path: 'publish-statuses',
        children: [
          {
            path: '',
            title: '發布狀態 PublishStatus',
            loadComponent: () =>
              import('./features/publish-statuses/publish-status-list/publish-status-list').then(
                (m) => m.PublishStatusList,
              ),
          },
          {
            path: 'new',
            title: '新增發布狀態',
            loadComponent: () =>
              import('./features/publish-statuses/publish-status-form/publish-status-form').then(
                (m) => m.PublishStatusForm,
              ),
          },
          {
            path: ':id',
            title: '檢視發布狀態',
            loadComponent: () =>
              import('./features/publish-statuses/publish-status-detail/publish-status-detail').then(
                (m) => m.PublishStatusDetail,
              ),
          },
          {
            path: ':id/edit',
            title: '編輯發布狀態',
            loadComponent: () =>
              import('./features/publish-statuses/publish-status-form/publish-status-form').then(
                (m) => m.PublishStatusForm,
              ),
          },
        ],
      },
      {
        path: 'partners',
        children: [
          {
            path: '',
            title: '合作廠商 Partner',
            loadComponent: () =>
              import('./features/partners/partner-list/partner-list').then((m) => m.PartnerList),
          },
          {
            path: 'new',
            title: '新增合作廠商',
            loadComponent: () =>
              import('./features/partners/partner-form/partner-form').then((m) => m.PartnerForm),
          },
          {
            path: ':id',
            title: '檢視合作廠商',
            loadComponent: () =>
              import('./features/partners/partner-detail/partner-detail').then(
                (m) => m.PartnerDetail,
              ),
          },
          {
            path: ':id/edit',
            title: '編輯合作廠商',
            loadComponent: () =>
              import('./features/partners/partner-form/partner-form').then((m) => m.PartnerForm),
          },
        ],
      },
      {
        path: 'course-groups',
        children: [
          {
            path: '',
            title: '課程群組 CourseGroup',
            loadComponent: () =>
              import('./features/course-groups/course-group-list/course-group-list').then(
                (m) => m.CourseGroupList,
              ),
          },
          {
            path: 'new',
            title: '新增課程群組',
            loadComponent: () =>
              import('./features/course-groups/course-group-form/course-group-form').then(
                (m) => m.CourseGroupForm,
              ),
          },
          {
            path: ':id',
            title: '檢視課程群組',
            loadComponent: () =>
              import('./features/course-groups/course-group-detail/course-group-detail').then(
                (m) => m.CourseGroupDetail,
              ),
          },
          {
            path: ':id/edit',
            title: '編輯課程群組',
            loadComponent: () =>
              import('./features/course-groups/course-group-form/course-group-form').then(
                (m) => m.CourseGroupForm,
              ),
          },
        ],
      },
      {
        path: 'courses',
        children: [
          {
            path: '',
            title: '課程 Course',
            loadComponent: () =>
              import('./features/courses/course-list/course-list').then((m) => m.CourseList),
          },
          {
            path: 'new',
            title: '新增課程',
            loadComponent: () =>
              import('./features/courses/course-form/course-form').then((m) => m.CourseForm),
          },
          {
            path: ':id',
            title: '檢視課程',
            loadComponent: () =>
              import('./features/courses/course-detail/course-detail').then((m) => m.CourseDetail),
          },
          {
            path: ':id/edit',
            title: '編輯課程',
            loadComponent: () =>
              import('./features/courses/course-form/course-form').then((m) => m.CourseForm),
          },
        ],
      },
      {
        path: 'featured-promo-items',
        title: '上稿作業 FeaturedPromoItem',
        loadComponent: () =>
          import('./features/featured-promo-items/featured-promo-item-list/featured-promo-item-list').then(
            (m) => m.FeaturedPromoItemList,
          ),
      },
      { path: '**', redirectTo: '/' },
    ],
  },
];
