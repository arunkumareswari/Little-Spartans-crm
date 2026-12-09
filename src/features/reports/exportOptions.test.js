import { describe, expect, it } from 'vitest';
import { csvCell, csvLine } from './exportOptions';

describe('R2-03 csvLine neutralises spreadsheet formulas', () => {
  it.each([
    ['=1+1', `"'=1+1"`],
    ['+91 98400 12345', `"'+91 98400 12345"`],
    ['@SUM(A1)', `"'@SUM(A1)"`],
    ['-5', `"'-5"`],
    ['\tcmd', `"'\tcmd"`],
    ['\r=2', `"'\r=2"`],
  ])('prefixes the text %j', (value, expected) => {
    expect(csvLine([value])).toBe(expected);
  });

  it('leaves real numbers alone, negatives included', () => {
    expect(csvLine([-5])).toBe('"-5"');
    expect(csvLine([0, 12.5])).toBe('"0","12.5"');
  });

  it('leaves normal text unchanged', () => {
    expect(csvLine(['Priya Raman', 'KK Nagar', 'Aarav-2'])).toBe('"Priya Raman","KK Nagar","Aarav-2"');
  });

  it('still escapes quotes and keeps commas inside one cell', () => {
    expect(csvLine(['He said "hi", then left'])).toBe('"He said ""hi"", then left"');
    expect(csvCell('=HYPERLINK("http://x","y")')).toBe(`"'=HYPERLINK(""http://x"",""y"")"`);
  });

  it('writes null and undefined as empty cells', () => {
    expect(csvLine([null, undefined, ''])).toBe('"","",""');
  });
});
