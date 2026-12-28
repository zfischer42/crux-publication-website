// session.ts manages the authentication state
import { writable, type Writable } from 'svelte/store';
import type { Access } from './access';

type User = {
	email: string | null;
	uid: string;
};

// Define session state
export type SessionState = {
	user: User | null;
	loading: boolean;
	loggedIn: boolean;
	/** What the user may do. Null when signed out, loading, or if it couldn't be checked. */
	access: Access | null;
	/** The user's document in `members`, if their login is linked to one. */
	memberId: string | null;
	/** True when signed in but their access couldn't be checked. */
	error: boolean;
};

export const SIGNED_OUT: SessionState = {
	user: null,
	loading: false,
	loggedIn: false,
	access: null,
	memberId: null,
	error: false
};

// Export session store
export const session: Writable<SessionState> = writable({ ...SIGNED_OUT, loading: true });
