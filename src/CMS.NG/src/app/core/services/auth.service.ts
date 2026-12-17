import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { environment } from '@env/environment';
import { Observable, tap } from 'rxjs';

import { ChangePasswordRequest, LoginRequest, ProfileResponse, UserProfile } from '../models/auth';
import { returnUrlParams } from '../utils/return-url.util';
import { loadSession, saveSession } from '../utils/session-storage.util';

export const PROFILE_KEY = 'auth.profile';
export const LOGIN_URL = `${environment.apiUrl}/auth/login`;
export const PROFILE_URL = `${environment.apiUrl}/auth/profile`;
export const CHANGE_PASSWORD_URL = `${environment.apiUrl}/auth/change-password`;

/** The JWT payload's claims, or null if the token cannot be read. */
export function decodeToken(token: string): Record<string, unknown> | null {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(part.padEnd(Math.ceil(part.length / 4) * 4, '='));
    const json = new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
    const payload: unknown = JSON.parse(json);
    return payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * The signed-in user. The profile lives in session storage only, so it ends with the tab. The token's
 * signature is checked by the API, not here; roles from it only decide what the pages show. The menu is in MenuService.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  private readonly profileState = signal(loadSession<UserProfile | null>(PROFILE_KEY, null));

  readonly profile = this.profileState.asReadonly();
  readonly userName = computed(() => this.profileState()?.userName ?? '');

  /** Signed in with the system default password: only the change-password page opens. */
  readonly mustChangePassword = computed(() => this.profileState()?.mustChangePassword ?? false);

  /** Every "role" claim (AppUserRole.RoleId) in the stored token. */
  readonly roles = computed<string[]>(() => {
    const token = this.profileState()?.accessToken;
    const role = token ? decodeToken(token)?.['role'] : undefined;
    if (typeof role === 'string') return [role];
    return Array.isArray(role) ? role.filter((r): r is string => typeof r === 'string') : [];
  });

  readonly isAdmin = computed(() => this.roles().includes('Admin'));

  /** The stored access token, unless it is missing or past its expiry. */
  token(): string | null {
    const token = this.profileState()?.accessToken;
    if (!token) return null;
    const exp = decodeToken(token)?.['exp'];
    return typeof exp === 'number' && exp * 1000 > Date.now() ? token : null;
  }

  login(request: LoginRequest): Observable<UserProfile> {
    return this.http.post<UserProfile>(LOGIN_URL, request).pipe(
      tap((profile) => {
        // Start the session clean: no filters or pages left over from a previous user.
        sessionStorage.clear();
        saveSession(PROFILE_KEY, profile);
        this.profileState.set(profile);
      }),
    );
  }

  /**
   * Saves the signed-in user's name. On success the shell and session storage show the new name at once; the
   * token keeps the old one until the next login.
   */
  updateProfile(userName: string): Observable<ProfileResponse> {
    return this.http.put<ProfileResponse>(PROFILE_URL, { userName }).pipe(
      tap((saved) => {
        const profile = this.profileState();
        if (!profile) return;
        const updated = { ...profile, userName: saved.userName };
        saveSession(PROFILE_KEY, updated);
        this.profileState.set(updated);
      }),
    );
  }

  /** Changes the signed-in user's password. The old token ends; this session goes on with the new one. */
  changePassword(request: ChangePasswordRequest): Observable<UserProfile> {
    return this.http.post<UserProfile>(CHANGE_PASSWORD_URL, request).pipe(
      tap((profile) => {
        saveSession(PROFILE_KEY, profile);
        this.profileState.set(profile);
      }),
    );
  }

  /** The API refused a call because the password is now the default one: go and change it, then come back. */
  requirePasswordChange(returnUrl: string): void {
    const profile = this.profileState();
    if (!profile || profile.mustChangePassword) return;
    const locked = { ...profile, mustChangePassword: true };
    saveSession(PROFILE_KEY, locked);
    this.profileState.set(locked);
    void this.router.navigate(['/change-password'], { queryParams: returnUrlParams(returnUrl) });
  }

  /** Forgets the user: clears all of session storage. */
  clear(): void {
    sessionStorage.clear();
    this.profileState.set(null);
  }

  /** Clears session storage and goes to the login page; returnUrl brings the user back afterwards. */
  logout(returnUrl?: string): void {
    this.clear();
    void this.router.navigate(['/login'], { queryParams: returnUrlParams(returnUrl) });
  }
}
