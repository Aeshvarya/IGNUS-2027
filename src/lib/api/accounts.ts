import { request, apiUrl, hasBackend } from './client';
import type { CreateProfileBody, LoginBody, Profile, RegisterBody, UpdateProfileBody, User } from './types';

/** Account and profile endpoints (IGNUS27 Frontend API handoff, "Identity and profile"). */

/** 201 User + session cookies. */
export const register = (body: RegisterBody) =>
  request<User>('api/accounts/register/', { method: 'POST', body, refreshOn401: false });

/** 200 User + session cookies. LOGIN_FAILED: 401 wrong credentials, 400 Google-only account. */
export const login = (body: LoginBody) =>
  request<User>('api/accounts/login/', { method: 'POST', body, refreshOn401: false });

/** Top-level navigation target for "Continue with Google"; null when there is no backend. */
export const googleLoginHref = (): string | null => (hasBackend ? apiUrl('api/accounts/login/google/') : null);

/** 200 {"logged_out": true}; clears the session cookies. */
export const logout = () =>
  request<{ logged_out: boolean }>('api/accounts/logout/', { method: 'POST', refreshOn401: false });

/** 200 User, 401 when signed out. */
export const getUser = () => request<User>('api/accounts/user-details/');

/** 200 Profile, 404 when the profile has not been created yet. */
export const getProfile = () => request<Profile>('api/accounts/user-profile-details/');

/** 201 {"registration_code": "IG-..."}. 409 PROFILE_EXISTS, 400 INVALID_STATE / INVALID_REFERRAL. */
export const createProfile = (body: CreateProfileBody) =>
  request<{ registration_code: string }>('api/accounts/user-profile/', { method: 'POST', body });

/** 204. Partial update; "name" changes the first name. */
export const updateProfile = (body: UpdateProfileBody) =>
  request<null>('api/accounts/update-profile/', { method: 'PATCH', body });

/** 204 and the session cookies are cleared. */
export const deleteAccount = () => request<null>('api/accounts/delete-account/', { method: 'DELETE' });

/* ---- form → request body mapping (kept here so it is unit-tested) ---- */

/** Drops empty optional fields: the backend rejects unknown keys and expects unused optionals omitted. */
export function toCreateProfileBody(f: Record<string, string>): CreateProfileBody {
  const body: CreateProfileBody = {
    city: f.city.trim(),
    phone: f.phone.trim(),
    college: f.college.trim(),
    state: f.state,
  };
  if (f.gender) body.gender = f.gender as CreateProfileBody['gender'];
  if (f.year) body.current_year = f.year as CreateProfileBody['current_year'];
  if (f.referralCode?.trim()) body.referral_code = f.referralCode.trim();
  return body;
}

/** Only the fields that changed, renamed to the update endpoint's keys. */
export function toUpdateProfileBody(f: Record<string, string>, before: Record<string, string>): UpdateProfileBody {
  const map: Record<string, keyof UpdateProfileBody> = {
    firstName: 'name', city: 'city', college: 'college_name', phone: 'phone_number', gender: 'gender', state: 'state',
  };
  const body: UpdateProfileBody = {};
  for (const [field, key] of Object.entries(map)) {
    const v = (f[field] ?? '').trim();
    if (v && v !== (before[field] ?? '').trim()) (body as Record<string, string>)[key] = v;
  }
  return body;
}
