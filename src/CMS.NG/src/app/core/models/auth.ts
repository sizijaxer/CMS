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
