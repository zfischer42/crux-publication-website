<script lang="ts">
	import type { ArticlePreview } from '$lib/services/article.types';
	import { FormatDateTime } from '$lib/services/helpers';
	import AuthorTags from './AuthorTags.svelte';
	import OptimizedImage from './OptimizedImage.svelte';

	export let preview: ArticlePreview;
	/**
	 * lead: the top story.
	 * brief: loses its picture when the grid is wide.
	 * row: keeps a thumbnail beside the text until the grid is wide.
	 */
	export let variant: 'lead' | 'standard' | 'brief' | 'row' = 'standard';

	// Follows the grid's layouts. Pictures in the narrow cards are a little wider than the card,
	// because they are cropped to fill its height.
	const imageSizes = {
		lead: '(min-width: 1293px) 36vw, (min-width: 1024px) 57vw, (min-width: 768px) 70vw, 92vw',
		standard: '(min-width: 1293px) 22vw, (min-width: 568px) 40vw, 92vw',
		brief: '(min-width: 568px) 40vw, 32vw',
		row: '(min-width: 1293px) 22vw, 32vw'
	};

	// Short headlines are set larger and long ones smaller, so none has to be cut off.
	$: length = preview.title.length <= 30 ? 'short' : preview.title.length <= 60 ? 'medium' : 'long';
	$: showImage = !!preview.image?.src;
	// A short headline leaves room for the description, unless that is long enough to outgrow the
	// neighboring stories.
	$: showDescription =
		variant === 'lead' || (length === 'short' && preview.description.length <= 160);
</script>

<article class="story {variant} {length} group">
	{#if showImage}
		<div class="picture">
			<OptimizedImage
				class="absolute inset-0 w-full h-full object-cover object-[50%_25%] rounded"
				src={preview.image.src}
				alt=""
				width={variant === 'lead' ? 828 : 640}
				sizes={imageSizes[variant]}
				eager={variant === 'lead'}
			/>
		</div>
	{/if}

	<div class="text">
		{#if preview.categories[0]}
			<p class="text-sm font-bold text-accent">{preview.categories[0]}</p>
		{/if}
		<h2 class="font-bold text-zinc-800 group-hover:text-accent duration-200 ease-in">
			<a href="/article/{preview.slug}">{preview.title}</a>
		</h2>
		{#if showDescription && preview.description}
			<p class="description text-zinc-600">{preview.description}</p>
		{/if}
		<div class="meta text-sm text-zinc-500">
			<AuthorTags authors={preview.authorInfo} author={preview.author} fallbackClass="font-semibold" />
			<p>{FormatDateTime(preview.date)}</p>
		</div>
	</div>
</article>

<style>
	.story {
		position: relative;
		display: flex;
		flex-direction: column;
		flex: 1 1 auto;
		min-width: 0;
	}

	/* The picture takes up whatever height the text leaves, so neighbors with
	   different headline lengths still end on the same line. */
	.picture {
		position: relative;
		flex: 1 0 auto;
		margin-bottom: 0.75rem;
	}

	.picture::before {
		content: '';
		display: block;
		padding-top: 60%;
	}

	.text {
		flex: none;
		min-width: 0;
	}

	h2 {
		margin-top: 0.125rem;
		font-size: 1.25rem;
		line-height: 1.2;
		overflow-wrap: break-word;
		text-wrap: pretty;
	}

	.short h2 {
		font-size: 1.5rem;
	}

	.long h2 {
		font-size: 1.125rem;
	}

	/* The whole card opens the article; author tags sit above this and keep their own click. */
	h2 a::after {
		content: '';
		position: absolute;
		inset: 0;
	}

	h2 a:focus-visible {
		outline: none;
	}

	h2 a:focus-visible::after {
		outline: 2px solid currentColor;
		outline-offset: 4px;
	}

	.description {
		margin-top: 0.375rem;
		line-height: 1.45;
	}

	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.375rem 0.75rem;
		margin-top: 0.625rem;
	}

	.meta :global(button) {
		position: relative;
		z-index: 1;
		white-space: nowrap;
	}

	.lead h2 {
		font-size: 1.625rem;
		line-height: 1.12;
	}

	.lead.short h2 {
		font-size: 2.125rem;
	}

	.lead.long h2 {
		font-size: 1.5rem;
	}

	@container front (max-width: 33.99rem) {
		.brief {
			flex-direction: row-reverse;
			align-items: flex-start;
			gap: 1rem;
		}

		.brief .picture {
			flex: none;
			width: 32%;
			margin: 0.25rem 0 0;
		}

		.brief .picture::before {
			padding-top: 75%;
		}

		.brief .text {
			flex: 1;
		}
	}

	@container front (max-width: 46.99rem) {
		.row {
			flex-direction: row-reverse;
			align-items: flex-start;
			gap: 1rem;
		}

		.row .picture {
			flex: none;
			width: 32%;
			margin: 0.25rem 0 0;
		}

		.row .picture::before {
			padding-top: 75%;
		}

		.row .text {
			flex: 1;
		}
	}

	/* Smallest phones: leave room for long words such as "Neurotechnology's". */
	@container front (max-width: 20rem) {
		.brief .picture,
		.row .picture {
			width: 26%;
		}
	}

	@container front (min-width: 34rem) {
		.lead h2 {
			font-size: 2.125rem;
		}

		.lead.short h2 {
			font-size: 2.75rem;
		}

		.lead.long h2 {
			font-size: 1.875rem;
		}

		.lead .description {
			font-size: 1.125rem;
		}
	}

	@container front (min-width: 47rem) {
		.brief {
			flex: none;
		}

		.brief .picture {
			display: none;
		}
	}
</style>
