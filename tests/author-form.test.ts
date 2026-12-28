import { expect, test } from 'vitest';
import { authorIdFor, changedFields } from '$lib/services/author-form';

test('makes IDs the same way as existing ones', () => {
	expect(authorIdFor('Jonny Dippery')).toBe('jonny-dippery');
	expect(authorIdFor(' Sonia  Cheng-Caplan ')).toBe('sonia-cheng-caplan');
	expect(authorIdFor('李')).toBe('');
});

test('changedFields keeps only what was edited', () => {
	const original = { title: 'A', articles: ['x', 'y'], pfp: 'pfps/a.jpg' };
	expect(changedFields(original, { ...original, title: 'B' })).toEqual({ title: 'B' });
	expect(changedFields(original, { ...original, articles: ['x', 'y'] })).toEqual({});
	expect(changedFields(original, { ...original, articles: ['x'] })).toEqual({ articles: ['x'] });
	expect(changedFields({}, { title: 'A' })).toEqual({ title: 'A' });
});
