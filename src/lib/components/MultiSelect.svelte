<script lang="ts" context="module">
	export interface MultiSelectOption {
		value: string;
		label: string;
		/** Small text shown on the right of the dropdown row. */
		hint?: string;
		/** Not offered in the dropdown, but still labeled correctly if already selected. */
		hidden?: boolean;
	}

	let instanceCount = 0;
</script>

<script lang="ts">
	/** Text shown before the tags, e.g. "Author:". */
	export let label: string;
	export let options: MultiSelectOption[] = [];
	/** Selected values, in display order. */
	export let selected: string[] = [];
	export let placeholder = 'Search…';
	export let placeholderMore = 'Add another…';
	/** Offer an "Add …" row when the typed text doesn't match any option. */
	export let allowCreate = false;

	const listId = `multi-select-list-${instanceCount++}`;

	let search = '';
	let open = false;
	let highlighted = 0;
	let inputEl: HTMLInputElement;

	type Row = { value: string; label: string; hint?: string; isNew?: boolean };

	$: labelByValue = new Map(options.map((o) => [o.value, o.label]));
	$: query = search.trim().toLowerCase();
	$: matches = options.filter(
		(o) => !o.hidden && !selected.includes(o.value) && o.label.toLowerCase().includes(query)
	);
	// Only offer "Add" when nothing (visible, hidden, or already selected) has that exact name
	$: canCreate =
		allowCreate &&
		query !== '' &&
		!options.some((o) => o.label.toLowerCase() === query || o.value.toLowerCase() === query) &&
		!selected.some((v) => v.toLowerCase() === query);
	$: rows = [
		...matches,
		...(canCreate ? [{ value: search.trim(), label: search.trim(), isNew: true }] : [])
	] as Row[];
	$: if (highlighted >= rows.length) highlighted = Math.max(0, rows.length - 1);

	// Selected values may be legacy entries that aren't in the options list
	function labelFor(value: string) {
		return labelByValue.get(value) ?? value;
	}

	function add(row: Row) {
		selected = [...selected, row.value];
		search = '';
		highlighted = 0;
		inputEl?.focus();
	}

	function remove(value: string) {
		selected = selected.filter((s) => s !== value);
	}

	// Close only when focus leaves the whole picker
	function handleFocusout(e: FocusEvent & { currentTarget: HTMLElement }) {
		if (!e.currentTarget.parentElement?.contains(e.relatedTarget as Node | null)) open = false;
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'ArrowDown') {
			e.preventDefault();
			open = true;
			highlighted = Math.min(highlighted + 1, Math.max(rows.length - 1, 0));
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			highlighted = Math.max(highlighted - 1, 0);
		} else if (e.key === 'Enter') {
			e.preventDefault();
			if (open && rows[highlighted]) add(rows[highlighted]);
		} else if (e.key === 'Escape') {
			open = false;
		} else if (e.key === 'Backspace' && search === '' && selected.length > 0) {
			remove(selected[selected.length - 1]);
		}
	}
</script>

<div class="relative">
	<div
		class="input input-bordered flex flex-wrap items-center gap-2 h-auto min-h-[40px] py-1"
		on:focusout={handleFocusout}
	>
		<span>{label}</span>
		{#each selected as value (value)}
			<span class="badge badge-primary gap-1 py-3 text-white">
				{labelFor(value)}
				<button
					type="button"
					class="leading-none opacity-80 hover:opacity-100"
					aria-label="Remove {labelFor(value)}"
					on:click={() => remove(value)}>✕</button
				>
			</span>
		{/each}
		<input
			bind:this={inputEl}
			bind:value={search}
			type="text"
			class="grow min-w-[10rem] bg-transparent outline-none"
			placeholder={selected.length ? placeholderMore : placeholder}
			role="combobox"
			aria-expanded={open}
			aria-controls={listId}
			aria-autocomplete="list"
			on:focus={() => (open = true)}
			on:input={() => {
				open = true;
				highlighted = 0;
			}}
			on:keydown={handleKeydown}
		/>
	</div>

	{#if open}
		<ul
			id={listId}
			role="listbox"
			class="absolute z-20 mt-1 w-full max-h-64 overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg"
		>
			{#each rows as row, i (row.isNew ? '__new__' : row.value)}
				<li role="option" aria-selected={i === highlighted}>
					<button
						type="button"
						class="w-full px-4 py-2 text-left flex justify-between {i === highlighted
							? 'bg-blue-100 text-blue-800'
							: 'hover:bg-gray-100'}"
						on:mousedown|preventDefault={() => add(row)}
						on:mouseenter={() => (highlighted = i)}
					>
						{#if row.isNew}
							<span>+ Add "<strong>{row.label}</strong>"</span>
						{:else}
							<span>{row.label}</span>
							{#if row.hint}
								<span class="text-xs text-gray-400">{row.hint}</span>
							{/if}
						{/if}
					</button>
				</li>
			{:else}
				<li class="px-4 py-2 text-sm text-gray-500">
					{options.some((o) => !o.hidden) ? 'No matches' : 'Nothing to choose from'}
				</li>
			{/each}
		</ul>
	{/if}
</div>
