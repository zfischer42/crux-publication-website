<script lang="ts">
	import { onMount } from 'svelte';
	import { optimizedSrc, optimizedSrcset } from '$lib/services/images';

	export let src: string | undefined;
	export let alt: string;
	/** Approximate rendered width in CSS pixels; used to pick the served size. */
	export let width: number;
	/** Rendered width as a CSS `sizes` value; lets phones and small cards fetch smaller files. */
	export let sizes: string | undefined = undefined;
	export let eager = false;
	let className = '';
	export { className as class };

	let img: HTMLImageElement;
	let mounted = false;
	let pending = false;

	// The server renders the image visible, so it can appear before the page's JavaScript has
	// loaded. Only images still on their way after that fade in.
	$: handleNewSrc(src);

	// A function, so that this runs when src changes and not when mounted does.
	function handleNewSrc(_src: string | undefined) {
		if (mounted) pending = true;
	}

	onMount(() => {
		mounted = true;
		pending = !img.complete;
	});
</script>

<!-- svelte-ignore a11y-click-events-have-key-events -->
<!-- svelte-ignore a11y-no-noninteractive-element-interactions -->
<img
	bind:this={img}
	src={optimizedSrc(src ?? '', width)}
	srcset={optimizedSrcset(src ?? '', width, !!sizes)}
	{sizes}
	{alt}
	loading={eager ? 'eager' : 'lazy'}
	fetchpriority={eager ? 'high' : 'auto'}
	decoding="async"
	class="transition-opacity duration-300 {pending ? 'opacity-0' : 'opacity-100'} {className}"
	on:load={() => (pending = false)}
	on:error={() => (pending = false)}
	on:click
/>
