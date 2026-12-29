// node scripts/link-account.mjs --list
// node scripts/link-account.mjs <member ID> <email> [--trust-existing]
// Links a login that already exists in Firebase to a member, or creates one.
// Anyone can register an email they don't own, so linking an existing login whose email was never
// verified needs --trust-existing.
import { AccountError, createMemberLogin } from '../src/lib/server/accounts.ts';
import { accessFor } from '../src/lib/services/access.ts';
import { auth, db } from './admin.mjs';

const MESSAGES = {
	'invalid-email': 'That is not a valid email.',
	'member-not-found': 'No member has that ID. IDs look like jonny-dippery.',
	'already-linked': 'That member already has a login.',
	'email-in-use': 'That email is already linked to another member.'
};

async function list() {
	const [accounts, members] = await Promise.all([
		db.collection('accounts').get(),
		db.collection('members').get()
	]);
	const memberIds = new Map(accounts.docs.map((doc) => [doc.id, doc.get('memberId')]));
	const userTypes = new Map(members.docs.map((doc) => [doc.id, doc.get('userType')]));

	const rows = [];
	let pageToken;
	do {
		const page = await auth.listUsers(1000, pageToken);
		for (const { uid, email, emailVerified, metadata } of page.users) {
			const member = memberIds.get(uid);
			rows.push({
				email,
				verified: emailVerified,
				created: metadata.creationTime,
				'last sign-in': metadata.lastSignInTime ?? 'never',
				member: member ?? '(not linked)',
				type: userTypes.get(member) ?? ''
			});
		}
		pageToken = page.pageToken;
	} while (pageToken);

	console.log('Logins:');
	console.table(rows);
	console.log('Members who can edit the whole site once linked:');
	for (const doc of members.docs) if (accessFor(doc.data()) === 'admin') console.log(`  ${doc.id}`);
}

/** Someone may have registered this email without owning it, so its login needs a closer look. */
async function needsTrust(email) {
	try {
		const user = await auth.getUserByEmail(email.trim());
		if (user.emailVerified) return false;
		console.error(`${user.email} already has a login, but the email was never verified.`);
		console.error(`It was created ${user.metadata.creationTime}.`);
		console.error('If you know it belongs to this person, run this again with --trust-existing.');
		return true;
	} catch (error) {
		if (['auth/user-not-found', 'auth/invalid-email'].includes(error.code)) return false;
		throw error;
	}
}

const trustExisting = process.argv.includes('--trust-existing');
const [memberId, email] = process.argv.slice(2).filter((arg) => arg !== '--trust-existing');
if (memberId === '--list') {
	await list();
} else if (memberId && email && !trustExisting && (await needsTrust(email))) {
	process.exitCode = 1;
} else if (memberId && email) {
	try {
		const login = await createMemberLogin(
			{ auth, db },
			{ memberId, email, createdBy: 'script', trustExisting }
		);
		console.log(`Linked ${login.email} to ${memberId}.`);
	} catch (error) {
		if (!(error instanceof AccountError)) throw error;
		console.error(MESSAGES[error.code]);
		process.exitCode = 1;
	}
} else {
	console.error('Use: --list, or <member ID> <email> [--trust-existing]');
	process.exitCode = 1;
}
