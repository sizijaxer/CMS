import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { DatePickerModule } from 'primeng/datepicker';

import { DateInput } from './date-input.directive';

@Component({
  imports: [ReactiveFormsModule, DatePickerModule, DateInput],
  template: `<p-datepicker [formControl]="date" dateFormat="yy/mm/dd" />`,
})
class Host {
  readonly date = new FormControl<Date | null>(null);
}

describe('DateInput', () => {
  let fixture: ComponentFixture<Host>;
  let date: FormControl<Date | null>;
  let input: HTMLInputElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({ imports: [Host], providers: [provideNoopAnimations()] });
    fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    await fixture.whenStable();
    date = fixture.componentInstance.date;
    input = fixture.nativeElement.querySelector('input');
  });

  afterEach(() => fixture.destroy());

  /** Inserts text with no key press, then leaves the box, as the browser reports it. */
  const pasteAndLeave = (text: string) => {
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
  };

  it('applies a date entered without a key press', () => {
    pasteAndLeave('2025/06/15');
    expect(date.value).toEqual(new Date(2025, 5, 15));
    expect(date.dirty).toBeTrue();
    expect(input.value).toBe('2025/06/15');
  });

  it('clears the date when the text is cleared', () => {
    date.setValue(new Date(2025, 5, 15));
    pasteAndLeave('');
    expect(date.value).toBeNull();
  });

  it('restores the current date when the text is not a date', () => {
    date.setValue(new Date(2025, 5, 15));
    pasteAndLeave('2025/13/45');
    expect(date.value).toEqual(new Date(2025, 5, 15));
    expect(input.value).toBe('2025/06/15');
  });

  it('keeps Escape to itself only while the calendar is open', async () => {
    const outside = jasmine.createSpy('outside');
    document.addEventListener('keydown', outside);
    const escape = () =>
      input.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Escape',
          keyCode: 27,
          bubbles: true,
          cancelable: true,
        } as KeyboardEventInit),
      );
    input.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.querySelector('.p-datepicker-panel')).not.toBeNull();

    escape();
    expect(outside).not.toHaveBeenCalled();
    escape();
    expect(outside).toHaveBeenCalledTimes(1);
    document.removeEventListener('keydown', outside);
  });
});
