/**
 * Client for the mdev-stock-market plugin's company sync REST route.
 *
 * Requests go to WordPress over the project's private Docker network
 * (WP_INTERNAL_URL, e.g. http://wordpress/), never through Traefik or a CDN.
 * The route is addressed with `?rest_route=`, which works with any permalink
 * setting.
 */

import { isCount, isRecord } from '../guards.ts';
import { errorMessage } from '../logger.ts';
import type { CompanyRecord } from './nasdaq-listed.ts';

export const SYNC_ROUTE = '/mdsm/v1/companies/sync';

/** Request header carrying the shared secret (MDSM_FEED_TOKEN). */
export const TOKEN_HEADER = 'X-MDSM-Feed-Token';

export const SUMMARY_COUNTS = [
	'created',
	'updated',
	'unchanged',
	'skipped',
	'failed',
] as const;

export type SummaryCount = ( typeof SUMMARY_COUNTS )[ number ];

/** A record WordPress rejected. */
export interface ItemError {
	/** Position in the request. */
	index: number;
	symbol: string;
	message: string;
}

/** What one sync request did. */
export type SyncSummary = Record< SummaryCount, number > & {
	errors: ItemError[];
};

export interface WordPressClientOptions {
	/** WordPress base URL. */
	url: string;
	/** Shared secret. */
	token: string;
	/** Per-request timeout. */
	timeoutMs: number;
	fetch?: typeof fetch;
}

export interface WordPressClient {
	/** Full URL of the sync route. */
	readonly endpoint: string;
	/** Create or update a batch of companies (at most 100). */
	syncCompanies: (
		companies: readonly CompanyRecord[]
	) => Promise< SyncSummary >;
}

/**
 * A sync request failed. `retryable` is true when trying again later may
 * succeed (network error, WordPress starting, plugin not yet active, 5xx).
 */
export class WordPressError extends Error {
	/** HTTP status, or 0 when there was no response. */
	readonly status: number;
	readonly retryable: boolean;

	/**
	 * @param message           What happened.
	 * @param details           Details.
	 * @param details.status    HTTP status, when there was a response.
	 * @param details.retryable Whether a later attempt may succeed.
	 */
	constructor(
		message: string,
		{ status = 0, retryable }: { status?: number; retryable: boolean }
	) {
		super( message );
		this.name = 'WordPressError';
		this.status = status;
		this.retryable = retryable;
	}
}

/**
 * Whether an HTTP status is worth retrying.
 *
 * 404 is retried: before WordPress is provisioned, or while the plugin is
 * inactive, the route does not exist yet.
 *
 * @param status HTTP status.
 * @return True when a later attempt may succeed.
 */
export function isRetryableStatus( status: number ): boolean {
	return status === 404 || status === 408 || status === 429 || status >= 500;
}

/**
 * Whether a response body is a sync summary.
 *
 * @param body Parsed JSON.
 * @return True when every count is a non-negative integer and errors is a list.
 */
function isSummary( body: unknown ): body is SyncSummary {
	return (
		isRecord( body ) &&
		SUMMARY_COUNTS.every( ( key ) => isCount( body[ key ] ) ) &&
		Array.isArray( body.errors )
	);
}

/**
 * Create the client.
 *
 * @param options           Options.
 * @param options.url
 * @param options.token
 * @param options.timeoutMs
 * @param options.fetch
 * @return Client.
 */
export function createWordPressClient( {
	url,
	token,
	timeoutMs,
	fetch: fetchImpl = globalThis.fetch,
}: WordPressClientOptions ): WordPressClient {
	const endpoint = new URL( url );
	if ( ! endpoint.pathname.endsWith( '/' ) ) {
		endpoint.pathname += '/';
	}
	endpoint.searchParams.set( 'rest_route', SYNC_ROUTE );

	async function syncCompanies(
		companies: readonly CompanyRecord[]
	): Promise< SyncSummary > {
		let response: Response;
		try {
			response = await fetchImpl( endpoint, {
				method: 'POST',
				headers: {
					Accept: 'application/json',
					'Content-Type': 'application/json',
					[ TOKEN_HEADER ]: token,
				},
				body: JSON.stringify( { companies } ),
				// Never follow a redirect: it would resend the token elsewhere.
				redirect: 'error',
				signal: AbortSignal.timeout( timeoutMs ),
			} );
		} catch ( error ) {
			throw new WordPressError(
				`WordPress is unreachable: ${ errorMessage( error ) }`,
				{ retryable: true }
			);
		}

		const body: unknown = await response.json().catch( () => null );

		if ( ! response.ok ) {
			const reason =
				isRecord( body ) && typeof body.message === 'string'
					? body.message
					: response.statusText;
			throw new WordPressError(
				`WordPress answered HTTP ${ response.status }: ${ reason }`,
				{
					status: response.status,
					retryable: isRetryableStatus( response.status ),
				}
			);
		}

		if ( ! isSummary( body ) ) {
			throw new WordPressError(
				'WordPress answered with an unexpected body.',
				{ status: response.status, retryable: false }
			);
		}

		return body;
	}

	return { endpoint: endpoint.href, syncCompanies };
}
