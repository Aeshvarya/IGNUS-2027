/** Account endpoints: sign-up, sign-in, sessions, the player profile and the /me dashboard. */
import { API_BASE, request, type ApiResult } from './http';

export type UserResponse = {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  profile_complete: boolean;
  email_verified: boolean;
  city: string;
  state: string;
};

export type RegisterBody = { email: string; password: string; first_name: string; last_name: string };
export type LoginBody = { email: string; password: string };
export type ProfileBody = {
  phone: string;
  college: string;
  city: string;
  /** Two-digit state code. */
  state: string;
  /** M, F or T. */
  gender?: string;
  /** "1" to "6". */
  current_year?: string;
  referral_code?: string;
};
export type DocumentKind = 'govt_id' | 'college_id';

/** GET /api/accounts/me/: everything the dashboard shows. profile and pass are null until they exist. */
export type MeResponse = {
  user: { email: string; first_name: string; last_name: string; profile_complete: boolean; email_verified: boolean; is_google: boolean };
  profile: null | {
    registration_code: string; phone: string; gender: string; current_year: string;
    college: string; city: string; state: string; is_ca: boolean; has_govt_id: boolean; has_college_id: boolean;
  };
  pass: null | { name: string; paid: boolean; accommodation: boolean; is_gold: boolean; qr_url?: string };
  flagship_passes: string[];
  team_invitations: Array<{ id: string; event: string; leader_name: string; expires_at: string }>;
  events: Array<{
    id: number; name: string; event_type: string; day: string;
    start_time: string | null; end_time: string | null; team_event: boolean;
    team: null | {
      id: string; is_leader: boolean; leader: { id: string; name: string };
      members: Array<{ id: string; name: string }>; max_team_size: number; min_team_size: number; paid: boolean;
    };
  }>;
};

export function register(body: RegisterBody): Promise<ApiResult<{ verification_required: boolean }>> {
  return request('/api/accounts/register/', { method: 'POST', body, session: true });
}

export function verifyEmail(code: string): Promise<ApiResult<UserResponse>> {
  return request('/api/accounts/verify-email/', { method: 'POST', body: { code }, session: true });
}

export function resendVerification(): Promise<ApiResult<{ verification_required: boolean }>> {
  return request('/api/accounts/resend-verification/', { method: 'POST', body: {}, session: true });
}

export function login(body: LoginBody): Promise<ApiResult<UserResponse>> {
  return request('/api/accounts/login/', { method: 'POST', body, session: true });
}

export function forgotPassword(email: string): Promise<ApiResult<{ message: string }>> {
  return request('/api/accounts/forgot-password/', { method: 'POST', body: { email } });
}

export function resetPassword(token: string, password: string): Promise<ApiResult<{ message: string }>> {
  return request('/api/accounts/reset-password/', { method: 'POST', body: { token, password }, session: true });
}

export function logout(): Promise<ApiResult<{ logged_out: boolean }>> {
  return request('/api/accounts/logout/', { method: 'POST', session: true });
}

export function createProfile(body: ProfileBody): Promise<ApiResult<{ registration_code: string }>> {
  return request('/api/accounts/user-profile/', { method: 'POST', body, session: true });
}

export function uploadDocument(kind: DocumentKind, file: File): Promise<ApiResult<{ message: string; kind: DocumentKind }>> {
  const form = new FormData();
  form.append('kind', kind);
  form.append('file', file);
  return request('/api/accounts/user-documents/', { method: 'POST', body: form, session: true, timeoutMs: 120000 });
}

export function getMe(onSlow?: () => void): Promise<ApiResult<MeResponse>> {
  return request('/api/accounts/me/', { session: true, onSlow });
}

/** Withdraw from an event, by its name (the backend's key for events). */
export function deregister(eventName: string): Promise<ApiResult<{ message?: string }>> {
  return request('/events/deregister/', { method: 'POST', body: { event_name: eventName }, session: true });
}

/** Starts Google sign-in: a full-page navigation to the backend, which comes back to /profile/ or /me/. */
export function googleLoginHref(): string | null {
  return API_BASE ? `${API_BASE}/api/accounts/login/google/` : null;
}

/** Readable session hints the backend sets next to its HttpOnly tokens. */
export function sessionHints(): { loggedIn: boolean; profileComplete: boolean } {
  const jar = typeof document === 'undefined' ? '' : document.cookie;
  const get = (name: string) => jar.split('; ').find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);
  return { loggedIn: get('LoggedIn') === 'true', profileComplete: get('isProfileComplete') === 'true' };
}
