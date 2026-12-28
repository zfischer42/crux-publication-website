import { expect, test } from 'vitest';
import { normalizeLinkedin } from '$lib/services/linkedin';

test.each([
	['', ''],
	['linkedin.com/in/jonny', 'https://linkedin.com/in/jonny'],
	[' https://www.linkedin.com/in/jonny/ ', 'https://www.linkedin.com/in/jonny/'],
	['http://www.linkedin.com/in/jonny', 'https://www.linkedin.com/in/jonny'],
	['HTTPS://WWW.LinkedIn.com/in/Jonny', 'https://www.linkedin.com/in/Jonny'],
	['https://uk.linkedin.com/in/jonny?utm=1', 'https://uk.linkedin.com/in/jonny?utm=1'],
	['https://example.com/linkedin.com/', null],
	['https://linkedin.com.example.com/in/jonny', null],
	['https://linkedin.com@example.com/', null],
	['https://linkedin.com', null],
	['jonny', null],
	['javascript:alert(1)', null]
])('normalizeLinkedin(%s)', (input, expected) => {
	const link = normalizeLinkedin(input);
	expect(link).toBe(expected);
	// Must match what firestore.rules accepts
	if (link) expect(link).toMatch(/^https:\/\/([a-z]+[.])?linkedin[.]com\/.*$/);
});
