import { Component, OnInit, inject, input, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { Observable } from 'rxjs';

import { RowAuditBadge } from '../../../core/components/row-audit-badge/row-audit-badge';
import { PublishStatusRequest } from '../../../core/models/publish-status';
import { PublishStatusService } from '../../../core/services/publish-status.service';
import { apiErrorMessage } from '../../../core/utils/api-error.util';

const NOT_BLANK = /\S/;

@Component({
  selector: 'app-publish-status-form',
  imports: [
    RowAuditBadge,
    ReactiveFormsModule,
    RouterLink,
    ButtonModule,
    CheckboxModule,
    InputNumberModule,
    InputTextModule,
  ],
  templateUrl: './publish-status-form.html',
  styleUrl: './publish-status-form.scss',
})
export class PublishStatusForm implements OnInit {
  private readonly service = inject(PublishStatusService);
  private readonly router = inject(Router);
  private readonly messages = inject(MessageService);

  /** Route parameter: the pkid when editing, absent when adding. */
  readonly id = input<string>();

  /** The loaded record's pkid, for its RowAudit history; null when adding. */
  protected readonly pkid = signal<number | null>(null);
  protected readonly ready = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly saving = signal(false);

  protected readonly form = new FormGroup({
    // tinyint, not an IDENTITY column: the user chooses it.
    pkid: new FormControl<number | null>(null, [
      Validators.required,
      Validators.min(0),
      Validators.max(255),
    ]),
    description: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(NOT_BLANK), Validators.maxLength(50)],
    }),
    isDraft: new FormControl(false, { nonNullable: true }),
    isPublished: new FormControl(false, { nonNullable: true }),
    isDiscontinued: new FormControl(false, { nonNullable: true }),
  });

  ngOnInit(): void {
    const id = this.id();
    if (id === undefined) {
      this.ready.set(true);
      return;
    }
    this.service.get(id).subscribe({
      next: (status) => {
        this.form.patchValue(status);
        this.pkid.set(status.pkid);
        this.form.controls.pkid.disable();
        this.ready.set(true);
      },
      error: (error) => this.loadError.set(apiErrorMessage(error)),
    });
  }

  protected showError(name: 'pkid' | 'description'): boolean {
    const control = this.form.controls[name];
    return control.invalid && control.touched;
  }

  protected save(): void {
    if (!this.ready() || this.saving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const value = this.form.getRawValue();
    const request: PublishStatusRequest = {
      ...value,
      pkid: value.pkid!,
      description: value.description.trim(),
    };
    const save$: Observable<unknown> =
      this.id() === undefined ? this.service.create(request) : this.service.update(request);

    this.saving.set(true);
    save$.subscribe({
      next: () => {
        this.messages.add({ severity: 'success', summary: '已儲存', detail: request.description });
        this.router.navigate(['/publish-statuses', request.pkid]);
      },
      error: (error) => {
        this.saving.set(false);
        this.messages.add({
          severity: 'error',
          summary: '儲存失敗',
          detail: apiErrorMessage(error),
          life: 6000,
        });
      },
    });
  }
}
