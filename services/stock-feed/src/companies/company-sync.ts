/**
 * Company sync: download the Nasdaq company list and send it to WordPress in
 * batches, once at start-up and then every COMPANY_SYNC_INTERVAL_MINUTES.
 *
 * A failed run (source or WordPress unavailable) is retried after
 * COMPANY_SYNC_RETRY_SECONDS. Runs never overlap. WordPress's side is
 * idempotent, so a run that stopped half-way is simply repeated.
 */

import { setTimeout as sleep } from 'node:timers/promises';

import { backoffDelay } from '../backoff.ts';
import { errorMessage, type Logger } from '../logger.ts';
import { systemTimers, type TimerHandle, type Timers } from '../timers.ts';
import {
	toCompanies,
	type CompanyRecord,
	type SymbolDirectory,
} from './nasdaq-listed.ts';
import {
	SUMMARY_COUNTS,
	WordPressError,
	type SummaryCount,
	type SyncSummary,
	type WordPressClient,
} from './wordpress-client.ts';

/** Attempts per batch before the run is given up. */
export const BATCH_ATTEMPTS = 3;

/** Item errors logged per run; the rest are only counted. */
const MAX_LOGGED_ITEM_ERRORS = 20;

export type SyncTotals = Record< SummaryCount | 'companies', number >;

export interface CompanySyncOptions {
	/** Downloads and parses the company list. */
	fetchSource: () => Promise< SymbolDirectory >;
	wordpress: Pick< WordPressClient, 'syncCompanies' >;
	logger: Logger;
	/** Companies per request. */
	batchSize: number;
	/** Delay between successful runs, in ms. */
	intervalMs: number;
	/** Delay after a failed run, in ms. */
	retryMs: number;
	/** Send ETFs too. */
	includeEtfs?: boolean;
	timers?: Timers;
	/** Resolves after `delayMs`, or rejects once `signal` aborts. */
	wait?: ( delayMs: number, signal: AbortSignal ) => Promise< unknown >;
	/** Jitter source for retries. */
	random?: () => number;
}

export interface CompanySync {
	/** First run now, then on schedule. */
	start: () => void;
	/**
	 * Stop scheduling, cancel retry waits and wait for a run in progress (it
	 * ends after its current request).
	 */
	stop: () => Promise< void >;
	/** One full sync. */
	runOnce: () => Promise< SyncTotals >;
}

/**
 * Split a list into chunks.
 *
 * @param items List.
 * @param size  Chunk size (> 0).
 * @return Chunks in order.
 */
export function chunk< T >( items: readonly T[], size: number ): T[][] {
	const chunks: T[][] = [];
	for ( let start = 0; start < items.length; start += size ) {
		chunks.push( items.slice( start, start + size ) );
	}
	return chunks;
}

/**
 * Create the sync.
 *
 * @param options             Options.
 * @param options.fetchSource
 * @param options.wordpress
 * @param options.logger
 * @param options.batchSize
 * @param options.intervalMs
 * @param options.retryMs
 * @param options.includeEtfs
 * @param options.timers
 * @param options.wait
 * @param options.random
 * @return Sync.
 */
export function createCompanySync( {
	fetchSource,
	wordpress,
	logger,
	batchSize,
	intervalMs,
	retryMs,
	includeEtfs = false,
	timers = systemTimers,
	wait = ( delayMs, signal ) => sleep( delayMs, undefined, { signal } ),
	random = Math.random,
}: CompanySyncOptions ): CompanySync {
	const abort = new AbortController();
	let timer: TimerHandle | null = null;
	let running: Promise< number > | null = null;

	/**
	 * Send one batch, retrying transient failures with backoff.
	 *
	 * @param batch Companies.
	 * @return WordPress's summary.
	 */
	async function sendBatch(
		batch: readonly CompanyRecord[]
	): Promise< SyncSummary > {
		for ( let attempt = 1; ; attempt++ ) {
			try {
				return await wordpress.syncCompanies( batch );
			} catch ( error ) {
				const retryable =
					error instanceof WordPressError && error.retryable;
				if (
					! retryable ||
					attempt >= BATCH_ATTEMPTS ||
					abort.signal.aborted
				) {
					throw error;
				}
				const delayMs = backoffDelay( attempt, {
					baseMs: 2000,
					maxMs: 30_000,
					random,
				} );
				logger.warn( 'Company batch failed; retrying', {
					error: errorMessage( error ),
					attempt,
					retry_in_ms: delayMs,
				} );
				await wait( delayMs, abort.signal );
			}
		}
	}

	async function runOnce(): Promise< SyncTotals > {
		const startedAt = Date.now();
		const { securities, fileCreationTime } = await fetchSource();
		const companies = toCompanies( securities, { includeEtfs } );

		// An empty list means a broken source, never "every company delisted".
		if ( companies.length === 0 ) {
			throw new Error( 'The symbol directory listed no companies.' );
		}

		const totals: SyncTotals = {
			companies: companies.length,
			created: 0,
			updated: 0,
			unchanged: 0,
			skipped: 0,
			failed: 0,
		};
		let loggedErrors = 0;

		for ( const batch of chunk( companies, batchSize ) ) {
			if ( abort.signal.aborted ) {
				break;
			}
			const summary = await sendBatch( batch );

			for ( const key of SUMMARY_COUNTS ) {
				totals[ key ] += summary[ key ];
			}
			for ( const itemError of summary.errors ) {
				if ( loggedErrors++ < MAX_LOGGED_ITEM_ERRORS ) {
					logger.warn( 'WordPress rejected a company', {
						symbol: String( itemError?.symbol ?? '' ),
						error: String( itemError?.message ?? '' ),
					} );
				}
			}
		}

		logger.info( 'Company sync finished', {
			...totals,
			source_created: fileCreationTime,
			duration_ms: Date.now() - startedAt,
		} );

		return totals;
	}

	function schedule( delayMs: number ): void {
		if ( abort.signal.aborted ) {
			return;
		}
		timer = timers.setTimer( tick, delayMs );
	}

	/**
	 * Run, then schedule the next run according to the outcome.
	 *
	 * @return Settles when the next run is scheduled.
	 */
	async function tick(): Promise< void > {
		timer = null;
		running = runOnce().then(
			() => intervalMs,
			( error: unknown ) => {
				if ( ! abort.signal.aborted ) {
					logger.error( 'Company sync failed', {
						error: errorMessage( error ),
						retry_in_ms: retryMs,
					} );
				}
				return retryMs;
			}
		);
		const nextDelayMs = await running;
		running = null;
		schedule( nextDelayMs );
	}

	return {
		start() {
			schedule( 0 );
		},

		async stop() {
			abort.abort();
			if ( timer !== null ) {
				timers.clearTimer( timer );
				timer = null;
			}
			await running;
		},

		runOnce,
	};
}
