<script lang="ts">
	import AuthorTag from './AuthorTag.svelte';

	/** Author IDs; renders one tag each. */
	export let authors: string[] | undefined = [];
	/** Legacy author name string, shown when there are no author IDs. */
	export let author = '';
	/** Classes for the plain-text legacy fallback. */
	export let fallbackClass = '';
	let className = '';
	export { className as class };
</script>

{#if authors && authors.length > 0}
	<div class="flex flex-wrap items-center gap-2 {className}">
		{#each authors as authorId, index (`${authorId}-${index}`)}
			<AuthorTag {authorId} />
		{/each}
	</div>
{:else}
	<slot name="fallback">
		<p class={fallbackClass}>{author}</p>
	</slot>
{/if}
