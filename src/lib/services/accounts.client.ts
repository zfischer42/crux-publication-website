import { collection, getDocs } from 'firebase/firestore';
import { auth, db } from './firebase.client';

export type Login = { uid: string; email: string };

const MESSAGES: Record<string, string> = {
	'invalid-email': 'That is not a valid email.',
	'member-not-found': 'This profile no longer exists. Reload the page.',
	'account-not-found': 'This login was already removed. Reload the page.',
	'already-linked': 'This member already has a login. Reload the page.',
	'email-in-use': 'That email already belongs to another member.',
	'own-login': "You can't remove your own login."
};

async function send(method: 'POST' | 'DELETE', body: object): Promise<Response> {
	const failed = "Couldn't update this login. Please try again.";
	const token = await auth.currentUser?.getIdToken();
	if (!token) throw new Error('Your session ended. Log in again.');

	const response = await fetch('/api/accounts', {
		method,
		headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
		body: JSON.stringify(body)
	}).catch(() => {
		throw new Error(failed);
	});
	if (response.ok) return response;
	if (response.status === 401) throw new Error('Your session ended. Log in again.');
	if (response.status === 403) throw new Error("You don't have access to do this.");
	const { code } = await response.json().catch(() => ({ code: '' }));
	throw new Error(MESSAGES[code] ?? failed);
}

/** Create a login for a member. Errors carry a message to show. */
export async function createLogin(memberId: string, email: string): Promise<Login> {
	return (await send('POST', { memberId, email })).json();
}

/** Remove a login. The member's profile and articles stay. */
export async function removeLogin(uid: string): Promise<void> {
	await send('DELETE', { uid });
}

/** Every member's login, by member ID. */
export async function listLogins(): Promise<Map<string, Login>> {
	const accounts = await getDocs(collection(db, 'accounts'));
	return new Map(
		accounts.docs.map((account) => [
			account.get('memberId') as string,
			{ uid: account.id, email: account.get('email') as string }
		])
	);
}
