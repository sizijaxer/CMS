import { Component, OnInit, input, output } from '@angular/core';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
} from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';

import { RowAuditBadge } from '../../../core/components/row-audit-badge/row-audit-badge';
import { MenuGroupLabels, MenuGroupNode } from '../../../core/models/menu-group';

/** Required and at most 100 characters, as saved: without the spaces around it. */
function label(control: AbstractControl<string>): ValidationErrors | null {
  const { length } = control.value.trim();
  return length >= 1 && length <= 100 ? null : { label: true };
}

/** The content of the add / edit dialog. The editor saves, and closes the dialog. */
@Component({
  selector: 'app-menu-group-form',
  imports: [RowAuditBadge, ReactiveFormsModule, ButtonModule, InputTextModule],
  templateUrl: './menu-group-form.html',
  styleUrl: './menu-group-form.scss',
})
export class MenuGroupForm implements OnInit {
  /** The group to edit; null when adding. */
  readonly group = input.required<MenuGroupNode | null>();
  readonly saving = input(false);

  /** The trimmed labels of a valid form. */
  readonly save = output<MenuGroupLabels>();
  readonly cancelled = output<void>();

  protected readonly form = new FormGroup({
    labelZh: new FormControl('', { nonNullable: true, validators: label }),
    labelEn: new FormControl('', { nonNullable: true, validators: label }),
  });

  ngOnInit(): void {
    const group = this.group();
    if (group) this.form.setValue({ labelZh: group.labelZh, labelEn: group.labelEn });
  }

  protected showError(name: 'labelZh' | 'labelEn'): boolean {
    const control = this.form.controls[name];
    return control.invalid && control.touched;
  }

  protected submit(): void {
    if (this.saving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { labelZh, labelEn } = this.form.getRawValue();
    this.save.emit({ labelZh: labelZh.trim(), labelEn: labelEn.trim() });
  }
}
