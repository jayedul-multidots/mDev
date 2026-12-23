/**
 * Price store: the latest trade per symbol, in Redis.
 *
 * Trades can arrive many times a second, so `record()` only keeps the newest
 * tick per symbol in memory and `flush()` writes them in one MULTI round trip
 * (called every PRICE_FLUSH_MS). A failed write keeps the ticks for the next
 * flush.
 *
 * Keys (prefix REDIS_KEY_PREFIX, default "mdsm:"):
 *
 *   <prefix>price:<SYMBOL>  hash   symbol, price, size, timestamp (trade time,
 *                                  ms since epoch), updated_at (write time, ms)
 *                                  Expires PRICE_TTL_SECONDS after the last trade.
 *   <prefix>prices          zset   member: symbol, score: last trade time (ms).
 *                                  Index of symbols with a stored price; entries
 *                                  older than the TTL are trimmed on each flush.
 *
 * Read with e.g. `HGETALL mdsm:price:AAPL` or `ZREVRANGE mdsm:prices 0 -1`.
 */

import { errorMessage, type Logger } from '../logger.ts';
import type { Tick } from './types.ts';

/** The MULTI commands the store queues; a node-redis multi() fits. */
export interface PriceTransaction {
	hSet: ( key: string, value: Record< string, string > ) => unknown;
	expire: ( key: string, seconds: number ) => unknown;
	zAdd: ( key: string, member: { score: number; value: string } ) => unknown;
	zRemRangeByScore: ( key: string, min: string, max: string ) => unknown;
	exec: () => Promise< unknown >;
}

/** The part of a Redis client the store uses; a node-redis client fits. */
export interface PriceRedis {
	multi: () => PriceTransaction;
}

export interface PriceStoreOptions {
	redis: PriceRedis;
	keyPrefix: string;
	/** Lifetime of a price after its last trade, in seconds. */
	ttlSeconds: number;
	logger: Logger;
	/** Returns the current time in ms. */
	now?: () => number;
}

export interface PriceStore {
	/** Keep ticks for the next flush (only the newest per symbol). */
	record: ( ticks: readonly Tick[] ) => void;
	/**
	 * Write pending ticks; a call during a write joins it instead of starting
	 * a second one. Resolves to the number of symbols written (0 on failure).
	 */
	flush: () => Promise< number >;
	/** Symbols waiting to be written. */
	pendingCount: () => number;
	priceKey: ( symbol: string ) => string;
	readonly indexKey: string;
}

/**
 * Create the store.
 *
 * @param options            Options.
 * @param options.redis
 * @param options.keyPrefix
 * @param options.ttlSeconds
 * @param options.logger
 * @param options.now
 * @return Store.
 */
export function createPriceStore( {
	redis,
	keyPrefix,
	ttlSeconds,
	logger,
	now = Date.now,
}: PriceStoreOptions ): PriceStore {
	const pending = new Map< string, Tick >();
	const indexKey = `${ keyPrefix }prices`;
	const priceKey = ( symbol: string ): string =>
		`${ keyPrefix }price:${ symbol }`;
	let flushing: Promise< number > | null = null;

	/**
	 * Keep a tick unless a newer one for its symbol is already pending.
	 *
	 * @param tick Tick.
	 */
	function keepNewest( tick: Tick ): void {
		const current = pending.get( tick.symbol );
		if ( ! current || tick.timestamp >= current.timestamp ) {
			pending.set( tick.symbol, tick );
		}
	}

	async function write(): Promise< number > {
		if ( pending.size === 0 ) {
			return 0;
		}

		const batch = [ ...pending.values() ];
		pending.clear();
		const writtenAt = now();

		const multi = redis.multi();
		for ( const tick of batch ) {
			const key = priceKey( tick.symbol );
			multi.hSet( key, {
				symbol: tick.symbol,
				price: String( tick.price ),
				size: String( tick.size ),
				timestamp: String( tick.timestamp ),
				updated_at: String( writtenAt ),
			} );
			multi.expire( key, ttlSeconds );
			multi.zAdd( indexKey, {
				score: tick.timestamp,
				value: tick.symbol,
			} );
		}
		multi.zRemRangeByScore(
			indexKey,
			'-inf',
			`(${ writtenAt - ttlSeconds * 1000 }`
		);

		try {
			await multi.exec();
			return batch.length;
		} catch ( error ) {
			// Put them back, unless newer ticks arrived meanwhile.
			batch.forEach( keepNewest );
			logger.warn(
				'Writing prices to Redis failed; retrying next flush',
				{
					error: errorMessage( error ),
					symbols: batch.length,
				}
			);
			return 0;
		}
	}

	return {
		record( ticks ) {
			ticks.forEach( keepNewest );
		},

		flush() {
			if ( flushing === null ) {
				flushing = write().finally( () => {
					flushing = null;
				} );
			}
			return flushing;
		},

		pendingCount() {
			return pending.size;
		},

		priceKey,
		indexKey,
	};
}
