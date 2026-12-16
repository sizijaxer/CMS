/** GET /api/menu-authorizations: which role sees which menu item. */
export interface MenuAuthorization {
  roles: MenuAuthorizationRole[];
  /** In menu order; groups without items are left out. */
  groups: MenuAuthorizationGroup[];
  assignments: MenuAuthorizationAssignment[];
}

export interface MenuAuthorizationRole {
  roleId: string;
  roleName: string;
  /** Sees every item by rule, without assignments. */
  isAdmin: boolean;
}

export interface MenuAuthorizationGroup {
  pkid: number;
  labelZh: string;
  labelEn: string;
  items: MenuAuthorizationItem[];
}

export interface MenuAuthorizationItem {
  pkid: number;
  labelZh: string;
  labelEn: string;
  route: string;
  /** The page needs the Admin role, so the item cannot be assigned. */
  adminOnly: boolean;
}

export interface MenuAuthorizationAssignment {
  roleId: string;
  menuItemPkid: number;
}

/** PUT /api/menu-authorizations: the changes only, applied all or none. */
export interface MenuAuthorizationRequest {
  add: MenuAuthorizationAssignment[];
  remove: MenuAuthorizationAssignment[];
}
