/**
 * Covers src/companies/company-sync.ts: batching, retries, totals and
 * scheduling of the company sync.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
	BATCH_ATTEMPTS,
	chunk,
	createCompanySync,
	type CompanySync,
	type CompanySyncOptions,
} from '../../src/companies/company-sync.ts';
import type {
	CompanyRecord,
	Security,
} from '../../src/companies/nasdaq-listed.ts';
import {
	WordPressError,
	type SyncSummary,
} from '../../src/companies/wordpress-client.ts';
import { silentLogger, type LogContext } from '../../src/logger.ts';
import { at, createFakeTimers } from '../helpers.ts';

/**
 * Directory rows for `count` common stocks.
 *
 * @param count Rows.
 * @return Securities.
 */
function securities( count: number ): Security[] {
	return Array.from( { length: count }, ( _, index ) => ( {
		symbol: `S${ index }`,
		securityName: `Company ${ index } - Common Stock`,
		marketCategory: 'Q',
		testIssue: false,
		financialStatus: 'N',
		roundLotSize: 100,
		etf: false,
	} ) );
}

const summaryFor = (
	batch: readonly CompanyRecord[],
	overrides: Partial< SyncSummary > = {}
): SyncSummary => ( {
	created: batch.length,
	updated: 0,
	unchanged: 0,
	skipped: 0,
	failed: 0,
	errors: [],
	...overrides,
} );

/**
 * Sync with fakes; options override the defaults.
 *
 * @param options Overrides; `wordpress` is required.
 * @return Sync.
 */
function makeSync(
	options: Partial< CompanySyncOptions > &
		Pick< CompanySyncOptions, 'wordpress' >
): CompanySync {
	return createCompanySync( {
		fetchSource: async () => ( {
			securities: securities( 5 ),
			fileCreationTime: '1223202614:01',
		} ),
		logger: silentLogger,
		batchSize: 2,
		intervalMs: 3_600_000,
		retryMs: 60_000,
		wait: async () => {},
		random: () => 0,
		...options,
	} );
}

describe( 'chunk', () => {
	it( 'splits into fixed-size chunks with a shorter last one', () => {
		assert.deepEqual( chunk( [ 1, 2, 3, 4, 5 ], 2 ), [
			[ 1, 2 ],
			[ 3, 4 ],
			[ 5 ],
		] );
		assert.deepEqual( chunk( [], 3 ), [] );
	} );
} );

describe( 'createCompanySync runOnce', () => {
	it( 'sends every company in batches and adds up the summaries', async () => {
		const batches: string[][] = [];
		const sync = makeSync( {
			wordpress: {
				syncCompanies: async ( batch ) => {
					batches.push( batch.map( ( company ) => company.symbol ) );
					return summaryFor( batch, {
						created: 1,
						unchanged: batch.length - 1,
					} );
				},
			},
		} );

		const totals = await sync.runOnce();

		assert.deepEqual( batches, [
			[ 'S0', 'S1' ],
			[ 'S2', 'S3' ],
			[ 'S4' ],
		] );
		assert.deepEqual( totals, {
			companies: 5,
			created: 3,
			updated: 0,
			unchanged: 2,
			skipped: 0,
			failed: 0,
		} );
	} );

	it( 'retries a batch after a transient failure', async () => {
		let calls = 0;
		const sync = makeSync( {
			wordpress: {
				syncCompanies: async ( batch ) => {
					calls++;
					if ( calls === 1 ) {
						throw new WordPressError( 'down', { retryable: true } );
					}
					return summaryFor( batch );
				},
			},
		} );

		const totals = await sync.runOnce();

		assert.equal( calls, 4 );
		assert.equal( totals.created, 5 );
	} );

	it( `gives up after ${ BATCH_ATTEMPTS } attempts`, async () => {
		let calls = 0;
		const sync = makeSync( {
			wordpress: {
				syncCompanies: async () => {
					calls++;
					throw new WordPressError( 'down', { retryable: true } );
				},
			},
		} );

		await assert.rejects( sync.runOnce(), /down/ );
		assert.equal( calls, BATCH_ATTEMPTS );
	} );

	it( 'does not retry a rejected token', async () => {
		let calls = 0;
		const sync = makeSync( {
			wordpress: {
				syncCompanies: async () => {
					calls++;
					throw new WordPressError( 'HTTP 401', {
						status: 401,
						retryable: false,
					} );
				},
			},
		} );

		await assert.rejects( sync.runOnce(), /HTTP 401/ );
		assert.equal( calls, 1 );
	} );

	it( 'refuses an empty company list instead of syncing nothing', async () => {
		let calls = 0;
		const sync = makeSync( {
			fetchSource: async () => ( {
				securities: [],
				fileCreationTime: 'x',
			} ),
			wordpress: {
				syncCompanies: async ( batch ) => {
					calls++;
					return summaryFor( batch );
				},
			},
		} );

		await assert.rejects( sync.runOnce(), /listed no companies/ );
		assert.equal( calls, 0 );
	} );

	it( 'logs rejected companies', async () => {
		const warnings: Array< { message: string; context?: LogContext } > = [];
		const sync = makeSync( {
			logger: {
				...silentLogger,
				warn: ( message, context ) => {
					warnings.push( { message, context } );
				},
			},
			wordpress: {
				syncCompanies: async ( batch ) =>
					summaryFor( batch, {
						created: batch.length - 1,
						failed: 1,
						errors: [
							{
								index: 0,
								symbol: at( batch, 0 ).symbol,
								message: 'bad',
							},
						],
					} ),
			},
		} );

		const totals = await sync.runOnce();

		assert.equal( totals.failed, 3 );
		assert.equal( warnings.length, 3 );
		assert.deepEqual( at( warnings, 0 ).context, {
			symbol: 'S0',
			error: 'bad',
		} );
	} );
} );

describe( 'createCompanySync scheduling', () => {
	it( 'runs at once, then every interval', async () => {
		const timers = createFakeTimers();
		const sync = makeSync( {
			timers,
			wordpress: {
				syncCompanies: async ( batch ) => summaryFor( batch ),
			},
		} );

		sync.start();
		assert.equal( timers.scheduled.length, 1 );
		assert.equal( at( timers.scheduled, 0 ).delayMs, 0 );

		await timers.runFirst( 0 );

		assert.equal( timers.scheduled.length, 2 );
		assert.equal( at( timers.scheduled, 1 ).delayMs, 3_600_000 );
	} );

	it( 'retries a failed run after the retry delay', async () => {
		const timers = createFakeTimers();
		const sync = makeSync( {
			timers,
			fetchSource: async () => {
				throw new Error( 'source down' );
			},
			wordpress: { syncCompanies: async () => summaryFor( [] ) },
		} );

		sync.start();
		await timers.runFirst( 0 );

		assert.equal( at( timers.scheduled, 1 ).delayMs, 60_000 );
	} );

	it( 'stop() cancels the next run', async () => {
		const timers = createFakeTimers();
		const sync = makeSync( {
			timers,
			wordpress: {
				syncCompanies: async ( batch ) => summaryFor( batch ),
			},
		} );

		sync.start();
		await sync.stop();

		assert.equal( at( timers.scheduled, 0 ).cleared, true );
	} );

	it( 'stop() during a run lets it finish and schedules nothing more', async () => {
		const timers = createFakeTimers();
		let release: () => void = () => {};
		const gate = new Promise< void >( ( resolve ) => {
			release = resolve;
		} );
		const sync = makeSync( {
			timers,
			wordpress: {
				syncCompanies: async ( batch ) => {
					await gate;
					return summaryFor( batch );
				},
			},
		} );

		sync.start();
		const run = timers.runFirst( 0 );
		await new Promise( ( resolve ) => setImmediate( resolve ) );
		const stopped = sync.stop();
		release();
		await Promise.all( [ run, stopped ] );

		assert.equal( timers.scheduled.length, 1 );
	} );
} );
