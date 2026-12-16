import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/** The API's PasswordPolicy.Message, word for word. */
export const PASSWORD_POLICY_MESSAGE =
  '密碼長度至少需 8 碼，且內容須至少包含四種字元的其中三種：大寫英文／小寫英文／數字／符號' +
  ' (Password must be at least 8 characters and contain at least 3 of the 4 classes: uppercase / lowercase / digit / symbol.)';

/**
 * Same rule as the API's PasswordPolicy: at least 8 characters and 3 of A–Z, a–z, 0–9 and ASCII symbols
 * (printable punctuation such as !@#$). A space or a Chinese character counts toward the length only.
 */
export function isComplexPassword(password: string): boolean {
  if (password.length < 8) return false;
  const classes = [/[A-Z]/, /[a-z]/, /[0-9]/, /[!-\/:-@[-`{-~]/].filter((pattern) =>
    pattern.test(password),
  );
  return classes.length >= 3;
}

/** `{ passwordPolicy: true }` for a non-empty value that fails the rule; required is left to Validators.required. */
export const passwordPolicyValidator: ValidatorFn = (control) =>
  control.value && !isComplexPassword(control.value) ? { passwordPolicy: true } : null;

/** On the form group: `{ passwordMismatch: true }` while both are filled in and differ. */
export function passwordsMatchValidator(field: string, confirmField: string): ValidatorFn {
  return (group: AbstractControl): ValidationErrors | null => {
    const value = group.get(field)?.value;
    const confirm = group.get(confirmField)?.value;
    return value && confirm && value !== confirm ? { passwordMismatch: true } : null;
  };
}
