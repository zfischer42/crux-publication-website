<script lang="ts">
	import { addNewsletterSignup } from '$lib/services/firebase.services';

	const crux_logo = '/CruXLogo.png';

	function goToAdmin() {
		window.location.href = '/admin';
	}

	let email = '';
	let status: 'idle' | 'saving' | 'saved' | 'error' = 'idle';

	async function subscribe() {
		if (status === 'saving') return;
		status = 'saving';
		try {
			await addNewsletterSignup(email);
			email = '';
			status = 'saved';
		} catch (error) {
			console.error('Error saving newsletter signup:', error);
			status = 'error';
		}
	}
</script>

<footer class="footer bg-zinc-900 text-primary-content p-10 z-10">
	<aside>
		<img class="w-14" src={crux_logo} alt="CruX Logo" />

		<p>
			<b>CruX Publication</b> @ UCLA
			<br />
			Providing reliable tech insight since 2024
		</p>
	</aside>
	<!--<nav>
		<h6 class="footer-title">Services</h6>
		<a class="link link-hover" href="/about">Branding</a>
		<a class="link link-hover" href="/about">Design</a>
		<a class="link link-hover" href="/about">Marketing</a>
		<a class="link link-hover" href="/about">Advertisement</a>
	</nav>-->
	<nav>
		<h6 class="footer-title">Company</h6>
		<a class="link link-hover py-1" href="/about">About us</a>
		<a class="link link-hover py-1" href="/about">Contact</a>
	</nav>
	<nav>
		<h6 class="footer-title">Staff & Authors</h6>
		<a
			href="/admin"
			data-sveltekit-reload
			on:click|preventDefault={goToAdmin}
			class="btn btn-accent btn-sm whitespace-nowrap text-white font-medium"
		>
			Member Login →
		</a>
	</nav>
	<!--<nav>
		<h6 class="footer-title">Legal</h6>
		<a class="link link-hover" href="/about">Terms of use</a>
		<a class="link link-hover" href="/about">Privacy policy</a>
		<a class="link link-hover" href="/about">Cookie policy</a>
	</nav>-->
	<form class="w-full max-w-sm md:w-auto" on:submit|preventDefault={subscribe}>
		<h6 class="footer-title">Newsletter</h6>
		<fieldset class="form-control w-full md:w-64 lg:w-80">
			<label class="label" for="newsletter-email">
				<span class="label-text text-primary-content">Enter your email address</span>
			</label>
			<div class="join">
				<input
					id="newsletter-email"
					type="email"
					required
					autocomplete="email"
					bind:value={email}
					placeholder="username@site.com"
					class="input input-bordered join-item w-full min-w-0"
				/>
				<button class="btn btn-secondary join-item">Subscribe</button>
			</div>
			<p class="mt-2 min-h-5" role="status">
				{#if status === 'saving'}
					Signing you up...
				{:else if status === 'saved'}
					Thanks for signing up!
				{:else if status === 'error'}
					Something went wrong. Please try again.
				{/if}
			</p>
		</fieldset>
	</form>
</footer>
