import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { InputTextModule } from 'primeng/inputtext';

import { ReportKeyStatus } from '../../../core/models/report-key';
import { ReportKeyService } from '../../../core/services/report-key.service';
import { showApiError } from '../../../core/utils/api-error.util';

type Confirm = 'replace' | 'revoke';

/**
 * 回報金鑰 on 我的資料: the key the Claude Code hook uses to report the user's token usage. A new key is shown once,
 * until the page is left; the API never returns it again.
 */
@Component({
  selector: 'app-report-key',
  imports: [DatePipe, ButtonModule, ConfirmDialogModule, InputTextModule],
  providers: [ConfirmationService],
  templateUrl: './report-key.html',
  styleUrl: './report-key.scss',
})
export class ReportKey implements OnInit {
  private readonly service = inject(ReportKeyService);
  private readonly messages = inject(MessageService);
  private readonly confirmation = inject(ConfirmationService);

  protected readonly status = signal<ReportKeyStatus | null>(null);
  protected readonly newKey = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly confirming = signal<Confirm | null>(null);

  ngOnInit(): void {
    this.service.status().subscribe({
      next: (status) => this.status.set(status),
      error: (error) => showApiError(this.messages, '讀取回報金鑰失敗', error),
    });
  }

  protected create(): void {
    if (this.status()?.exists) {
      this.ask('replace', '產生新金鑰', () => this.doCreate());
    } else {
      this.doCreate();
    }
  }

  protected revoke(): void {
    this.ask('revoke', '撤銷金鑰', () => this.doRevoke());
  }

  protected copy(): void {
    const key = this.newKey();
    if (!key) return;
    const failed = () =>
      this.messages.add({ severity: 'error', summary: '複製失敗', detail: '請手動選取並複製' });
    // There is no clipboard API outside a secure context (plain HTTP on a host other than localhost).
    if (!navigator.clipboard?.writeText) {
      failed();
      return;
    }
    navigator.clipboard
      .writeText(key)
      .then(() => this.messages.add({ severity: 'success', summary: '已複製' }), failed);
  }

  private ask(kind: Confirm, acceptLabel: string, accept: () => void): void {
    this.confirming.set(kind);
    this.confirmation.confirm({
      header: kind === 'replace' ? '重新產生確認' : '撤銷確認',
      acceptLabel,
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary' },
      defaultFocus: 'reject',
      accept,
    });
  }

  private doCreate(): void {
    this.busy.set(true);
    this.service.create().subscribe({
      next: (created) => {
        this.busy.set(false);
        this.newKey.set(created.key);
        this.status.set({ exists: true, createdTime: created.createdTime, lastUsedTime: null });
      },
      error: (error) => {
        this.busy.set(false);
        showApiError(this.messages, '建立回報金鑰失敗', error);
      },
    });
  }

  private doRevoke(): void {
    this.busy.set(true);
    this.service.revoke().subscribe({
      next: () => {
        this.busy.set(false);
        this.newKey.set(null);
        this.status.set({ exists: false, createdTime: null, lastUsedTime: null });
        this.messages.add({ severity: 'success', summary: '已撤銷' });
      },
      error: (error) => {
        this.busy.set(false);
        showApiError(this.messages, '撤銷回報金鑰失敗', error);
      },
    });
  }
}
