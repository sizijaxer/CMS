import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  inject,
  signal,
} from '@angular/core';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogModule } from 'primeng/dialog';
import { Observable } from 'rxjs';

import { MenuGroupLabels, MenuGroupNode, MoveDirection } from '../../../core/models/menu-group';
import { MenuGroupService } from '../../../core/services/menu-group.service';
import { MenuService } from '../../../core/services/menu.service';
import { apiErrorMessage, showApiError } from '../../../core/utils/api-error.util';
import { MenuGroupForm } from '../menu-group-form/menu-group-form';

/** The whole menu tree. Each action saves at once, then reloads the tree and the user's own sidebar. */
@Component({
  selector: 'app-menu-editor',
  imports: [ButtonModule, ConfirmDialogModule, DialogModule, MenuGroupForm],
  providers: [ConfirmationService],
  templateUrl: './menu-editor.html',
  styleUrl: './menu-editor.scss',
})
export class MenuEditor implements OnInit {
  private readonly service = inject(MenuGroupService);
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
  /** The group in the dialog; null when adding. */
  protected readonly editing = signal<MenuGroupNode | null>(null);
  protected readonly deleteTarget = signal<MenuGroupNode | null>(null);

  /** A confirmed delete that waits for the action under way. */
  private waiting: (() => void) | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
  }

  ngOnInit(): void {
    this.load();
  }

  private load(shown?: () => void): void {
    this.service.getAll().subscribe({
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

  protected openDialog(group: MenuGroupNode | null): void {
    this.editing.set(group);
    this.dialogVisible.set(true);
  }

  /** Not while saving: the answer may be an error, which leaves the input to correct. */
  protected closeDialog(): void {
    if (!this.working()) this.dialogVisible.set(false);
  }

  protected save(labels: MenuGroupLabels): void {
    const group = this.editing();
    const save = (): Observable<unknown> =>
      group ? this.service.update({ pkid: group.pkid, ...labels }) : this.service.create(labels);
    this.run(save, '儲存失敗', () => {
      this.messages.add({ severity: 'success', summary: '已儲存', detail: this.name(labels) });
      this.dialogVisible.set(false);
    });
  }

  protected move(group: MenuGroupNode, direction: MoveDirection): void {
    this.run(
      () => this.service.move(group.pkid, direction),
      '移動失敗',
      () => {},
      () => this.focusAfterMove(group.pkid, direction),
    );
  }

  protected confirmDelete(group: MenuGroupNode): void {
    const remove = () =>
      this.run(
        () => this.service.delete(group.pkid),
        '刪除失敗',
        () =>
          this.messages.add({ severity: 'success', summary: '已刪除', detail: this.name(group) }),
      );
    this.deleteTarget.set(group);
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

  protected name({ labelZh, labelEn }: MenuGroupLabels): string {
    return `${labelZh} ${labelEn}`;
  }

  /**
   * Redrawing the groups in their new order can take the focus off the pressed button. Gives it back, or to the
   * group's other button once this one is at the edge, so that a keyboard user can move the group on.
   */
  private focusAfterMove(pkid: number, direction: MoveDirection): void {
    const button = (to: MoveDirection) =>
      this.host.nativeElement.querySelector<HTMLButtonElement>(
        `[data-move="${to}-${pkid}"] button:not(:disabled)`,
      );
    afterNextRender(
      {
        read: () => {
          const focused = document.activeElement;
          // Unless the user has gone elsewhere meanwhile.
          if (focused && focused !== document.body && !focused.closest(`[data-move$="-${pkid}"]`))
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
