/**
 * Covers src/prices/finnhub.ts: connection URL, subscriptions and message
 * parsing.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createFinnhubProvider } from '../../src/prices/finnhub.ts';

const provider = createFinnhubProvider( 'key&with=chars' );

describe( 'createFinnhubProvider', () => {
	it( 'puts the encoded API key in the URL', () => {
		assert.equal(
			provider.url(),
			'wss://ws.finnhub.io/?token=key%26with%3Dchars'
		);
	} );

	it( 'subscribes to each symbol', () => {
		assert.deepEqual( provider.subscribeMessages( [ 'AAPL', 'MSFT' ] ), [
			'{"type":"subscribe","symbol":"AAPL"}',
			'{"type":"subscribe","symbol":"MSFT"}',
		] );
	} );

	it( 'turns trades into ticks', () => {
		const message = JSON.stringify( {
			type: 'trade',
			data: [
				{
					s: 'AAPL',
					p: 187.25,
					t: 1_700_000_000_000,
					v: 100,
					c: [ '1' ],
				},
				{ s: 'MSFT', p: 410, t: 1_700_000_000_500, v: 0 },
			],
		} );

		assert.deepEqual( provider.parse( message ), {
			ticks: [
				{
					symbol: 'AAPL',
					price: 187.25,
					size: 100,
					timestamp: 1_700_000_000_000,
				},
				{
					symbol: 'MSFT',
					price: 410,
					size: 0,
					timestamp: 1_700_000_000_500,
				},
			],
		} );
	} );

	it( 'drops unusable trades', () => {
		const message = JSON.stringify( {
			type: 'trade',
			data: [
				{ s: '', p: 1, t: 1 },
				{ s: 'X', p: 0, t: 1 },
				{ s: 'X', p: 'abc', t: 1 },
				{ s: 'X', p: 1, t: 'soon' },
				{ s: 'X', p: 1, t: 1, v: -5 },
			],
		} );

		assert.deepEqual( provider.parse( message ).ticks, [
			{ symbol: 'X', price: 1, size: 0, timestamp: 1 },
		] );
	} );

	it( 'ignores pings', () => {
		assert.deepEqual( provider.parse( '{"type":"ping"}' ), { ticks: [] } );
	} );

	it( 'surfaces provider errors', () => {
		assert.deepEqual(
			provider.parse( '{"type":"error","msg":"Invalid symbol"}' ),
			{ ticks: [], error: 'Invalid symbol' }
		);
	} );

	it( 'survives malformed messages', () => {
		assert.deepEqual( provider.parse( 'not json' ), {
			ticks: [],
			error: 'Message is not JSON.',
		} );
		assert.deepEqual( provider.parse( 'null' ), { ticks: [] } );
	} );
} );
