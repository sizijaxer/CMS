import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { TabsModule } from 'primeng/tabs';
import { Observable, Subscription } from 'rxjs';

import {
  FeaturedPromoItem,
  FeaturedPromoItemContent,
  FeaturedPromoItemPlace,
  TrainingCenterLookup,
} from '../../../core/models/featured-promo-item';
import { FeaturedPromoItemService } from '../../../core/services/featured-promo-item.service';
import { LookupService } from '../../../core/services/lookup.service';
import { apiErrorMessage } from '../../../core/utils/api-error.util';
import { addDays, parseIsoDate, startOfWeek, toIsoDate } from '../../../core/utils/date.util';
import { loadSession, saveSession } from '../../../core/utils/session-storage.util';
import { FeaturedPromoItemForm } from '../featured-promo-item-form/featured-promo-item-form';

const FILTERS_KEY = 'featured-promo-item-list-filters';
const SLOTS = [1, 2, 3];
const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

const monthDay = (date: Date) => `${date.getMonth() + 1}/${date.getDate()}`;

interface Row {
  slot: number;
  item: FeaturedPromoItem | null;
  /** Names the row in button labels, e.g. `3/16 版位 1`. */
  name: string;
}

interface Editing {
  place: FeaturedPromoItemPlace;
  pkid: number | null;
  initial: FeaturedPromoItemContent | null;
}

@Component({
  selector: 'app-featured-promo-item-list',
  imports: [ButtonModule, ConfirmDialogModule, TabsModule, FeaturedPromoItemForm],
  providers: [ConfirmationService],
  templateUrl: './featured-promo-item-list.html',
  styleUrl: './featured-promo-item-list.scss',
})
export class FeaturedPromoItemList implements OnInit {
  private readonly service = inject(FeaturedPromoItemService);
  private readonly lookups = inject(LookupService);
  private readonly confirmation = inject(ConfirmationService);
  private readonly messages = inject(MessageService);
  private request?: Subscription;
  private readonly remembered = loadSession<{ trainingCenterPkid?: number; weekOf?: string }>(
    FILTERS_KEY,
    {},
  );

  protected readonly centers = signal<TrainingCenterLookup[]>([]);
  protected readonly centerPkid = signal<number | null>(null);
  protected readonly monday = signal(
    startOfWeek(parseIsoDate(this.remembered.weekOf) ?? new Date()),
  );
  protected readonly weekLabel = computed(
    () => `${monthDay(this.monday())} – ${monthDay(addDays(this.monday(), 6))}`,
  );

  /** The items of the selected center and week; null until they are loaded. */
  private readonly items = signal<FeaturedPromoItem[] | null>(null);
  protected readonly days = computed(() => {
    const items = this.items();
    const monday = this.monday();
    return items && Array.from({ length: 7 }, (_, i) => this.toDay(addDays(monday, i), items));
  });
  protected readonly error = signal<string | null>(null);

  /** The open form. Everything else is disabled meanwhile, so that no input is lost by accident. */
  protected readonly editing = signal<Editing | null>(null);
  private readonly working = signal(false);
  protected readonly locked = computed(() => this.editing() !== null || this.working());
  protected readonly copied = signal<FeaturedPromoItemContent | null>(null);
  protected readonly deleteTarget = signal<FeaturedPromoItem | null>(null);

  ngOnInit(): void {
    this.lookups.getTrainingCenters().subscribe({
      next: (centers) => {
        this.centers.set(centers);
        const remembered = centers.find((c) => c.pkid === this.remembered.trainingCenterPkid);
        const first = remembered ?? centers[0];
        if (first) this.show(first.pkid, this.monday());
        else this.error.set('沒有訓練中心');
      },
      error: (error) => this.error.set(apiErrorMessage(error)),
    });
  }

  private toDay(date: Date, items: FeaturedPromoItem[]) {
    const scheduleOn = toIsoDate(date);
    return {
      scheduleOn,
      label: `${monthDay(date)} (${WEEKDAYS[date.getDay()]})`,
      rows: SLOTS.map((slot): Row => {
        const item = items.find((i) => i.scheduleOn === scheduleOn && i.slot === slot) ?? null;
        return { slot, item, name: `${monthDay(date)} 版位 ${slot}` };
      }),
    };
  }

  protected selectCenter(pkid: number): void {
    if (pkid !== this.centerPkid()) this.show(pkid, this.monday());
  }

  protected moveWeek(weeks: number): void {
    this.show(this.centerPkid()!, addDays(this.monday(), weeks * 7));
  }

  private show(centerPkid: number, monday: Date): void {
    this.centerPkid.set(centerPkid);
    this.monday.set(monday);
    this.items.set(null); // never show one center's items under another
    saveSession(FILTERS_KEY, { trainingCenterPkid: centerPkid, weekOf: toIsoDate(monday) });
    this.load();
  }

  private load(keepOnError = false): void {
    this.request?.unsubscribe();
    if (!keepOnError) this.error.set(null);
    this.request = this.service
      .query({ trainingCenterPkid: this.centerPkid()!, weekOf: toIsoDate(this.monday()) })
      .subscribe({
        next: (items) => {
          this.items.set(items);
          this.working.set(false);
        },
        error: (error) => {
          this.working.set(false);
          // A background refresh must not take the open form away: the save's own message is already shown.
          if (keepOnError) return;
          this.items.set(null);
          this.error.set(apiErrorMessage(error));
        },
      });
  }

  /**
   * Reloads the week behind the open form after a failed save (someone else may have filled the slot).
   * The form and its input stay; if the reload fails too, the list is left as it was.
   */
  protected refresh(): void {
    this.load(true);
  }

  /** Opens the form on the row: with its item, with `pasted` values, or empty. */
  protected edit(
    scheduleOn: string,
    row: Row,
    pasted: FeaturedPromoItemContent | null = null,
  ): void {
    this.editing.set({
      place: { scheduleOn, trainingCenterPkid: this.centerPkid()!, slot: row.slot },
      pkid: row.item?.pkid ?? null,
      initial: row.item ?? pasted,
    });
  }

  protected isEditing(scheduleOn: string, slot: number): boolean {
    const place = this.editing()?.place;
    return place?.scheduleOn === scheduleOn && place.slot === slot;
  }

  protected onSaved(): void {
    this.messages.add({ severity: 'success', summary: '已儲存' });
    this.editing.set(null);
    this.working.set(true); // until the saved item is on screen
    this.load();
  }

  protected copy({ promotionPkid, promoCode, topic, description }: FeaturedPromoItem): void {
    this.copied.set({ promotionPkid, promoCode, topic, description });
    this.messages.add({ severity: 'info', summary: '已複製', detail: promoCode });
  }

  protected move(item: FeaturedPromoItem, slot: number): void {
    this.run(this.service.move(item.pkid, slot), '移動失敗');
  }

  protected confirmDelete(item: FeaturedPromoItem): void {
    this.deleteTarget.set(item);
    this.confirmation.confirm({
      header: '刪除確認',
      acceptLabel: '刪除',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary' },
      defaultFocus: 'reject',
      accept: () => this.run(this.service.delete(item.pkid), '刪除失敗', '已刪除'),
    });
  }

  private run(action: Observable<void>, failure: string, success?: string): void {
    this.working.set(true);
    action.subscribe({
      next: () => {
        if (success) this.messages.add({ severity: 'success', summary: success });
        this.load();
      },
      error: (error) => {
        this.messages.add({
          severity: 'error',
          summary: failure,
          detail: apiErrorMessage(error),
          life: 6000,
        });
        this.load(); // someone else may have changed the week
      },
    });
  }
}
