export interface AppUserLookup {
  userId: string;
  userName: string;
  isActive: boolean;
}

export interface AppRole {
  pkid: number;
  roleId: string;
  roleName: string;
  permissionLevel: number;
  description: string | null;
  userCount: number;
  /** Populated only when a single role is read. */
  users: AppUserLookup[];
}

export interface AppRoleRequest {
  roleId: string;
  roleName: string;
  permissionLevel: number;
  description: string | null;
  userIds: string[];
}

export interface AppRoleQuery {
  keyword: string | null;
  permissionLevel: number | null;
}
