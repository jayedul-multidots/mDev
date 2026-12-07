/**
 * Shared fixtures for the helpful poll tests.
 */
import { vi } from 'vitest';

import type { PollContext } from '../lib/poll-controller';
import type { VoteFetch } from '../lib/vote-client';
import type { VoteStorage } from '../lib/vote-storage';

export const ENDPOINT =
	'https://example.test/wp-json/mdev-gb/v1/helpful-poll/7';

/**
 * Poll context as PollView::build() renders it.
 *
 * @param overrides Overrides.
 * @return Context.
 */
export const makeContext = (
	overrides: Partial< PollContext > = {}
): PollContext => ( {
	postId: 7,
	endpoint: ENDPOINT,
	hasVoted: false,
	isSubmitting: false,
	message: '',
	error: '',
	thanks: 'Thanks!',
	errorMessage: 'Could not send.',
	...overrides,
} );

/**
 * In-memory Storage.
 *
 * @param initial Initial items.
 * @return Storage, with `setItem` as a spy.
 */
export function memoryStorage( initial: Record< string, string > = {} ) {
	const items = new Map( Object.entries( initial ) );
	return {
		getItem: ( key: string ) => items.get( key ) ?? null,
		setItem: vi.fn( ( key: string, value: string ) => {
			items.set( key, String( value ) );
		} ),
	} satisfies VoteStorage;
}

/**
 * Storage whose every call throws, like blocked storage in privacy modes.
 *
 * @return Storage.
 */
export function throwingStorage(): VoteStorage {
	const fail = (): never => {
		throw new Error( 'SecurityError' );
	};
	return { getItem: fail, setItem: fail };
}

/**
 * fetch resolving to a response with the given status.
 *
 * @param status HTTP status.
 * @return Mock fetch.
 */
export const fetchWithStatus = ( status: number ) =>
	vi.fn< VoteFetch >().mockResolvedValue( {
		ok: status >= 200 && status < 300,
		status,
	} );
