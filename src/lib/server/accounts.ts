import type { Auth, UserRecord } from 'firebase-admin/auth';
import { FieldValue } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';

// `accounts/{uid}` links a Firebase login to a document in `members`. Only this module writes it.

export type Deps = { auth: Auth; db: Firestore };

export type AccountErrorCode =
	| 'invalid-email'
	| 'member-not-found'
	| 'already-linked'
	| 'email-in-use'
	| 'own-login'
	| 'account-not-found';

export class AccountError extends Error {
	code: AccountErrorCode;

	constructor(code: AccountErrorCode) {
		super(code);
		this.name = 'AccountError';
		this.code = code;
	}
}

const hasCode = (error: unknown, code: string) => (error as { code?: string })?.code === code;

async function findUser(auth: Auth, email: string): Promise<UserRecord | null> {
	try {
		return await auth.getUserByEmail(email);
	} catch (error) {
		if (hasCode(error, 'auth/user-not-found')) return null;
		throw error;
	}
}

async function createUser(auth: Auth, email: string): Promise<UserRecord> {
	try {
		return await auth.createUser({ email, emailVerified: false });
	} catch (error) {
		if (hasCode(error, 'auth/email-already-exists')) throw new AccountError('email-in-use');
		if (hasCode(error, 'auth/invalid-email')) throw new AccountError('invalid-email');
		throw error;
	}
}

/**
 * Give a member a login. The login has no password until they set one from a password reset email.
 *
 * If someone already registered the email without proving they own it, their login is replaced, so
 * they can't take over the member's access. Set `trustExisting` only for logins known to be real.
 */
export async function createMemberLogin(
	{ auth, db }: Deps,
	input: { memberId: string; email: string; createdBy: string; trustExisting?: boolean }
): Promise<{ uid: string; email: string }> {
	const { memberId, createdBy } = input;
	const email = input.email.trim().toLowerCase();
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AccountError('invalid-email');

	const accounts = db.collection('accounts');
	const linkedToMember = accounts.where('memberId', '==', memberId).limit(1);

	if (!memberId || memberId.includes('/')) throw new AccountError('member-not-found');
	if (!(await db.collection('members').doc(memberId).get()).exists) {
		throw new AccountError('member-not-found');
	}
	if (!(await linkedToMember.get()).empty) throw new AccountError('already-linked');

	let user = await findUser(auth, email);
	if (user && (await accounts.doc(user.uid).get()).exists) throw new AccountError('email-in-use');
	if (user && !user.emailVerified && !input.trustExisting) {
		await auth.deleteUser(user.uid);
		user = null;
	}
	const isNew = !user;
	const { uid } = user ?? (await createUser(auth, email));

	try {
		await db.runTransaction(async (transaction) => {
			// Someone else may have linked this member since the check above
			if (!(await transaction.get(linkedToMember)).empty) throw new AccountError('already-linked');
			transaction.create(accounts.doc(uid), {
				memberId,
				email,
				createdBy,
				createdAt: FieldValue.serverTimestamp()
			});
		});
	} catch (error) {
		if (isNew) await auth.deleteUser(uid);
		throw error;
	}
	return { uid, email };
}

/** Delete a member's login. Their profile and articles stay. */
export async function removeMemberLogin(
	{ auth, db }: Deps,
	{ uid, requestedBy }: { uid: string; requestedBy: string }
): Promise<void> {
	if (uid === requestedBy) throw new AccountError('own-login');
	if (!uid || uid.includes('/')) throw new AccountError('account-not-found');

	const account = db.collection('accounts').doc(uid);
	if (!(await account.get()).exists) throw new AccountError('account-not-found');

	// The link goes last, so a failed attempt can be repeated
	try {
		await auth.deleteUser(uid);
	} catch (error) {
		if (!hasCode(error, 'auth/user-not-found')) throw error;
	}
	await account.delete();
}
