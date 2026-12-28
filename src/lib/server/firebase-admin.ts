import { env } from '$env/dynamic/private';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import type { Deps } from './accounts';

function initialize() {
	if (env.FIRESTORE_EMULATOR_HOST && env.FIREBASE_AUTH_EMULATOR_HOST) {
		return initializeApp({ projectId: 'demo-crux' });
	}
	if (!env.FIREBASE_SERVICE_ACCOUNT) {
		throw new Error(
			'FIREBASE_SERVICE_ACCOUNT is not set. It holds the service account key as JSON.'
		);
	}
	return initializeApp({ credential: cert(JSON.parse(env.FIREBASE_SERVICE_ACCOUNT)) });
}

/** Firebase with full access to the project. Check who is asking before using it. */
export function adminDeps(): Deps {
	const app = getApps()[0] ?? initialize();
	return { auth: getAuth(app), db: getFirestore(app) };
}
