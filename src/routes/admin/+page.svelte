<script lang="ts">
	import { goto } from '$app/navigation';
	import { signInMessage } from '$lib/services/access';
	import { sendPasswordLink } from '$lib/services/auth';
	import { auth } from '$lib/services/firebase.client';
	import { session } from '$lib/services/session';
	import { signInWithEmailAndPassword, signOut } from 'firebase/auth';

	let email = '';
	let password = '';
	let busy = false;
	let message = '';
	let failed = false;

	const RESET_SENT =
		'If that email has an account, a link is on its way. It works for about an hour.';

	function show(text: string, isError = false) {
		message = text;
		failed = isError;
	}

	async function login() {
		if (busy) return;
		busy = true;
		show('');
		try {
			await signInWithEmailAndPassword(auth, email.trim(), password);
			password = '';
		} catch (error) {
			console.error('Login error:', error);
			show(signInMessage((error as { code?: string }).code ?? ''), true);
		} finally {
			busy = false;
		}
	}

	async function resetPassword() {
		if (busy) return;
		if (!email.trim()) {
			show('Enter your email first, then choose "Forgot password?" again.', true);
			return;
		}
		busy = true;
		show('');
		try {
			await sendPasswordLink(email);
			show(RESET_SENT);
		} catch (error) {
			const code = (error as { code?: string }).code;
			if (code === 'auth/user-not-found') {
				show(RESET_SENT); // Don't reveal who has an account
			} else if (code === 'auth/invalid-email') {
				show('That is not a valid email.', true);
			} else {
				console.error('Password reset error:', error);
				show("Couldn't send the link. Please try again in a few minutes.", true);
			}
		} finally {
			busy = false;
		}
	}

	async function logout() {
		try {
			await signOut(auth);
		} catch (error) {
			console.error('Logout error:', error);
		}
	}

	function goHome() {
		window.location.href = '/';
	}
</script>

<div class="min-h-screen bg-gray-100 flex items-center justify-center p-4">
	<div class="max-w-md w-full bg-white rounded-lg shadow-md p-6 sm:p-8">
		{#if !$session.loggedIn}
			<!-- Login Form -->
			<div class="text-center mb-8">
				<h1 class="text-3xl font-bold text-gray-900">Member Login</h1>
				<p class="text-gray-600 mt-2">Please log in to continue</p>
			</div>

			<form class="space-y-4" on:submit|preventDefault={login}>
				<!-- Email input -->
				<label class="input input-bordered flex items-center gap-2">
					<svg
						xmlns="http://www.w3.org/2000/svg"
						viewBox="0 0 16 16"
						fill="currentColor"
						class="h-4 w-4 opacity-70"
					>
						<path
							d="M8 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM12.735 14c.618 0 1.093-.561.872-1.139a6.002 6.002 0 0 0-11.215 0c-.22.578.254 1.139.872 1.139h9.47Z"
						/>
					</svg>
					<input
						bind:value={email}
						type="email"
						required
						autocomplete="username"
						class="grow min-w-0"
						placeholder="Email"
						aria-label="Email"
					/>
				</label>

				<!-- Password Input -->
				<label class="input input-bordered flex items-center gap-2">
					<svg
						xmlns="http://www.w3.org/2000/svg"
						viewBox="0 0 16 16"
						fill="currentColor"
						class="h-4 w-4 opacity-70"
					>
						<path
							fill-rule="evenodd"
							d="M14 6a4 4 0 0 1-4.899 3.899l-1.955 1.955a.5.5 0 0 1-.353.146H5v1.5a.5.5 0 0 1-.5.5h-2a.5.5 0 0 1-.5-.5v-2.293a.5.5 0 0 1 .146-.353l3.955-3.955A4 4 0 1 1 14 6Zm-4-2a.75.75 0 0 0 0 1.5.5.5 0 0 1 .5.5.75.75 0 0 0 1.5 0 2 2 0 0 0-2-2Z"
							clip-rule="evenodd"
						/>
					</svg>
					<input
						bind:value={password}
						type="password"
						required
						autocomplete="current-password"
						class="grow min-w-0"
						placeholder="Password"
						aria-label="Password"
					/>
				</label>

				<p
					role="status"
					class="text-sm {failed ? 'text-red-700' : 'text-gray-700'}"
					class:hidden={!message}
				>
					{message}
				</p>

				<button type="submit" disabled={busy} class="btn btn-primary w-full">Login</button>
				<button
					type="button"
					on:click={resetPassword}
					class="block mx-auto text-sm text-gray-700 underline"
				>
					Forgot password?
				</button>

				<div class="pt-4 border-t">
					<button type="button" on:click={goHome} class="btn btn-accent w-full">
						Go to Home Page
					</button>
				</div>
			</form>
		{:else}
			<!-- Navigation Menu -->
			<div class="text-center mb-8">
				<h1 class="text-3xl font-bold text-gray-900">
					{$session.access === 'admin' ? 'Admin Dashboard' : 'Your Account'}
				</h1>
				<p class="text-gray-600 mt-2">
					{#if $session.access === 'admin'}
						Welcome! Choose a section to manage
					{:else if $session.access === 'member'}
						You're signed in as {$session.user?.email}
					{:else}
						This login isn't linked to a member yet. Ask a board member to add you.
					{/if}
				</p>
			</div>

			<div class="space-y-4">
				{#if $session.access === 'admin'}
					<button
						on:click={() => goto('/admin/featured')}
						class="btn btn-primary w-full font-normal"
					>
						Featured Articles
					</button>

					<button
						on:click={() => goto('/admin/articles')}
						class="btn btn-primary w-full font-normal"
					>
						Article Editor
					</button>

					<button
						on:click={() => goto('/admin/members')}
						class="btn btn-primary w-full font-normal"
					>
						Member Management
					</button>
				{/if}

				{#if $session.memberId}
					<button
						on:click={() => goto('/admin/profile')}
						class="btn btn-primary w-full font-normal"
					>
						My Profile
					</button>
				{/if}

				<div class="pt-4 border-t">
					<button on:click={logout} class="btn btn-secondary w-full mb-2">
						<span class="text-gray-900 font-normal">Logout</span>
					</button>
					<button on:click={goHome} class="btn btn-accent w-full">Go to Home Page </button>
				</div>
			</div>
		{/if}
	</div>
</div>

<style>
	.btn {
		color: white;
	}
</style>
