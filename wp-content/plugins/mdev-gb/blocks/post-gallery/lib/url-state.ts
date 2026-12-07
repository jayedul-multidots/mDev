/**
 * Gallery state in the page URL. Mirrors src/PostGallery/UrlParams.php so
 * that URLs produced in the browser and on the server are interchangeable.
 */
import { DEFAULT_SORT, normalizeSort, type SortValue } from './sort-values';

export const PARAMS = Object.freeze( {
	search: 'q',
	sort: 'sort',
	page: 'page',
} as const );

/** A gallery's state in the URL. */
export interface UrlState {
	search?: string;
	sort?: string;
	page?: number;
}

/**
 * Read a gallery's state from a URL.
 *
 * @param href   Absolute URL.
 * @param prefix Instance prefix, e.g. "pg1_".
 * @return Present values only.
 */
export function readUrlState( href: string, prefix: string ): UrlState {
	const params = new URL( href ).searchParams;
	const state: UrlState = {};

	const search = params.get( prefix + PARAMS.search );
	if ( search !== null ) {
		state.search = search;
	}
	const sort = params.get( prefix + PARAMS.sort );
	if ( sort !== null ) {
		state.sort = sort;
	}
	const pageParam = params.get( prefix + PARAMS.page );
	if ( pageParam !== null ) {
		const page = Number.parseInt( pageParam, 10 );
		state.page = Number.isFinite( page ) && page > 0 ? page : 1;
	}

	return state;
}

/**
 * URL for a gallery state. Other parameters (and other galleries' state) are
 * kept; defaults are omitted so URLs stay short and canonical.
 *
 * @param href         Current absolute URL.
 * @param prefix       Instance prefix.
 * @param state        Desired state.
 * @param state.search Search term.
 * @param state.sort   Sort value.
 * @param state.page   Page number.
 * @param defaultSort  The gallery's default sort.
 * @return Absolute URL.
 */
export function buildUrl(
	href: string,
	prefix: string,
	{ search = '', sort, page = 1 }: UrlState,
	defaultSort: SortValue = DEFAULT_SORT
): string {
	const url = new URL( href );
	const params = url.searchParams;
	const term = search.trim();
	const sortValue = normalizeSort( sort, defaultSort );

	Object.values( PARAMS ).forEach( ( key ) => params.delete( prefix + key ) );

	if ( term !== '' ) {
		params.set( prefix + PARAMS.search, term );
	}
	if ( sortValue !== defaultSort ) {
		params.set( prefix + PARAMS.sort, sortValue );
	}
	if ( page > 1 ) {
		params.set( prefix + PARAMS.page, String( page ) );
	}

	return url.toString();
}
