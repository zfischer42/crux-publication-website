<script lang="ts">
	import type { AuthorInfo } from '$lib/services/article.types';
	import AuthorTag from './AuthorTag.svelte';

	/** Authors to show; renders one tag each. */
	export let authors: AuthorInfo[] | undefined = [];
	/** Legacy author name string, shown when there are no authors above. */
	export let author = '';
	/** Classes for the plain-text legacy fallback. */
	export let fallbackClass = '';
	let className = '';
	export { className as class };
</script>

{#if authors && authors.length > 0}
	<div class="flex flex-wrap items-center gap-2 {className}">
		{#each authors as info, index (`${info.id}-${index}`)}
			<AuthorTag author={info} />
		{/each}
	</div>
{:else}
	<slot name="fallback">
		<p class={fallbackClass}>{author}</p>
	</slot>
{/if}
