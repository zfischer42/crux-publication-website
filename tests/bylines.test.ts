import { expect, test, vi } from 'vitest';

vi.mock('$app/environment', () => ({ browser: false }));
vi.mock('$lib/services/authors', () => ({
	getAuthorIdByName: async () => null,
	getAuthorInfo: async () => [],
	preloadAuthors: () => {}
}));

import { resolveAuthors } from '$lib/services/firebase.services';

test('uses only the IDs when an article has them', async () => {
	expect(await resolveAuthors(['jonny-dippery'], 'Jonny Dippery')).toEqual(['jonny-dippery']);
});

test('falls back to the names when it has none', async () => {
	expect(await resolveAuthors([], 'Ann Lee & Bo Li')).toEqual(['Ann Lee', 'Bo Li']);
	expect(await resolveAuthors([' '], 'Ann Lee')).toEqual(['Ann Lee']);
});
