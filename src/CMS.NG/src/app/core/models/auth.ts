export interface LoginRequest {
  userId: string;
  password: string;
}

/** POST /api/auth/login result, kept in session storage while signed in. */
export interface UserProfile {
  userId: string;
  userName: string;
  accessToken: string;
}

/** PUT /api/auth/profile. The user is the one in the token; only the name can change. */
export interface ProfileRequest {
  userName: string;
}

export interface ProfileResponse {
  userId: string;
  userName: string;
}

/** POST /api/auth/change-password. Plain passwords over HTTPS; no hash ever crosses the API. */
export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}
