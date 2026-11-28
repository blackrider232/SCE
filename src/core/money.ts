// Shared Vietnamese currency-to-words formatter, ported cleanly from SCE v2.

const DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'] as const;
const UNITS = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ', 'triệu tỷ'] as const;

function readThreeDigits(triple: string, showZeroHundred: boolean): string {
  const h = Number(triple[0]);
  const t = Number(triple[1]);
  const u = Number(triple[2]);
  const parts: string[] = [];
  if (h > 0 || showZeroHundred) {
    parts.push(`${DIGITS[h]} trăm`);
    if (t === 0 && u > 0) parts.push('linh');
  }
  if (t > 1) {
    parts.push(`${DIGITS[t]} mươi`);
    if (u === 1) parts.push('mốt');
    else if (u === 5) parts.push('lăm');
    else if (u > 0) parts.push(DIGITS[u]!);
  } else if (t === 1) {
    parts.push('mười');
    if (u === 5) parts.push('lăm');
    else if (u > 0) parts.push(DIGITS[u]!);
  } else if (u > 0) {
    parts.push(DIGITS[u]!);
  }
  return parts.join(' ');
}

/**
 * Formats an integer VND amount into standard Vietnamese legal text.
 * Returns `null` when `amount` is empty/null/undefined/NaN.
 */
export function readMoneyToVietnameseWords(amount: number | string | null | undefined): string | null {
  if (amount === null || amount === undefined) return null;
  let negative = false;
  let digits: string;
  if (typeof amount === 'number') {
    if (!Number.isFinite(amount)) return null;
    negative = amount < 0;
    digits = String(Math.round(Math.abs(amount)));
  } else {
    const trimmed = amount.trim();
    if (!trimmed) return null;
    negative = trimmed.startsWith('-');
    const stripped = trimmed.replace(/[^\d]/g, '');
    if (!stripped) return null;
    digits = stripped.replace(/^0+/, '') || '0';
  }

  if (digits === '0') return negative ? 'Không đồng' : 'Không đồng';

  const groups: string[] = [];
  for (let end = digits.length; end > 0; end -= 3) {
    const start = Math.max(0, end - 3);
    groups.unshift(digits.slice(start, end).padStart(3, '0'));
  }

  const parts: string[] = [];
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i]!;
    if (g === '000') continue;
    const unitIndex = groups.length - 1 - i;
    const words = readThreeDigits(g, i > 0);
    if (words) {
      const unit = UNITS[unitIndex] ?? '';
      parts.push(unit ? `${words} ${unit}` : words);
    }
  }

  if (parts.length === 0) return 'Không đồng';
  const rawText = `${negative ? 'âm ' : ''}${parts.join(' ').trim()}`;
  const text = rawText.charAt(0).toUpperCase() + rawText.slice(1);
  const lastGroup = groups[groups.length - 1];
  const roundThousands = groups.length >= 2 && lastGroup === '000';
  return roundThousands ? `${text} đồng chẵn` : `${text} đồng`;
}
