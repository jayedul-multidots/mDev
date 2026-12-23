/**
 * Composition root: wires the company sync and the price stream from the
 * configuration. Kept free of process-level concerns (signals, exit codes,
 * environment) so it can be tested with fakes; see index.ts for those.
 */

import { createCompanySync } from './companies/company-sync.ts';
import { fetchNasdaqListed } from './companies/nasdaq-listed.ts';
import { createWordPressClient } from './companies/wordpress-client.ts';
import type { Config, RedisConfig } from './config.ts';
import { errorMessage, type Logger } from './logger.ts';
import { createFinnhubProvider } from './prices/finnhub.ts';
import {
	createPriceStore,
	type PriceRedis,
	type PriceStore,
} from './prices/price-store.ts';
import {
	createPriceStream,
	type PriceSocketConstructor,
	type PriceStream,
} from './prices/price-stream.ts';

/** The part of a Redis client the app uses; a node-redis client fits. */
export interface FeedRedis extends PriceRedis {
	on: ( event: 'error', listener: ( error: Error ) => void ) => unknown;
	connect: () => Promise< unknown >;
	close: () => Promise< void >;
	readonly isOpen: boolean;
	readonly isReady: boolean;
}

export interface AppOptions {
	config: Config;
	logger: Logger;
	/** Returns a client, not yet connected, for config.redis. */
	createRedis: ( config: RedisConfig ) => FeedRedis;
	fetch?: typeof fetch;
	WebSocket?: PriceSocketConstructor;
}

export interface App {
	/** Whether start() streams prices (API key and symbols configured). */
	readonly pricesEnabled: boolean;
	/** Start the company sync and, when configured, the price stream. */
	start: () => void;
	/** Stop everything, writing prices still in memory first. */
	stop: () => Promise< void >;
}

/**
 * Create the application.
 *
 * @param options             Options.
 * @param options.config
 * @param options.logger
 * @param options.createRedis
 * @param options.fetch
 * @param options.WebSocket
 * @return App.
 */
export function createApp( {
	config,
	logger,
	createRedis,
	fetch: fetchImpl = globalThis.fetch,
	WebSocket: WebSocketImpl = globalThis.WebSocket,
}: AppOptions ): App {
	const wordpress = createWordPressClient( {
		url: config.wordpress.url,
		token: config.wordpress.token,
		timeoutMs: config.wordpress.timeoutMs,
		fetch: fetchImpl,
	} );

	const companySync = createCompanySync( {
		fetchSource: () =>
			fetchNasdaqListed( {
				url: config.companies.sourceUrl,
				timeoutMs: config.companies.fetchTimeoutMs,
				fetch: fetchImpl,
			} ),
		wordpress,
		logger,
		batchSize: config.wordpress.batchSize,
		intervalMs: config.companies.intervalMs,
		retryMs: config.companies.retryMs,
		includeEtfs: config.companies.includeEtfs,
	} );

	let disabledReason = '';
	if ( config.prices.apiKey === '' ) {
		disabledReason = 'FINNHUB_API_KEY is not set';
	} else if ( config.prices.symbols.length === 0 ) {
		disabledReason = 'PRICE_SYMBOLS is empty';
	}
	const pricesEnabled = disabledReason === '';

	let redis: FeedRedis | null = null;
	let store: PriceStore | null = null;
	let stream: PriceStream | null = null;
	let flushInterval: ReturnType< typeof setInterval > | null = null;

	return {
		pricesEnabled,

		start() {
			logger.info( 'Starting stock feed', {
				wordpress: wordpress.endpoint,
				company_sync_interval_minutes:
					config.companies.intervalMs / 60_000,
				price_symbols: pricesEnabled ? config.prices.symbols.length : 0,
			} );
			companySync.start();

			if ( ! pricesEnabled ) {
				logger.warn( `Price streaming is off: ${ disabledReason }.` );
				return;
			}

			const client = createRedis( config.redis );
			redis = client;
			client.on( 'error', ( error ) => {
				logger.warn( 'Redis connection error', {
					error: errorMessage( error ),
				} );
			} );
			client.connect().catch( ( error: unknown ) => {
				logger.error( 'Redis connection failed', {
					error: errorMessage( error ),
				} );
			} );

			const priceStore = createPriceStore( {
				redis: client,
				keyPrefix: config.redis.keyPrefix,
				ttlSeconds: config.prices.ttlSeconds,
				logger,
			} );
			store = priceStore;
			stream = createPriceStream( {
				provider: createFinnhubProvider( config.prices.apiKey ),
				symbols: config.prices.symbols,
				onTicks: priceStore.record,
				logger,
				staleMs: config.prices.staleMs,
				WebSocket: WebSocketImpl,
			} );
			stream.start();
			flushInterval = setInterval( () => {
				void priceStore.flush();
			}, config.prices.flushMs );
		},

		async stop() {
			stream?.stop();
			if ( flushInterval !== null ) {
				clearInterval( flushInterval );
				flushInterval = null;
			}
			await companySync.stop();
			if ( store && redis?.isReady ) {
				await store.flush();
			}
			if ( redis?.isOpen ) {
				await redis.close();
			}
		},
	};
}
