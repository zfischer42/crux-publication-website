import { GeoPoint, Timestamp } from 'firebase-admin/firestore';
import { beforeEach, expect, test } from 'vitest';
import { dumpFirestore, restoreFirestore } from '$lib/server/backup';
import { db, reset } from './admin';

beforeEach(reset);

test('a restored backup matches the original, timestamps included', async () => {
	const original = {
		name: 'Jonny Dippery',
		articles: ['a', 'b'],
		createdAt: new Timestamp(1755197262, 488000000),
		nested: [{ at: new Timestamp(1, 2000), none: null, count: 1.5 }]
	};
	await db.doc('authors/jonny-dippery').set(original);
	await db.doc('authors/jonny-dippery/notes/one').set({ text: 'nested' });

	const dump = JSON.parse(JSON.stringify(await dumpFirestore(db)));
	await db.recursiveDelete(db.collection('authors'));
	await restoreFirestore(db, dump);

	expect((await db.doc('authors/jonny-dippery').get()).data()).toEqual(original);
	expect((await db.doc('authors/jonny-dippery/notes/one').get()).data()).toEqual({
		text: 'nested'
	});
});

test('stops rather than writing a backup it cannot restore', async () => {
	await db.doc('places/one').set({ at: new GeoPoint(1, 2) });
	await expect(dumpFirestore(db)).rejects.toThrow('places/one');
});
