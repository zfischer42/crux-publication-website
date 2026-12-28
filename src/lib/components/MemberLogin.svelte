<script lang="ts">
	import { createEventDispatcher } from 'svelte';
	import { createLogin, removeLogin, type Login } from '$lib/services/accounts.client';
	import { sendPasswordLink } from '$lib/services/auth';
	import { session } from '$lib/services/session';

	export let memberId: string;
	export let name: string;
	export let login: Login | undefined;

	/** Sent after a login is created or removed. */
	const dispatch = createEventDispatcher<{ change: void }>();

	let email = '';
	let busy = false;
	let confirming = false;
	let message = '';
	let failed = false;

	const LINK_SENT = 'Password link sent. It works for about an hour.';

	// Start fresh when another member is selected
	$: reset(memberId);
	function reset(_: string) {
		email = '';
		confirming = false;
		message = '';
	}

	async function run(action: () => Promise<string>) {
		if (busy) return;
		busy = true;
		message = '';
		const startedFor = memberId;
		let result: string;
		let isError = false;
		try {
			result = await action();
		} catch (error) {
			console.error('Login error:', error);
			result = (error as Error).message;
			isError = true;
		}
		busy = false;
		if (memberId !== startedFor) return;
		message = result;
		failed = isError;
	}

	const create = () =>
		run(async () => {
			const created = await createLogin(memberId, email);
			dispatch('change');
			try {
				await sendPasswordLink(created.email);
			} catch (error) {
				console.error('Password link error:', error);
				throw new Error("Login created, but the email didn't send. Try Send password link.");
			}
			return LINK_SENT;
		});

	const resend = (to: string) =>
		run(async () => {
			try {
				await sendPasswordLink(to);
			} catch (error) {
				console.error('Password link error:', error);
				throw new Error("Couldn't send the link. Please try again in a few minutes.");
			}
			return LINK_SENT;
		});

	const remove = (uid: string) =>
		run(async () => {
			await removeLogin(uid);
			confirming = false;
			dispatch('change');
			return 'Login removed.';
		});
</script>

<section class="mt-6 border-t pt-4" aria-labelledby="member-login-heading">
	<h2 id="member-login-heading" class="text-lg font-semibold mb-2">Login</h2>

	{#if !login}
		<form class="flex flex-col sm:flex-row gap-2" on:submit|preventDefault={create}>
			<input
				bind:value={email}
				type="email"
				required
				autocomplete="off"
				aria-label="Email for {name}"
				placeholder="name@example.com"
				class="input input-bordered w-full"
			/>
			<button class="btn btn-primary" disabled={busy}>Create login</button>
		</form>
		<p class="text-sm text-gray-600 mt-2">We'll email them a link to choose their own password.</p>
	{:else if confirming}
		{@const { uid } = login}
		<p class="mb-2">
			Remove the login for {name}? They won't be able to sign in. Their profile and articles stay.
		</p>
		<div class="flex gap-2">
			<button
				type="button"
				class="btn btn-sm btn-error"
				disabled={busy}
				on:click={() => remove(uid)}
			>
				Remove login
			</button>
			<button
				type="button"
				class="btn btn-sm"
				disabled={busy}
				on:click={() => (confirming = false)}
			>
				Cancel
			</button>
		</div>
	{:else}
		{@const { uid, email: address } = login}
		<p class="mb-2 break-words">{address}</p>
		<div class="flex flex-wrap gap-2">
			<button
				type="button"
				class="btn btn-sm btn-primary"
				disabled={busy}
				on:click={() => resend(address)}
			>
				Send password link
			</button>
			{#if uid !== $session.user?.uid}
				<button
					type="button"
					class="btn btn-sm btn-outline"
					disabled={busy}
					on:click={() => (confirming = true)}
				>
					Remove login
				</button>
			{/if}
		</div>
	{/if}

	<p role="status" class="text-sm mt-2 min-h-5 {failed ? 'text-red-700' : 'text-gray-700'}">
		{message}
	</p>
</section>
