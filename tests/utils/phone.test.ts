import { describe, expect, it } from 'vitest';
import { formatCanadianPhone, normalizeCanadianPhone } from '@/utils/phone';

describe('Canadian phone helpers', () => {
  it('normalizes common Canadian formats to E.164 and formats them for display', () => {
    const cases: Array<[string, string, string]> = [
      ['+1 780 555 0100', '+17805550100', '(780) 555-0100'],
      ['(416) 555-0100', '+14165550100', '(416) 555-0100'],
      ['1-604-555-0100', '+16045550100', '(604) 555-0100'],
      ['613.555.0100', '+16135550100', '(613) 555-0100'],
      [' 8675550100 ', '+18675550100', '(867) 555-0100'],
    ];

    for (const [input, e164, display] of cases) {
      expect(normalizeCanadianPhone(input), input).toBe(e164);
      expect(formatCanadianPhone(input), input).toBe(display);
    }
  });

  it('rejects non-Canadian, malformed, and reserved numbers', () => {
    for (const value of [
      null,
      undefined,
      '',
      '212 555 0100',
      '+1 800 555 0100',
      '780 155 0100',
      '780 911 0100',
      '780 555 010',
      '1 780 555 01000',
      '+44 20 7946 0958',
      '+7805550100',
      '780-555-CALL',
      '780 555 0100 ext 2',
    ]) {
      expect(normalizeCanadianPhone(value), String(value)).toBeNull();
      expect(formatCanadianPhone(value), String(value)).toBeNull();
    }
  });
});
