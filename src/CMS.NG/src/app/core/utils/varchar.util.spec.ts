import { FormControl } from '@angular/forms';

import { maxVarcharBytes, varcharBytes } from './varchar.util';

describe('varchar utilities', () => {
  it('counts ASCII as 1 byte and anything else as 2', () => {
    expect(varcharBytes('')).toBe(0);
    expect(varcharBytes('Office')).toBe(6);
    expect(varcharBytes('轉職培訓')).toBe(8);
    expect(varcharBytes('AI課程')).toBe(6);
  });

  it('checks the trimmed value against the limit', () => {
    const validate = maxVarcharBytes(10);
    expect(validate(new FormControl(' 資安專家課 '))).toBeNull();
    expect(validate(new FormControl('資安專家課程'))).toEqual({
      maxVarcharBytes: { max: 10, actual: 12 },
    });
    expect(validate(new FormControl(null))).toBeNull();
  });
});
