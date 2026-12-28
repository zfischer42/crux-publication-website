// Connects the scripts in this folder to Firebase.
// Live: set GOOGLE_APPLICATION_CREDENTIALS to the path of a service account key.
// Local: the Firebase emulators set FIRESTORE_EMULATOR_HOST.
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

export const isLocal = Boolean(process.env.FIRESTORE_EMULATOR_HOST);

if (isLocal !== Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST)) {
	throw new Error('Start both the Firestore and Auth emulators, or neither.');
}
if (!isLocal && !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
	console.error('Set GOOGLE_APPLICATION_CREDENTIALS to the path of your service account key.');
	process.exit(1);
}

const app = initializeApp(
	isLocal
		? { projectId: 'demo-crux' }
		: { projectId: 'crux-publication', credential: applicationDefault() }
);
export const db = getFirestore(app);
export const auth = getAuth(app);
