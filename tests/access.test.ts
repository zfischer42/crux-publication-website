import { expect, test } from 'vitest';
import { accessFor, canOpen, signInMessage } from '$lib/services/access';

test.each([
	[{ userType: 'board' }, 'admin'],
	[{ userType: 'general member' }, 'member'],
	[{ userType: 'past member' }, 'member'],
	[{ userType: 'general member', canEdit: true }, 'admin'],
	[{ userType: 'general member', canEdit: false }, 'member'],
	[{}, 'member'],
	[null, 'viewer']
] as const)('accessFor(%j) is %s', (member, access) => expect(accessFor(member)).toBe(access));

test.each([
	['/admin/articles', 'admin', true],
	['/admin/articles', 'member', false],
	['/admin/members', 'member', false],
	['/admin/featured', 'member', false],
	['/admin/something-new', 'member', false],
	['/admin/profile', 'admin', true],
	['/admin/profile', 'member', true],
	['/admin/profile', 'viewer', false],
	['/admin/profile/', 'member', true],
	['/admin', null, true],
	['/admin/', 'viewer', true],
	['/admin/profile', null, false]
] as const)('canOpen(%s, %s) is %s', (path, access, allowed) =>
	expect(canOpen(path, access)).toBe(allowed)
);

test('explains failed sign-ins', () => {
	expect(signInMessage('auth/invalid-credential')).toBe("That email and password don't match.");
	expect(signInMessage('auth/too-many-requests')).toBe(
		'Too many tries. Wait a few minutes, or reset your password.'
	);
	expect(signInMessage('auth/internal-error')).toBe("Couldn't sign in. Please try again.");
});
