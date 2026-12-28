import { browser } from '$app/environment';
import { initializeFirebase } from '$lib/services/firebase.client';
import type { LayoutLoad } from './$types';

export const load: LayoutLoad = async ({ url }) => {
	if (browser) {
		try {
			initializeFirebase();
		} catch (ex) {
			console.error(ex);
		}
	}

	return { url: url.pathname };
};
