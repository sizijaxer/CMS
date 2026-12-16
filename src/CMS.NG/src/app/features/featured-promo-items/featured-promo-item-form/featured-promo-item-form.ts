import { Component, ElementRef, OnInit, inject, input, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { AutoCompleteCompleteEvent, AutoCompleteModule } from 'primeng/autocomplete';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { Observable, Subscription, map, of, switchMap } from 'rxjs';

import { RowAuditBadge } from '../../../core/components/row-audit-badge/row-audit-badge';
import {
  FeaturedPromoItemContent,
  FeaturedPromoItemPlace,
  PromotionLookup,
} from '../../../core/models/featured-promo-item';
import { FeaturedPromoItemService } from '../../../core/services/featured-promo-item.service';
import { LookupService } from '../../../core/services/lookup.service';
import { apiErrorMessage } from '../../../core/utils/api-error.util';

const NOT_BLANK = /\S/;

type Promotion = Pick<PromotionLookup, 'pkid' | 'promoCode'>;

/** The inline form of one slot: edits the item `pkid`, or adds one at `place` when it is null. */
@Component({
  selector: 'app-featured-promo-item-form',
  imports: [RowAuditBadge, ReactiveFormsModule, AutoCompleteModule, ButtonModule, InputTextModule],
  templateUrl: './featured-promo-item-form.html',
  styleUrl: './featured-promo-item-form.scss',
})
export class FeaturedPromoItemForm implements OnInit {
  private readonly service = inject(FeaturedPromoItemService);
  private readonly lookups = inject(LookupService);
  private readonly messages = inject(MessageService);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private lookup?: Subscription;

  readonly place = input.required<FeaturedPromoItemPlace>();
  readonly pkid = input<number | null>(null);
  /** The existing values when editing, the copied ones when pasting, null for an empty form. */
  readonly initial = input<FeaturedPromoItemContent | null>(null);
  readonly saved = output<void>();
  /** A save was refused or failed. The form stays as it is; the list may be out of date. */
  readonly failed = output<void>();
  readonly cancelled = output<void>();

  protected readonly suggestions = signal<PromotionLookup[]>([]);
  protected readonly saving = signal(false);

  protected readonly form = new FormGroup({
    /** The chosen promotion, or the text typed so far. */
    promotion: new FormControl<Promotion | string | null>(null, Validators.required),
    topic: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(NOT_BLANK), Validators.maxLength(100)],
    }),
    description: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(NOT_BLANK), Validators.maxLength(300)],
    }),
  });

  ngOnInit(): void {
    const initial = this.initial();
    if (initial) {
      this.form.setValue({
        promotion: { pkid: initial.promotionPkid, promoCode: initial.promoCode },
        topic: initial.topic,
        description: initial.description,
      });
    }
    setTimeout(() => this.element.nativeElement.querySelector('input')?.focus());
  }

  protected search({ query }: AutoCompleteCompleteEvent): void {
    this.lookup?.unsubscribe();
    this.lookup = this.lookups.getPromotions(query).subscribe({
      next: (promotions) => this.suggestions.set(promotions),
      error: (error) => {
        this.suggestions.set([]); // also ends the loading state of the box
        this.showError('查詢 PromoCode 失敗', error);
      },
    });
  }

  protected invalid(name: 'promotion' | 'topic' | 'description'): boolean {
    const control = this.form.controls[name];
    return control.invalid && control.touched;
  }

  protected save(): void {
    if (this.saving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.saving.set(true);
    this.findPromotion()
      .pipe(
        switchMap((promotion) => {
          if (!promotion) {
            this.form.controls.promotion.setErrors({ unknown: true });
            this.form.controls.promotion.markAsTouched();
            return of(false);
          }
          return this.send(promotion.pkid).pipe(map(() => true));
        }),
      )
      .subscribe({
        next: (done) => {
          this.saving.set(false);
          if (done) this.saved.emit();
        },
        error: (error) => {
          this.saving.set(false);
          this.showError('儲存失敗', error);
          this.failed.emit();
        },
      });
  }

  /** A code typed in full counts even when it was not picked from the suggestions. */
  private findPromotion(): Observable<Promotion | undefined> {
    const value = this.form.controls.promotion.value!;
    if (typeof value !== 'string') return of(value);
    const code = value.trim().toLowerCase();
    return this.lookups
      .getPromotions(value)
      .pipe(map((found) => found.find((p) => p.promoCode.toLowerCase() === code)));
  }

  private send(promotionPkid: number): Observable<unknown> {
    const { topic, description } = this.form.getRawValue();
    const content = { promotionPkid, topic: topic.trim(), description: description.trim() };
    const pkid = this.pkid();
    return pkid === null
      ? this.service.create({ ...this.place(), ...content })
      : this.service.update({ pkid, ...content });
  }

  private showError(summary: string, error: unknown): void {
    this.messages.add({ severity: 'error', summary, detail: apiErrorMessage(error), life: 6000 });
  }
}
