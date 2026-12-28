import { expect, test, vi } from 'vitest';

vi.mock('$app/environment', () => ({ browser: false }));
vi.mock('$lib/services/authors', () => ({
	getAuthorIdByName: async () => null,
	getAuthorInfo: async () => [],
	preloadAuthors: () => {}
}));

import { authorNames, resolveAuthors } from '$lib/services/firebase.services';

test('uses only the IDs when an article has them', async () => {
	expect(await resolveAuthors(['jonny-dippery'], 'Jonny Dippery')).toEqual(['jonny-dippery']);
});

test('falls back to the names when it has none', async () => {
	expect(await resolveAuthors([], 'Ann Lee & Bo Li')).toEqual(['Ann Lee', 'Bo Li']);
	expect(await resolveAuthors([' '], 'Ann Lee')).toEqual(['Ann Lee']);
});

test('search and sorting use the current name, not the one saved with the article', () => {
	const authorInfo = [{ id: 'jonny-dippery', name: 'Jon Dippery', pfp: '' }];
	expect(authorNames({ author: 'Jonny Dippery', authorInfo })).toBe('Jon Dippery');
	expect(authorNames({ author: 'Ann Lee', authorInfo: [] })).toBe('Ann Lee');
});
