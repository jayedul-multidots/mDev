/**
 * Shared fixtures for post gallery tests.
 */
import { vi } from 'vitest';

import type { GalleryCard, GalleryFetch } from '../lib/api';
import type { GalleryContext } from '../lib/gallery-controller';

export const PAGE_URL = 'https://example.test/gallery/?utm=x';
export const REST_URL = 'https://example.test/wp-json/mdev-gb/v1/post-gallery';

/**
 * A card as returned by the API.
 *
 * @param id Post ID.
 * @return Card.
 */
export const card = ( id: number ): GalleryCard => ( {
	id,
	title: `Post ${ id }`,
	url: `https://example.test/?p=${ id }`,
	excerpt: '',
	date: '',
	datetime: '',
	image: null,
	video: null,
} );

/**
 * Gallery context as rendered by the server.
 *
 * @param overrides Overrides.
 * @return Context.
 */
export const makeContext = (
	overrides: Partial< GalleryContext > = {}
): GalleryContext => ( {
	restUrl: REST_URL,
	prefix: 'pg1_',
	settings: {
		postType: 'post',
		perPage: 2,
		categories: [],
		imageSize: 'large',
	},
	defaultSort: 'newest',
	search: '',
	sort: 'newest',
	loadedSearch: '',
	loadedSort: 'newest',
	retry: null,
	page: 1,
	items: [ card( 1 ), card( 2 ) ],
	total: 5,
	totalPages: 3,
	hasMore: true,
	nextUrl: '?pg1_page=2',
	summary: '5 posts found.',
	isLoading: false,
	error: '',
	errorMessage: 'Could not load posts.',
	...overrides,
} );

/**
 * A successful response with the given JSON body.
 *
 * @param body Response body.
 * @return Response.
 */
export const okResponse = ( body: unknown ) => ( {
	ok: true,
	status: 200,
	json: async () => body,
} );

/**
 * fetch() double answering with a gallery page.
 *
 * @param body Response body.
 * @return fetch mock.
 */
export const fetchReturning = ( body: unknown ) =>
	vi.fn< GalleryFetch >().mockResolvedValue( okResponse( body ) );

/**
 * A response body.
 *
 * @param overrides Overrides.
 * @return Body.
 */
export const pageBody = ( overrides: Record< string, unknown > = {} ) => ( {
	items: [ card( 3 ), card( 4 ) ],
	total: 5,
	totalPages: 3,
	page: 2,
	summary: '5 posts found.',
	...overrides,
} );
