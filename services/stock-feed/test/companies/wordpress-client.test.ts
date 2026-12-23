/**
 * Covers src/companies/wordpress-client.ts: the request it sends and how it
 * classifies WordPress's answers.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { CompanyRecord } from '../../src/companies/nasdaq-listed.ts';
import {
	TOKEN_HEADER,
	WordPressError,
	createWordPressClient,
	isRetryableStatus,
	type SyncSummary,
	type WordPressClient,
} from '../../src/companies/wordpress-client.ts';
import { at } from '../helpers.ts';

const TOKEN = 'a'.repeat( 64 );

const summary: SyncSummary = {
	created: 1,
	updated: 0,
	unchanged: 0,
	skipped: 0,
	failed: 0,
	errors: [],
};

const apple: CompanyRecord = {
	symbol: 'AAPL',
	name: 'Apple Inc.',
	security_name: 'Apple Inc. - Common Stock',
	exchange: 'NASDAQ',
	market_category: 'Q',
	financial_status: 'N',
	round_lot_size: 100,
};

interface RecordedCall {
	target: string;
	init: RequestInit | undefined;
}

/**
 * Client whose fetch records the request and returns `response`.
 *
 * @param response Response, or a function that throws.
 * @param url      WordPress URL.
 * @return Client and recorded calls.
 */
function clientReturning(
	response: Response | ( () => never ),
	url = 'http://wordpress/'
): { client: WordPressClient; calls: RecordedCall[] } {
	const calls: RecordedCall[] = [];
	const fetch: typeof globalThis.fetch = async ( target, init ) => {
		calls.push( { target: String( target ), init } );
		return typeof response === 'function' ? response() : response;
	};
	return {
		client: createWordPressClient( {
			url,
			token: TOKEN,
			timeoutMs: 1000,
			fetch,
		} ),
		calls,
	};
}

const json = ( body: unknown, status = 200 ): Response =>
	new Response( JSON.stringify( body ), {
		status,
		headers: { 'Content-Type': 'application/json' },
	} );

describe( 'createWordPressClient', () => {
	it( 'POSTs the batch as JSON with the token header, without following redirects', async () => {
		const { client, calls } = clientReturning( json( summary ) );

		const result = await client.syncCompanies( [ apple ] );

		assert.deepEqual( result, summary );
		assert.equal( calls.length, 1 );
		const { target, init } = at( calls, 0 );
		assert.equal(
			target,
			'http://wordpress/?rest_route=%2Fmdsm%2Fv1%2Fcompanies%2Fsync'
		);
		assert.equal( init?.method, 'POST' );
		assert.equal( init?.redirect, 'error' );
		const headers = new Headers( init?.headers );
		assert.equal( headers.get( TOKEN_HEADER ), TOKEN );
		assert.equal( headers.get( 'Content-Type' ), 'application/json' );
		assert.deepEqual( JSON.parse( String( init?.body ) ), {
			companies: [ apple ],
		} );
	} );

	it( 'keeps a sub-directory install path', () => {
		const { client } = clientReturning(
			json( summary ),
			'http://wordpress/blog'
		);

		assert.equal(
			client.endpoint,
			'http://wordpress/blog/?rest_route=%2Fmdsm%2Fv1%2Fcompanies%2Fsync'
		);
	} );

	it( 'reports a rejected token as not retryable', async () => {
		const { client } = clientReturning(
			json(
				{ code: 'mdsm_feed_unauthorized', message: 'Invalid token.' },
				401
			)
		);

		await assert.rejects(
			client.syncCompanies( [] ),
			( error: unknown ) => {
				assert.ok( error instanceof WordPressError );
				assert.equal( error.status, 401 );
				assert.equal( error.retryable, false );
				assert.match( error.message, /HTTP 401: Invalid token\./ );
				return true;
			}
		);
	} );

	it( 'reports a missing route (plugin not active yet) as retryable', async () => {
		const { client } = clientReturning(
			json( { code: 'rest_no_route', message: 'No route.' }, 404 )
		);

		await assert.rejects(
			client.syncCompanies( [] ),
			( error: unknown ) =>
				error instanceof WordPressError &&
				error.retryable &&
				error.status === 404
		);
	} );

	it( 'reports a network failure as retryable', async () => {
		const { client } = clientReturning( () => {
			throw new TypeError( 'fetch failed' );
		} );

		await assert.rejects(
			client.syncCompanies( [] ),
			( error: unknown ) =>
				error instanceof WordPressError &&
				error.retryable &&
				/unreachable: fetch failed/.test( error.message )
		);
	} );

	it( 'rejects a 200 whose body is not a summary', async () => {
		const { client } = clientReturning(
			new Response( '<html>maintenance</html>', { status: 200 } )
		);

		await assert.rejects(
			client.syncCompanies( [] ),
			( error: unknown ) =>
				error instanceof WordPressError &&
				! error.retryable &&
				/unexpected body/.test( error.message )
		);
	} );
} );

describe( 'isRetryableStatus', () => {
	it( 'retries 404, 408, 429 and 5xx only', () => {
		for ( const status of [ 404, 408, 429, 500, 502, 503 ] ) {
			assert.equal( isRetryableStatus( status ), true, String( status ) );
		}
		for ( const status of [ 400, 401, 403, 413 ] ) {
			assert.equal(
				isRetryableStatus( status ),
				false,
				String( status )
			);
		}
	} );
} );
