/**
 * Covers src/config.ts: defaults, validation and symbol parsing.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
	ConfigError,
	DEFAULT_NASDAQ_LISTED_URL,
	loadConfig,
	parseSymbols,
} from '../src/config.ts';

const TOKEN = 'f'.repeat( 64 );

describe( 'loadConfig', () => {
	it( 'applies defaults when only the token is set', () => {
		const config = loadConfig( { MDSM_FEED_TOKEN: TOKEN } );

		assert.equal( config.logLevel, 'info' );
		assert.deepEqual( config.wordpress, {
			url: 'http://wordpress/',
			token: TOKEN,
			timeoutMs: 60_000,
			batchSize: 100,
		} );
		assert.equal( config.companies.sourceUrl, DEFAULT_NASDAQ_LISTED_URL );
		assert.equal( config.companies.intervalMs, 360 * 60_000 );
		assert.equal( config.companies.retryMs, 60_000 );
		assert.equal( config.companies.includeEtfs, false );
		assert.deepEqual( config.redis, {
			host: 'redis',
			port: 6379,
			password: '',
			database: 0,
			keyPrefix: 'mdsm:',
		} );
		assert.equal( config.prices.apiKey, '' );
		assert.deepEqual( config.prices.symbols, [] );
		assert.equal( config.prices.ttlSeconds, 604_800 );
		assert.ok( Object.isFrozen( config.redis ) );
	} );

	it( 'reads every setting', () => {
		const config = loadConfig( {
			MDSM_FEED_TOKEN: TOKEN,
			LOG_LEVEL: 'DEBUG',
			WP_INTERNAL_URL: 'http://mdev-wordpress:8080',
			WP_REQUEST_TIMEOUT_SECONDS: '30',
			COMPANY_SYNC_BATCH_SIZE: '50',
			COMPANY_SYNC_INTERVAL_MINUTES: '60',
			COMPANY_SYNC_RETRY_SECONDS: '10',
			COMPANY_SYNC_INCLUDE_ETFS: 'yes',
			REDIS_HOST: 'mdev-redis',
			REDIS_PORT: '6380',
			REDIS_PASSWORD: 'pw',
			REDIS_DB: '2',
			REDIS_KEY_PREFIX: 'feed:',
			FINNHUB_API_KEY: 'key',
			PRICE_SYMBOLS: 'aapl, msft nvda,AAPL',
			PRICE_FLUSH_MS: '500',
			PRICE_TTL_SECONDS: '3600',
			PRICE_STALE_SECONDS: '30',
		} );

		assert.equal( config.logLevel, 'debug' );
		assert.equal( config.wordpress.url, 'http://mdev-wordpress:8080/' );
		assert.equal( config.wordpress.timeoutMs, 30_000 );
		assert.equal( config.wordpress.batchSize, 50 );
		assert.equal( config.companies.intervalMs, 3_600_000 );
		assert.equal( config.companies.retryMs, 10_000 );
		assert.equal( config.companies.includeEtfs, true );
		assert.equal( config.redis.port, 6380 );
		assert.equal( config.redis.database, 2 );
		assert.equal( config.redis.keyPrefix, 'feed:' );
		assert.deepEqual( config.prices.symbols, [ 'AAPL', 'MSFT', 'NVDA' ] );
		assert.equal( config.prices.flushMs, 500 );
		assert.equal( config.prices.staleMs, 30_000 );
	} );

	it( 'requires a long enough token', () => {
		assert.throws(
			() => loadConfig( { MDSM_FEED_TOKEN: 'short' } ),
			/MDSM_FEED_TOKEN must be at least 32 characters/
		);
		assert.throws( () => loadConfig( {} ), ConfigError );
	} );

	it( 'lists every problem at once', () => {
		try {
			loadConfig( {
				MDSM_FEED_TOKEN: TOKEN,
				COMPANY_SYNC_BATCH_SIZE: '500',
				REDIS_PORT: 'abc',
				WP_INTERNAL_URL: 'ftp://wordpress',
				NASDAQ_LISTED_URL: 'http://insecure.example/list.txt',
				COMPANY_SYNC_INCLUDE_ETFS: 'maybe',
				LOG_LEVEL: 'loud',
				PRICE_SYMBOLS: 'AAPL,$BAD',
			} );
			assert.fail( 'expected a ConfigError' );
		} catch ( error ) {
			assert.ok( error instanceof ConfigError );
			assert.equal( error.problems.length, 7 );
			assert.match( error.message, /COMPANY_SYNC_BATCH_SIZE must be/ );
			assert.match( error.message, /REDIS_PORT must be/ );
			assert.match( error.message, /WP_INTERNAL_URL must be a http:/ );
			assert.match( error.message, /NASDAQ_LISTED_URL must be a https:/ );
			assert.match(
				error.message,
				/PRICE_SYMBOLS has invalid symbols: \$BAD/
			);
		}
	} );

	it( 'caps the number of streamed symbols', () => {
		const symbols = Array.from(
			{ length: 51 },
			( _, index ) => `S${ index }`
		).join( ',' );

		assert.throws(
			() =>
				loadConfig( {
					MDSM_FEED_TOKEN: TOKEN,
					PRICE_SYMBOLS: symbols,
				} ),
			/lists 51 symbols; the limit is PRICE_MAX_SYMBOLS=50/
		);
	} );
} );

describe( 'parseSymbols', () => {
	it( 'splits on commas and spaces, upper-cases and de-duplicates', () => {
		assert.deepEqual( parseSymbols( ' aapl,,MSFT  nvda\naapl ' ), [
			'AAPL',
			'MSFT',
			'NVDA',
		] );
		assert.deepEqual( parseSymbols( '' ), [] );
	} );
} );
