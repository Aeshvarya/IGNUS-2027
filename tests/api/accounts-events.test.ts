import { afterEach, describe, expect, it, vi } from 'vitest';
import { toCreateProfileBody, toUpdateProfileBody } from '../../src/lib/api/accounts';
import { collectRegistered, type CategoryResult } from '../../src/lib/api/events';
import { ApiError } from '../../src/lib/api/client';
import { errorMessage } from '../../src/lib/api/errors';
import type { ApiEvent } from '../../src/lib/api/types';

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('profile request bodies', () => {
  it('creation omits unused optional fields and trims', () => {
    expect(toCreateProfileBody({ city: ' Jodhpur ', phone: '9876543210', college: ' IITJ ', state: '08', gender: '', year: '', referralCode: ' ' }))
      .toEqual({ city: 'Jodhpur', phone: '9876543210', college: 'IITJ', state: '08' });
  });

  it('creation keeps chosen optionals under the API names', () => {
    expect(toCreateProfileBody({ city: 'Jodhpur', phone: '9876543210', college: 'IITJ', state: '08', gender: 'F', year: '2', referralCode: 'IG-CA-1234' }))
      .toEqual({ city: 'Jodhpur', phone: '9876543210', college: 'IITJ', state: '08', gender: 'F', current_year: '2', referral_code: 'IG-CA-1234' });
  });

  it('update sends only changed fields, renamed for update-profile', () => {
    const before = { firstName: 'Avery', city: 'Jodhpur', college: 'IITJ', phone: '9876543210', gender: 'F', state: '08' };
    expect(toUpdateProfileBody({ ...before, city: 'Jaipur', college: 'Example College', phone: '9123456789' }, before))
      .toEqual({ city: 'Jaipur', college_name: 'Example College', phone_number: '9123456789' });
    expect(toUpdateProfileBody({ ...before, firstName: 'Ava' }, before)).toEqual({ name: 'Ava' });
    expect(toUpdateProfileBody(before, before)).toEqual({});
  });
});

const ev = (name: string, is_registered: boolean, extra: Partial<ApiEvent> = {}): ApiEvent => ({
  id: 1, name, subtitle: '', day: '', start_time: null, end_time: null, team_event: false,
  max_team_size: 0, min_team_size: 0, event_type: 'Dance', is_registered, ...extra,
});

describe('registered events from category reads', () => {
  it('keeps registered events with their category, and lists failed categories', () => {
    const results: CategoryResult[] = [
      { ref: 'dance', ok: true, category: { name: 'Dance', reference_name: 'dance', events: [ev('Dance Solo', true), ev('Dance Duet', false)] } },
      { ref: 'music', ok: false, error: new Error('down') },
      { ref: 'quiz', ok: true, category: { name: 'Quiz', reference_name: 'quiz', events: [] } },
    ];
    const { events, failed } = collectRegistered(results);
    expect(events.map((e) => [e.name, e.category, e.categoryRef])).toEqual([['Dance Solo', 'Dance', 'dance']]);
    expect(failed).toEqual(['music']);
  });

  it('no registrations and no failures is a true empty state', () => {
    const { events, failed } = collectRegistered([{ ref: 'dance', ok: true, category: { name: 'Dance', reference_name: 'dance', events: [ev('Dance Solo', false)] } }]);
    expect(events).toEqual([]);
    expect(failed).toEqual([]);
  });
});

describe('errorMessage', () => {
  const http = (status: number, code = '', message = '') => new ApiError('http', status, code, message);
  it('separates wrong password from a Google-only account', () => {
    expect(errorMessage(http(401, 'LOGIN_FAILED'), 'login')).toMatch(/wrong email or password/i);
    expect(errorMessage(http(400, 'LOGIN_FAILED'), 'login')).toMatch(/google/i);
  });
  it('explains a duplicate email on sign-up', () => {
    expect(errorMessage(http(400, 'REGISTRATION_FAILED', 'an account with this email already exists'), 'signup')).toMatch(/already exists/i);
  });
  it('maps profile codes and falls back by status', () => {
    expect(errorMessage(http(400, 'INVALID_REFERRAL'), 'profile')).toMatch(/referral/i);
    expect(errorMessage(http(402), 'withdraw')).toMatch(/pass/i);
    expect(errorMessage(http(503), 'load')).toMatch(/problem/i);
    expect(errorMessage(new ApiError('unavailable', 0, '', ''), 'load')).toMatch(/could not reach/i);
  });
});
