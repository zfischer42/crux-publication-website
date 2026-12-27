<script lang="ts">
	import type { ArticlePreview } from '$lib/services/article.types';
	import StoryCard from './StoryCard.svelte';

	/** Newest first. The grid shows up to six and closes up when there are fewer. */
	export let articles: ArticlePreview[] = [];

	$: lead = articles[0];
	$: side = articles.slice(1, 3);
	$: row = articles.slice(3, 6);
</script>

{#if lead}
	<section class="front bg-white md:bg-white/90 rounded-lg shadow" aria-label="Latest articles">
		<div class="stories">
			<div class="top" class:solo={side.length === 0}>
				<StoryCard preview={lead} variant="lead" />
				{#if side.length > 0}
					<div class="side" style="--columns: {side.length}">
						{#each side as preview, index (preview.slug)}
							<StoryCard {preview} variant={index === 0 ? 'standard' : 'brief'} />
						{/each}
					</div>
				{/if}
			</div>

			{#if row.length > 0}
				<div class="row" style="--columns: {row.length}">
					{#each row as preview (preview.slug)}
						<StoryCard {preview} variant="row" />
					{/each}
				</div>
			{/if}
		</div>
	</section>
{/if}

<style>
	/* Breakpoints follow the grid's own width, because the page column is only part of the window. */
	.front {
		container: front / inline-size;
	}

	.stories {
		--space: 1.25rem;
		--rule: 1px solid #d4d4d8;
		padding: var(--space);
	}

	.side,
	.row {
		position: relative;
		margin-top: var(--space);
		padding-top: var(--space);
		border-top: var(--rule);
	}

	.top,
	.side,
	.row {
		display: flex;
		flex-direction: column;
	}

	.side > :global(* + *),
	.row > :global(* + *) {
		margin-top: var(--space);
		padding-top: var(--space);
		border-top: var(--rule);
	}

	/* Tablet: lead on top, then two picture stories side by side. */
	@container front (min-width: 34rem) {
		.side {
			display: grid;
			grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
			column-gap: calc(var(--space) * 2);
		}

		.side > :global(* + *) {
			margin-top: 0;
			padding-top: 0;
			border-top: 0;
		}

		.side > :global(* + *)::before {
			content: '';
			position: absolute;
			inset: 0 auto 0 calc(var(--space) * -1);
			border-left: var(--rule);
		}
	}

	/* Desktop: lead beside a side column, with an even row underneath on the same three columns. */
	@container front (min-width: 47rem) {
		.stories {
			--space: 1.5rem;
		}

		.top:not(.solo) {
			display: grid;
			grid-template-columns: repeat(3, minmax(0, 1fr));
			column-gap: calc(var(--space) * 2);
		}

		.top:not(.solo) > :global(:first-child) {
			grid-column: span 2;
		}

		.side {
			display: flex;
			margin-top: 0;
			padding-top: 0;
			border-top: 0;
		}

		.side > :global(* + *) {
			margin-top: var(--space);
			padding-top: var(--space);
			border-top: var(--rule);
		}

		.side > :global(* + *)::before {
			display: none;
		}

		.row {
			display: grid;
			grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
			column-gap: calc(var(--space) * 2);
		}

		.row > :global(* + *) {
			margin-top: 0;
			padding-top: 0;
			border-top: 0;
		}

		.side::before,
		.row > :global(* + *)::before {
			content: '';
			position: absolute;
			inset: 0 auto 0 calc(var(--space) * -1);
			border-left: var(--rule);
		}
	}
</style>
