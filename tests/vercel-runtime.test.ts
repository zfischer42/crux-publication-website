import { execFileSync } from 'node:child_process';
import { expect, test } from 'vitest';

// Vercel can't require() ES modules, though Node 24 can, so a dependency that does it works
// everywhere except on the live site. The jose override in package.json is there for this.
test('firebase-admin loads without require() of ES modules', () => {
	const load = `
		require('firebase-admin/app');
		require('firebase-admin/auth');
		require('firebase-admin/firestore');
		console.log('loaded');
	`;
	const output = execFileSync(process.execPath, ['--no-experimental-require-module', '-e', load], {
		encoding: 'utf8'
	});
	expect(output.trim()).toBe('loaded');
});
