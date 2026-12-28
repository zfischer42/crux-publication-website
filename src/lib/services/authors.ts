import { collection, getDocs } from 'firebase/firestore';
import { getDownloadURL, ref } from 'firebase/storage';
import { db, storage } from './firebase.client';
import type { AuthorInfo } from './article.types';

interface AuthorDirectory {
	profiles: Map<string, { name: string; pfpPath: string }>;
	/** Lowercase name to author ID */
	idsByName: Map<string, string>;
	/** Finished lookups, so an author shared by many articles is only resolved once. */
	info: Map<string, Promise<AuthorInfo>>;
}

// Servers keep this module alive between visits, so profile edits show up after at most this long.
const MAX_AGE_MS = 60_000;

let current: AuthorDirectory | null = null;
let loadedAt = 0;
let loading: Promise<AuthorDirectory> | null = null;

async function fetchDirectory(): Promise<AuthorDirectory> {
	const snapshot = await getDocs(collection(db, 'members'));
	const directory: AuthorDirectory = { profiles: new Map(), idsByName: new Map(), info: new Map() };
	for (const doc of snapshot.docs) {
		const { name, pfp } = doc.data();
		directory.profiles.set(doc.id, { name: name || doc.id, pfpPath: pfp || '' });
		if (name) directory.idsByName.set(name.trim().toLowerCase(), doc.id);
	}
	return directory;
}

/** Every author, read with one query that simultaneous callers share. */
function getDirectory(): Promise<AuthorDirectory> {
	if (current && Date.now() - loadedAt < MAX_AGE_MS) return Promise.resolve(current);

	loading ??= fetchDirectory()
		.then((directory) => {
			current = directory;
			loadedAt = Date.now();
			return directory;
		})
		.catch((error) => {
			if (!current) throw error;
			console.error('Error refreshing authors, using the previous list:', error);
			return current;
		})
		.finally(() => {
			loading = null;
		});
	return loading;
}

/** Start loading authors early, alongside other queries. Errors surface where authors are used. */
export function preloadAuthors(): void {
	getDirectory().catch(() => {});
}

export async function getAuthorIdByName(authorName: string): Promise<string | null> {
	const { idsByName } = await getDirectory();
	return idsByName.get(authorName.trim().toLowerCase()) ?? null;
}

async function fetchInfo(directory: AuthorDirectory, id: string): Promise<AuthorInfo> {
	const profile = directory.profiles.get(id);
	// Articles can list a plain name for someone without a profile
	if (!profile) return { id, name: id, pfp: '' };

	let pfp = '';
	if (profile.pfpPath) {
		try {
			pfp = await getDownloadURL(ref(storage, profile.pfpPath));
		} catch (error) {
			console.error('Error getting author image URL:', error);
		}
	}
	return { id, name: profile.name, pfp };
}

/** Names and headshots for author IDs. Empty on failure, so the legacy author name is shown. */
export async function getAuthorInfo(ids: string[]): Promise<AuthorInfo[]> {
	if (ids.length === 0) return [];
	try {
		const directory = await getDirectory();
		return await Promise.all(
			ids.map((id) => {
				let info = directory.info.get(id);
				if (!info) {
					info = fetchInfo(directory, id);
					directory.info.set(id, info);
				}
				return info;
			})
		);
	} catch (error) {
		console.error('Error loading authors:', error);
		return [];
	}
}
