/**
 * Tidy a LinkedIn link typed by a member. Returns '' for a blank one and null if it isn't a link to
 * a LinkedIn page. Keep in sync with validProfile() in firestore.rules.
 */
export function normalizeLinkedin(input: string): string | null {
	const text = input.trim();
	if (!text) return '';
	try {
		const url = new URL(/^[a-z]+:/i.test(text) ? text : `https://${text}`);
		if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
		if (!/^([a-z]+\.)?linkedin\.com$/.test(url.host) || url.username || url.password) return null;
		if (url.pathname === '/') return null;
		url.protocol = 'https:';
		return url.href;
	} catch {
		return null;
	}
}
