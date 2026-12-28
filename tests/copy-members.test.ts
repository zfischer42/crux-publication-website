import { Timestamp } from 'firebase-admin/firestore';
import { beforeEach, expect, test } from 'vitest';
import { copyAuthorsToMembers } from '$lib/server/copy-members';
import { db, reset } from './admin';

const jonny = {
	name: 'Jonny Dippery',
	title: 'Publications Manager',
	linkedin: 'https://www.linkedin.com/in/jonathan-dippery/',
	pfp: 'pfps/Jonny_Dippery_Writer.jpg',
	articles: ['self-who-are-you'],
	createdAt: new Timestamp(1755197262, 488000000),
	updatedAt: new Timestamp(1777934456, 446000000)
};

beforeEach(async () => {
	await reset();
	await db.doc('authors/jonny-dippery').set({ ...jonny, currentAuthor: 'board' });
	await db.doc('authors/no-status').set({ name: 'No Status' });
});

test('copies every field and renames currentAuthor to userType', async () => {
	expect(await copyAuthorsToMembers(db)).toEqual({
		copied: ['jonny-dippery', 'no-status'],
		skipped: []
	});
	expect((await db.doc('members/jonny-dippery').get()).data()).toEqual({
		...jonny,
		userType: 'board'
	});
	expect((await db.doc('members/no-status').get()).data()).toEqual({
		name: 'No Status',
		userType: 'general member'
	});
});

test('leaves the originals exactly as they were', async () => {
	const before = await db.doc('authors/jonny-dippery').get();
	await copyAuthorsToMembers(db);
	const after = await db.doc('authors/jonny-dippery').get();
	expect(after.data()).toEqual(before.data());
	expect(after.updateTime).toEqual(before.updateTime);
});

test('running it again keeps edits made since the first copy', async () => {
	await copyAuthorsToMembers(db);
	await db.doc('members/jonny-dippery').update({ title: 'New title' });
	expect(await copyAuthorsToMembers(db)).toEqual({
		copied: [],
		skipped: ['jonny-dippery', 'no-status']
	});
	expect((await db.doc('members/jonny-dippery').get()).get('title')).toBe('New title');
});
