/**
 * Covers src/app.ts: which parts start for a given configuration, and a
 * clean stop.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createApp, type FeedRedis } from '../src/app.ts';
import { loadConfig, type RedisConfig } from '../src/config.ts';
import { silentLogger } from '../src/logger.ts';
import type { PriceTransaction } from '../src/prices/price-store.ts';
import type { PriceSocket } from '../src/prices/price-stream.ts';

const TOKEN = 'f'.repeat( 64 );

/** node-redis fake that tracks its lifecycle. */
class FakeRedis implements FeedRedis {
	connected = false;
	closed = false;
	isOpen = false;
	isReady = false;
	errorListener: ( ( error: Error ) => void ) | null = null;

	on = ( _event: 'error', listener: ( error: Error ) => void ): void => {
		this.errorListener = listener;
	};

	connect = async (): Promise< void > => {
		this.connected = true;
		this.isOpen = true;
		this.isReady = true;
	};

	close = async (): Promise< void > => {
		this.closed = true;
		this.isOpen = false;
		this.isReady = false;
	};

	multi = (): PriceTransaction => {
		throw new Error( 'not expected' );
	};
}

/** WebSocket fake that records the URLs it was opened with. */
class FakeWebSocket extends EventTarget implements PriceSocket {
	static urls: string[] = [];

	binaryType = 'blob';

	/**
	 * @param url Connection URL.
	 */
	constructor( url: string ) {
		super();
		FakeWebSocket.urls.push( url );
	}

	send = (): void => {};

	close = (): void => {};
}

// The company sync's first run fails fast and waits for its retry timer.
const unavailable: typeof fetch = async () =>
	new Response( '', { status: 503 } );

describe( 'createApp', () => {
	it( 'leaves prices off without an API key', async () => {
		let redisCreated = false;
		const app = createApp( {
			config: loadConfig( {
				MDSM_FEED_TOKEN: TOKEN,
				PRICE_SYMBOLS: 'AAPL',
			} ),
			logger: silentLogger,
			createRedis: () => {
				redisCreated = true;
				return new FakeRedis();
			},
			fetch: unavailable,
		} );

		app.start();
		await app.stop();

		assert.equal( app.pricesEnabled, false );
		assert.equal( redisCreated, false );
	} );

	it( 'streams prices into Redis when configured, and closes Redis on stop', async () => {
		FakeWebSocket.urls = [];
		const redis = new FakeRedis();
		let redisConfig: RedisConfig | undefined;
		const app = createApp( {
			config: loadConfig( {
				MDSM_FEED_TOKEN: TOKEN,
				FINNHUB_API_KEY: 'key',
				PRICE_SYMBOLS: 'AAPL,MSFT',
				REDIS_HOST: 'mdev-redis',
			} ),
			logger: silentLogger,
			createRedis: ( options ) => {
				redisConfig = options;
				return redis;
			},
			fetch: unavailable,
			WebSocket: FakeWebSocket,
		} );

		app.start();
		await app.stop();

		assert.equal( app.pricesEnabled, true );
		assert.equal( redisConfig?.host, 'mdev-redis' );
		assert.equal( redis.connected, true );
		assert.equal( typeof redis.errorListener, 'function' );
		assert.deepEqual( FakeWebSocket.urls, [
			'wss://ws.finnhub.io/?token=key',
		] );
		assert.equal( redis.closed, true );
	} );
} );
