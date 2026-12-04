<script lang="ts">
	import { createEventDispatcher } from 'svelte';

	export let open = false;
	export let imageSrc = '';
	export let fileName = 'image.jpg';
	export let preset: 'article-cover' | 'article-content' | 'author-pfp' = 'article-cover';

	const dispatch = createEventDispatcher<{
		confirm: { file: File; url: string; fileName: string; width: number; height: number };
		cancel: void;
	}>();

	let activeTab: 'crop' | 'preview' = 'crop';

	let loadedImage: HTMLImageElement | null = null;
	let naturalWidth = 0;
	let naturalHeight = 0;
	let imageLoaded = false;
	let loadError = false;
	let exporting = false;

	// Transform state (in target canvas pixel coordinates)
	let zoom = 1;
	let panX = 0;
	let panY = 0;

	// Pointer dragging state
	let isDragging = false;
	let dragStartX = 0;
	let dragStartY = 0;
	let dragOriginPanX = 0;
	let dragOriginPanY = 0;

	let canvasEl: HTMLCanvasElement;
	let previewDataUrl = '';

	$: targetWidth = preset === 'author-pfp' ? 512 : 1600;
	$: targetHeight = preset === 'author-pfp' ? 512 : 1200;

	// ---- Free-form crop (article content images) ----
	// Cover photos and headshots use the fixed pan/zoom grid above because cards expect
	// those shapes. Images inside an article can be any shape, so they get a crop box
	// over the full image instead.
	$: freeCrop = preset === 'article-content';

	const MAX_OUTPUT_WIDTH = 1600;
	const MAX_OUTPUT_HEIGHT = 2400;
	const MIN_CROP = 0.05; // Smallest crop box, as a fraction of the image

	type CropRect = { x: number; y: number; w: number; h: number }; // Fractions of the image (0-1)
	type CropMode = 'move' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

	const CROP_HANDLES: { mode: CropMode; style: string; cursor: string }[] = [
		{ mode: 'nw', style: 'left: 0; top: 0;', cursor: 'nwse-resize' },
		{ mode: 'n', style: 'left: 50%; top: 0;', cursor: 'ns-resize' },
		{ mode: 'ne', style: 'left: 100%; top: 0;', cursor: 'nesw-resize' },
		{ mode: 'e', style: 'left: 100%; top: 50%;', cursor: 'ew-resize' },
		{ mode: 'se', style: 'left: 100%; top: 100%;', cursor: 'nwse-resize' },
		{ mode: 's', style: 'left: 50%; top: 100%;', cursor: 'ns-resize' },
		{ mode: 'sw', style: 'left: 0; top: 100%;', cursor: 'nesw-resize' },
		{ mode: 'w', style: 'left: 0; top: 50%;', cursor: 'ew-resize' }
	];

	let crop: CropRect = { x: 0, y: 0, w: 1, h: 1 };
	let cropStageEl: HTMLDivElement;
	let cropMode: CropMode | null = null;
	let cropStart: CropRect = crop;
	let cropPointerStartX = 0;
	let cropPointerStartY = 0;

	$: cropOutput = getCropOutputSize(crop, naturalWidth, naturalHeight);

	function getCropOutputSize(rect: CropRect, natW: number, natH: number) {
		const srcW = rect.w * natW;
		const srcH = rect.h * natH;
		if (!srcW || !srcH) return { width: 0, height: 0 };
		// Only ever scale down, never up
		const scale = Math.min(1, MAX_OUTPUT_WIDTH / srcW, MAX_OUTPUT_HEIGHT / srcH);
		return { width: Math.round(srcW * scale), height: Math.round(srcH * scale) };
	}

	function resetCrop() {
		crop = { x: 0, y: 0, w: 1, h: 1 };
	}

	function startCropDrag(event: PointerEvent, mode: CropMode) {
		event.preventDefault();
		event.stopPropagation();
		cropMode = mode;
		cropStart = { ...crop };
		cropPointerStartX = event.clientX;
		cropPointerStartY = event.clientY;
		cropStageEl?.setPointerCapture(event.pointerId);
	}

	function handleCropPointerMove(event: PointerEvent) {
		if (!cropMode || !cropStageEl) return;
		const rect = cropStageEl.getBoundingClientRect();
		if (!rect.width || !rect.height) return;

		const dx = (event.clientX - cropPointerStartX) / rect.width;
		const dy = (event.clientY - cropPointerStartY) / rect.height;
		const { x, y, w, h } = cropStart;
		const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
		const next = { ...cropStart };

		if (cropMode === 'move') {
			next.x = clamp(x + dx, 0, 1 - w);
			next.y = clamp(y + dy, 0, 1 - h);
		} else {
			if (cropMode.includes('w')) {
				next.x = clamp(x + dx, 0, x + w - MIN_CROP);
				next.w = x + w - next.x;
			}
			if (cropMode.includes('e')) {
				next.w = clamp(w + dx, MIN_CROP, 1 - x);
			}
			if (cropMode.includes('n')) {
				next.y = clamp(y + dy, 0, y + h - MIN_CROP);
				next.h = y + h - next.y;
			}
			if (cropMode.includes('s')) {
				next.h = clamp(h + dy, MIN_CROP, 1 - y);
			}
		}
		crop = next;
	}

	function handleCropPointerUp(event: PointerEvent) {
		if (!cropMode) return;
		cropMode = null;
		try {
			cropStageEl?.releasePointerCapture(event.pointerId);
		} catch {
			// Ignore if not captured
		}
	}

	/** Draw the cropped region of the original image at full resolution (capped). */
	function renderFreeCrop(): HTMLCanvasElement | null {
		if (!loadedImage || !imageLoaded) return null;
		const { width, height } = cropOutput;
		const canvas = document.createElement('canvas');
		canvas.width = width;
		canvas.height = height;
		const ctx = canvas.getContext('2d');
		if (!ctx) return null;
		ctx.fillStyle = '#ffffff'; // JPEG has no transparency
		ctx.fillRect(0, 0, width, height);
		ctx.imageSmoothingEnabled = true;
		ctx.imageSmoothingQuality = 'high';
		ctx.drawImage(
			loadedImage,
			crop.x * naturalWidth,
			crop.y * naturalHeight,
			crop.w * naturalWidth,
			crop.h * naturalHeight,
			0,
			0,
			width,
			height
		);
		return canvas;
	}

	/** The canvas holding the final image for whichever mode is active. */
	function getOutputCanvas(): HTMLCanvasElement | null {
		if (freeCrop) return renderFreeCrop();
		drawCanvas();
		return canvasEl ?? null;
	}

	// Reload image whenever modal opens with a source
	$: if (open && imageSrc) {
		loadSourceImage(imageSrc);
	}

	function loadSourceImage(src: string) {
		imageLoaded = false;
		loadError = false;
		activeTab = 'crop';
		resetCrop();
		zoom = 1;
		panX = 0;
		panY = 0;

		const img = new Image();
		img.crossOrigin = 'anonymous';
		img.onload = () => {
			loadedImage = img;
			naturalWidth = img.naturalWidth || img.width;
			naturalHeight = img.naturalHeight || img.height;
			imageLoaded = true;
			resetTransform();
		};
		img.onerror = () => {
			loadError = true;
		};
		img.src = src;
	}

	function getBaseScale(natW: number, natH: number, targW: number, targH: number): number {
		if (!natW || !natH) return 1;
		return Math.max(targW / natW, targH / natH);
	}

	function clampPan(nextPanX: number, nextPanY: number, currentZoom: number) {
		if (!naturalWidth || !naturalHeight) return { x: 0, y: 0 };
		const baseScale = getBaseScale(naturalWidth, naturalHeight, targetWidth, targetHeight);
		const totalScale = baseScale * currentZoom;
		const drawnW = naturalWidth * totalScale;
		const drawnH = naturalHeight * totalScale;

		const maxPanX = Math.max(0, (drawnW - targetWidth) / 2);
		const maxPanY = Math.max(0, (drawnH - targetHeight) / 2);

		return {
			x: Math.max(-maxPanX, Math.min(maxPanX, nextPanX)),
			y: Math.max(-maxPanY, Math.min(maxPanY, nextPanY))
		};
	}

	function resetTransform() {
		zoom = 1;
		panX = 0;
		panY = 0;
		drawCanvas();
	}

	$: if (imageLoaded && canvasEl) {
		const clamped = clampPan(panX, panY, zoom);
		if (clamped.x !== panX || clamped.y !== panY) {
			panX = clamped.x;
			panY = clamped.y;
		}
		drawCanvas();
	}

	function drawCanvas() {
		if (!canvasEl || !loadedImage || !imageLoaded) return;
		const ctx = canvasEl.getContext('2d');
		if (!ctx) return;

		canvasEl.width = targetWidth;
		canvasEl.height = targetHeight;

		ctx.clearRect(0, 0, targetWidth, targetHeight);

		ctx.fillStyle = '#ffffff';
		ctx.fillRect(0, 0, targetWidth, targetHeight);

		ctx.imageSmoothingEnabled = true;
		ctx.imageSmoothingQuality = 'high';

		const scale = getBaseScale(naturalWidth, naturalHeight, targetWidth, targetHeight) * zoom;
		const drawnW = naturalWidth * scale;
		const drawnH = naturalHeight * scale;

		const drawX = (targetWidth - drawnW) / 2 + panX;
		const drawY = (targetHeight - drawnH) / 2 + panY;

		ctx.drawImage(loadedImage, drawX, drawY, drawnW, drawnH);
	}

	function switchToPreviewTab() {
		const output = getOutputCanvas();
		if (output) {
			previewDataUrl = output.toDataURL('image/jpeg', 0.92);
		}
		activeTab = 'preview';
	}

	function handlePointerDown(event: PointerEvent) {
		if (!imageLoaded || !canvasEl) return;
		isDragging = true;
		dragStartX = event.clientX;
		dragStartY = event.clientY;
		dragOriginPanX = panX;
		dragOriginPanY = panY;
		(event.currentTarget as HTMLElement)?.setPointerCapture(event.pointerId);
	}

	function handlePointerMove(event: PointerEvent) {
		if (!isDragging || !canvasEl) return;
		const rect = canvasEl.getBoundingClientRect();
		if (!rect.width || !rect.height) return;

		const scaleX = targetWidth / rect.width;
		const scaleY = targetHeight / rect.height;

		const deltaX = (event.clientX - dragStartX) * scaleX;
		const deltaY = (event.clientY - dragStartY) * scaleY;

		const clamped = clampPan(dragOriginPanX + deltaX, dragOriginPanY + deltaY, zoom);
		panX = clamped.x;
		panY = clamped.y;
		drawCanvas();
	}

	function handlePointerUp(event: PointerEvent) {
		if (!isDragging) return;
		isDragging = false;
		try {
			(event.currentTarget as HTMLElement)?.releasePointerCapture(event.pointerId);
		} catch {
			// Ignore if not captured
		}
	}

	function handleWheel(event: WheelEvent) {
		if (!imageLoaded) return;
		event.preventDefault();
		const step = event.deltaY < 0 ? 0.08 : -0.08;
		const nextZoom = Math.max(1, Math.min(3, Number((zoom + step).toFixed(2))));
		zoom = nextZoom;
		const clamped = clampPan(panX, panY, zoom);
		panX = clamped.x;
		panY = clamped.y;
		drawCanvas();
	}

	async function handleConfirm() {
		const output = getOutputCanvas();
		if (!output) return;
		exporting = true;

		const baseName = fileName.replace(/\.[^/.]+$/, '') || 'image';
		const finalFileName = `${baseName}.jpg`;

		output.toBlob(
			(blob) => {
				exporting = false;
				if (!blob) return;
				const croppedFile = new File([blob], finalFileName, {
					type: 'image/jpeg',
					lastModified: Date.now()
				});
				const url = URL.createObjectURL(croppedFile);
				dispatch('confirm', {
					file: croppedFile,
					url,
					fileName: finalFileName,
					width: output.width,
					height: output.height
				});
			},
			'image/jpeg',
			0.92
		);
	}

	function handleCancel() {
		dispatch('cancel');
	}
</script>

{#if open}
	<div
		class="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4"
		role="dialog"
		aria-modal="true"
		aria-labelledby="cropper-modal-title"
	>
		<div
			class="bg-white rounded-xl shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden"
		>
			<!-- Modal Header -->
			<div class="flex items-center justify-between px-6 py-4 border-b bg-gray-50">
				<div>
					<h2 id="cropper-modal-title" class="text-xl font-bold text-gray-900">
						{#if preset === 'author-pfp'}
							Fit Author Headshot to Grid
						{:else if preset === 'article-cover'}
							Fit Article Cover Photo to Grid
						{:else}
							Crop Article Image
						{/if}
					</h2>
					<p class="text-xs text-gray-600 mt-0.5">
						{#if freeCrop}
							Drag the corners or edges to crop, drag inside the box to move it, then check the
							preview on site.
						{:else}
							Drag and zoom to position the image inside the grid, then check the preview on site.
						{/if}
					</p>
				</div>

				<!-- Mode Tabs -->
				<div class="flex items-center gap-2">
					<div class="join border rounded-lg bg-white p-0.5">
						<button
							type="button"
							class="join-item btn btn-xs {activeTab === 'crop'
								? 'btn-primary text-white'
								: 'btn-ghost text-gray-700'}"
							on:click={() => (activeTab = 'crop')}
						>
							1. {freeCrop ? 'Crop' : 'Fit Grid'}
						</button>
						<button
							type="button"
							class="join-item btn btn-xs {activeTab === 'preview'
								? 'btn-primary text-white'
								: 'btn-ghost text-gray-700'}"
							on:click={switchToPreviewTab}
						>
							2. Check Quality on Site
						</button>
					</div>
				</div>
			</div>

			<!-- Modal Body -->
			<div class="p-6 overflow-y-auto flex-1 space-y-4">
				{#if loadError}
					<div class="p-6 bg-red-50 text-red-700 rounded-lg text-center">
						Could not load this image for cropping. Please try selecting another image file.
					</div>
				{:else}
					{#if freeCrop}
						<!-- Free-form crop over the full image (kept mounted, hidden on preview tab) -->
						<div class:hidden={activeTab !== 'crop'} class="space-y-3">
							{#if imageLoaded}
								<div
									bind:this={cropStageEl}
									class="relative mx-auto overflow-hidden rounded-lg bg-zinc-900 select-none touch-none"
									style="width: min(100%, 640px, calc(55vh * {naturalWidth /
										naturalHeight})); aspect-ratio: {naturalWidth} / {naturalHeight};"
									on:pointermove={handleCropPointerMove}
									on:pointerup={handleCropPointerUp}
									on:pointercancel={handleCropPointerUp}
								>
									<img
										src={imageSrc}
										alt="Crop source"
										class="block w-full h-full pointer-events-none"
										draggable="false"
									/>

									<!-- Crop box; the huge shadow dims everything outside it -->
									<div
										class="absolute border-2 border-white cursor-move shadow-[0_0_0_9999px_rgba(0,0,0,0.55)]"
										style="left: {crop.x * 100}%; top: {crop.y * 100}%; width: {crop.w *
											100}%; height: {crop.h * 100}%;"
										role="presentation"
										on:pointerdown={(e) => startCropDrag(e, 'move')}
									>
										<!-- Rule-of-thirds guides -->
										<div class="pointer-events-none absolute inset-0">
											<div class="absolute top-0 bottom-0 left-1/3 border-l border-white/50"></div>
											<div class="absolute top-0 bottom-0 left-2/3 border-l border-white/50"></div>
											<div class="absolute left-0 right-0 top-1/3 border-t border-white/50"></div>
											<div class="absolute left-0 right-0 top-2/3 border-t border-white/50"></div>
										</div>

										{#each CROP_HANDLES as handle (handle.mode)}
											<div
												class="absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-sm border border-zinc-700 bg-white shadow"
												style="{handle.style} cursor: {handle.cursor};"
												role="presentation"
												on:pointerdown={(e) => startCropDrag(e, handle.mode)}
											></div>
										{/each}
									</div>
								</div>
							{:else if !loadError}
								<div class="py-16 text-center text-sm text-gray-500">Loading image…</div>
							{/if}

							<div class="flex items-center justify-center gap-4 pt-1">
								<span class="text-xs font-medium text-gray-600">
									Output: {cropOutput.width} × {cropOutput.height}px
								</span>
								<button
									type="button"
									class="btn btn-xs btn-outline text-gray-700"
									on:click={resetCrop}
								>
									Reset crop
								</button>
							</div>
						</div>
					{:else}
						<!-- Interactive Grid Canvas (kept mounted in DOM, hidden when on preview tab) -->
						<div class:hidden={activeTab !== 'crop'} class="space-y-3">
							<div
								class="relative mx-auto bg-zinc-900 rounded-lg overflow-hidden shadow-inner select-none flex items-center justify-center border-2 border-zinc-700"
								style="max-width: {preset === 'author-pfp'
									? '400px'
									: '640px'}; aspect-ratio: {targetWidth} / {targetHeight};"
							>
								<canvas
									bind:this={canvasEl}
									class="w-full h-full block cursor-grab active:cursor-grabbing touch-none"
									on:pointerdown={handlePointerDown}
									on:pointermove={handlePointerMove}
									on:pointerup={handlePointerUp}
									on:pointercancel={handlePointerUp}
									on:wheel={handleWheel}
								></canvas>

								<!-- 3x3 Rule-of-Thirds Grid Overlay (Always On) -->
								<div class="pointer-events-none absolute inset-0">
									<!-- Vertical thirds -->
									<div
										class="absolute top-0 bottom-0 left-1/3 border-l border-white/60 shadow-sm"
									></div>
									<div
										class="absolute top-0 bottom-0 left-2/3 border-l border-white/60 shadow-sm"
									></div>
									<!-- Horizontal thirds -->
									<div
										class="absolute left-0 right-0 top-1/3 border-t border-white/60 shadow-sm"
									></div>
									<div
										class="absolute left-0 right-0 top-2/3 border-t border-white/60 shadow-sm"
									></div>
									<!-- Outer frame border -->
									<div class="absolute inset-0 border-2 border-white/80"></div>
								</div>

								<!-- Author Circular Headshot Guide -->
								{#if preset === 'author-pfp'}
									<div
										class="pointer-events-none absolute inset-0 flex items-center justify-center"
									>
										<div
											class="w-full h-full rounded-full border-2 border-dashed border-cyan-300 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]"
										></div>
									</div>
								{:else if preset === 'article-cover'}
									<!-- Banner Safe Zone for Wide Cards (cover photos only) -->
									<div class="pointer-events-none absolute inset-0 flex flex-col justify-between">
										<div
											class="w-full h-[16.67%] bg-black/35 border-b border-dashed border-cyan-300"
										></div>
										<div
											class="w-full h-[16.67%] bg-black/35 border-t border-dashed border-cyan-300"
										></div>
									</div>
								{/if}
							</div>

							<!-- Zoom Slider & Reset -->
							<div class="flex items-center justify-center gap-4 max-w-lg mx-auto pt-1">
								<span class="text-xs font-medium text-gray-600 w-16">Zoom: {zoom.toFixed(2)}×</span>
								<input
									type="range"
									min="1"
									max="3"
									step="0.02"
									bind:value={zoom}
									on:input={() => {
										const clamped = clampPan(panX, panY, zoom);
										panX = clamped.x;
										panY = clamped.y;
										drawCanvas();
									}}
									class="range range-xs range-primary flex-1"
								/>
								<button
									type="button"
									class="btn btn-xs btn-outline text-gray-700"
									on:click={resetTransform}
								>
									Reset
								</button>
							</div>
						</div>
					{/if}

					<!-- Visual Quality Preview Tab -->
					{#if activeTab === 'preview'}
						<div class="space-y-6">
							{#if preset === 'author-pfp'}
								<div
									class="grid grid-cols-1 md:grid-cols-3 gap-6 items-center bg-gray-50 p-6 rounded-xl border"
								>
									<div class="flex flex-col items-center text-center">
										<p class="text-xs font-semibold text-gray-500 uppercase mb-2">
											About Page Card
										</p>
										<div
											class="w-36 bg-white p-3 rounded-lg shadow border flex flex-col items-center"
										>
											<img
												src={previewDataUrl}
												alt="About page preview"
												class="w-24 h-24 rounded-full object-cover mb-1"
											/>
											<p class="text-sm font-bold text-gray-800">Author Name</p>
											<p class="text-xs text-gray-500">Writer</p>
										</div>
									</div>

									<div class="flex flex-col items-center text-center">
										<p class="text-xs font-semibold text-gray-500 uppercase mb-2">
											Author Tag Pill
										</p>
										<div
											class="inline-flex items-center gap-2 bg-gray-100 rounded-full px-3 py-1 border"
										>
											<span class="text-xs font-medium text-gray-700">Author Name</span>
											<img
												src={previewDataUrl}
												alt="Tag preview"
												class="w-5 h-5 rounded-full object-cover"
											/>
										</div>
									</div>

									<div class="flex flex-col items-center text-center">
										<p class="text-xs font-semibold text-gray-500 uppercase mb-2">
											Full Square Preview
										</p>
										<img
											src={previewDataUrl}
											alt="Full square preview"
											class="w-40 h-40 rounded-lg object-cover border shadow"
										/>
									</div>
								</div>
							{:else}
								<!-- Article Cover / Content Previews -->
								<div class="space-y-5">
									{#if preset === 'article-cover'}
										<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
											<!-- Featured Main Card Simulation -->
											<div class="border rounded-lg p-3 bg-gray-50">
												<p class="text-xs font-semibold text-gray-500 uppercase mb-2">
													Featured Card Banner
												</p>
												<div class="bg-zinc-800 rounded-lg overflow-hidden shadow">
													<img
														src={previewDataUrl}
														alt="Featured preview"
														class="w-full h-44 object-cover"
													/>
													<div class="p-3">
														<p class="text-lg font-semibold text-white">Article Title Preview</p>
													</div>
												</div>
											</div>

											<!-- Latest in Neurotech Card Simulation -->
											<div class="border rounded-lg p-3 bg-gray-50">
												<p class="text-xs font-semibold text-gray-500 uppercase mb-2">
													"The Latest in Neurotech" Card
												</p>
												<div
													class="bg-white p-3 rounded-lg border flex items-center justify-between gap-3"
												>
													<div class="flex-1">
														<p class="text-xs font-bold text-accent">Science</p>
														<p class="text-sm font-bold text-zinc-700">Article Title Preview</p>
														<p class="text-xs text-zinc-500 line-clamp-2">
															The image fills 100% of the card slot without shrinking.
														</p>
													</div>
													<div class="w-1/3 flex-none">
														<img
															src={previewDataUrl}
															alt="Card preview"
															class="w-full aspect-[4/3] object-cover rounded-lg"
														/>
													</div>
												</div>
											</div>
										</div>
									{/if}

									<!-- Full-Width Article Page Enlarged View -->
									<div class="border rounded-lg p-4 bg-white">
										<p class="text-xs font-semibold text-gray-500 uppercase mb-2">
											Enlarged Article Page View (Full Width Quality Check)
										</p>
										<img
											src={previewDataUrl}
											alt="Enlarged article preview"
											class="mx-auto object-contain rounded border {freeCrop
												? 'block w-auto h-auto max-w-full max-h-[70vh]'
												: 'w-full max-w-2xl'}"
										/>
									</div>
								</div>
							{/if}
						</div>
					{/if}
				{/if}
			</div>

			<!-- Modal Footer -->
			<div class="flex items-center justify-between px-6 py-4 border-t bg-gray-50">
				<button
					type="button"
					class="btn btn-sm bg-gray-600 hover:bg-gray-700 text-white border-none"
					on:click={handleCancel}
				>
					Cancel
				</button>

				<div class="flex items-center gap-2">
					{#if activeTab === 'crop'}
						<button
							type="button"
							class="btn btn-sm btn-outline text-gray-700"
							on:click={switchToPreviewTab}
						>
							Preview Quality on Site →
						</button>
					{:else}
						<button
							type="button"
							class="btn btn-sm btn-outline text-gray-700"
							on:click={() => (activeTab = 'crop')}
						>
							← Back to Grid
						</button>
					{/if}

					<button
						type="button"
						class="btn btn-sm bg-green-600 hover:bg-green-700 text-white border-none"
						disabled={!imageLoaded || exporting}
						on:click={handleConfirm}
					>
						{exporting ? 'Processing...' : 'Apply & Use Image'}
					</button>
				</div>
			</div>
		</div>
	</div>
{/if}
