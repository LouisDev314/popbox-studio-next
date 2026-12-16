import { describe, expect, it } from 'vitest';
import { parseAuthConfirmParams } from '@/lib/auth/confirm-link';

// The email templates insert {{ .RedirectTo }} unencoded, so redirect_to carries its own query.
const parse = (search: string) => parseAuthConfirmParams(new URLSearchParams(search));

describe('parseAuthConfirmParams', () => {
  it('reads the token, type and next path from an email link', () => {
    expect(parse('token_hash=pkce_abc&type=email&redirect_to=https://www.popboxstudio.com/auth/callback?next=%2Faccount%2Forders'))
      .toEqual({ tokenHash: 'pkce_abc', type: 'email', next: '/account/orders' });
  });

  it.each(['email', 'recovery', 'email_change', 'invite'])('accepts the %s type', (type) => {
    expect(parse(`token_hash=abc&type=${type}`)?.type).toBe(type);
  });

  it.each([
    'type=email',
    'token_hash=%20&type=email',
    'token_hash=abc',
    'token_hash=abc&type=signup',
    'token_hash=abc&type=magiclink',
  ])('rejects %s', (search) => {
    expect(parse(search)).toBeNull();
  });

  it.each([
    ['missing redirect', 'token_hash=abc&type=email'],
    ['site URL without next', 'token_hash=abc&type=email&redirect_to=https://www.popboxstudio.com'],
    ['unparsable redirect', 'token_hash=abc&type=email&redirect_to=not a url'],
    ['external next', 'token_hash=abc&type=email&redirect_to=https://www.popboxstudio.com/auth/callback?next=https%3A%2F%2Fevil.example'],
    ['blocked next', 'token_hash=abc&type=email&redirect_to=https://www.popboxstudio.com/auth/callback?next=%2Fadmin'],
  ])('falls back to /account for a %s', (_label, search) => {
    expect(parse(search)?.next).toBe('/account');
  });
});
