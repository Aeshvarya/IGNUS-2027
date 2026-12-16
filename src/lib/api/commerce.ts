/** Typed participant-facing endpoints owned by the passes, registration and directory UI. */
import { request, type ApiResult } from './http';

export type PassType = {
  id: number;
  name: string;
  amount: number;
  accommodation: boolean;
  is_gold: boolean;
  participate: boolean;
  subtitle: string;
  description: string;
};

export type FlagshipPass = {
  id: number;
  name: string;
  amount: number;
  nrityansh: boolean;
  aayaam: boolean;
  antarang: boolean;
  clash_of_bands: boolean;
};

export type Checkout = {
  payment_ref: string;
  payment_for: string;
  entity_id: string;
  amount_due: number;
  expires_at: string;
  redirect_url: string;
};

export type Team = {
  id: string;
  leader: { id: string; name: string };
  members: Array<{ id: string; name: string }>;
  max_team_size: number;
  event_rank: number;
  paid: boolean;
  payment_pending: boolean;
  has_fee: boolean;
};

export type Sponsor = {
  id: number;
  name: string;
  image: string;
  link: string;
  designation: string;
};

export type CoreTeamMember = {
  id: number;
  name: string;
  department: string;
  avatar: string;
  insta_link: string;
  linkedin_link: string;
  twitter_link: string;
  github_link: string;
};

export type UserProfileDetails = {
  registration_code: string;
  amount_paid: boolean;
};

export function getPassTypes(): Promise<ApiResult<PassType[]>> {
  return request('/api/accounts/pass-type/');
}

export function getFlagshipPasses(): Promise<ApiResult<FlagshipPass[]>> {
  return request('/api/accounts/flagship-pass/');
}

export function checkCoupon(code: string): Promise<ApiResult<{ message: string }>> {
  return request('/api/accounts/coupon-code/', { method: 'POST', body: { code } });
}

export function startPassCheckout(passTypeId: number): Promise<ApiResult<Checkout>> {
  return request('/payments/erp/pass/', { method: 'POST', body: { pass_type_id: passTypeId }, session: true });
}

export function startPassUpgrade(passTypeId: number): Promise<ApiResult<Checkout>> {
  return request('/payments/erp/upgrade/', { method: 'POST', body: { pass_type_id: passTypeId }, session: true });
}

export function startContingentCheckout(passTypeId: number, members: string[]): Promise<ApiResult<Checkout>> {
  return request('/payments/erp/contingent/', { method: 'POST', body: { pass_type_id: passTypeId, members }, session: true });
}

export type OpenContingentCheckout = Checkout & { member_count: number };

export function getOpenContingentCheckouts(): Promise<ApiResult<OpenContingentCheckout[]>> {
  return request('/payments/erp/contingent/pending/', { session: true });
}

export function cancelContingentCheckout(ref: string): Promise<ApiResult<void>> {
  return request(`/payments/erp/contingent/${encodeURIComponent(ref)}/cancel/`, { method: 'POST', session: true });
}

export type OpenTeamCheckout = Checkout & { event_name: string; can_resume: boolean };

export function getOpenTeamCheckouts(): Promise<ApiResult<OpenTeamCheckout[]>> {
  return request('/payments/erp/team/pending/', { session: true, cache: 'no-store' });
}

export function cancelTeamCheckout(ref: string): Promise<ApiResult<void>> {
  return request(`/payments/erp/team/${encodeURIComponent(ref)}/cancel/`, { method: 'POST', session: true });
}

export function startTeamCheckout(teamId: string): Promise<ApiResult<Checkout>> {
  return request('/payments/erp/team/', { method: 'POST', body: { team_id: teamId }, session: true });
}

export function registerForEvent(eventName: string): Promise<ApiResult<{ Message: string; Team_ID?: string }>> {
  return request('/events/register/', { method: 'POST', body: { event_name: eventName }, session: true });
}

export function getUserProfileDetails(): Promise<ApiResult<UserProfileDetails>> {
  return request('/api/accounts/user-profile-details/', { session: true });
}

export function getEventCategory(referenceName: string): Promise<ApiResult<{ events: Array<{ name: string; is_registered: boolean; team_event: boolean; min_team_size: number }> }>> {
  return request(`/events/list/${encodeURIComponent(referenceName)}/`, { session: true, cache: 'no-store' });
}

export function getTeamDetails(teamId: string): Promise<ApiResult<Team>> {
  const query = new URLSearchParams({ team_id: teamId });
  return request(`/events/team-details/?${query.toString()}`, { session: true });
}

export function inviteTeamMember(teamId: string, memberCode: string): Promise<ApiResult<{ message: string }>> {
  return request('/events/update-team/', { method: 'PATCH', body: { team_id: teamId, member: memberCode }, session: true });
}

export function respondToTeamInvitation(id: string, accept: boolean): Promise<ApiResult<void>> {
  return request(`/events/team-invitations/${encodeURIComponent(id)}/`, { method: 'POST', body: { accept }, session: true });
}

export function removeTeamMember(teamId: string, memberCode: string): Promise<ApiResult<{ message: string; team: Team }>> {
  return request('/events/update-team/remove-member/', { method: 'PATCH', body: { team_id: teamId, member: memberCode }, session: true });
}

export function deleteTeam(teamId: string): Promise<ApiResult<{ message: string }>> {
  return request('/events/delete-team/', { method: 'DELETE', body: { team_id: teamId }, session: true });
}

export function getSponsors(): Promise<ApiResult<Sponsor[]>> {
  return request('/sponsors/');
}

export function getCoreTeam(): Promise<ApiResult<CoreTeamMember[]>> {
  return request('/core-team/');
}

/** A helper for UI code that has already selected an action but needs its discriminated result type. */
export type CommerceResult<T> = ApiResult<T>;

type PayeeCheckout = {
  payment_ref: string;
  payee_id: string;
  payment_for: 'SPONSOR' | 'VENDOR';
  company_name: string;
  description: string;
  taxable_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  amount_due: number;
  status: string;
  expires_at: string;
  redirect_url?: string;
};

export function lookupPayeeCheckout(reference: string, email: string): Promise<ApiResult<PayeeCheckout>> {
  return request('/payments/payee/lookup/', { method: 'POST', body: { reference, email }, cache: 'no-store' });
}
