import { beforeEach, expect, test } from 'vitest';
import { createMemberLogin, removeMemberLogin, type AccountErrorCode } from '$lib/server/accounts';
import { auth, db, reset } from './admin';

const deps = { auth, db };
const input = { memberId: 'jonny-dippery', email: 'jonny@example.com', createdBy: 'uid-zach' };

beforeEach(async () => {
	await reset();
	await db.doc('members/jonny-dippery').set({ name: 'Jonny Dippery', userType: 'board' });
	await db.doc('members/zach-fischer').set({ name: 'Zach Fischer', userType: 'board' });
});

const failsWith = (promise: Promise<unknown>, code: AccountErrorCode) =>
	expect(promise).rejects.toMatchObject({ name: 'AccountError', code });

const userCount = async () => (await auth.listUsers()).users.length;

async function canSignIn(email: string, password: string) {
	const response = await fetch(
		`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo`,
		{
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ email, password, returnSecureToken: true })
		}
	);
	return response.ok;
}

test('creates a login and links it', async () => {
	const { uid, email } = await createMemberLogin(deps, { ...input, email: ' Jonny@Example.com ' });
	expect(email).toBe('jonny@example.com');
	expect((await auth.getUser(uid)).email).toBe('jonny@example.com');
	expect((await db.doc(`accounts/${uid}`).get()).data()).toEqual({
		memberId: 'jonny-dippery',
		email: 'jonny@example.com',
		createdBy: 'uid-zach',
		createdAt: expect.anything()
	});
});

test('leaves the member document untouched', async () => {
	const before = await db.doc('members/jonny-dippery').get();
	await createMemberLogin(deps, input);
	const after = await db.doc('members/jonny-dippery').get();
	expect(after.data()).toEqual(before.data());
	expect(after.updateTime).toEqual(before.updateTime);
});

test.each(['', 'jonny', 'jonny@', 'a b@example.com'])('refuses the email "%s"', async (email) => {
	await failsWith(createMemberLogin(deps, { ...input, email }), 'invalid-email');
	expect(await userCount()).toBe(0);
});

test.each(['nobody', '', 'jonny-dippery/notes/one'])(
	'refuses the unknown member "%s"',
	async (memberId) => {
		await failsWith(createMemberLogin(deps, { ...input, memberId }), 'member-not-found');
		expect(await userCount()).toBe(0);
	}
);

test('refuses a second login for one member', async () => {
	await createMemberLogin(deps, input);
	await failsWith(
		createMemberLogin(deps, { ...input, email: 'other@example.com' }),
		'already-linked'
	);
	expect(await userCount()).toBe(1);
});

test('refuses an email linked to another member', async () => {
	const { uid } = await createMemberLogin(deps, input);
	await failsWith(createMemberLogin(deps, { ...input, memberId: 'zach-fischer' }), 'email-in-use');
	expect((await auth.getUser(uid)).email).toBe(input.email);
});

test('two requests at once link only one', async () => {
	const results = await Promise.allSettled([
		createMemberLogin(deps, input),
		createMemberLogin(deps, { ...input, email: 'other@example.com' })
	]);
	expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
	expect(await userCount()).toBe(1);
	expect((await db.collection('accounts').get()).size).toBe(1);
});

test('two requests at once for the same email leave one working login', async () => {
	for (let round = 0; round < 8; round++) {
		await Promise.allSettled([createMemberLogin(deps, input), createMemberLogin(deps, input)]);
		const accounts = (await db.collection('accounts').get()).docs;
		expect(accounts).toHaveLength(1);
		expect((await auth.getUser(accounts[0].id)).email).toBe(input.email);
		await removeMemberLogin(deps, { uid: accounts[0].id, requestedBy: 'uid-zach' });
		expect(await userCount()).toBe(0);
	}
}, 30_000);

test('leaves nothing behind when the login cannot be created', async () => {
	const failing = Object.create(auth, {
		createUser: { value: () => Promise.reject(new Error('offline')) }
	});
	await expect(createMemberLogin({ auth: failing, db }, input)).rejects.toThrow('offline');
	expect((await db.collection('accounts').get()).size).toBe(0);
});

test('replaces an unverified login', async () => {
	const squatter = await auth.createUser({ email: input.email, password: 'squatter' });
	const { uid } = await createMemberLogin(deps, input);
	expect(uid).not.toBe(squatter.uid);
	expect(await canSignIn(input.email, 'squatter')).toBe(false);
});

test('keeps a verified login', async () => {
	const existing = await auth.createUser({
		email: input.email,
		password: 'password',
		emailVerified: true
	});
	expect((await createMemberLogin(deps, input)).uid).toBe(existing.uid);
	expect(await canSignIn(input.email, 'password')).toBe(true);
});

test('trustExisting keeps an unverified login', async () => {
	const existing = await auth.createUser({ email: input.email, password: 'password' });
	expect((await createMemberLogin(deps, { ...input, trustExisting: true })).uid).toBe(existing.uid);
	expect(await canSignIn(input.email, 'password')).toBe(true);
});

test('removing a login keeps the member', async () => {
	const { uid } = await createMemberLogin(deps, input);
	const before = await db.doc('members/jonny-dippery').get();
	await removeMemberLogin(deps, { uid, requestedBy: 'uid-zach' });
	await expect(auth.getUser(uid)).rejects.toMatchObject({ code: 'auth/user-not-found' });
	expect((await db.doc(`accounts/${uid}`).get()).exists).toBe(false);
	expect((await db.doc('members/jonny-dippery').get()).updateTime).toEqual(before.updateTime);
});

test('removing finishes if the login was already deleted in the console', async () => {
	const { uid } = await createMemberLogin(deps, input);
	await auth.deleteUser(uid);
	await removeMemberLogin(deps, { uid, requestedBy: 'uid-zach' });
	expect((await db.doc(`accounts/${uid}`).get()).exists).toBe(false);
});

test('refuses to remove your own login', async () => {
	const { uid } = await createMemberLogin(deps, input);
	await failsWith(removeMemberLogin(deps, { uid, requestedBy: uid }), 'own-login');
	expect(await userCount()).toBe(1);
});

test('refuses to remove a login that is not linked to a member', async () => {
	const { uid } = await auth.createUser({ email: 'viewer@example.com' });
	await failsWith(removeMemberLogin(deps, { uid, requestedBy: 'uid-zach' }), 'account-not-found');
	expect(await userCount()).toBe(1);
});
