import { beforeEach, expect, test, vi } from 'vitest';
import { auth, db, reset } from './admin';

vi.mock('$lib/server/firebase-admin', () => ({ adminDeps: () => ({ auth, db }) }));

import { DELETE, POST } from '../src/routes/api/accounts/+server';

let board: string;
let general: string;
let viewer: string;
let boardUid: string;

/** Create a verified user, link them to a member if given, and return their ID token. */
async function signIn(email: string, memberId?: string) {
	const { uid } = await auth.createUser({ email, password: 'password', emailVerified: true });
	if (memberId) await db.doc(`accounts/${uid}`).set({ memberId, email });
	const response = await fetch(
		`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo`,
		{
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ email, password: 'password', returnSecureToken: true })
		}
	);
	return { uid, token: (await response.json()).idToken as string };
}

beforeEach(async () => {
	await reset();
	await db.doc('members/ann').set({ name: 'Ann', userType: 'board' });
	await db.doc('members/gen').set({ name: 'Gen', userType: 'general member' });
	await db.doc('members/new').set({ name: 'New', userType: 'general member' });
	({ token: board, uid: boardUid } = await signIn('ann@example.com', 'ann'));
	({ token: general } = await signIn('gen@example.com', 'gen'));
	({ token: viewer } = await signIn('viewer@example.com'));
});

/** Call a handler as SvelteKit would, returning the status and body. */
async function call(
	handler: typeof POST | typeof DELETE,
	token: string | null,
	body: unknown
): Promise<{ status: number; body: any }> {
	const request = new Request('http://localhost/api/accounts', {
		method: 'POST',
		headers: token ? { Authorization: `Bearer ${token}` } : {},
		body: typeof body === 'string' ? body : JSON.stringify(body)
	});
	try {
		const response = await handler({ request } as Parameters<typeof POST>[0]);
		const text = await response.text();
		return { status: response.status, body: text ? JSON.parse(text) : null };
	} catch (error) {
		const { status, body } = error as { status: number; body: unknown };
		if (!status) throw error;
		return { status, body };
	}
}

const userCount = async () => (await auth.listUsers()).users.length;
const newLogin = { memberId: 'new', email: 'new@example.com' };

test('turns away anyone who is not on the board, and creates nothing', async () => {
	expect((await call(POST, null, newLogin)).status).toBe(401);
	expect((await call(POST, 'not-a-token', newLogin)).status).toBe(401);
	expect((await call(POST, general, newLogin)).status).toBe(403);
	expect((await call(POST, viewer, newLogin)).status).toBe(403);
	expect((await call(DELETE, general, { uid: boardUid })).status).toBe(403);
	expect(await userCount()).toBe(3);
});

test('a board member loses access as soon as their status changes', async () => {
	await db.doc('members/ann').update({ userType: 'past member' });
	expect((await call(POST, board, newLogin)).status).toBe(403);
});

test('a member with editing access can use it until it is switched off', async () => {
	await db.doc('members/gen').update({ canEdit: true });
	expect((await call(POST, general, newLogin)).status).toBe(201);
	await db.doc('members/gen').update({ canEdit: false });
	expect((await call(POST, general, newLogin)).status).toBe(403);
});

test('a board member creates and removes a login', async () => {
	const created = await call(POST, board, newLogin);
	expect(created).toEqual({
		status: 201,
		body: { uid: expect.any(String), email: 'new@example.com' }
	});
	expect((await db.doc(`accounts/${created.body.uid}`).get()).get('createdBy')).toBe(boardUid);

	expect(await call(DELETE, board, { uid: created.body.uid })).toEqual({ status: 204, body: null });
	expect(await userCount()).toBe(3);
});

test('explains what went wrong', async () => {
	expect(await call(POST, board, { ...newLogin, email: 'nope' })).toEqual({
		status: 400,
		body: { code: 'invalid-email' }
	});
	expect(await call(POST, board, { ...newLogin, memberId: 'nobody' })).toEqual({
		status: 404,
		body: { code: 'member-not-found' }
	});
	expect(await call(POST, board, { ...newLogin, memberId: 'gen' })).toEqual({
		status: 409,
		body: { code: 'already-linked' }
	});
	expect(await call(DELETE, board, { uid: boardUid })).toEqual({
		status: 409,
		body: { code: 'own-login' }
	});
	expect(await call(DELETE, board, { uid: 'nobody' })).toEqual({
		status: 404,
		body: { code: 'account-not-found' }
	});
});

test.each(['not json', 'null', { email: 1, memberId: 'new' }, {}])(
	'rejects the malformed request %j',
	async (body) => {
		expect((await call(POST, board, body)).status).toBe(400);
		expect((await call(DELETE, board, body)).status).toBe(400);
	}
);
