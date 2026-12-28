// Fills the local emulators for `npm run dev:local`: the newest backup if there is one, or else
// sample data, plus a login for each kind of user.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { restoreFirestore } from '../src/lib/server/backup.ts';
import { copyAuthorsToMembers } from '../src/lib/server/copy-members.ts';
import { auth, db, isLocal } from './admin.mjs';

if (!isLocal) throw new Error('This only runs against the local emulators.');

const backups = existsSync('backups')
	? readdirSync('backups').filter((file) => file.endsWith('.json'))
	: [];
const newest = backups.sort().at(-1);
if (newest) {
	const dump = JSON.parse(readFileSync(`backups/${newest}`, 'utf8'));
	// Real logins and signups aren't needed here
	const isPrivate = (path) => /^(accounts|newsletter-signups)\//.test(path);
	await restoreFirestore(
		db,
		Object.fromEntries(Object.entries(dump).filter(([path]) => !isPrivate(path)))
	);
	await copyAuthorsToMembers(db);
	console.log(`Loaded backups/${newest}.`);
}

const now = new Date();
const member = (name, userType, articles = []) => ({
	name,
	title: 'Sample',
	linkedin: '',
	pfp: '',
	articles,
	userType,
	createdAt: now,
	updatedAt: now
});
await db.doc('members/sample-board').set(member('Sample Board', 'board'));
await db.doc('members/sample-member').set(member('Sample Member', 'general member', ['sample']));

const preview = {
	slug: 'sample',
	title: 'A sample article',
	author: 'Sample Member',
	authors: ['sample-member'],
	date: now,
	categories: ['Science'],
	description: 'Only on your computer.',
	image: { type: 'image', fileName: '', credits: '' }
};
await db.doc('article-preview/sample').set(preview);
await db.doc('article-content/sample').set({
	preview,
	content: [{ type: 'paragraph', text: 'Sample text.' }]
});

for (const [name, memberId] of [
	['board', 'sample-board'],
	['member', 'sample-member'],
	['viewer', null]
]) {
	const email = `${name}@example.com`;
	const { uid } = await auth.createUser({ email, password: 'password', emailVerified: true });
	if (memberId) {
		await db.doc(`accounts/${uid}`).set({ memberId, email, createdBy: 'seed', createdAt: now });
	}
}
console.log('Log in as board@, member@ or viewer@example.com, with the password "password".');
