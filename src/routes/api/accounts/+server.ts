import { error, json } from '@sveltejs/kit';
import {
	AccountError,
	createMemberLogin,
	removeMemberLogin,
	type AccountErrorCode
} from '$lib/server/accounts';
import { adminDeps } from '$lib/server/firebase-admin';
import { requireAdmin } from '$lib/server/require-admin';
import type { RequestHandler } from './$types';

const STATUS: Record<AccountErrorCode, number> = {
	'invalid-email': 400,
	'member-not-found': 404,
	'account-not-found': 404,
	'already-linked': 409,
	'email-in-use': 409,
	'own-login': 409
};

/** Read the named fields from a JSON body, all of which must be text. */
async function readFields<K extends string>(request: Request, ...names: K[]) {
	const body = await request.json().catch(() => null);
	if (!names.every((name) => typeof body?.[name] === 'string')) error(400, 'Missing details.');
	return body as Record<K, string>;
}

function failure(cause: unknown): Response {
	if (cause instanceof AccountError) {
		return json({ code: cause.code }, { status: STATUS[cause.code] });
	}
	throw cause;
}

/** Create a login for a member. */
export const POST: RequestHandler = async ({ request }) => {
	const deps = adminDeps();
	const { uid: createdBy } = await requireAdmin(deps, request);
	const { memberId, email } = await readFields(request, 'memberId', 'email');
	try {
		return json(await createMemberLogin(deps, { memberId, email, createdBy }), { status: 201 });
	} catch (cause) {
		return failure(cause);
	}
};

/** Remove a member's login. Their profile stays. */
export const DELETE: RequestHandler = async ({ request }) => {
	const deps = adminDeps();
	const { uid: requestedBy } = await requireAdmin(deps, request);
	const { uid } = await readFields(request, 'uid');
	try {
		await removeMemberLogin(deps, { uid, requestedBy });
		return new Response(null, { status: 204 });
	} catch (cause) {
		return failure(cause);
	}
};
