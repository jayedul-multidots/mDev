/**
 * Pure helpers turning core-data records into editor control options.
 */

/** The fields of a core-data post type record used here. */
export interface PostTypeRecord {
	slug?: string;
	name?: string;
	viewable?: boolean;
	labels?: { singular_name?: string };
	taxonomies?: string[];
}

/** The fields of a category record used here. */
export interface CategoryRecord {
	id: number;
	name: string;
}

/** An image size from the block editor settings. */
export interface ImageSizeRecord {
	slug?: string;
	name?: string;
}

/** A FormTokenField token: plain text or a token object. */
export type Token = string | { value: string };

export interface ControlOption {
	label: string;
	value: string;
}

type WithSlug< T > = T & { slug: string };

/**
 * Viewable post types for the post type picker (attachments excluded).
 *
 * @param postTypes Records from core-data getPostTypes().
 * @return Options, sorted by label.
 */
export function toPostTypeOptions(
	postTypes: readonly PostTypeRecord[] | null | undefined
): ControlOption[] {
	const options = ( postTypes ?? [] )
		.filter( ( type ): type is WithSlug< PostTypeRecord > =>
			Boolean( type?.viewable && type.slug && type.slug !== 'attachment' )
		)
		.map( ( type ) => ( {
			label: type.labels?.singular_name || type.name || type.slug,
			value: type.slug,
		} ) )
		.sort( ( a, b ) => a.label.localeCompare( b.label ) );

	return options.length > 0 ? options : [ { label: 'Post', value: 'post' } ];
}

/**
 * Whether a post type uses the category taxonomy.
 *
 * @param postTypes Post type records.
 * @param slug      Post type slug.
 * @return Supports categories.
 */
export function supportsCategories(
	postTypes: readonly PostTypeRecord[] | null | undefined,
	slug: string
): boolean {
	const type = ( postTypes ?? [] ).find( ( item ) => item?.slug === slug );
	return Boolean( type?.taxonomies?.includes( 'category' ) );
}

/**
 * Category names for the selected IDs (unknown IDs are skipped).
 *
 * @param ids        Selected IDs.
 * @param categories Category records.
 * @return Names.
 */
export function categoryNamesFromIds(
	ids: readonly number[] | null | undefined,
	categories: readonly CategoryRecord[] | null | undefined
): string[] {
	const byId = new Map(
		( categories ?? [] ).map( ( term ) => [ term.id, term.name ] )
	);
	return ( ids ?? [] )
		.map( ( id ) => byId.get( id ) )
		.filter( ( name ): name is string => typeof name === 'string' );
}

/**
 * Category IDs for token names (case-insensitive; unknown names dropped,
 * duplicates removed, order kept).
 *
 * @param tokens     FormTokenField tokens.
 * @param categories Category records.
 * @return IDs.
 */
export function categoryIdsFromNames(
	tokens: readonly Token[] | null | undefined,
	categories: readonly CategoryRecord[] | null | undefined
): number[] {
	const byName = new Map(
		( categories ?? [] ).map( ( term ) => [
			term.name.toLowerCase(),
			term.id,
		] )
	);
	const ids = ( tokens ?? [] )
		.map( ( token ) =>
			typeof token === 'string' ? token : ( token?.value ?? '' )
		)
		.map( ( name ) => byName.get( name.trim().toLowerCase() ) )
		.filter( ( id ): id is number => Number.isInteger( id ) );

	return [ ...new Set( ids ) ];
}

/**
 * Image size options from block editor settings.
 *
 * @param sizes Editor image sizes.
 * @return Options.
 */
export function toImageSizeOptions(
	sizes: readonly ImageSizeRecord[] | undefined
): ControlOption[] {
	return ( sizes ?? [] )
		.filter( ( size ): size is WithSlug< ImageSizeRecord > =>
			Boolean( size?.slug )
		)
		.map( ( size ) => ( {
			label: size.name || size.slug,
			value: size.slug,
		} ) );
}
