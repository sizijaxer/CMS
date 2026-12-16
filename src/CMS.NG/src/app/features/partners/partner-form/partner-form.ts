import { Component, OnInit, inject, input, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { Observable, map } from 'rxjs';

import { RowAuditBadge } from '../../../core/components/row-audit-badge/row-audit-badge';
import { PartnerRequest } from '../../../core/models/partner';
import { PartnerService } from '../../../core/services/partner.service';
import { apiErrorMessage } from '../../../core/utils/api-error.util';
import { maxVarcharBytes } from '../../../core/utils/varchar.util';

const NOT_BLANK = /\S/;
const requiredText = (maxLength: number) => [
  Validators.required,
  Validators.pattern(NOT_BLANK),
  Validators.maxLength(maxLength),
];

type FieldName =
  | 'name'
  | 'appKey'
  | 'nameOnPartnerMenu'
  | 'nameOnCourseDetailPage'
  | 'displayOrder'
  | 'imageFilename';

@Component({
  selector: 'app-partner-form',
  imports: [
    RowAuditBadge,
    ReactiveFormsModule,
    RouterLink,
    ButtonModule,
    InputNumberModule,
    InputTextModule,
  ],
  templateUrl: './partner-form.html',
})
export class PartnerForm implements OnInit {
  private readonly service = inject(PartnerService);
  private readonly router = inject(Router);
  private readonly messages = inject(MessageService);

  /** Route parameter: the pkid when editing, absent when adding. */
  readonly id = input<string>();

  protected readonly ready = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly saving = signal(false);
  /** The loaded partner's pkid; the database assigns it when adding. */
  protected readonly pkid = signal<number | null>(null);

  protected readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: requiredText(50) }),
    // varchar(10) and varchar(50): the limits count bytes.
    appKey: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(NOT_BLANK), maxVarcharBytes(10)],
    }),
    nameOnPartnerMenu: new FormControl('', { nonNullable: true, validators: requiredText(200) }),
    nameOnCourseDetailPage: new FormControl('', {
      nonNullable: true,
      validators: requiredText(50),
    }),
    displayOrder: new FormControl<number | null>(0, Validators.required),
    imageFilename: new FormControl<string | null>(null, maxVarcharBytes(50)),
  });

  ngOnInit(): void {
    const id = this.id();
    if (id === undefined) {
      this.ready.set(true);
      return;
    }
    this.service.get(id).subscribe({
      next: (partner) => {
        this.pkid.set(partner.pkid);
        this.form.patchValue(partner);
        this.ready.set(true);
      },
      error: (error) => this.loadError.set(apiErrorMessage(error)),
    });
  }

  protected showError(name: FieldName): boolean {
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
    const request: PartnerRequest = {
      pkid: this.pkid() ?? 0,
      name: value.name.trim(),
      appKey: value.appKey.trim(),
      nameOnPartnerMenu: value.nameOnPartnerMenu.trim(),
      nameOnCourseDetailPage: value.nameOnCourseDetailPage.trim(),
      displayOrder: value.displayOrder!,
      imageFilename: value.imageFilename?.trim() || null,
    };
    const save$: Observable<number> =
      this.id() === undefined
        ? this.service.create(request).pipe(map((partner) => partner.pkid))
        : this.service.update(request).pipe(map(() => request.pkid));

    this.saving.set(true);
    save$.subscribe({
      next: (pkid) => {
        this.messages.add({ severity: 'success', summary: '已儲存', detail: request.name });
        this.router.navigate(['/partners', pkid]);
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
