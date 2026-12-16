import { Component, OnInit, inject, input, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { Observable, map } from 'rxjs';

import { RowAuditBadge } from '../../../core/components/row-audit-badge/row-audit-badge';
import { CourseGroupRequest } from '../../../core/models/course-group';
import { CourseGroupService } from '../../../core/services/course-group.service';
import { apiErrorMessage } from '../../../core/utils/api-error.util';

const NOT_BLANK = /\S/;

@Component({
  selector: 'app-course-group-form',
  imports: [RowAuditBadge, ReactiveFormsModule, RouterLink, ButtonModule, InputTextModule],
  templateUrl: './course-group-form.html',
})
export class CourseGroupForm implements OnInit {
  private readonly service = inject(CourseGroupService);
  private readonly router = inject(Router);
  private readonly messages = inject(MessageService);

  /** Route parameter: the pkid when editing, absent when adding. */
  readonly id = input<string>();

  protected readonly ready = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly saving = signal(false);
  /** The loaded group's pkid; the database assigns it when adding. */
  protected readonly pkid = signal<number | null>(null);

  protected readonly form = new FormGroup({
    description: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(NOT_BLANK), Validators.maxLength(100)],
    }),
  });

  ngOnInit(): void {
    const id = this.id();
    if (id === undefined) {
      this.ready.set(true);
      return;
    }
    this.service.get(id).subscribe({
      next: (group) => {
        this.pkid.set(group.pkid);
        this.form.patchValue(group);
        this.ready.set(true);
      },
      error: (error) => this.loadError.set(apiErrorMessage(error)),
    });
  }

  protected showError(): boolean {
    const control = this.form.controls.description;
    return control.invalid && control.touched;
  }

  protected save(): void {
    if (!this.ready() || this.saving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const request: CourseGroupRequest = {
      pkid: this.pkid() ?? 0,
      description: this.form.getRawValue().description.trim(),
    };
    const save$: Observable<number> =
      this.id() === undefined
        ? this.service.create(request).pipe(map((group) => group.pkid))
        : this.service.update(request).pipe(map(() => request.pkid));

    this.saving.set(true);
    save$.subscribe({
      next: (pkid) => {
        this.messages.add({ severity: 'success', summary: '已儲存', detail: request.description });
        this.router.navigate(['/course-groups', pkid]);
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
