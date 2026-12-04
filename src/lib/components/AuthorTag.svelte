<script lang="ts" context="module">
	import { db, storage } from '$lib/services/firebase.client';
	import { doc, getDoc } from 'firebase/firestore';
	import { ref, getDownloadURL } from 'firebase/storage';

	type AuthorInfo = { name: string; pfp: string };

	// Shared across every tag on the page so each author is only fetched once
	const authorCache = new Map<string, Promise<AuthorInfo>>();

	async function fetchAuthor(authorId: string): Promise<AuthorInfo> {
		try {
			const authorSnap = await getDoc(doc(db, 'authors', authorId));
			if (!authorSnap.exists()) {
				// Fallback to the parsed author name if no profile doc exists in 'authors' yet
				return { name: authorId, pfp: '' };
			}

			const authorData = authorSnap.data();
			let pfp = '';
			// Convert Firebase Storage path to download URL
			if (authorData.pfp) {
				try {
					pfp = await getDownloadURL(ref(storage, authorData.pfp));
				} catch (error) {
					console.error('Error getting author image URL:', error);
				}
			}
			return { name: authorData.name || authorId, pfp };
		} catch (error) {
			console.error('Error loading author:', error);
			authorCache.delete(authorId); // Let a later tag retry
			return { name: authorId, pfp: '' };
		}
	}

	function getAuthor(authorId: string): Promise<AuthorInfo> {
		if (!authorCache.has(authorId)) authorCache.set(authorId, fetchAuthor(authorId));
		return authorCache.get(authorId)!;
	}
</script>

<script lang="ts">
	import { browser } from '$app/environment';
	import { goto } from '$app/navigation';
	import OptimizedImage from './OptimizedImage.svelte';

	export let authorId: string;

	let authorName = '';
	let authorPfp = '';

	// Reload whenever the ID changes (e.g. this tag is reused for a different article)
	$: if (browser) loadAuthor(authorId);

	async function loadAuthor(id: string) {
		const info = await getAuthor(id);
		if (id !== authorId) return; // A newer ID arrived while this one was loading
		authorName = info.name;
		authorPfp = info.pfp;
	}

	function handleAuthorClick(event: Event) {
		// Prevent the click from bubbling up to parent elements (like article links)
		event.stopPropagation();
		// Prevent the default behavior of the parent anchor tag
		event.preventDefault();

		// Navigate to home page with author search
		goto(`/?authorSearch=${encodeURIComponent(authorName)}`);
	}
</script>

<!-- font-sans so the tag looks the same everywhere, even inside serif article text -->
<button
	on:click={handleAuthorClick}
	class="flex items-center gap-2 bg-gray-100 rounded-full px-2 py-0.5 cursor-pointer hover:bg-gray-200 transition-colors font-sans not-italic"
>
	<span class="text-xs font-medium text-gray-700">{authorName}</span>
	{#if authorPfp}
		<OptimizedImage
			src={authorPfp}
			alt="{authorName} profile"
			class="w-5 h-5 rounded-full object-cover"
			width={32}
		/>
	{:else}
		<div class="w-5 h-5 rounded-full bg-gray-300 flex items-center justify-center">
			<span class="text-xs text-gray-600 font-bold">{authorName.charAt(0)}</span>
		</div>
	{/if}
</button>
