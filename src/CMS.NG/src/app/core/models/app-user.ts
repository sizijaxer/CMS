/** There is deliberately no password member anywhere: the API never sends or accepts one. */
export interface AppRoleLookup {
  roleId: string;
  roleName: string;
}

export interface AppUser {
  pkid: number;
  userId: string;
  userName: string;
  isActive: boolean;
  passwordUpdatedTime: string | null;
  roles: AppRoleLookup[];
}

export interface AppUserRequest {
  userId: string;
  userName: string;
  isActive: boolean;
  roleIds: string[];
}

export interface AppUserQuery {
  keyword: string | null;
  isActive: boolean | null;
  roleId: string | null;
}
