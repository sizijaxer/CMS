import { Component } from '@angular/core';

/** Home for a user whose roles have no menu items. */
@Component({
  selector: 'app-no-pages',
  template: `
    <div class="page-header"><h1>尚未指派頁面</h1></div>
    <div class="card">您的角色目前沒有可使用的頁面，請聯絡系統管理員。</div>
  `,
})
export class NoPages {}
