/**
 * stock-feed entry point.
 *
 * 1. Downloads the Nasdaq company list at start-up and on a schedule, and
 *    sends it to WordPress (mdev-stock-market's REST route), which creates or
 *    updates one `mdsm-company` post per company with its data as post meta.
 * 2. Streams trades for PRICE_SYMBOLS from Finnhub over a WebSocket and keeps
 *    the latest price per symbol in Redis.
 *
 * Configuration comes from the environment (see .env.example, "Stock feed").
 * SIGTERM/SIGINT stop it cleanly (docker compose stop).
 */

import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';

import { createClient } from 'redis';

import { createApp, type FeedRedis } from './app.ts';
import {
	ConfigError,
	loadConfig,
	type Config,
	type RedisConfig,
} from './config.ts';
import { createLogger, errorMessage } from './logger.ts';

/** Hard limit for a clean shutdown; Docker sends SIGKILL after 10 s. */
const SHUTDOWN_TIMEOUT_MS = 8000;

/**
 * Time a connection gets per resolved address before Node tries the next one
 * (fetch and WebSocket both connect through node:net). Node's default, 250 ms,
 * is shorter than a TCP handshake on slower links: Docker Desktop reaches
 * nasdaqtrader.com in ~310 ms, so the IPv4 attempt was abandoned and the
 * IPv6 one (no IPv6 route in Docker) failed, giving up in 0.3 s.
 */
const CONNECT_ATTEMPT_TIMEOUT_MS = 2000;

/**
 * node-redis client for the configured server. Commands fail at once while
 * disconnected (no offline queue), so the price store keeps its ticks and
 * retries instead of piling commands up.
 *
 * @param redisConfig config.redis.
 * @return Client, not yet connected.
 */
function createRedis( redisConfig: RedisConfig ): FeedRedis {
	return createClient( {
		socket: {
			host: redisConfig.host,
			port: redisConfig.port,
			connectTimeout: 10_000,
			reconnectStrategy: ( retries: number ) =>
				Math.min( 1000 * 2 ** retries, 30_000 ),
		},
		password:
			redisConfig.password === '' ? undefined : redisConfig.password,
		database: redisConfig.database,
		disableOfflineQueue: true,
	} );
}

/**
 * Read the configuration, or log every problem and exit.
 *
 * @return Configuration.
 */
function configOrExit(): Config {
	try {
		return loadConfig();
	} catch ( error ) {
		createLogger().error( 'Invalid configuration', {
			error: errorMessage( error ),
			problems: error instanceof ConfigError ? error.problems : undefined,
		} );
		return process.exit( 1 );
	}
}

setDefaultAutoSelectFamilyAttemptTimeout( CONNECT_ATTEMPT_TIMEOUT_MS );

const config = configOrExit();
const logger = createLogger( { level: config.logLevel } );
const app = createApp( { config, logger, createRedis } );

let stopping = false;

/**
 * @param signal Signal name.
 */
async function shutdown( signal: NodeJS.Signals ): Promise< void > {
	if ( stopping ) {
		return;
	}
	stopping = true;
	logger.info( 'Shutting down', { signal } );

	const timeout = setTimeout( () => {
		logger.error( 'Shutdown timed out' );
		process.exit( 1 );
	}, SHUTDOWN_TIMEOUT_MS );
	timeout.unref();

	try {
		await app.stop();
		process.exit( 0 );
	} catch ( error ) {
		logger.error( 'Shutdown failed', { error: errorMessage( error ) } );
		process.exit( 1 );
	}
}

process.once( 'SIGTERM', ( signal ) => void shutdown( signal ) );
process.once( 'SIGINT', ( signal ) => void shutdown( signal ) );

app.start();
