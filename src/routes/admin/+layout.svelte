<script lang="ts">
	import { page } from '$app/stores';
	import { canOpen } from '$lib/services/access';
	import { auth } from '$lib/services/firebase.client';
	import { session } from '$lib/services/session';
	import { signOut } from 'firebase/auth';

	$: allowed = canOpen($page.url.pathname, $session.access);
</script>

<!-- This only decides what to show. The security rules and the server protect the data. -->
{#if !$session.loading && !$session.error && allowed}
	<slot />
{:else}
	<div class="min-h-screen bg-gray-100 flex items-center justify-center p-4">
		{#if $session.loading}
			<span class="loading loading-spinner loading-lg text-gray-500" aria-label="Loading"></span>
		{:else}
			<div class="max-w-md w-full bg-white rounded-lg shadow-md p-6 sm:p-8 text-center">
				{#if $session.error}
					<p class="text-gray-900 mb-4">Couldn't check your access. Reload to try again.</p>
					<button class="text-gray-700 underline" on:click={() => signOut(auth)}>Logout</button>
				{:else if !$session.loggedIn}
					<p class="text-gray-900 mb-4">Please log in to open this page.</p>
					<a class="text-gray-700 underline" href="/admin">Go to login</a>
				{:else}
					<p class="text-gray-900 mb-4">You don't have access to this page. Ask a board member for it.</p>
					<a class="text-gray-700 underline" href="/admin">Back to your account</a>
				{/if}
			</div>
		{/if}
	</div>
{/if}
