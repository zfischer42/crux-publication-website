/** The document ID for a new member, such as "jonny-dippery". Empty if the name has no a-z or 0-9. */
export function authorIdFor(name: string): string {
	return name
		.trim()
		.toLowerCase()
		.replace(/\s+/g, '-')
		.replace(/[^a-z0-9-]/g, '');
}

/** The fields of `edited` that differ from `original`. */
export function changedFields<T extends object>(original: Partial<T>, edited: T): Partial<T> {
	const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
	return Object.fromEntries(
		Object.entries(edited).filter(([key, value]) => !same(original[key as keyof T], value))
	) as Partial<T>;
}
