export interface LoginRequest {
  userId: string;
  password: string;
}

/** Login and change-password result, kept in session storage while signed in. */
export interface UserProfile {
  userId: string;
  userName: string;
  accessToken: string;
  /** The password is the system default: until it is changed, the token opens nothing but the change itself. */
  mustChangePassword: boolean;
}

/** PUT /api/auth/profile. The user is the one in the token; only the name can change. */
export interface ProfileRequest {
  userName: string;
}

export interface ProfileResponse {
  userId: string;
  userName: string;
}

/** POST /api/auth/change-password, answered with a new UserProfile: older tokens end. Plain passwords over HTTPS; no hash ever crosses the API. */
export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}
