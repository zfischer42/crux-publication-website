<script lang="ts">
	import type { ArticlePreview } from '$lib/services/article.types';
	const LoadingGif = '/Loading.gif';
	import { dummyArticle, dummyPreview } from '$lib/services/dummy';
	import { FormatDateTime } from '$lib/services/helpers';
	import AuthorTags from './AuthorTags.svelte';
	import OptimizedImage from './OptimizedImage.svelte';

	export let preview: ArticlePreview = dummyPreview;
</script>

<a href="/article/{preview.slug}">
	<div
		class="w-full h-full flex flex-col bg-white/80 rounded-lg shadow duration-200 ease-in hover:bg-zinc-200/90 hover:shadow-lg group"
	>
		<OptimizedImage
			class="flex-none object-cover w-full max-h-44 rounded-t-lg"
			src={preview.image?.src}
			alt={preview.description}
			width={640}
		/>

		<!-- Title -->
		<p
			class="flex-none text-lg md:text-xl xl:text-2xl font-bold text-zinc-700 px-4 py-2 group-hover:text-accent md:leading-7"
		>
			{preview.title}
		</p>

		<div class="grow"></div>

		<!-- Author/date -->
		<div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm px-4 pb-3 text-zinc-500">
			<AuthorTags authors={preview.authorInfo} author={preview.author}>
				<p slot="fallback" class="text-accent font-bold">{preview.categories[0]}</p>
			</AuthorTags>
			<p>{FormatDateTime(preview.date)}</p>
		</div>
	</div>
</a>
