import { redirect } from '@sveltejs/kit';

// The admin area moved from /backdoor to /admin; keep old links and bookmarks working.
export function load({ params, url }) {
    const rest = params.rest ? `/${params.rest}` : '';
    redirect(301, `/admin${rest}${url.search}`);
}
