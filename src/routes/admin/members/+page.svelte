<script lang="ts">
	import { db, storage } from '$lib/services/firebase.client';
	import {
		doc,
		runTransaction,
		collection,
		getDocs,
		updateDoc,
		arrayUnion,
		arrayRemove
	} from 'firebase/firestore';
	import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
	import { goto } from '$app/navigation';
	import { onDestroy, onMount } from 'svelte';
	import ImageCropperModal from '$lib/components/ImageCropperModal.svelte';
	import MemberLogin from '$lib/components/MemberLogin.svelte';
	import { createLogin, listLogins, type Login } from '$lib/services/accounts.client';
	import { sendPasswordLink } from '$lib/services/auth';
	import { authorIdFor, changedFields } from '$lib/services/author-form';
	import { session } from '$lib/services/session';

	// DATA MANAGEMENT
	export let data;

	// AUTHOR STATUS LABELS
	const authorLabels = [
		{value: "board", label: "Board"},
		{value: "general member", label: "General Member"},
		{value: "past member", label: "Past Member"}
	];

	// NEW AUTHOR
	let newAuthorName = '';
	let newAuthorTitle = '';
	let newAuthorPFP: {
		type: string;
		src: string;
		file?: File;
		fileName?: string;
		originalPath?: string;
	} = {
		type: '',
		src: ''
	};
	let newAuthorLinkedIn = '';
	let newAuthorArticles: string[] = [];
	let newAuthorCurrent = "general member"; // Default to true for new authors
	let newAuthorCanEdit = false; // Editing access for someone who isn't on the board
	let newAuthorEmail = ''; // Optional, creates a login along with a new profile
	let authorStatus = 'Changes pending';
	let saving = false;

	// Logins by member ID, or null until they load
	let logins: Map<string, Login> | null = null;
	let loginsFailed = false;
	let onlyWithoutLogin = false;

	async function loadLogins() {
		try {
			logins = await listLogins();
			loginsFailed = false;
		} catch (error) {
			console.error('Error loading logins:', error);
			loginsFailed = true;
		}
	}

	// Load existing authors
	let existingAuthors: any[] = [];
	let selectedAuthor: any = null;
	let isEditing = false;
	$: isOwnProfile = isEditing && selectedAuthor?.id === $session.memberId;

	// Live search & filter state for existing authors
	type AuthorStatusFilter = 'all' | 'board' | 'general member' | 'past member';
	const statusFilterOptions: Array<{ value: AuthorStatusFilter; label: string }> = [
		{ value: 'all', label: 'All' },
		{ value: 'board', label: 'Board' },
		{ value: 'general member', label: 'General Member' },
		{ value: 'past member', label: 'Past Member' }
	];

	let searchQuery = '';
	let statusFilter: AuthorStatusFilter = 'all';
	let liveAnnouncement = '';
	let announceTimer: ReturnType<typeof setTimeout> | undefined;

	interface CompiledSearch {
		fullRegex: RegExp | null;
		tokenRegexes: RegExp[];
		isFallback: boolean;
	}

	function escapeRegExp(value: string): string {
		return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	}

	function compileRegex(pattern: string): { regex: RegExp; isFallback: boolean } {
		try {
			return { regex: new RegExp(pattern, 'i'), isFallback: false };
		} catch {
			return { regex: new RegExp(escapeRegExp(pattern), 'i'), isFallback: true };
		}
	}

	function buildAuthorSearch(query: string): CompiledSearch {
		const trimmed = query.trim();
		if (!trimmed) {
			return { fullRegex: null, tokenRegexes: [], isFallback: false };
		}

		const full = compileRegex(trimmed);
		const tokens = trimmed.split(/\s+/).filter(Boolean);
		let anyFallback = full.isFallback;

		const tokenRegexes =
			tokens.length > 1
				? tokens.map((token) => {
						const compiled = compileRegex(token);
						if (compiled.isFallback) anyFallback = true;
						return compiled.regex;
					})
				: [full.regex];

		return {
			fullRegex: full.regex,
			tokenRegexes,
			isFallback: anyFallback
		};
	}

	function normalizeAuthorStatus(
		status: string | undefined
	): 'board' | 'general member' | 'past member' {
		if (status === 'board') return 'board';
		if (status === 'past member') return 'past member';
		return 'general member';
	}

	function matchesAuthor(author: any, search: CompiledSearch): boolean {
		if (!search.fullRegex) return true;
		const haystack = `${author.name || ''} ${author.title || ''}`;
		if (search.fullRegex.test(haystack)) return true;
		if (search.tokenRegexes.length > 1) {
			return search.tokenRegexes.every((re) => re.test(haystack));
		}
		return false;
	}

	function getHighlightParts(
		text: string,
		search: CompiledSearch
	): Array<{ text: string; match: boolean }> {
		if (!text || !search.fullRegex) {
			return [{ text: text || '', match: false }];
		}

		const patterns = search.fullRegex.test(text) ? [search.fullRegex] : search.tokenRegexes;
		const ranges: Array<[number, number]> = [];

		for (const pattern of patterns) {
			const globalRegex = new RegExp(pattern.source, 'gi');
			let match: RegExpExecArray | null;
			while ((match = globalRegex.exec(text)) !== null) {
				if (match[0].length === 0) {
					globalRegex.lastIndex += 1;
					continue;
				}
				ranges.push([match.index, match.index + match[0].length]);
			}
		}

		if (ranges.length === 0) {
			return [{ text, match: false }];
		}

		ranges.sort((a, b) => a[0] - b[0]);
		const merged: Array<[number, number]> = [ranges[0]];
		for (let i = 1; i < ranges.length; i++) {
			const [start, end] = ranges[i];
			const last = merged[merged.length - 1];
			if (start <= last[1]) {
				last[1] = Math.max(last[1], end);
			} else {
				merged.push([start, end]);
			}
		}

		const parts: Array<{ text: string; match: boolean }> = [];
		let cursor = 0;
		for (const [start, end] of merged) {
			if (start > cursor) {
				parts.push({ text: text.slice(cursor, start), match: false });
			}
			parts.push({ text: text.slice(start, end), match: true });
			cursor = end;
		}
		if (cursor < text.length) {
			parts.push({ text: text.slice(cursor), match: false });
		}
		return parts;
	}

	$: compiledSearch = buildAuthorSearch(searchQuery);

	$: sortedAuthors = [...existingAuthors].sort((a, b) =>
		(a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' })
	);

	$: statusCounts = {
		all: sortedAuthors.length,
		board: sortedAuthors.filter((a) => normalizeAuthorStatus(a.userType) === 'board').length,
		'general member': sortedAuthors.filter(
			(a) => normalizeAuthorStatus(a.userType) === 'general member'
		).length,
		'past member': sortedAuthors.filter(
			(a) => normalizeAuthorStatus(a.userType) === 'past member'
		).length
	};

	$: withoutLoginCount = logins ? sortedAuthors.filter((a) => !logins?.has(a.id)).length : 0;

	$: filteredAuthors = sortedAuthors.filter((author) => {
		if (onlyWithoutLogin && logins?.has(author.id)) return false;
		if (statusFilter !== 'all' && normalizeAuthorStatus(author.userType) !== statusFilter) {
			return false;
		}
		return matchesAuthor(author, compiledSearch);
	});

	$: {
		const count = filteredAuthors.length;
		const total = existingAuthors.length;
		const hasFilters = searchQuery.trim() !== '' || statusFilter !== 'all' || onlyWithoutLogin;
		if (typeof window !== 'undefined' && total > 0) {
			clearTimeout(announceTimer);
			announceTimer = setTimeout(() => {
				liveAnnouncement = hasFilters
					? `Showing ${count} of ${total} members`
					: `Showing all ${total} members`;
			}, 300);
		}
	}

	onDestroy(() => {
		clearTimeout(announceTimer);
	});

	function resetAuthorFilters() {
		searchQuery = '';
		statusFilter = 'all';
		onlyWithoutLogin = false;
	}

	// Author Headshot Cropper Modal state
	let cropModalOpen = false;
	let cropModalSrc = '';
	let cropModalFileName = '';

	// Auto-load authors when component mounts
	onMount(async () => {
		await Promise.all([loadExistingAuthors(), loadLogins()]);
	});

	// Navigation
	function goBack() {
		goto('/admin');
	}

	/**
	 * Convert Firebase Storage path to download URL
	 */
	async function getImageUrl(storagePath: string): Promise<string> {
		if (!storagePath) return '';
		try {
			const imageRef = ref(storage, storagePath);
			return await getDownloadURL(imageRef);
		} catch (error) {
			console.error('Error getting image URL:', error);
			return '';
		}
	}

	// The form as it was when the author was opened, to tell what has been edited since
	let openedProfile: Partial<ReturnType<typeof readForm>> = {};

	function readForm(pfp: string) {
		return {
			name: newAuthorName.trim(),
			title: newAuthorTitle.trim(),
			linkedin: newAuthorLinkedIn.trim(),
			pfp,
			articles: newAuthorArticles,
			userType: newAuthorCurrent,
			// The board always can, so keep nothing that would outlast their time on it
			canEdit: newAuthorCurrent !== 'board' && newAuthorCanEdit
		};
	}

	/**
	 * Select an existing author to edit
	 */
	function selectAuthor(author: any) {
		window.scrollTo({ top: 0, behavior: 'smooth' });
		selectedAuthor = author;
		isEditing = true;

		// Populate form fields
		newAuthorName = author.name || '';
		newAuthorTitle = author.title || '';
		newAuthorLinkedIn = author.linkedin || '';
		newAuthorArticles = author.articles || [];
		newAuthorCurrent = author.userType !== undefined ? author.userType : "general member";
		newAuthorCanEdit = author.canEdit === true;

		// Set profile image if exists - use display URL for preview, keep original path for saving
		if (author.pfp) {
			newAuthorPFP = {
				type: 'image',
				src: author.pfpUrl || author.pfp, // Use display URL if available, fallback to original path
				fileName: author.pfp.split('/').pop() || '',
				originalPath: author.pfp // Store original storage path
			};
		} else {
			newAuthorPFP = { type: '', src: '' };
		}

		openedProfile = readForm(author.pfp || '');
		authorStatus = 'Editing existing member';
	}

	/**
	 * Clear form and start creating a new author
	 */
	function createNewAuthor() {
		selectedAuthor = null;
		isEditing = false;

		// Reset form fields
		newAuthorName = '';
		newAuthorTitle = '';
		newAuthorLinkedIn = '';
		newAuthorArticles = [];
		newAuthorCurrent = "general member"; // Reset to default general member for new authors
		newAuthorCanEdit = false;
		newAuthorPFP = { type: '', src: '' };
		newAuthorEmail = '';

		authorStatus = 'Changes pending';
	}

	/**
	 * Handle author profile image upload
	 */
	function handleAuthorImageUpload(event: any) {
		const file = event.target.files?.[0];
		if (file) {
			cropModalFileName = file.name;
			cropModalSrc = URL.createObjectURL(file);
			cropModalOpen = true;
		}
		if (event.target) {
			event.target.value = '';
		}
	}

	function handleAuthorCropConfirm(
		event: CustomEvent<{ file: File; url: string; fileName: string; width: number; height: number }>
	) {
		const { file, url, fileName } = event.detail;
		newAuthorPFP = {
			file,
			type: 'image',
			fileName,
			src: url
		};
		cropModalOpen = false;
	}

	function handleAuthorCropCancel() {
		cropModalOpen = false;
	}

	/**
	 * Function to save new author to database or update existing one
	 */
	async function handleAuthorSubmit() {
		if (saving) return;
		saving = true;
		try {
			await saveAuthor();
		} finally {
			saving = false;
		}
	}

	async function saveAuthor() {
		authorStatus = 'Loading';

		// Validate author fields
		if (!newAuthorName.trim()) {
			authorStatus = 'Member name is required';
			return;
		}
		if (!isEditing && !authorIdFor(newAuthorName)) {
			authorStatus = 'Use at least one letter from A to Z or a number in the name.';
			return;
		}

		try {
			// Handle profile image
			let pfpUrl = '';
			if (newAuthorPFP.file) {
				// Upload new image
				const fileRef = ref(storage, `pfps/${newAuthorPFP.fileName}`);
				const snapshot = await uploadBytes(fileRef, newAuthorPFP.file as File);
				pfpUrl = `pfps/${newAuthorPFP.fileName}`;
				console.log('Profile image uploaded successfully', snapshot);
			} else if (newAuthorPFP.originalPath) {
				// Keep existing Firebase Storage path
				pfpUrl = newAuthorPFP.originalPath;
			} else if (newAuthorPFP.src && newAuthorPFP.src.startsWith('pfps/')) {
				// Fallback: if src is a storage path
				pfpUrl = newAuthorPFP.src;
			}

			const profile = readForm(pfpUrl);

			const email = newAuthorEmail.trim();
			const wasEditing = isEditing;
			const authorId = isEditing ? selectedAuthor.id : authorIdFor(newAuthorName);
			const authorRef = doc(db, 'members', authorId);

			if (isEditing) {
				// Write only what changed here, so an edit the member made meanwhile is kept
				await updateDoc(authorRef, {
					...changedFields(openedProfile, profile),
					updatedAt: new Date()
				});
			} else {
				const created = await runTransaction(db, async (transaction) => {
					if ((await transaction.get(authorRef)).exists()) return false;
					transaction.set(authorRef, {
						...profile,
						createdAt: new Date(),
						updatedAt: new Date()
					});
					return true;
				});
				if (!created) {
					authorStatus =
						'A member with this name already exists. Edit that profile, or add a middle initial.';
					return;
				}
				// If a later step fails, saving again should finish this profile, not add another
				selectedAuthor = { id: authorId, ...profile, articles: [] };
				openedProfile = { ...profile };
				isEditing = true;
			}

			// Update articles to include this author (both preview and content collections)
			if (newAuthorArticles.length > 0) {
				for (const articleSlug of newAuthorArticles) {
					// Update article-preview collection
					const previewRef = doc(db, 'article-preview', articleSlug);
					await updateDoc(previewRef, {
						authors: arrayUnion(authorId)
					});

					// Update article-content collection - update preview.authors field
					const contentRef = doc(db, 'article-content', articleSlug);
					await updateDoc(contentRef, {
						'preview.authors': arrayUnion(authorId)
					});
				}
			}

			// If editing, also remove author from articles that are no longer selected
			if (isEditing && selectedAuthor && selectedAuthor.articles) {
				const removedArticles = selectedAuthor.articles.filter(
					(articleSlug: string) => !newAuthorArticles.includes(articleSlug)
				);

				for (const articleSlug of removedArticles) {
					// Remove from article-preview collection
					const previewRef = doc(db, 'article-preview', articleSlug);
					await updateDoc(previewRef, {
						authors: arrayRemove(authorId)
					});

					// Remove from article-content collection - update preview.authors field
					const contentRef = doc(db, 'article-content', articleSlug);
					await updateDoc(contentRef, {
						'preview.authors': arrayRemove(authorId)
					});
				}
			}

			// Reset form
			createNewAuthor();

			// Reload authors list to show updated data
			await loadExistingAuthors();

			authorStatus = wasEditing ? 'Member updated successfully!' : 'Member added successfully!';
			if (!wasEditing && email) await addLogin(authorId, email);
		} catch (error) {
			console.error('Error saving author:', error);
			authorStatus = 'Failed to save member: ' + (error as Error).message;
		}
	}

	/** Create a login for a profile that was just saved. If it fails, open the profile to retry. */
	async function addLogin(authorId: string, email: string) {
		authorStatus = 'Profile saved. Creating the login...';
		let problem = "the password email didn't send. Try Send password link.";
		try {
			const login = await createLogin(authorId, email).catch((error) => {
				problem = `the login wasn't created. ${(error as Error).message}`;
				throw error;
			});
			await sendPasswordLink(login.email);
			authorStatus = 'Profile saved, and a password link was sent. It works for about an hour.';
		} catch (error) {
			console.error('Error creating login:', error);
			const saved = existingAuthors.find((author) => author.id === authorId);
			if (saved) selectAuthor(saved);
			authorStatus = `Profile saved, but ${problem}`;
		}
		await loadLogins();
	}

	/**
	 * Load existing authors from database
	 */
	async function loadExistingAuthors() {
		console.log('loadExistingAuthors called');
		try {
			const authorsRef = collection(db, 'members');
			const snapshot = await getDocs(authorsRef);
			const authorsData = snapshot.docs.map((doc) => ({
				id: doc.id,
				...doc.data()
			}));

			// Keep original storage paths but add display URLs
			const authorsWithUrls = await Promise.all(
				authorsData.map(async (author: any) => {
					if (author.pfp) {
						const imageUrl = await getImageUrl(author.pfp);
						return {
							...author,
							pfp: author.pfp, // Keep original storage path
							pfpUrl: imageUrl // Add display URL
						};
					}
					return author;
				})
			);

			existingAuthors = authorsWithUrls;
			console.log('Loaded authors:', existingAuthors);
		} catch (error) {
			console.error('Error loading authors:', error);
		}
	}
</script>

<div class="min-h-screen bg-gray-100 p-8">
	<div class="max-w-4xl mx-auto">
		<!-- Header -->
		<div class="flex items-center justify-between mb-8">
			<div>
				<h1 class="text-3xl font-bold text-gray-900">Member Management</h1>
				<p class="text-gray-600 mt-2">Create and manage members</p>
			</div>
			<div class="flex gap-2">
				<button on:click={goBack} class="btn btn-sm btn-accent"> ← Back </button>
			</div>
		</div>

		<!-- Author Form -->
		<div class="bg-white rounded-lg shadow-md p-6">
			<div class="flex flex-row justify-between mb-6">
				<div class="text-3xl font-bold">
					{isEditing ? 'Edit Member:' : 'New Member:'}
					{#if isEditing && selectedAuthor}
						<span class="text-lg text-gray-600 ml-2">({selectedAuthor.name})</span>
					{/if}
				</div>
				<div class="flex gap-2">
					{#if isEditing}
						<button class="btn btn-sm btn-secondary" on:click={createNewAuthor}>New Member</button>
					{/if}
				</div>
			</div>

			<div class="space-y-4">
				<!-- Full Name -->
				<label class="input input-bordered flex items-center gap-2">
					Full Name:
					<input bind:value={newAuthorName} type="text" class="grow" placeholder="Zach Fischer" />
				</label>

				<!-- Title -->
				<label class="input input-bordered flex items-center gap-2">
					Title:
					<input bind:value={newAuthorTitle} type="text" class="grow" placeholder="Webmaster" />
				</label>

				<!-- LinkedIn -->
				<label class="input input-bordered flex items-center gap-2">
					LinkedIn:
					<input
						bind:value={newAuthorLinkedIn}
						type="text"
						class="grow"
						placeholder="https://www.linkedin.com/in/zachfischer/"
					/>
				</label>

				<!-- Current Author Radio Button (board, general member, past member) -->
				<div class="form-control">
					{#each authorLabels as author}
						<label class="label cursor-pointer justify-start gap-3">
							<input type="radio" bind:group={newAuthorCurrent} value={author.value} disabled={isOwnProfile} class="w-4 h-4 text-neutral-primary border-default-medium bg-neutral-secondary-medium rounded-full checked:border-brand border-default" />
							<span class="label-text">
								{author.label}
								{#if author.value === 'board'}
									<span class="text-gray-600">(can edit the whole site)</span>
								{/if}
							</span>
						</label>
					{/each}
					{#if newAuthorCurrent !== 'board'}
						<label class="label cursor-pointer justify-start gap-3 mt-2">
							<input
								type="checkbox"
								class="toggle toggle-sm toggle-primary"
								bind:checked={newAuthorCanEdit}
								disabled={isOwnProfile}
							/>
							<span class="label-text">
								Can edit the whole site
								<span class="text-gray-600">(same access as the board, needs a login)</span>
							</span>
						</label>
					{/if}
					{#if isOwnProfile}
						<p class="text-sm text-gray-600">
							Someone else who can edit the site has to change your status or access.
						</p>
					{/if}
				</div>

				<!-- Profile Photo Upload -->
				<div>
					<label class="form-control w-full">
						<div class="label p-0 pb-1 mt-1">
							<span>Profile Photo:</span>
						</div>
						<input
							type="file"
							accept="image/*"
							class="file-input file-input-bordered file-input-accent w-full"
							on:change={handleAuthorImageUpload}
						/>
					</label>

					{#if newAuthorPFP.src}
						<img
							src={newAuthorPFP.src}
							alt="Profile image"
							class="w-1/3 m-5 aspect-square object-cover rounded-lg"
						/>
					{/if}
				</div>

				<!-- Articles Selection -->
				<div class="mt-4">
					<div class="text-lg font-semibold mb-2">Articles Written:</div>

					<!-- Article List -->
					<div class="max-h-60 overflow-y-auto border rounded-lg p-2">
						{#each data.articles as article}
							<div class="flex items-center p-2 hover:bg-gray-100 rounded">
								<input
									type="checkbox"
									checked={newAuthorArticles.includes(article.slug)}
									on:change={() => {
										if (newAuthorArticles.includes(article.slug)) {
											newAuthorArticles = newAuthorArticles.filter((slug) => slug !== article.slug);
										} else {
											newAuthorArticles = [...newAuthorArticles, article.slug];
										}
									}}
									class="checkbox checkbox-sm mr-3"
								/>
								<div class="flex-1">
									<div class="font-medium">{article.title}</div>
									<div class="text-sm text-gray-600">By {article.author}</div>
								</div>
							</div>
						{/each}
					</div>

					<!-- Selected Articles Display -->
					{#if newAuthorArticles.length > 0}
						<div class="mt-3">
							<div class="text-sm font-medium mb-2">
								Selected Articles ({newAuthorArticles.length}):
							</div>
							<div class="flex flex-wrap gap-2">
								{#each newAuthorArticles as articleSlug}
									{@const article = data.articles.find((a) => a.slug === articleSlug)}
									{#if article}
										<div class="badge badge-primary gap-2">
											{article.title}
											<button
												class="btn btn-xs btn-circle"
												on:click={() => {
													newAuthorArticles = newAuthorArticles.filter(
														(slug) => slug !== articleSlug
													);
												}}
											>
												×
											</button>
										</div>
									{/if}
								{/each}
							</div>
						</div>
					{/if}
				</div>

				{#if !isEditing}
					<label class="input input-bordered flex items-center gap-2">
						Email:
						<input
							bind:value={newAuthorEmail}
							type="email"
							autocomplete="off"
							class="grow min-w-0"
							placeholder="Optional, creates a login"
						/>
					</label>
				{/if}

				<!-- Save Button -->
				<div class="mt-4 justify-items-center w-full flex flex-col">
					<button
						class="flex flex-row btn text-lg bg-green-600 hover:bg-green-700 w-100"
						disabled={saving}
						on:click={handleAuthorSubmit}
					>
						{isEditing ? 'Update Member' : 'Save Member'}
					</button>
					<div class="flex flex-row text-zinc-400 text-sm font-semibold mt-1">
						{authorStatus}
					</div>
				</div>

				{#if isEditing && selectedAuthor && logins}
					<MemberLogin
						memberId={selectedAuthor.id}
						name={selectedAuthor.name}
						login={logins.get(selectedAuthor.id)}
						on:change={loadLogins}
					/>
				{:else if isEditing && loginsFailed}
					<p class="text-sm text-red-700">
						Couldn't load logins.
						<button type="button" class="underline" on:click={loadLogins}>Try again</button>
					</p>
				{/if}
			</div>
		</div>

		<!-- Existing Authors Display -->
		{#if existingAuthors.length > 0}
			<section class="mt-8 bg-white rounded-lg shadow-md p-6">
				<div class="flex flex-wrap items-baseline justify-between gap-2 mb-4">
					<h2 class="text-2xl font-bold text-gray-900">Existing Members</h2>
					<div class="text-sm text-gray-600 tabular-nums">
						{#if searchQuery.trim() || statusFilter !== 'all' || onlyWithoutLogin}
							Showing {filteredAuthors.length} of {existingAuthors.length}
						{:else}
							{existingAuthors.length} total
						{/if}
					</div>
				</div>

				<!-- Live Search & Status Filters -->
				<search class="mb-4 space-y-3">
					<div class="flex flex-col gap-1">
						<label for="author-search" class="text-sm font-medium text-gray-700">
							Filter by member name or role
						</label>
						<div class="relative flex items-center">
							<svg
								aria-hidden="true"
								viewBox="0 0 20 20"
								fill="currentColor"
								class="w-4 h-4 text-gray-400 absolute left-3 pointer-events-none"
							>
								<path
									fill-rule="evenodd"
									d="M9 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11ZM2 9a7 7 0 1 1 12.452 4.391l3.328 3.329a.75.75 0 1 1-1.06 1.06l-3.329-3.328A7 7 0 0 1 2 9Z"
									clip-rule="evenodd"
								/>
							</svg>
							<input
								id="author-search"
								name="author-search"
								type="search"
								bind:value={searchQuery}
								placeholder="Search by name or title..."
								autocorrect="off"
								autocapitalize="none"
								spellcheck={false}
								enterkeyhint="search"
								aria-describedby={compiledSearch.isFallback ? 'author-search-hint' : undefined}
								class="author-search-input w-full rounded-lg border border-gray-400 bg-white pl-9 pr-16 py-2 text-gray-900 placeholder:text-gray-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#315bb0]"
							/>
							{#if searchQuery}
								<button
									type="button"
									on:click={() => (searchQuery = '')}
									class="absolute right-2 px-2 py-1 min-h-[28px] text-xs font-medium text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#315bb0]"
								>
									Clear
								</button>
							{/if}
						</div>
						{#if compiledSearch.isFallback}
							<p id="author-search-hint" class="text-xs text-amber-700">
								Incomplete regex — matching as literal text.
							</p>
						{/if}
					</div>

					<!-- Status Filter Pills -->
					<div class="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by member status">
						{#each statusFilterOptions as option}
							<button
								type="button"
								aria-pressed={statusFilter === option.value}
								on:click={() => (statusFilter = option.value)}
								class="inline-flex items-center gap-1.5 px-3 py-1 min-h-[32px] rounded-full text-xs font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#315bb0] {statusFilter ===
								option.value
									? 'bg-[#315bb0] text-white'
									: 'bg-gray-100 text-gray-700 hover:bg-gray-200'}"
							>
								<span>{option.label}</span>
								<span
									class="tabular-nums {statusFilter === option.value
										? 'text-blue-100'
										: 'text-gray-500'}"
								>
									({statusCounts[option.value]})
								</span>
							</button>
						{/each}
						{#if logins}
							<button
								type="button"
								aria-pressed={onlyWithoutLogin}
								on:click={() => (onlyWithoutLogin = !onlyWithoutLogin)}
								class="inline-flex items-center gap-1.5 px-3 py-1 min-h-[32px] rounded-full text-xs font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#315bb0] {onlyWithoutLogin
									? 'bg-[#315bb0] text-white'
									: 'bg-gray-100 text-gray-700 hover:bg-gray-200'}"
							>
								No login ({withoutLoginCount})
							</button>
						{/if}
					</div>
				</search>

				<div class="sr-only" role="status" aria-live="polite" aria-atomic="true">
					{liveAnnouncement}
				</div>

				<!-- Condensed Clickable Author List -->
				{#if filteredAuthors.length > 0}
					<div class="border border-gray-200 rounded-lg overflow-hidden">
						<!-- relative keeps the sr-only link text inside the scroll area; without it the page grows -->
						<ul
							role="list"
							class="relative divide-y divide-gray-200 max-h-[32rem] overflow-y-auto bg-white"
						>
							{#each filteredAuthors as author (author.id)}
								{@const isSelected = selectedAuthor?.id === author.id}
								{@const articleCount = author.articles?.length || 0}
								{@const normalizedStatus = normalizeAuthorStatus(author.userType)}
								<li
									class="flex items-center transition-colors {isSelected
										? 'bg-blue-50'
										: 'hover:bg-gray-50'}"
								>
									<button
										type="button"
										aria-current={isSelected ? 'true' : undefined}
										on:click={() => selectAuthor(author)}
										class="flex-1 min-w-0 flex items-center gap-3 px-3 py-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#315bb0]"
									>
										<!-- Compact Avatar -->
										{#if author.pfpUrl}
											<img
												src={author.pfpUrl}
												alt=""
												class="w-8 h-8 rounded-full object-cover shrink-0 bg-gray-100"
											/>
										{:else if author.pfp}
											<img
												src={author.pfp}
												alt=""
												class="w-8 h-8 rounded-full object-cover shrink-0 bg-gray-100"
											/>
										{:else}
											<div
												aria-hidden="true"
												class="w-8 h-8 rounded-full bg-gray-200 flex items-center justify-center shrink-0"
											>
												<span class="text-gray-700 text-xs font-semibold">
													{(author.name || '?').charAt(0).toUpperCase()}
												</span>
											</div>
										{/if}

										<!-- Name + Title -->
										<div class="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-center sm:gap-2">
											<span class="font-medium text-sm text-gray-900 truncate">
												{#each getHighlightParts(author.name || 'Unnamed', compiledSearch) as part}
													{#if part.match}
														<mark class="bg-yellow-200 text-inherit rounded-sm px-0.5"
															>{part.text}</mark
														>
													{:else}
														{part.text}
													{/if}
												{/each}
											</span>
											{#if author.title}
												<span aria-hidden="true" class="hidden sm:inline text-gray-300">·</span>
												<span class="text-xs sm:text-sm text-gray-500 truncate">
													{#each getHighlightParts(author.title, compiledSearch) as part}
														{#if part.match}
															<mark class="bg-yellow-200 text-inherit rounded-sm px-0.5"
																>{part.text}</mark
															>
														{:else}
															{part.text}
														{/if}
													{/each}
												</span>
											{/if}
										</div>

										<!-- Status Badge -->
										<div class="shrink-0">
											{#if logins && !logins.has(author.id)}
												<span class="badge badge-ghost badge-sm">No login</span>
											{/if}
											{#if author.canEdit === true && normalizedStatus !== 'board'}
												<span class="badge badge-outline badge-sm">Can edit</span>
											{/if}
											{#if normalizedStatus === 'past member'}
												<span class="badge badge-outline badge-sm text-gray-500">Past</span>
											{:else if normalizedStatus === 'board'}
												<span class="badge badge-primary badge-sm text-yellow-400">Board</span>
											{:else}
												<span class="badge badge-primary badge-sm">Current</span>
											{/if}
										</div>

										<!-- Article Count -->
										<span
											class="shrink-0 text-xs text-gray-600 tabular-nums w-16 sm:w-20 text-right"
										>
											{articleCount}
											{articleCount === 1 ? 'article' : 'articles'}
										</span>
									</button>

									<!-- LinkedIn Link (sibling of button for valid semantics & independent click) -->
									<div class="shrink-0 pr-3 pl-1">
										{#if author.linkedin}
											<a
												href={author.linkedin}
												target="_blank"
												rel="noopener noreferrer"
												class="inline-flex items-center justify-center min-h-[32px] min-w-[32px] px-2 rounded text-xs font-medium text-[#315bb0] hover:bg-blue-100 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#315bb0]"
											>
												LinkedIn<span class="sr-only"> profile for {author.name}</span>
											</a>
										{:else}
											<span
												aria-hidden="true"
												class="inline-flex items-center justify-center min-h-[32px] w-[66px] text-xs text-gray-300 select-none"
											>
												—
											</span>
										{/if}
									</div>
								</li>
							{/each}
						</ul>
					</div>
				{:else}
					<div class="border border-dashed border-gray-300 rounded-lg p-6 text-center">
						<p class="text-sm text-gray-600">
							No members match your current filter{searchQuery.trim()
								? ` (“${searchQuery.trim()}”)`
								: ''}.
						</p>
						<button
							type="button"
							on:click={resetAuthorFilters}
							class="mt-3 inline-flex items-center justify-center px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-medium bg-gray-100 text-gray-800 hover:bg-gray-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#315bb0]"
						>
							Reset filters
						</button>
					</div>
				{/if}
			</section>
		{/if}
	</div>
</div>

<ImageCropperModal
	open={cropModalOpen}
	imageSrc={cropModalSrc}
	fileName={cropModalFileName}
	preset="author-pfp"
	on:confirm={handleAuthorCropConfirm}
	on:cancel={handleAuthorCropCancel}
/>

<style>
	.btn {
		color: white;
	}
	.input,
	.select,
	.file-input {
		height: 40px !important;
		min-height: 10px !important;
	}
	.author-search-input {
		font: inherit;
		font-size: max(1rem, 1em);
		min-height: 44px;
	}
</style>
