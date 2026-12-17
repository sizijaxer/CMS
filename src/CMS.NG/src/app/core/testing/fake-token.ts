import { UserProfile } from '../models/auth';
import { PROFILE_KEY } from '../services/auth.service';

function base64Url(json: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(json));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replaceAll('=', '');
}

/** An unsigned JWT-shaped token for tests: the browser never checks the signature. */
export function fakeToken(claims: Record<string, unknown> = {}): string {
  const payload = {
    sub: 'helen',
    name: 'Helen',
    exp: Math.floor(Date.now() / 1000) + 3600,
    ...claims,
  };
  return `${base64Url({ alg: 'HS256', typ: 'JWT' })}.${base64Url(payload)}.signature`;
}

/** Stores a signed-in profile the way AuthService.login does. Call before the service is created. */
export function signIn(
  claims: Record<string, unknown> = {},
  mustChangePassword = false,
): UserProfile {
  const profile = {
    userId: 'helen',
    userName: 'Helen',
    accessToken: fakeToken(claims),
    mustChangePassword,
  };
  sessionStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  return profile;
}
