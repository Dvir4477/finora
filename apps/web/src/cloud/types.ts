/** Shapes shared by the cloud layer and the screens (no Firebase imports here). */
export type Plan = 'free' | 'premium';
export type UserStatus = 'active' | 'blocked';

export interface Profile {
  uid: string; email: string; displayName?: string;
  createdAt: number; lastSeenAt: number;
  lang: 'he' | 'en'; region?: string; timeZone?: string; providers: string[];
  plan: Plan; status: UserStatus; adminNote?: string;
}

export interface Announcement { id: string; text: string; lang: 'all' | 'he' | 'en'; active: boolean; createdAt: number }

export type TicketStatus = 'open' | 'answered' | 'closed';
export interface Ticket { id: string; uid: string; email: string; subject: string; status: TicketStatus; createdAt: number; updatedAt: number }
export interface TicketMessage { id: string; from: 'user' | 'admin'; body: string; at: number }

export interface CloudUser { uid: string; email: string | null; emailVerified: boolean; providers: string[] }

/** Firebase error codes we turn into friendly messages (see i18n "authErr.*"). */
export const KNOWN_AUTH_ERRORS = [
  'auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/email-already-in-use',
  'auth/weak-password', 'auth/invalid-email', 'auth/too-many-requests', 'auth/popup-closed-by-user',
  'auth/network-request-failed', 'auth/requires-recent-login', 'auth/operation-not-allowed',
  'auth/account-exists-with-different-credential', 'auth/invalid-action-code', 'auth/expired-action-code',
  'permission-denied',
] as const;

export function errorKey(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  const short = code.replace(/^firestore\//, '');
  return (KNOWN_AUTH_ERRORS as readonly string[]).includes(short) ? `authErr.${short.replace(/^auth\//, '')}` : 'authErr.generic';
}

export interface Invite { email: string; note?: string; addedAt: number }
export interface Feedback { id: string; uid: string; email: string; rating: number; text: string; screen: string; lang: string; version: string; createdAt: number }
