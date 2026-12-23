/**
 * Covers src/prices/price-store.ts: keeping the newest tick per symbol and
 * writing them to Redis in one transaction.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { silentLogger } from '../../src/logger.ts';
import {
	createPriceStore,
	type PriceRedis,
	type PriceStore,
	type PriceTransaction,
} from '../../src/prices/price-store.ts';
import { at } from '../helpers.ts';

/** A queued command: its name, then its arguments. */
type Command = [ string, ...unknown[] ];

interface FakeRedis extends PriceRedis {
	/** Commands of every transaction that exec() completed. */
	readonly transactions: Command[][];
}

/**
 * node-redis fake: multi() records commands; exec() resolves or rejects.
 *
 * @param options      Options.
 * @param options.fail Make exec() reject.
 * @return Fake client.
 */
function fakeRedis( { fail = false }: { fail?: boolean } = {} ): FakeRedis {
	const transactions: Command[][] = [];
	return {
		transactions,
		multi: () => {
			const commands: Command[] = [];
			const record =
				( name: string ) =>
				( ...args: unknown[] ): PriceTransaction => {
					commands.push( [ name, ...args ] );
					return chain;
				};
			const chain: PriceTransaction = {
				hSet: record( 'hSet' ),
				expire: record( 'expire' ),
				zAdd: record( 'zAdd' ),
				zRemRangeByScore: record( 'zRemRangeByScore' ),
				exec: async () => {
					if ( fail ) {
						throw new Error( 'The client is closed' );
					}
					transactions.push( commands );
					return [];
				},
			};
			return chain;
		},
	};
}

const NOW = 1_700_000_100_000;

const makeStore = ( redis: PriceRedis ): PriceStore =>
	createPriceStore( {
		redis,
		keyPrefix: 'mdsm:',
		ttlSeconds: 3600,
		logger: silentLogger,
		now: () => NOW,
	} );

describe( 'createPriceStore', () => {
	it( 'writes the newest tick per symbol in one transaction', async () => {
		const redis = fakeRedis();
		const store = makeStore( redis );

		store.record( [
			{ symbol: 'AAPL', price: 190, size: 1, timestamp: 2000 },
			{ symbol: 'AAPL', price: 189, size: 9, timestamp: 1000 },
			{ symbol: 'MSFT', price: 400, size: 3, timestamp: 1500 },
		] );
		const written = await store.flush();

		assert.equal( written, 2 );
		assert.equal( redis.transactions.length, 1 );
		assert.deepEqual( at( redis.transactions, 0 ), [
			[
				'hSet',
				'mdsm:price:AAPL',
				{
					symbol: 'AAPL',
					price: '190',
					size: '1',
					timestamp: '2000',
					updated_at: String( NOW ),
				},
			],
			[ 'expire', 'mdsm:price:AAPL', 3600 ],
			[ 'zAdd', 'mdsm:prices', { score: 2000, value: 'AAPL' } ],
			[
				'hSet',
				'mdsm:price:MSFT',
				{
					symbol: 'MSFT',
					price: '400',
					size: '3',
					timestamp: '1500',
					updated_at: String( NOW ),
				},
			],
			[ 'expire', 'mdsm:price:MSFT', 3600 ],
			[ 'zAdd', 'mdsm:prices', { score: 1500, value: 'MSFT' } ],
			[
				'zRemRangeByScore',
				'mdsm:prices',
				'-inf',
				`(${ NOW - 3_600_000 }`,
			],
		] );
		assert.equal( store.pendingCount(), 0 );
	} );

	it( 'does nothing when no tick is pending', async () => {
		const redis = fakeRedis();

		assert.equal( await makeStore( redis ).flush(), 0 );
		assert.equal( redis.transactions.length, 0 );
	} );

	it( 'keeps ticks for the next flush when Redis fails', async () => {
		const store = makeStore( fakeRedis( { fail: true } ) );
		store.record( [
			{ symbol: 'AAPL', price: 190, size: 1, timestamp: 2000 },
		] );

		assert.equal( await store.flush(), 0 );
		assert.equal( store.pendingCount(), 1 );
	} );

	it( 'prefers a newer tick that arrived during a failed write', async () => {
		let releaseExec: () => void = () => {};
		const hanging: PriceRedis = {
			multi: () => {
				const chain: PriceTransaction = {
					hSet: () => chain,
					expire: () => chain,
					zAdd: () => chain,
					zRemRangeByScore: () => chain,
					exec: () =>
						new Promise( ( _resolve, reject ) => {
							releaseExec = () => reject( new Error( 'down' ) );
						} ),
				};
				return chain;
			},
		};
		let current: PriceRedis = hanging;
		const store = makeStore( { multi: () => current.multi() } );

		store.record( [
			{ symbol: 'AAPL', price: 1, size: 1, timestamp: 1000 },
		] );
		const flushing = store.flush();
		store.record( [
			{ symbol: 'AAPL', price: 2, size: 1, timestamp: 2000 },
		] );
		releaseExec();
		await flushing;

		const retry = fakeRedis();
		current = retry;
		await store.flush();
		assert.deepEqual( at( at( retry.transactions, 0 ), 0 ), [
			'hSet',
			'mdsm:price:AAPL',
			{
				symbol: 'AAPL',
				price: '2',
				size: '1',
				timestamp: '2000',
				updated_at: String( NOW ),
			},
		] );
	} );

	it( 'joins a flush that is already running', async () => {
		const redis = fakeRedis();
		const store = makeStore( redis );
		store.record( [ { symbol: 'AAPL', price: 1, size: 1, timestamp: 1 } ] );

		const [ first, second ] = await Promise.all( [
			store.flush(),
			store.flush(),
		] );

		assert.equal( first, 1 );
		assert.equal( second, 1 );
		assert.equal( redis.transactions.length, 1 );
	} );
} );
