import { onAuthStateChanged, sendPasswordResetEmail } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { accessFor, type Access } from './access';
import { auth, db } from './firebase.client';
import { session, SIGNED_OUT } from './session';

async function loadAccess(uid: string): Promise<{ access: Access; memberId: string | null }> {
	const account = await getDoc(doc(db, 'accounts', uid));
	const memberId: string | null = account.data()?.memberId ?? null;
	if (!memberId) return { access: accessFor(null), memberId: null };

	const member = await getDoc(doc(db, 'members', memberId));
	return member.exists()
		? { access: accessFor(member.data()), memberId }
		: { access: accessFor(null), memberId: null };
}

/** Keep the session store up to date with who is signed in. Returns a function that stops it. */
export function watchSession(): () => void {
	let currentUid: string | null = null;

	return onAuthStateChanged(auth, async (firebaseUser) => {
		currentUid = firebaseUser?.uid ?? null;
		if (!firebaseUser) {
			session.set(SIGNED_OUT);
			return;
		}

		const { uid, email } = firebaseUser;
		const signedIn = { ...SIGNED_OUT, user: { uid, email }, loggedIn: true };
		session.set({ ...signedIn, loading: true });
		try {
			const access = await loadAccess(uid);
			// Someone else may have signed in, or out, in the meantime
			if (currentUid === uid) session.set({ ...signedIn, ...access });
		} catch (error) {
			console.error('Error checking access:', error);
			if (currentUid === uid) session.set({ ...signedIn, error: true });
		}
	});
}

/** Email a link for choosing a password. Works for new logins and forgotten passwords. */
export async function sendPasswordLink(email: string): Promise<void> {
	await sendPasswordResetEmail(auth, email.trim());
}
