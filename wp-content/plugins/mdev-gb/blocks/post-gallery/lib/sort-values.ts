/**
 * Sort values shared by the editor and the front end.
 *
 * No `@wordpress/i18n` import here: this module is bundled into the front-end
 * script module, where wp-i18n is not available. Labels live in sort-options.ts.
 *
 * Keep in sync with src/PostGallery/SortOption.php and block.json.
 */

export const SORT_VALUES = Object.freeze( [
	'relevance',
	'newest',
	'oldest',
	'title-asc',
	'title-desc',
	'most-discussed',
] as const );

export type SortValue = ( typeof SORT_VALUES )[ number ];

export const DEFAULT_SORT: SortValue = 'newest';

/**
 * Whether a string is an allowed sort.
 *
 * @param value Value.
 * @return True for an allowed sort.
 */
function isSortValue( value: string ): value is SortValue {
	return ( SORT_VALUES as readonly string[] ).includes( value );
}

/**
 * Return `value` when it is an allowed sort, otherwise `fallback`.
 *
 * @param value    Raw value.
 * @param fallback Fallback sort.
 * @return Allowed sort value.
 */
export function normalizeSort(
	value: unknown,
	fallback: SortValue = DEFAULT_SORT
): SortValue {
	if ( typeof value !== 'string' ) {
		return fallback;
	}
	const sort = value.trim().toLowerCase();
	return isSortValue( sort ) ? sort : fallback;
}
