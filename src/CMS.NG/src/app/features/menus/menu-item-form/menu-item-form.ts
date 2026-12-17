import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MessageService, PrimeIcons } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';

import { RowAuditBadge } from '../../../core/components/row-audit-badge/row-audit-badge';
import { MenuGroupItem, MenuGroupNode } from '../../../core/models/menu-group';
import { MenuItemRequest, MenuPageLookup } from '../../../core/models/menu-item';
import { LookupService } from '../../../core/services/lookup.service';
import { showApiError } from '../../../core/utils/api-error.util';
import { menuLabel } from '../menu-label.validator';

/** PrimeNG's own list of icon classes (`pi pi-book`), as the API saves them: `pi-book`. */
const ICONS = [
  ...new Set((Object.values(PrimeIcons) as string[]).map((icon) => icon.replace('pi ', ''))),
].sort((a, b) => a.localeCompare(b));

/** The content of the item's add / edit dialog. The editor saves, and closes the dialog. */
@Component({
  selector: 'app-menu-item-form',
  imports: [RowAuditBadge, ReactiveFormsModule, ButtonModule, InputTextModule, SelectModule],
  templateUrl: './menu-item-form.html',
  styleUrl: './menu-item-form.scss',
})
export class MenuItemForm implements OnInit {
  private readonly lookups = inject(LookupService);
  private readonly messages = inject(MessageService);

  /** The item to edit; null when adding. */
  readonly item = input.required<MenuGroupItem | null>();
  /** The group the item is in, or is added to unless the user chooses another. */
  readonly groupPkid = input.required<number>();
  /** The whole tree. */
  readonly groups = input.required<MenuGroupNode[]>();
  readonly saving = input(false);

  /** The values of a valid form, with trimmed labels. */
  readonly save = output<MenuItemRequest>();
  readonly cancelled = output<void>();

  protected readonly form = new FormGroup({
    menuGroupPkid: new FormControl(0, { nonNullable: true, validators: Validators.required }),
    labelZh: new FormControl('', { nonNullable: true, validators: menuLabel }),
    labelEn: new FormControl('', { nonNullable: true, validators: menuLabel }),
    route: new FormControl('', { nonNullable: true, validators: Validators.required }),
    icon: new FormControl('', { nonNullable: true, validators: Validators.required }),
  });

  protected readonly groupOptions = computed(() =>
    this.groups().map(({ pkid, labelZh, labelEn }) => ({ pkid, name: `${labelZh} ${labelEn}` })),
  );

  private readonly pages = signal<MenuPageLookup[]>([]);
  /** A page has one place in the menu: those of the other items cannot be chosen. */
  protected readonly pageOptions = computed(() => {
    const used = new Set(
      this.groups()
        .flatMap((group) => group.items)
        .filter((item) => item.pkid !== this.item()?.pkid)
        .map((item) => item.route),
    );
    return this.pages().map(({ route, adminOnly }) => ({
      route,
      name: route + (adminOnly ? '（僅限 Admin）' : '') + (used.has(route) ? '（已在選單中）' : ''),
      disabled: used.has(route),
    }));
  });

  /** With the item's own icon, should PrimeNG's list not have it. */
  protected readonly iconOptions = computed(() => {
    const own = this.item()?.icon;
    return (own && !ICONS.includes(own) ? [own, ...ICONS] : ICONS).map((name) => ({ name }));
  });

  ngOnInit(): void {
    const item = this.item();
    this.form.patchValue({ menuGroupPkid: this.groupPkid() });
    if (item) {
      const { labelZh, labelEn, route, icon } = item;
      this.form.patchValue({ labelZh, labelEn, route, icon });
    }
    this.lookups.getMenuPages().subscribe({
      next: (pages) => this.pages.set(pages),
      error: (error) => showApiError(this.messages, '頁面清單載入失敗', error),
    });
  }

  protected showError(name: keyof MenuItemRequest): boolean {
    const control = this.form.controls[name];
    return control.invalid && control.touched;
  }

  protected submit(): void {
    if (this.saving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const value = this.form.getRawValue();
    this.save.emit({
      ...value,
      labelZh: value.labelZh.trim(),
      labelEn: value.labelEn.trim(),
    });
  }
}
