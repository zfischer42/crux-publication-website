import type { Firestore } from 'firebase-admin/firestore';

/**
 * Copy every document in `authors` to `members` under the same ID, with `currentAuthor` renamed to
 * `userType`. Members that already exist are skipped, so it is safe to run more than once.
 */
export async function copyAuthorsToMembers(
	db: Firestore
): Promise<{ copied: string[]; skipped: string[] }> {
	const authors = await db.collection('authors').get();
	return db.runTransaction(async (transaction) => {
		const existing = new Set(
			(await transaction.get(db.collection('members'))).docs.map((member) => member.id)
		);
		const copied: string[] = [];
		const skipped: string[] = [];
		for (const author of authors.docs) {
			if (existing.has(author.id)) {
				skipped.push(author.id);
				continue;
			}
			const { currentAuthor, ...profile } = author.data();
			transaction.create(db.collection('members').doc(author.id), {
				...profile,
				userType: currentAuthor ?? 'general member'
			});
			copied.push(author.id);
		}
		return { copied, skipped };
	});
}
