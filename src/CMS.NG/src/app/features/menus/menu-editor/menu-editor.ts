import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogModule } from 'primeng/dialog';
import { Observable, Subscription } from 'rxjs';

import {
  MenuGroupItem,
  MenuLabels,
  MenuGroupNode,
  MoveDirection,
} from '../../../core/models/menu-group';
import { MenuItemRequest } from '../../../core/models/menu-item';
import { MenuGroupService } from '../../../core/services/menu-group.service';
import { MenuItemService } from '../../../core/services/menu-item.service';
import { MenuService } from '../../../core/services/menu.service';
import { apiErrorMessage, showApiError } from '../../../core/utils/api-error.util';
import { MenuGroupForm } from '../menu-group-form/menu-group-form';
import { MenuItemForm } from '../menu-item-form/menu-item-form';

type Kind = 'group' | 'item';

/** What the dialog adds (null) or edits. */
type Editing =
  | { kind: 'group'; group: MenuGroupNode | null }
  | { kind: 'item'; item: MenuGroupItem | null; groupPkid: number };

/** The whole menu tree. Each action saves at once, then reloads the tree and the user's own sidebar. */
@Component({
  selector: 'app-menu-editor',
  imports: [ButtonModule, ConfirmDialogModule, DialogModule, MenuGroupForm, MenuItemForm],
  providers: [ConfirmationService],
  templateUrl: './menu-editor.html',
  styleUrl: './menu-editor.scss',
})
export class MenuEditor implements OnInit {
  private readonly groupService = inject(MenuGroupService);
  private readonly itemService = inject(MenuItemService);
  private readonly menu = inject(MenuService);
  private readonly confirmation = inject(ConfirmationService);
  private readonly messages = inject(MessageService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private destroyed = false;

  /** Null until it has loaded. */
  protected readonly groups = signal<MenuGroupNode[] | null>(null);
  protected readonly error = signal<string | null>(null);

  /** An action is under way, until the tree shows its result. Others wait: the tree they act on is out of date. */
  protected readonly working = signal(false);

  protected readonly dialogVisible = signal(false);
  /** Stays after the dialog closes, for its header while it fades out. */
  protected readonly editing = signal<Editing>({ kind: 'group', group: null });
  protected readonly dialogHeader = computed(() => {
    const editing = this.editing();
    return editing.kind === 'group'
      ? `${editing.group ? '編輯' : '新增'}群組`
      : `${editing.item ? '編輯' : '新增'}選單項目`;
  });
  protected readonly deleteTarget = signal<{ kind: Kind; name: string } | null>(null);

  /** The record being read for the dialog. */
  private opening?: Subscription;

  /** A confirmed delete that waits for the action under way. */
  private waiting: (() => void) | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
  }

  ngOnInit(): void {
    this.load();
  }

  private load(shown?: () => void): void {
    this.groupService.getAll().subscribe({
      next: (groups) => {
        this.groups.set(groups);
        this.error.set(null);
        if (!this.destroyed) shown?.();
        this.finish();
      },
      error: (error) => {
        this.groups.set(null);
        this.error.set(apiErrorMessage(error));
        this.finish();
      },
    });
  }

  private finish(): void {
    this.working.set(false);
    const waiting = this.waiting;
    this.waiting = null;
    waiting?.();
  }

  protected addGroup(): void {
    this.open({ kind: 'group', group: null });
  }

  protected addItem(groupPkid: number): void {
    this.open({ kind: 'item', item: null, groupPkid });
  }

  protected editGroup(pkid: number): void {
    this.openLoaded(this.groupService.get(pkid), (group) => ({ kind: 'group', group }));
  }

  protected editItem(pkid: number): void {
    this.openLoaded(this.itemService.get(pkid), (item) => ({
      kind: 'item',
      item,
      groupPkid: item.menuGroupPkid,
    }));
  }

  private open(editing: Editing): void {
    this.opening?.unsubscribe();
    this.editing.set(editing);
    this.dialogVisible.set(true);
  }

  /** Reads the record first: a save sends every field, so one from an old tree would undo what others changed. */
  private openLoaded<T>(record: Observable<T>, editing: (record: T) => Editing): void {
    this.opening?.unsubscribe();
    this.opening = record.subscribe({
      next: (loaded) => this.open(editing(loaded)),
      error: (error) => {
        showApiError(this.messages, '載入失敗', error);
        if (!this.working()) this.load(); // it may be gone; an action under way reloads the tree itself
      },
    });
  }

  /** Not while saving: the answer may be an error, which leaves the input to correct. */
  protected closeDialog(): void {
    if (!this.working()) this.dialogVisible.set(false);
  }

  protected saveGroup(group: MenuGroupNode | null, labels: MenuLabels): void {
    this.save(labels, () =>
      group
        ? this.groupService.update({ pkid: group.pkid, ...labels })
        : this.groupService.create(labels),
    );
  }

  protected saveItem(item: MenuGroupItem | null, request: MenuItemRequest): void {
    this.save(request, () =>
      item
        ? this.itemService.update({ pkid: item.pkid, ...request })
        : this.itemService.create(request),
    );
  }

  private save(labels: MenuLabels, action: () => Observable<unknown>): void {
    this.run(action, '儲存失敗', () => {
      this.messages.add({ severity: 'success', summary: '已儲存', detail: this.name(labels) });
      this.dialogVisible.set(false);
    });
  }

  private service(kind: Kind): MenuGroupService | MenuItemService {
    return kind === 'group' ? this.groupService : this.itemService;
  }

  protected move(kind: Kind, pkid: number, direction: MoveDirection): void {
    this.run(
      () => this.service(kind).move(pkid, direction),
      '移動失敗',
      () => {},
      () => this.focusAfterMove(`${kind}-${pkid}`, direction),
    );
  }

  protected confirmDelete(kind: Kind, target: MenuGroupNode | MenuGroupItem): void {
    const name = this.name(target);
    const remove = () =>
      this.run(
        () => this.service(kind).delete(target.pkid),
        '刪除失敗',
        () => this.messages.add({ severity: 'success', summary: '已刪除', detail: name }),
      );
    this.deleteTarget.set({ kind, name });
    this.confirmation.confirm({
      header: '刪除確認',
      acceptLabel: '刪除',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary' },
      defaultFocus: 'reject',
      // Never dropped: the user has confirmed it and sees the dialog close.
      accept: () => {
        if (this.working()) this.waiting = remove;
        else remove();
      },
    });
  }

  protected name({ labelZh, labelEn }: MenuLabels): string {
    return `${labelZh} ${labelEn}`;
  }

  /**
   * Redrawing the menu in its new order can take the focus off the pressed button. Gives it back, or to the moved
   * row's other button once this one is at the edge, so that a keyboard user can move the row on.
   */
  private focusAfterMove(row: string, direction: MoveDirection): void {
    const button = (to: MoveDirection) =>
      this.host.nativeElement.querySelector<HTMLButtonElement>(
        `[data-move="${to}-${row}"] button:not(:disabled)`,
      );
    afterNextRender(
      {
        read: () => {
          const focused = document.activeElement;
          // Unless the user has gone elsewhere meanwhile.
          if (focused && focused !== document.body && !focused.closest(`[data-move$="-${row}"]`))
            return;
          (button(direction) ?? button(direction === 'up' ? 'down' : 'up'))?.focus();
        },
      },
      { injector: this.injector },
    );
  }

  /** `done` runs once the change is saved, `shown` once the tree shows it. */
  private run(
    action: () => Observable<unknown>,
    failure: string,
    done: () => void,
    shown?: () => void,
  ): void {
    if (this.working()) return;
    this.working.set(true);
    action().subscribe({
      next: () => {
        this.menu.load();
        this.load(shown);
        done();
      },
      error: (error) => {
        showApiError(this.messages, failure, error);
        this.load(); // someone else may have changed the menu
      },
    });
  }
}
