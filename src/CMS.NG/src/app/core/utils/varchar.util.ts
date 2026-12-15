import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/**
 * Estimates how many bytes a value takes in a varchar column of the CMS database (code page 950):
 * 1 for ASCII, 2 for anything else. The API makes the exact check, including characters the code
 * page cannot hold.
 */
export function varcharBytes(value: string): number {
  let bytes = 0;
  for (const char of value) bytes += char.charCodeAt(0) < 0x80 ? 1 : 2;
  return bytes;
}

/** Fails when the trimmed value is estimated to need more than `max` bytes. */
export function maxVarcharBytes(max: number): ValidatorFn {
  return (control: AbstractControl<string | null>): ValidationErrors | null => {
    const bytes = varcharBytes((control.value ?? '').trim());
    return bytes > max ? { maxVarcharBytes: { max, actual: bytes } } : null;
  };
}
