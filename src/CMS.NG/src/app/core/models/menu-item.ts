import { MenuGroupItem, MenuLabels } from './menu-group';

/** GET /api/menu-items/{pkid}. */
export interface MenuItemDetail extends MenuGroupItem {
  menuGroupPkid: number;
}

/** What an Admin enters for an item in the menu editor. `MenuItem` in `menu.ts` is the one in the sidebar. */
export interface MenuItemRequest extends MenuLabels {
  menuGroupPkid: number;
  /** One of the pages from `LookupService.getMenuPages`. */
  route: string;
  /** A PrimeIcons class name, such as `pi-book`. */
  icon: string;
}

export interface MenuItemUpdateRequest extends MenuItemRequest {
  pkid: number;
}

/** GET /api/lookups/menu-pages: a page a menu item can open. */
export interface MenuPageLookup {
  route: string;
  /** Only Admins can be given the page. */
  adminOnly: boolean;
}
