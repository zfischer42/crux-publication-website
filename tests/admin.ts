import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
	throw new Error('Run these tests with npm test, which starts the Firebase emulators.');
}

const app = initializeApp({ projectId: 'demo-crux' });
export const db = getFirestore(app);
export const auth = getAuth(app);

/** Empty the emulated database and user list. */
export async function reset() {
	for (const collection of await db.listCollections()) await db.recursiveDelete(collection);
	const { users } = await auth.listUsers();
	if (users.length) await auth.deleteUsers(users.map((user) => user.uid));
}
