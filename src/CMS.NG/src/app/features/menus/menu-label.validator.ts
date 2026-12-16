import { AbstractControl, ValidationErrors } from '@angular/forms';

/** A group's or item's label: required and at most 100 characters, as saved: without the spaces around it. */
export function menuLabel(control: AbstractControl<string>): ValidationErrors | null {
  const { length } = control.value.trim();
  return length >= 1 && length <= 100 ? null : { label: true };
}
