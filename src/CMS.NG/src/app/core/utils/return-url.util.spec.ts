import { returnUrlParams, safeReturnUrl } from './return-url.util';

describe('return URL', () => {
  it('keeps a path inside the app', () => {
    expect(safeReturnUrl('/courses/5?tab=1')).toBe('/courses/5?tab=1');
    expect(returnUrlParams('/courses')).toEqual({ returnUrl: '/courses' });
  });

  for (const url of [
    undefined,
    '',
    '/',
    'https://evil.example',
    '//evil.example',
    '/login',
    '/change-password?returnUrl=%2Fcourses',
  ]) {
    it(`goes home for ${url}`, () => {
      expect(safeReturnUrl(url)).toBe('/');
      expect(returnUrlParams(url)).toEqual({});
    });
  }
});
