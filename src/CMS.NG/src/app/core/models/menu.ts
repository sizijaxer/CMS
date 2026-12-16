/** GET /api/menu: the signed-in user's sidebar, and so their home page and the pages they can open. `isAdmin` is from the database, not the token. */
export interface Menu {
  isAdmin: boolean;
  groups: MenuGroup[];
}

export interface MenuGroup {
  pkid: number;
  labelZh: string;
  labelEn: string;
  items: MenuItem[];
}

export interface MenuItem {
  pkid: number;
  labelZh: string;
  labelEn: string;
  /** The page's path, such as `/courses`. */
  route: string;
  /** A PrimeIcons class name, such as `pi-book`. */
  icon: string;
}
