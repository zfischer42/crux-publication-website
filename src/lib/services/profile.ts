import { doc, getDoc, updateDoc } from 'firebase/firestore';
import type { DocumentData, UpdateData } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, storage } from './firebase.client';

export type ProfileFields = { name: string; title: string; linkedin: string };

export type Profile = ProfileFields & {
	userType: string;
	articleCount: number;
	photoUrl: string;
};

export async function loadProfile(memberId: string): Promise<Profile> {
	const member = (await getDoc(doc(db, 'members', memberId))).data();
	if (!member) throw new Error(`No member called ${memberId}`);

	let photoUrl = '';
	if (member.pfp) {
		try {
			photoUrl = await getDownloadURL(ref(storage, member.pfp));
		} catch (error) {
			console.error('Error loading profile photo:', error);
		}
	}
	return {
		name: member.name ?? '',
		title: member.title ?? '',
		linkedin: member.linkedin ?? '',
		userType: member.userType ?? 'general member',
		articleCount: member.articles?.length ?? 0,
		photoUrl
	};
}

/** Save the signed-in member's own profile. The security rules allow only these fields. */
export async function updateOwnProfile(
	memberId: string,
	{ name, title, linkedin }: ProfileFields,
	photo?: File
): Promise<void> {
	const changes: UpdateData<DocumentData> = { name, title, linkedin, updatedAt: new Date() };
	if (photo) {
		// A new name each time, so browsers don't keep showing the old photo
		const path = `pfps/${memberId}/${Date.now()}.jpg`;
		await uploadBytes(ref(storage, path), photo, { contentType: photo.type || 'image/jpeg' });
		changes.pfp = path;
	}
	await updateDoc(doc(db, 'members', memberId), changes);
}
