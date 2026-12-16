import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { Subscription } from 'rxjs';

import {
  MenuAuthorization,
  MenuAuthorizationAssignment,
  MenuAuthorizationItem,
  MenuAuthorizationRole,
} from '../../../core/models/menu-authorization';
import { MenuAuthorizationService } from '../../../core/services/menu-authorization.service';
import { MenuService } from '../../../core/services/menu.service';
import { apiErrorMessage, showApiError } from '../../../core/utils/api-error.util';

interface Change {
  assignment: MenuAuthorizationAssignment;
  ticked: boolean;
}

const keyOf = ({ roleId, menuItemPkid }: MenuAuthorizationAssignment) =>
  `${menuItemPkid} ${roleId}`;

const toKeys = (assignments: MenuAuthorizationAssignment[]) => new Set(assignments.map(keyOf));

/** One grid of menu items by role. Ticks are kept apart from the loaded grid until they are saved. */
@Component({
  selector: 'app-menu-authorization',
  imports: [FormsModule, ButtonModule, CheckboxModule],
  templateUrl: './menu-authorization.html',
  styleUrl: './menu-authorization.scss',
})
export class MenuAuthorizationPage implements OnInit {
  private readonly service = inject(MenuAuthorizationService);
  private readonly menu = inject(MenuService);
  private readonly messages = inject(MessageService);
  private request?: Subscription;

  /** As last loaded or saved; null until then. */
  protected readonly grid = signal<MenuAuthorization | null>(null);
  private readonly assigned = computed(() => toKeys(this.grid()?.assignments ?? []));
  /** The boxes that differ from `grid`, by `keyOf`. */
  protected readonly changes = signal<ReadonlyMap<string, Change>>(new Map());
  protected readonly error = signal<string | null>(null);
  protected readonly saving = signal(false);

  ngOnInit(): void {
    this.load((error) => this.error.set(apiErrorMessage(error)));
  }

  private load(onError: (error: unknown) => void): void {
    this.request?.unsubscribe();
    this.request = this.service
      .get()
      .subscribe({ next: (grid) => this.show(grid), error: onError });
  }

  /** Shows a newly loaded grid, keeping the unsaved changes that still apply to it. */
  private show(grid: MenuAuthorization): void {
    const assigned = toKeys(grid.assignments);
    const open = toKeys(
      grid.groups.flatMap((group) =>
        group.items.flatMap((item) =>
          grid.roles
            .filter((role) => !this.locked(item, role))
            .map((role) => ({ roleId: role.roleId, menuItemPkid: item.pkid })),
        ),
      ),
    );
    this.changes.update(
      (changes) =>
        new Map(
          [...changes].filter(([key, { ticked }]) => open.has(key) && assigned.has(key) !== ticked),
        ),
    );
    this.grid.set(grid);
  }

  /** Admin sees every item by rule; an Admin-only page does not work for the other roles. */
  protected locked(item: MenuAuthorizationItem, role: MenuAuthorizationRole): boolean {
    return role.isAdmin || item.adminOnly;
  }

  protected ticked(item: MenuAuthorizationItem, role: MenuAuthorizationRole): boolean {
    if (this.locked(item, role)) return role.isAdmin;
    const key = keyOf({ roleId: role.roleId, menuItemPkid: item.pkid });
    return this.changes().get(key)?.ticked ?? this.assigned().has(key);
  }

  protected changed(item: MenuAuthorizationItem, role: MenuAuthorizationRole): boolean {
    return this.changes().has(keyOf({ roleId: role.roleId, menuItemPkid: item.pkid }));
  }

  protected tick(item: MenuAuthorizationItem, role: MenuAuthorizationRole, ticked: boolean): void {
    const assignment = { roleId: role.roleId, menuItemPkid: item.pkid };
    const key = keyOf(assignment);
    const changes = new Map(this.changes());
    if (this.assigned().has(key) === ticked) changes.delete(key);
    else changes.set(key, { assignment, ticked });
    this.changes.set(changes);
  }

  protected save(): void {
    const changes = [...this.changes().values()];
    if (!changes.length || this.saving()) return;

    const request = {
      add: changes.filter((change) => change.ticked).map((change) => change.assignment),
      remove: changes.filter((change) => !change.ticked).map((change) => change.assignment),
    };
    this.request?.unsubscribe(); // a reload from before this save must not overwrite its result
    this.saving.set(true);
    this.service.save(request).subscribe({
      next: () => {
        this.saving.set(false);
        const removed = toKeys(request.remove);
        this.grid.update(
          (grid) =>
            grid && {
              ...grid,
              assignments: [
                ...grid.assignments.filter((assignment) => !removed.has(keyOf(assignment))),
                ...request.add,
              ],
            },
        );
        this.changes.set(new Map());
        this.messages.add({ severity: 'success', summary: '已儲存' });
        this.menu.load();
        this.refresh();
      },
      error: (error) => {
        this.saving.set(false);
        showApiError(this.messages, '儲存失敗', error);
        this.refresh(); // a role or item may be gone: its changes would fail again
      },
    });
  }

  /** Reloads behind the grid, for what other Admins have changed. If that fails, the grid stays as it is. */
  private refresh(): void {
    this.load(() => undefined);
  }
}
