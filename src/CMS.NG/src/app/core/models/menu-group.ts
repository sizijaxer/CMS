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

export interface MenuGroupLabels {
  labelZh: string;
  labelEn: string;
}

export interface MenuGroupUpdateRequest extends MenuGroupLabels {
  pkid: number;
}

export type MoveDirection = 'up' | 'down';
