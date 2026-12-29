import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, test } from 'vitest';
import {
	assertFails,
	assertSucceeds,
	initializeTestEnvironment,
	type RulesTestEnvironment
} from '@firebase/rules-unit-testing';
import {
	arrayUnion,
	collection,
	deleteDoc,
	doc,
	getDoc,
	getDocs,
	increment,
	serverTimestamp,
	setDoc,
	updateDoc
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';

let env: RulesTestEnvironment;

const member = (userType: string) => ({
	name: 'Name',
	title: 'Title',
	linkedin: '',
	pfp: 'pfps/shared.jpg',
	articles: ['story'],
	userType,
	createdAt: new Date(0),
	updatedAt: new Date(0)
});

const MEMBERS = {
	ann: 'board',
	bob: 'board',
	gen: 'general member',
	old: 'past member'
};

beforeAll(async () => {
	env = await initializeTestEnvironment({
		projectId: 'demo-crux',
		firestore: { rules: readFileSync('firestore.rules', 'utf8') },
		storage: { rules: readFileSync('storage.rules', 'utf8') }
	});
});

afterAll(() => env.cleanup());

beforeEach(async () => {
	await env.clearFirestore();
	await env.withSecurityRulesDisabled(async (context) => {
		const db = context.firestore();
		for (const [id, status] of Object.entries(MEMBERS)) {
			await setDoc(doc(db, 'members', id), member(status));
			await setDoc(doc(db, 'accounts', `uid-${id}`), { memberId: id, email: `${id}@example.com` });
		}
		await setDoc(doc(db, 'authors', 'gen'), { name: 'Name' });
		await setDoc(doc(db, 'article-preview', 'story'), { title: 'Story' });
		await setDoc(doc(db, 'article-content', 'story'), {
			preview: { title: 'Story', views: 4 },
			content: []
		});
	});
});

/** The database and file store as seen by a signed-in user, or by a visitor when uid is null. */
const as = (uid: string | null) => {
	const context = uid ? env.authenticatedContext(uid) : env.unauthenticatedContext();
	return { db: context.firestore(), files: context.storage() };
};

const upload = (uid: string | null, path: string, contentType = 'image/jpeg') =>
	uploadBytes(ref(as(uid).files, path), new Uint8Array([1]), { contentType });

describe('visitors', () => {
	test('read public pages but not accounts or signups', async () => {
		const { db } = as(null);
		await assertSucceeds(getDocs(collection(db, 'members')));
		await assertSucceeds(getDocs(collection(db, 'article-preview')));
		await assertSucceeds(getDoc(doc(db, 'article-content', 'story')));
		await assertFails(getDoc(doc(db, 'accounts', 'uid-ann')));
		await assertFails(getDocs(collection(db, 'newsletter-signups')));
	});

	test('add one view at a time and change nothing else', async () => {
		const { db } = as(null);
		const preview = doc(db, 'article-preview', 'story');
		const content = doc(db, 'article-content', 'story');
		const addView = { views: increment(1) };
		await assertSucceeds(setDoc(preview, addView, { merge: true })); // no views field yet
		await assertSucceeds(setDoc(preview, addView, { merge: true }));
		await assertSucceeds(setDoc(content, { preview: addView }, { merge: true }));
		await assertFails(setDoc(preview, { views: increment(5) }, { merge: true }));
		await assertFails(setDoc(doc(db, 'article-preview', 'made-up'), addView, { merge: true }));
		await assertFails(updateDoc(preview, { title: 'Changed' }));
		await assertFails(updateDoc(content, { 'preview.title': 'Changed' }));
		await assertFails(updateDoc(doc(db, 'members', 'ann'), { title: 'Changed' }));
	});

	test('sign up for the newsletter', async () => {
		const { db } = as(null);
		const signup = { email: 'a@example.com', signedUpAt: serverTimestamp() };
		await assertSucceeds(setDoc(doc(db, 'newsletter-signups', 'a@example.com'), signup));
		await assertFails(
			setDoc(doc(db, 'newsletter-signups', 'a@example.com'), { ...signup, email: 'b@example.com' })
		);
		const slash = { ...signup, email: 'a/b/c@example.com' };
		await assertSucceeds(setDoc(doc(db, 'newsletter-signups', 'a%2Fb%2Fc@example.com'), slash));
	});
});

test('a signed-in user with no linked member gets nothing extra', async () => {
	const { db } = as('stranger');
	await assertFails(updateDoc(doc(db, 'members', 'ann'), { title: 'Changed' }));
	await assertFails(setDoc(doc(db, 'accounts', 'stranger'), { memberId: 'ann' }));
	await assertFails(getDocs(collection(db, 'accounts')));
});

test('a member whose document lacks a photo field can still save', async () => {
	await env.withSecurityRulesDisabled((context) =>
		setDoc(doc(context.firestore(), 'members', 'gen'), { name: 'Name', userType: 'general member' })
	);
	const profile = { name: 'New name', title: '', linkedin: '', updatedAt: new Date() };
	await assertSucceeds(updateDoc(doc(as('uid-gen').db, 'members', 'gen'), profile));
});

describe.each(['gen', 'old'])('member %s', (id) => {
	test('edits their own name, title, LinkedIn and photo', async () => {
		await assertSucceeds(
			updateDoc(doc(as(`uid-${id}`).db, 'members', id), {
				name: 'New name',
				title: 'New title',
				linkedin: 'https://www.linkedin.com/in/new/',
				pfp: `pfps/${id}/1.jpg`,
				updatedAt: new Date()
			})
		);
	});

	test.each([
		{ userType: 'board' },
		{ canEdit: true },
		{ articles: [] },
		{ name: '' },
		{ updatedAt: 'not a time' },
		{ linkedin: 'javascript:alert(1)' },
		{ linkedin: 'https://example.com/linkedin.com/' },
		{ pfp: 'pfps/ann/1.jpg' }
	])('cannot set %j on their own profile', async (change) => {
		await assertFails(updateDoc(doc(as(`uid-${id}`).db, 'members', id), change));
	});

	test('cannot edit anyone else, articles or accounts', async () => {
		const { db } = as(`uid-${id}`);
		await assertFails(updateDoc(doc(db, 'members', 'ann'), { title: 'Changed' }));
		await assertFails(updateDoc(doc(db, 'article-preview', 'story'), { title: 'Changed' }));
		await assertSucceeds(getDoc(doc(db, 'accounts', `uid-${id}`)));
		await assertFails(getDocs(collection(db, 'accounts')));
		await assertFails(updateDoc(doc(db, 'accounts', `uid-${id}`), { memberId: 'ann' }));
	});
});

describe('board members', () => {
	test('manage members and articles', async () => {
		const { db } = as('uid-ann');
		await assertSucceeds(setDoc(doc(db, 'members', 'new'), member('general member')));
		await assertSucceeds(updateDoc(doc(db, 'members', 'bob'), { userType: 'past member' }));
		await assertSucceeds(
			updateDoc(doc(db, 'article-preview', 'story'), { authors: arrayUnion('new') })
		);
		await assertSucceeds(
			updateDoc(doc(db, 'article-content', 'story'), { 'preview.authors': arrayUnion('new') })
		);
		await assertSucceeds(getDocs(collection(db, 'accounts')));
	});

	test('cannot drop their own board status, write accounts or delete data', async () => {
		const { db } = as('uid-ann');
		await assertFails(updateDoc(doc(db, 'members', 'ann'), { userType: 'past member' }));
		await assertFails(setDoc(doc(db, 'accounts', 'uid-new'), { memberId: 'new' }));
		await assertFails(deleteDoc(doc(db, 'members', 'gen')));
		await assertFails(deleteDoc(doc(db, 'article-content', 'story')));
	});

	test('lose admin access as soon as their status changes', async () => {
		await updateDoc(doc(as('uid-ann').db, 'members', 'bob'), { userType: 'past member' });
		await assertFails(updateDoc(doc(as('uid-bob').db, 'members', 'gen'), { title: 'Changed' }));
	});
});

describe('a member given editing access', () => {
	const setAccess = (canEdit: boolean) =>
		updateDoc(doc(as('uid-ann').db, 'members', 'gen'), { canEdit });

	test('edits members, articles and photos until it is switched off', async () => {
		const { db } = as('uid-gen');
		const edits = (): Promise<unknown>[] => [
			updateDoc(doc(db, 'members', 'old'), { title: 'Changed' }),
			updateDoc(doc(db, 'article-preview', 'story'), { title: 'Changed' }),
			getDocs(collection(db, 'accounts')),
			upload('uid-gen', 'files/cover.jpg')
		];
		await setAccess(true);
		for (const edit of edits()) await assertSucceeds(edit);
		await setAccess(false);
		for (const edit of edits()) await assertFails(edit);
	});

	test('cannot change their own access or status', async () => {
		await setAccess(true);
		const own = doc(as('uid-gen').db, 'members', 'gen');
		await assertFails(updateDoc(own, { canEdit: false }));
		await assertFails(updateDoc(own, { userType: 'board' }));
		await assertSucceeds(updateDoc(own, { title: 'Changed' }));
	});
});

test('the old authors collection is read-only, even for the board', async () => {
	await assertSucceeds(getDocs(collection(as(null).db, 'authors')));
	await assertFails(updateDoc(doc(as('uid-ann').db, 'authors', 'gen'), { name: 'Changed' }));
	await assertFails(deleteDoc(doc(as('uid-ann').db, 'authors', 'gen')));
});

test('photo uploads', async () => {
	await assertSucceeds(upload('uid-ann', 'files/cover.jpg'));
	await assertSucceeds(upload('uid-ann', 'pfps/someone.jpg'));
	await assertSucceeds(upload('uid-gen', `pfps/gen/${Date.now()}.jpg`));
	await assertFails(upload('uid-gen', 'pfps/ann/1.jpg'));
	await assertFails(upload('uid-gen', 'files/cover.jpg'));
	await assertFails(upload('uid-gen', 'pfps/gen/page.html', 'text/html'));
	await assertFails(upload(null, 'files/cover.jpg'));
	await assertSucceeds(getDownloadURL(ref(as(null).files, 'files/cover.jpg')));
});
