<script lang="ts">
	import ImageCropperModal from '$lib/components/ImageCropperModal.svelte';
	import { changedFields } from '$lib/services/author-form';
	import { normalizeLinkedin } from '$lib/services/linkedin';
	import {
		loadProfile,
		updateOwnProfile,
		type Profile,
		type ProfileFields
	} from '$lib/services/profile';
	import { session } from '$lib/services/session';
	import { onDestroy, onMount } from 'svelte';

	const USER_TYPES: Record<string, string> = {
		board: 'Board',
		'general member': 'General Member',
		'past member': 'Past Member'
	};

	let profile: Profile | null = null;
	let loadFailed = false;
	let saved: ProfileFields = { name: '', title: '', linkedin: '' };

	let name = '';
	let title = '';
	let linkedin = '';
	let photo: File | undefined;
	let photoUrl = '';

	let saving = false;
	let message = '';
	let failed = false;

	let cropOpen = false;
	let cropSrc = '';
	let cropFileName = '';

	onMount(async () => {
		// The admin layout only shows this page to people with a linked member
		if (!$session.memberId) return;
		try {
			profile = await loadProfile($session.memberId);
			({ name, title, linkedin, photoUrl } = profile);
			saved = { name, title, linkedin };
		} catch (error) {
			console.error('Error loading profile:', error);
			loadFailed = true;
		}
	});

	function releasePreviews() {
		for (const url of [cropSrc, photoUrl]) if (url.startsWith('blob:')) URL.revokeObjectURL(url);
	}
	onDestroy(releasePreviews);

	function choosePhoto(event: Event & { currentTarget: HTMLInputElement }) {
		const file = event.currentTarget.files?.[0];
		event.currentTarget.value = '';
		if (!file) return;
		cropFileName = file.name;
		cropSrc = URL.createObjectURL(file);
		cropOpen = true;
	}

	function usePhoto(event: CustomEvent<{ file: File; url: string }>) {
		photo = event.detail.file;
		photoUrl = event.detail.url;
		cropOpen = false;
	}

	function show(text: string, isError = false) {
		message = text;
		failed = isError;
	}

	async function save() {
		const memberId = $session.memberId;
		if (saving || !memberId) return;
		if (!name.trim()) return show('Enter your name.', true);
		const link = normalizeLinkedin(linkedin);
		if (link === null) {
			return show('Enter a LinkedIn link, such as https://www.linkedin.com/in/yourname/', true);
		}

		saving = true;
		show('Saving...');
		try {
			const fields = { name: name.trim(), title: title.trim(), linkedin: link };
			// Send only what changed here, so an edit the board made meanwhile is kept
			await updateOwnProfile(memberId, changedFields(saved, fields), photo);
			saved = fields;
			linkedin = link;
			photo = undefined;
			show('Saved. The site updates within about a minute.');
		} catch (error) {
			console.error('Error saving profile:', error);
			show("Couldn't save your profile. Please try again.", true);
		} finally {
			saving = false;
		}
	}
</script>

<svelte:head><title>My Profile | CruX Publication</title></svelte:head>

<div class="min-h-screen bg-gray-100 p-4 sm:p-8">
	<div class="max-w-xl mx-auto">
		<div class="flex items-center justify-between mb-6">
			<h1 class="text-3xl font-bold text-gray-900">My Profile</h1>
			<a href="/admin" class="btn btn-sm btn-accent">← Back</a>
		</div>

		<div class="bg-white rounded-lg shadow-md p-6">
			{#if loadFailed}
				<p>Couldn't load your profile. Reload to try again.</p>
			{:else if !profile}
				<span class="loading loading-spinner text-gray-500" aria-label="Loading"></span>
			{:else}
				<form class="space-y-4" on:submit|preventDefault={save}>
					<div class="flex items-center gap-4">
						{#if photoUrl}
							<img
								src={photoUrl}
								alt="Your profile"
								class="w-24 h-24 rounded-full object-cover shrink-0"
							/>
						{:else}
							<div
								class="w-24 h-24 rounded-full bg-gray-300 flex items-center justify-center shrink-0"
								aria-hidden="true"
							>
								<span class="text-gray-600 font-bold text-2xl">{name.charAt(0)}</span>
							</div>
						{/if}
						<label class="form-control min-w-0 grow">
							<span class="mb-1">Profile photo</span>
							<input
								type="file"
								accept="image/*"
								class="file-input file-input-bordered file-input-accent w-full"
								on:change={choosePhoto}
							/>
						</label>
					</div>

					<label class="form-control">
						<span class="mb-1">Name</span>
						<input
							bind:value={name}
							required
							maxlength="100"
							autocomplete="name"
							class="input input-bordered w-full"
						/>
					</label>

					<label class="form-control">
						<span class="mb-1">Title</span>
						<input bind:value={title} maxlength="100" class="input input-bordered w-full" />
					</label>

					<label class="form-control">
						<span class="mb-1">LinkedIn</span>
						<input
							bind:value={linkedin}
							maxlength="190"
							inputmode="url"
							placeholder="https://www.linkedin.com/in/yourname/"
							class="input input-bordered w-full"
						/>
					</label>

					<p class="text-sm text-gray-600">
						{USER_TYPES[profile.userType] ?? 'General Member'} · {profile.articleCount}
						{profile.articleCount === 1 ? 'article' : 'articles'}. A board member can change these.
					</p>

					<button class="btn btn-primary w-full" disabled={saving}>Save</button>
					<p role="status" class="text-sm min-h-5 {failed ? 'text-red-700' : 'text-gray-700'}">
						{message}
					</p>
				</form>
			{/if}
		</div>
	</div>
</div>

<ImageCropperModal
	open={cropOpen}
	imageSrc={cropSrc}
	fileName={cropFileName}
	preset="author-pfp"
	on:confirm={usePhoto}
	on:cancel={() => (cropOpen = false)}
/>
