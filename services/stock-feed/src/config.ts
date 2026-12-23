/**
 * Service configuration, read once from the environment at start-up.
 * docker-compose.yml passes the values from the project's `.env`; no secret
 * has a default here.
 */

import { LOG_LEVELS, isLogLevel, type LogLevel } from './logger.ts';

export const DEFAULT_NASDAQ_LISTED_URL =
	'https://www.nasdaqtrader.com/dynamic/SymDir/nasdaqlisted.txt';

/** Shortest accepted MDSM_FEED_TOKEN; WordPress enforces the same minimum. */
export const MIN_TOKEN_LENGTH = 32;

/** Most companies per WordPress request; the REST route rejects more. */
export const MAX_BATCH_SIZE = 100;

/** A ticker: a letter, then letters, digits, dots or dashes (10 at most). */
export const SYMBOL_PATTERN = /^[A-Z][A-Z0-9.-]{0,9}$/;

export interface WordPressConfig {
	/** Base URL on the private network, e.g. http://wordpress/. */
	readonly url: string;
	/** Shared secret for the company sync route. */
	readonly token: string;
	readonly timeoutMs: number;
	readonly batchSize: number;
}

export interface CompaniesConfig {
	readonly sourceUrl: string;
	readonly fetchTimeoutMs: number;
	readonly intervalMs: number;
	readonly retryMs: number;
	readonly includeEtfs: boolean;
}

export interface RedisConfig {
	readonly host: string;
	readonly port: number;
	/** "" for none. */
	readonly password: string;
	readonly database: number;
	readonly keyPrefix: string;
}

export interface PricesConfig {
	/** Finnhub API key; "" turns price streaming off. */
	readonly apiKey: string;
	readonly symbols: readonly string[];
	readonly flushMs: number;
	readonly ttlSeconds: number;
	readonly staleMs: number;
}

export interface Config {
	readonly logLevel: LogLevel;
	readonly wordpress: WordPressConfig;
	readonly companies: CompaniesConfig;
	readonly redis: RedisConfig;
	readonly prices: PricesConfig;
}

export type Environment = Readonly< Record< string, string | undefined > >;

/**
 * Invalid or missing configuration; the message lists every problem.
 */
export class ConfigError extends Error {
	readonly problems: readonly string[];

	/**
	 * @param problems One sentence per problem.
	 */
	constructor( problems: readonly string[] ) {
		super( problems.join( ' ' ) );
		this.name = 'ConfigError';
		this.problems = problems;
	}
}

/**
 * Split a comma or whitespace separated symbol list: upper-cased, without
 * duplicates, in the given order.
 *
 * @param value Raw list, e.g. "aapl, MSFT NVDA".
 * @return Symbols.
 */
export function parseSymbols( value: string ): string[] {
	const symbols = value
		.split( /[\s,]+/ )
		.map( ( symbol ) => symbol.trim().toUpperCase() )
		.filter( Boolean );

	return [ ...new Set( symbols ) ];
}

/**
 * Read and validate the configuration.
 *
 * @param  env Environment (process.env).
 * @return Frozen configuration.
 * @throws {ConfigError} When any value is missing or invalid.
 */
export function loadConfig( env: Environment = process.env ): Config {
	const problems: string[] = [];

	const read = ( name: string, fallback = '' ): string => {
		const value = ( env[ name ] ?? '' ).trim();
		return value === '' ? fallback : value;
	};

	const integer = (
		name: string,
		fallback: number,
		min: number,
		max: number
	): number => {
		const raw = read( name );
		if ( raw === '' ) {
			return fallback;
		}
		const value = Number( raw );
		if ( ! Number.isInteger( value ) || value < min || value > max ) {
			problems.push(
				`${ name } must be a whole number from ${ min } to ${ max } (got "${ raw }").`
			);
			return fallback;
		}
		return value;
	};

	const boolean = ( name: string, fallback: boolean ): boolean => {
		const raw = read( name ).toLowerCase();
		if ( raw === '' ) {
			return fallback;
		}
		if ( [ '1', 'true', 'yes', 'on' ].includes( raw ) ) {
			return true;
		}
		if ( [ '0', 'false', 'no', 'off' ].includes( raw ) ) {
			return false;
		}
		problems.push( `${ name } must be true or false (got "${ raw }").` );
		return fallback;
	};

	const url = (
		name: string,
		fallback: string,
		protocols: readonly string[]
	): string => {
		const raw = read( name, fallback );
		try {
			const parsed = new URL( raw );
			if ( protocols.includes( parsed.protocol ) ) {
				return parsed.href;
			}
		} catch {
			// Reported below.
		}
		problems.push(
			`${ name } must be a ${ protocols.join( ' or ' ) } URL (got "${ raw }").`
		);
		return fallback;
	};

	const rawLogLevel = read( 'LOG_LEVEL', 'info' ).toLowerCase();
	let logLevel: LogLevel = 'info';
	if ( isLogLevel( rawLogLevel ) ) {
		logLevel = rawLogLevel;
	} else {
		problems.push(
			`LOG_LEVEL must be one of ${ LOG_LEVELS.join( ', ' ) } (got "${ rawLogLevel }").`
		);
	}

	// Shared secret for WordPress's company sync route (X-MDSM-Feed-Token).
	const token = read( 'MDSM_FEED_TOKEN' );
	if ( token.length < MIN_TOKEN_LENGTH ) {
		problems.push(
			`MDSM_FEED_TOKEN must be at least ${ MIN_TOKEN_LENGTH } characters (generate one with: openssl rand -hex 32).`
		);
	}

	const symbols = parseSymbols( read( 'PRICE_SYMBOLS' ) );
	const invalidSymbols = symbols.filter(
		( symbol ) => ! SYMBOL_PATTERN.test( symbol )
	);
	if ( invalidSymbols.length > 0 ) {
		problems.push(
			`PRICE_SYMBOLS has invalid symbols: ${ invalidSymbols.join( ', ' ) }.`
		);
	}
	const maxSymbols = integer( 'PRICE_MAX_SYMBOLS', 50, 1, 1000 );
	if ( symbols.length > maxSymbols ) {
		problems.push(
			`PRICE_SYMBOLS lists ${ symbols.length } symbols; the limit is PRICE_MAX_SYMBOLS=${ maxSymbols } (Finnhub's free plan streams 50).`
		);
	}

	const config: Config = {
		logLevel,
		wordpress: {
			url: url( 'WP_INTERNAL_URL', 'http://wordpress/', [
				'http:',
				'https:',
			] ),
			token,
			timeoutMs:
				integer( 'WP_REQUEST_TIMEOUT_SECONDS', 60, 5, 300 ) * 1000,
			batchSize: integer(
				'COMPANY_SYNC_BATCH_SIZE',
				MAX_BATCH_SIZE,
				1,
				MAX_BATCH_SIZE
			),
		},
		companies: {
			sourceUrl: url( 'NASDAQ_LISTED_URL', DEFAULT_NASDAQ_LISTED_URL, [
				'https:',
			] ),
			fetchTimeoutMs: 30_000,
			intervalMs:
				integer( 'COMPANY_SYNC_INTERVAL_MINUTES', 360, 5, 10_080 ) *
				60_000,
			retryMs:
				integer( 'COMPANY_SYNC_RETRY_SECONDS', 60, 5, 3600 ) * 1000,
			includeEtfs: boolean( 'COMPANY_SYNC_INCLUDE_ETFS', false ),
		},
		redis: {
			host: read( 'REDIS_HOST', 'redis' ),
			port: integer( 'REDIS_PORT', 6379, 1, 65_535 ),
			password: read( 'REDIS_PASSWORD' ),
			database: integer( 'REDIS_DB', 0, 0, 15 ),
			keyPrefix: read( 'REDIS_KEY_PREFIX', 'mdsm:' ),
		},
		prices: {
			apiKey: read( 'FINNHUB_API_KEY' ),
			symbols,
			flushMs: integer( 'PRICE_FLUSH_MS', 1000, 100, 60_000 ),
			ttlSeconds: integer(
				'PRICE_TTL_SECONDS',
				7 * 24 * 3600,
				60,
				30 * 24 * 3600
			),
			staleMs: integer( 'PRICE_STALE_SECONDS', 120, 10, 3600 ) * 1000,
		},
	};

	if ( problems.length > 0 ) {
		throw new ConfigError( problems );
	}

	return deepFreeze( config );
}

/**
 * Freeze an object and every object it holds.
 *
 * @param value Object to freeze.
 * @return The same object, frozen.
 */
function deepFreeze< T extends object >( value: T ): T {
	for ( const child of Object.values( value ) ) {
		if ( child && typeof child === 'object' ) {
			deepFreeze( child );
		}
	}
	Object.freeze( value );
	return value;
}
