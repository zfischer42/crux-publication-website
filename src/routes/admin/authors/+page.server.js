import { redirect } from '@sveltejs/kit';

// The page moved to /admin/members; this keeps old bookmarks working.
export function load() {
	redirect(308, '/admin/members');
}
