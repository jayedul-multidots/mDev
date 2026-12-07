/**
 * REST client for GET mdev-gb/v1/post-gallery.
 */
import { DEFAULT_SORT, normalizeSort, type SortValue } from './sort-values';

/**
 * Error for failed or malformed responses.
 */
export class GalleryRequestError extends Error {
	/** HTTP status, 0 for network/parse errors. */
	readonly status: number;

	/**
	 * @param message Message (for logs; never shown to visitors).
	 * @param status  HTTP status, 0 for network/parse errors.
	 */
	constructor( message: string, status = 0 ) {
		super( message );
		this.name = 'GalleryRequestError';
		this.status = status;
	}
}

/** The part of the Fetch API the client uses (injectable for tests). */
export type GalleryFetch = (
	url: string,
	init: RequestInit
) => Promise< Pick< Response, 'ok' | 'status' | 'json' > >;

/** Gallery settings from the server (GallerySettings::to_request_params()). */
export interface GallerySettings {
	postType?: string;
	perPage?: number;
	categories?: number[];
	imageSize?: string;
}

export interface GalleryQuery {
	search?: string;
	sort?: string;
	page?: number;
	defaultSort?: SortValue;
	settings?: GallerySettings;
}

export interface GalleryImage {
	src: string;
	srcset: string;
	sizes: string;
	width: number;
	height: number;
}

/** Missing type/id stay null so their data attributes are left out. */
export interface GalleryVideo {
	url: string;
	type: string | null;
	id: number | null;
}

export interface GalleryCard {
	id: number;
	title: string;
	url: string;
	excerpt: string;
	date: string;
	datetime: string;
	image: GalleryImage | null;
	video: GalleryVideo | null;
}

export interface GalleryPage {
	items: GalleryCard[];
	total: number;
	totalPages: number;
	page: number;
	hasMore: boolean;
	summary: string;
}

/**
 * Build the request URL. Works with pretty (`/wp-json/...`) and plain
 * (`/?rest_route=...`) permalinks because the URL API merges parameters.
 *
 * @param restUrl           Endpoint URL from the server.
 * @param query             Query.
 * @param query.search      Search term.
 * @param query.sort        Sort value.
 * @param query.page        Page number.
 * @param query.defaultSort Gallery default sort.
 * @param query.settings    Gallery settings from the server.
 * @return Request URL.
 */
export function buildRequestUrl(
	restUrl: string,
	{
		search = '',
		sort,
		page = 1,
		defaultSort = DEFAULT_SORT,
		settings = {},
	}: GalleryQuery
): string {
	const url = new URL( restUrl );
	const params = url.searchParams;
	const term = search.trim();
	const categories = Array.isArray( settings.categories )
		? settings.categories
		: [];

	if ( term !== '' ) {
		params.set( 'search', term );
	}
	params.set( 'sort', normalizeSort( sort, defaultSort ) );
	params.set( 'default_sort', normalizeSort( defaultSort ) );
	params.set( 'page', String( Math.max( 1, Math.trunc( page ) || 1 ) ) );

	if ( settings.postType ) {
		params.set( 'post_type', settings.postType );
	}
	if ( settings.perPage ) {
		params.set( 'per_page', String( settings.perPage ) );
	}
	if ( settings.imageSize ) {
		params.set( 'image_size', settings.imageSize );
	}
	if ( categories.length > 0 ) {
		params.set( 'categories', categories.join( ',' ) );
	}

	return url.toString();
}

type UnknownRecord = Record< string, unknown >;

const isRecord = ( value: unknown ): value is UnknownRecord =>
	Boolean( value ) && typeof value === 'object';
const toText = ( value: unknown ): string =>
	typeof value === 'string' ? value : '';
const toCount = ( value: unknown ): number =>
	typeof value === 'number' && Number.isFinite( value ) && value >= 0
		? Math.trunc( value )
		: 0;
const toPositiveId = ( value: unknown ): number | null =>
	typeof value === 'number' && Number.isInteger( value ) && value > 0
		? value
		: null;

/**
 * Keep only well-formed image data.
 *
 * @param image Raw image.
 * @return Image or null.
 */
function normalizeImage( image: unknown ): GalleryImage | null {
	if ( ! isRecord( image ) ) {
		return null;
	}
	const src = toText( image.src );
	if ( ! src ) {
		return null;
	}
	return {
		src,
		srcset: toText( image.srcset ),
		sizes: toText( image.sizes ),
		width: toCount( image.width ),
		height: toCount( image.height ),
	};
}

/**
 * Keep only well-formed video data (see PostCardMapper::VIDEO_FILTER).
 *
 * @param video Raw video.
 * @return Video or null.
 */
function normalizeVideo( video: unknown ): GalleryVideo | null {
	if ( ! isRecord( video ) ) {
		return null;
	}
	const url = toText( video.url );
	if ( ! url ) {
		return null;
	}
	return {
		url,
		type: toText( video.type ) || null,
		id: toPositiveId( video.id ),
	};
}

/**
 * Keep only well-formed cards (positive id and a URL).
 *
 * @param item Raw card.
 * @return Card or null.
 */
function normalizeItem( item: unknown ): GalleryCard | null {
	if ( ! isRecord( item ) ) {
		return null;
	}
	const id = toPositiveId( item.id );
	const url = toText( item.url );
	if ( id === null || ! url ) {
		return null;
	}
	return {
		id,
		title: toText( item.title ),
		url,
		excerpt: toText( item.excerpt ),
		date: toText( item.date ),
		datetime: toText( item.datetime ),
		image: normalizeImage( item.image ),
		video: normalizeVideo( item.video ),
	};
}

/**
 * Validate and normalize a response body.
 *
 * @param  body Parsed JSON.
 * @return Result.
 * @throws {GalleryRequestError} When the body is not a gallery response.
 */
export function normalizeResponse( body: unknown ): GalleryPage {
	if ( ! isRecord( body ) || ! Array.isArray( body.items ) ) {
		throw new GalleryRequestError( 'Unexpected response shape.' );
	}

	const page = Math.max( 1, toCount( body.page ) );
	const totalPages = toCount( body.totalPages );

	return {
		items: body.items
			.map( ( item: unknown ) => normalizeItem( item ) )
			.filter( ( item ): item is GalleryCard => item !== null ),
		total: toCount( body.total ),
		totalPages,
		page,
		hasMore: page < totalPages,
		summary: toText( body.summary ),
	};
}

/**
 * Fetch one page.
 *
 * @param url               Request URL.
 * @param options           Options.
 * @param options.fetchImpl fetch implementation.
 * @param options.signal    Abort signal.
 * @return Normalized result.
 */
export async function fetchGalleryPage(
	url: string,
	{ fetchImpl, signal }: { fetchImpl: GalleryFetch; signal?: AbortSignal }
): Promise< GalleryPage > {
	const response = await fetchImpl( url, {
		headers: { Accept: 'application/json' },
		credentials: 'same-origin',
		signal,
	} );

	if ( ! response.ok ) {
		throw new GalleryRequestError(
			`Gallery request failed with HTTP ${ response.status }.`,
			response.status
		);
	}

	let body: unknown;
	try {
		body = await response.json();
	} catch {
		throw new GalleryRequestError( 'Gallery response is not JSON.' );
	}

	return normalizeResponse( body );
}
