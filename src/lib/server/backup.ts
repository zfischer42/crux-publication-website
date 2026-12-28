import { Timestamp } from 'firebase-admin/firestore';
import type { CollectionReference, Firestore } from 'firebase-admin/firestore';

/** Document path to its data, ready to be saved as JSON. */
export type Dump = Record<string, unknown>;

const TIMESTAMP = '__timestamp';

function encode(value: unknown, path: string): unknown {
	if (value instanceof Timestamp) return { [TIMESTAMP]: [value.seconds, value.nanoseconds] };
	if (Array.isArray(value)) return value.map((item) => encode(item, path));
	if (value !== null && typeof value === 'object') {
		if (Object.getPrototypeOf(value) !== Object.prototype) {
			throw new Error(`Can't back up a ${value.constructor.name} in ${path}`);
		}
		return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encode(v, path)]));
	}
	// JSON turns NaN and Infinity into null
	if (typeof value === 'number' && !Number.isFinite(value)) {
		throw new Error(`Can't back up the number ${value} in ${path}`);
	}
	return value;
}

function decode(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(decode);
	if (value !== null && typeof value === 'object') {
		if (TIMESTAMP in value) {
			const [seconds, nanoseconds] = value[TIMESTAMP] as [number, number];
			return new Timestamp(seconds, nanoseconds);
		}
		return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, decode(v)]));
	}
	return value;
}

/** Every document in the database, including subcollections. */
export async function dumpFirestore(db: Firestore): Promise<Dump> {
	const dump: Dump = {};

	async function visit(collection: CollectionReference) {
		// listDocuments also returns missing documents that still have subcollections
		const refs = await collection.listDocuments();
		if (refs.length === 0) return;
		for (const snapshot of await db.getAll(...refs)) {
			if (snapshot.exists) dump[snapshot.ref.path] = encode(snapshot.data(), snapshot.ref.path);
		}
		for (const ref of refs) {
			for (const child of await ref.listCollections()) await visit(child);
		}
	}

	for (const collection of await db.listCollections()) await visit(collection);
	return dump;
}

/** Write every document in the dump, replacing documents that have the same path. */
export async function restoreFirestore(db: Firestore, dump: Dump): Promise<void> {
	const writer = db.bulkWriter();
	const writes = Object.entries(dump).map(([path, data]) =>
		writer.set(db.doc(path), decode(data) as FirebaseFirestore.DocumentData)
	);
	await Promise.all([...writes, writer.close()]);
}
