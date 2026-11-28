import { describe, expect, it } from 'vitest';
import { readMoneyToVietnameseWords } from '../money';

describe('readMoneyToVietnameseWords', () => {
  it('returns null for null/undefined/empty values and Không đồng for zero', () => {
    expect(readMoneyToVietnameseWords(null)).toBeNull();
    expect(readMoneyToVietnameseWords(undefined)).toBeNull();
    expect(readMoneyToVietnameseWords('')).toBeNull();
    expect(readMoneyToVietnameseWords(0)).toBe('Không đồng');
    expect(readMoneyToVietnameseWords('0')).toBe('Không đồng');
  });

  it('formats round thousands/millions with đồng chẵn and preserves VND grammar', () => {
    expect(readMoneyToVietnameseWords(350_000_000)).toBe('Ba trăm năm mươi triệu đồng chẵn');
    expect(readMoneyToVietnameseWords('95.000.000')).toBe('Chín mươi lăm triệu đồng chẵn');
    expect(readMoneyToVietnameseWords(1_005_000)).toBe('Một triệu không trăm linh năm nghìn đồng chẵn');
    expect(readMoneyToVietnameseWords(125_500)).toBe('Một trăm hai mươi lăm nghìn năm trăm đồng');
    expect(readMoneyToVietnameseWords(21_015)).toBe('Hai mươi mốt nghìn không trăm mười lăm đồng');
    expect(readMoneyToVietnameseWords(2_340_000_000)).toBe('Hai tỷ ba trăm bốn mươi triệu đồng chẵn');
  });
});
