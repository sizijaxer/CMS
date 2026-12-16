/** GET /api/menu-groups: a group in the menu editor, with all its items. `MenuGroup` is the one in the sidebar. */
export interface MenuGroupNode {
  pkid: number;
  labelZh: string;
  labelEn: string;
  displayOrder: number;
  items: MenuGroupItem[];
}

export interface MenuGroupItem {
  pkid: number;
  labelZh: string;
  labelEn: string;
  /** The page's path, such as `/courses`. */
  route: string;
  /** A PrimeIcons class name, such as `pi-book`. */
  icon: string;
  displayOrder: number;
}

/** A group's or an item's. */
export interface MenuLabels {
  labelZh: string;
  labelEn: string;
}

export interface MenuGroupUpdateRequest extends MenuLabels {
  pkid: number;
}

export type MoveDirection = 'up' | 'down';
