// Who can open which admin page. The security rules and the server enforce access to data; this
// only decides what to show.

export type Access = 'admin' | 'member' | 'viewer';

/**
 * `member` is the profile linked to a login, or null when there is none. The board can always edit;
 * `canEdit` gives the same access to anyone else. Keep in step with isAdmin() in the .rules files.
 */
export function accessFor(
	member: { userType?: string; canEdit?: boolean } | null
): Access {
	if (!member) return 'viewer';
	return member.userType === 'board' || member.canEdit === true ? 'admin' : 'member';
}

/** Admin pages need editing access unless listed here, so a new page starts out restricted. */
export function canOpen(path: string, access: Access | null): boolean {
	const page = path.replace(/\/+$/, '');
	if (page === '/admin') return true; // Holds the sign-in form
	if (page === '/admin/profile') return access === 'admin' || access === 'member';
	return access === 'admin';
}

export function signInMessage(code: string): string {
	switch (code) {
		case 'auth/invalid-credential':
		case 'auth/invalid-email':
		case 'auth/user-not-found':
		case 'auth/wrong-password':
			return "That email and password don't match.";
		case 'auth/too-many-requests':
			return 'Too many tries. Wait a few minutes, or reset your password.';
		default:
			return "Couldn't sign in. Please try again.";
	}
}
