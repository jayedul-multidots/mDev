/**
 * Loads a page of results into a gallery's Interactivity API context.
 *
 * Plain function over a plain object, so it is unit-testable without the
 * Interactivity API; view.ts passes in the reactive context.
 */
import {
	fetchGalleryPage,
	buildRequestUrl,
	type GalleryCard,
	type GalleryFetch,
	type GalleryPage,
	type GallerySettings,
} from './api';
import { STALE, type LatestRequest, type Stale } from './latest-request';
import type { SortValue } from './sort-values';
import { buildUrl } from './url-state';

/** What to load again after a failed request. */
export interface RetryState {
	page: number;
	append: boolean;
}

/** Gallery context, as GalleryRenderer::context() renders it. */
export interface GalleryContext {
	restUrl: string;
	prefix: string;
	settings: GallerySettings;
	defaultSort: SortValue;
	search: string;
	sort: string;
	loadedSearch: string;
	loadedSort: string;
	retry: RetryState | null;
	page: number;
	items: GalleryCard[];
	total: number;
	totalPages: number;
	hasMore: boolean;
	nextUrl: string;
	summary: string;
	isLoading: boolean;
	error: string;
	errorMessage: string;
}

export interface LoadOptions {
	/** Page to load. */
	page?: number;
	/** Append (Load more) instead of replace. */
	append?: boolean;
	/** Reload even if search/sort are unchanged. */
	force?: boolean;
}

export interface GalleryDeps {
	/** createLatestRequest() runner. */
	request: LatestRequest;
	fetchImpl: GalleryFetch;
	location: Pick< Location, 'href' >;
	history?: Pick< History, 'state' | 'replaceState' >;
}

export type LoadOutcome = 'ok' | 'unchanged' | 'stale' | 'error';

/**
 * Identity of the result set currently shown (search + sort).
 *
 * @param search Search term.
 * @param sort   Sort value.
 * @return Key.
 */
export const queryKey = ( search: string, sort: string ): string =>
	`${ search.trim() }\u0000${ sort }`;

/**
 * Append without duplicates (posts can shift between pages when content is
 * published while someone is browsing).
 *
 * @param current Current cards.
 * @param next    New cards.
 * @return Merged cards.
 */
export function mergeItems< T extends { id: number } >(
	current: readonly T[],
	next: readonly T[]
): T[] {
	const seen = new Set( current.map( ( item ) => item.id ) );
	return [ ...current, ...next.filter( ( item ) => ! seen.has( item.id ) ) ];
}

/**
 * Load results into the context.
 *
 * @param ctx            Gallery context (mutated).
 * @param options        Options.
 * @param options.page   Page to load.
 * @param options.append Append (Load more) instead of replace.
 * @param options.force  Reload even if search/sort are unchanged.
 * @param deps           Dependencies.
 * @return Outcome.
 */
export async function loadGallery(
	ctx: GalleryContext,
	{ page = 1, append = false, force = false }: LoadOptions,
	deps: GalleryDeps
): Promise< LoadOutcome > {
	const key = queryKey( ctx.search, ctx.sort );
	if (
		! append &&
		! force &&
		key === queryKey( ctx.loadedSearch, ctx.loadedSort )
	) {
		return 'unchanged';
	}

	const search = ctx.search;
	const sort = ctx.sort;
	ctx.isLoading = true;
	ctx.error = '';

	const url = buildRequestUrl( ctx.restUrl, {
		search,
		sort,
		page,
		defaultSort: ctx.defaultSort,
		settings: ctx.settings,
	} );

	let result: GalleryPage | Stale;
	try {
		result = await deps.request.run( ( signal ) =>
			fetchGalleryPage( url, { fetchImpl: deps.fetchImpl, signal } )
		);
	} catch {
		ctx.isLoading = false;
		ctx.error = ctx.errorMessage;
		ctx.retry = { page, append };
		return 'error';
	}

	if ( result === STALE ) {
		// A newer request owns the loading state now.
		return 'stale';
	}

	ctx.items = append ? mergeItems( ctx.items, result.items ) : result.items;
	ctx.total = result.total;
	ctx.totalPages = result.totalPages;
	ctx.page = result.page;
	ctx.hasMore = result.hasMore;
	ctx.summary = result.summary;
	ctx.loadedSearch = search;
	ctx.loadedSort = sort;
	ctx.retry = null;
	ctx.nextUrl = result.hasMore
		? buildUrl(
				deps.location.href,
				ctx.prefix,
				{ search, sort, page: result.page + 1 },
				ctx.defaultSort
			)
		: '';
	ctx.isLoading = false;

	// Shareable URL for the current filters. Page is left out on purpose:
	// reloading should show the first page, not only the last appended one.
	deps.history?.replaceState(
		deps.history.state,
		'',
		buildUrl(
			deps.location.href,
			ctx.prefix,
			{ search, sort },
			ctx.defaultSort
		)
	);

	return 'ok';
}
