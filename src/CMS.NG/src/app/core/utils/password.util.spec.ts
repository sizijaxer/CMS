import { isComplexPassword } from './password.util';

describe('isComplexPassword', () => {
  // The same cases as ChangePasswordApiTests, so both sides agree.
  for (const weak of [
    '',
    'Ab1!xyz',
    'abcdefgh',
    'abcdefg1',
    'ABCDEFG!',
    '1234567!',
    'Abcdefgh',
    'abcd efg1',
    '密碼密碼密碼a1',
    'ÄÖÜäöüß1',
  ]) {
    it(`rejects ${JSON.stringify(weak)}`, () => expect(isComplexPassword(weak)).toBeFalse());
  }

  for (const strong of [
    'Abcdefg1',
    'abcdefg1!',
    'ABCDEFG1~',
    'Abc defg!',
    'Ab1!Ab1!',
    '密碼Ab1!xyz',
  ]) {
    it(`accepts ${JSON.stringify(strong)}`, () => expect(isComplexPassword(strong)).toBeTrue());
  }

  it('counts every printable ASCII symbol, and nothing else, as a symbol', () => {
    for (const symbol of '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~') {
      expect(isComplexPassword('abcdefg' + symbol))
        .withContext(symbol)
        .toBeFalse(); // 2 classes
      expect(isComplexPassword('Abcdefg' + symbol))
        .withContext(symbol)
        .toBeTrue(); // 3 classes
    }
    for (const other of [' ', '密', 'é', '\u00a0']) {
      expect(isComplexPassword('Abcdefg' + other))
        .withContext(other)
        .toBeFalse();
    }
  });
});
