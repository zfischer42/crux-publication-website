<script lang="ts">
	import { goto } from '$app/navigation';
	import type { AuthorInfo } from '$lib/services/article.types';
	import OptimizedImage from './OptimizedImage.svelte';

	export let author: AuthorInfo;

	function handleAuthorClick(event: Event) {
		// Prevent the click from bubbling up to parent elements (like article links)
		event.stopPropagation();
		// Prevent the default behavior of the parent anchor tag
		event.preventDefault();

		// Navigate to home page with author search
		goto(`/?authorSearch=${encodeURIComponent(author.name)}`);
	}
</script>

<!-- font-sans so the tag looks the same everywhere, even inside serif article text -->
<button
	on:click={handleAuthorClick}
	class="flex items-center gap-2 bg-gray-100 rounded-full px-2 py-0.5 cursor-pointer hover:bg-gray-200 transition-colors font-sans not-italic"
>
	<span class="text-xs font-medium text-gray-700">{author.name}</span>
	{#if author.pfp}
		<OptimizedImage
			src={author.pfp}
			alt="{author.name} profile"
			class="w-5 h-5 rounded-full object-cover"
			width={32}
		/>
	{:else}
		<div class="w-5 h-5 rounded-full bg-gray-300 flex items-center justify-center">
			<span class="text-xs text-gray-600 font-bold">{author.name.charAt(0)}</span>
		</div>
	{/if}
</button>
