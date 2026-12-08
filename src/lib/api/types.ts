/**
 * Response and request shapes of the IGNUS '27 participant API, exactly as the backend sends them
 * (snake_case). Source: IGNUS27 Frontend API handoff + the staging Swagger spec (/docs/doc.json).
 */

/** Shared by register, login and user-details. */
export type User = {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  profile_complete: boolean;
  /** Empty strings until the profile is created. */
  city: string;
  state: string;
};

/** GET api/accounts/user-profile-details/. registration_code is the participant's Ignus ID. */
export type Profile = {
  city: string;
  registration_code: string;
  phone: string;
  college: string;
  state: string;
  gender?: 'M' | 'F' | 'T' | '';
  is_ca: boolean;
  amount_paid: boolean;
};

export type RegisterBody = { email: string; password: string; first_name: string; last_name: string };
export type LoginBody = { email: string; password: string };

/** POST api/accounts/user-profile/. Optional keys must be omitted when unused. */
export type CreateProfileBody = {
  city: string;
  phone: string;
  college: string;
  state: string;
  gender?: 'M' | 'F' | 'T';
  current_year?: '1' | '2' | '3' | '4' | '5' | '6';
  referral_code?: string;
};

/** PATCH api/accounts/update-profile/. Note the different key names from creation. Partial. */
export type UpdateProfileBody = Partial<{
  city: string;
  name: string;
  college_name: string;
  phone_number: string;
  gender: 'M' | 'F' | 'T';
  state: string;
}>;

/** One row of /events/list/, /events/schedule/ and a category's events. Times are ISO strings or null. */
export type ApiEvent = {
  id: number;
  name: string;
  subtitle: string;
  /** e.g. "Day 1"; empty string when not scheduled yet. */
  day: string;
  start_time: string | null;
  end_time: string | null;
  team_event: boolean;
  max_team_size: number;
  min_team_size: number;
  event_type: string;
  /** Only meaningful on a category read with a session. */
  is_registered: boolean;
};

/** GET /events/list/{reference_name}/. Flags such as amount_paid are omitted when false. */
export type Category = {
  name: string;
  reference_name: string;
  events: ApiEvent[];
  amount_paid?: boolean;
};

export type TeamMember = { id: string; name: string };
export type Team = { id: string; leader: TeamMember; members: TeamMember[]; max_team_size: number; event_rank: number };
