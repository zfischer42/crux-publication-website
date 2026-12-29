import { error } from '@sveltejs/kit';
import { accessFor } from '$lib/services/access';
import type { Deps } from './accounts';

/** Stop the request unless it carries the ID token of someone who can edit the site. */
export async function requireAdmin({ auth, db }: Deps, request: Request): Promise<{ uid: string }> {
	const token = request.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1];
	if (!token) error(401, 'Sign in first.');

	let uid: string;
	try {
		({ uid } = await auth.verifyIdToken(token, true));
	} catch (cause) {
		const code = (cause as { code?: string }).code ?? '';
		// Anything else is a problem on our side, such as a bad service account key
		const rejected = [
			'auth/argument-error',
			'auth/id-token-expired',
			'auth/id-token-revoked',
			'auth/invalid-id-token',
			'auth/user-disabled',
			'auth/user-not-found'
		];
		if (!rejected.includes(code)) throw cause;
		error(401, 'Sign in again.');
	}

	const account = await db.collection('accounts').doc(uid).get();
	const member = account.exists
		? await db.collection('members').doc(account.get('memberId')).get()
		: null;
	if (accessFor(member?.data() ?? null) !== 'admin') error(403, "You don't have access to do this.");
	return { uid };
}
