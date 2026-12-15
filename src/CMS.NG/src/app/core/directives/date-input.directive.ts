import { Directive, inject } from '@angular/core';
import { DatePicker } from 'primeng/datepicker';

/**
 * Fixes two gaps in how `p-datepicker` handles its text box. Applies to every picker in a
 * component that imports it.
 *
 * - PrimeNG parses the text only after a key press, so a date that arrives without one (pasted with
 *   the mouse, dictated) is dropped on blur. `change` fires before blur and before Enter submits.
 * - Escape closes the calendar, but a surrounding drawer or dialog would close with it.
 */
@Directive({
  selector: 'p-datepicker',
  host: {
    '(change)': 'applyText($event)',
    '(keydown.escape)': 'keepEscape($event)',
  },
})
export class DateInput {
  private readonly picker = inject(DatePicker);

  protected applyText(event: Event): void {
    const text = (event.target as HTMLInputElement).value;
    let date: Date | null;
    try {
      date = this.picker.parseValueFromString(text) as Date | null;
    } catch {
      return; // Not a date: the picker restores the current value on blur.
    }
    if (date && !this.picker.isValidSelection(date)) return;
    if (date?.getTime() === (this.picker.value as Date | null)?.getTime()) return;
    this.picker.updateModel(date);
    this.picker.updateUI();
  }

  /** The picker marks the event as handled only when it closed its calendar. */
  protected keepEscape(event: Event): void {
    if (event.defaultPrevented) event.stopPropagation();
  }
}
