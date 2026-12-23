<?php
/**
 * Covers MDSM\Companies\CompanyImporter and MDSM\Companies\ImportResult.
 *
 * @package MDSM\Tests
 */

declare( strict_types=1 );

namespace MDSM\Tests\Unit\Companies;

use Brain\Monkey;
use Brain\Monkey\Filters;
use Brain\Monkey\Functions;
use MDSM\Companies\Company;
use MDSM\Companies\CompanyImporter;
use MDSM\Companies\ImportResult;
use MDSM\Tests\Support\InMemoryCompanyStore;
use PHPUnit\Framework\TestCase;

/**
 * The importer creates new companies, updates changed ones (the title only
 * when the listed name changed), touches unchanged ones, leaves trashed ones
 * alone, and reports duplicates and storage failures per record.
 */
final class CompanyImporterTest extends TestCase {

	private const SYNCED_AT = 1_766_000_000;

	/**
	 * In-memory storage.
	 *
	 * @var InMemoryCompanyStore
	 */
	private InMemoryCompanyStore $store;

	/**
	 * Set up Brain Monkey and an empty store.
	 */
	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();
		Functions\stubTranslationFunctions();
		Functions\stubs(
			[
				'sanitize_text_field' => static fn ( string $value ): string => trim( strip_tags( $value ) ),
			]
		);
		$this->store = new InMemoryCompanyStore();
	}

	/**
	 * Tear down Brain Monkey.
	 */
	protected function tearDown(): void {
		Monkey\tearDown();
		parent::tearDown();
	}

	/**
	 * Company used by the tests.
	 *
	 * @param string $symbol   Symbol.
	 * @param string $name     Name.
	 * @param string $status   Financial status.
	 * @return Company
	 */
	private static function company( string $symbol, string $name = '', string $status = 'N' ): Company {
		return new Company( $symbol, '' === $name ? "{$symbol} Inc." : $name, "{$symbol} Inc. - Common Stock", 'NASDAQ', 'Q', $status, 100 );
	}

	/**
	 * Import into the store.
	 *
	 * @param array<int, Company> $companies Companies by request position.
	 * @param ImportResult|null   $result    Result to start from.
	 * @return array<string, mixed> Result as array.
	 */
	private function import( array $companies, ?ImportResult $result = null ): array {
		return ( new CompanyImporter( $this->store ) )
			->import( $companies, self::SYNCED_AT, $result ?? new ImportResult() )
			->to_array();
	}

	/**
	 * New, changed, renamed, unchanged and trashed companies each get their
	 * own treatment, with one lookup for the whole batch.
	 */
	public function test_handles_each_case(): void {
		$changed   = $this->store->seed( self::company( 'CHG' ) );
		$renamed   = $this->store->seed( self::company( 'REN', 'Old Name Inc.' ) );
		$unchanged = $this->store->seed( self::company( 'SAME' ) );
		$this->store->seed( self::company( 'BIN' ), 'trash' );
		$this->store->titles[ $changed ] = 'Edited Title';

		$result = $this->import(
			[
				self::company( 'NEW' ),
				self::company( 'CHG', '', 'D' ),
				self::company( 'REN', 'New Name Inc.' ),
				self::company( 'SAME' ),
				self::company( 'BIN', 'Changed Inc.' ),
			]
		);

		self::assertSame(
			[
				'created'   => 1,
				'updated'   => 2,
				'unchanged' => 1,
				'skipped'   => 1,
				'failed'    => 0,
				'errors'    => [],
			],
			$result
		);
		self::assertSame(
			[
				'insert:NEW:publish',
				'update:CHG:meta',
				'update:REN:title',
				"touch:{$unchanged}:" . self::SYNCED_AT,
			],
			$this->store->log
		);
		self::assertSame( [ [ 'NEW', 'CHG', 'REN', 'SAME', 'BIN' ] ], $this->store->lookups );
		// A hand-edited title survives a data change that keeps the listed name.
		self::assertSame( 'Edited Title', $this->store->titles[ $changed ] );
		self::assertSame( 'New Name Inc.', $this->store->titles[ $renamed ] );
	}

	/**
	 * Importing the same batch twice only moves the sync time.
	 */
	public function test_is_idempotent(): void {
		$batch = [ self::company( 'AAA' ), self::company( 'BBB' ) ];

		$this->import( $batch );
		$second = $this->import( $batch );

		self::assertSame( 0, $second['created'] );
		self::assertSame( 2, $second['unchanged'] );
		self::assertCount( 2, $this->store->companies );
	}

	/**
	 * A symbol repeated within a batch is imported once and reported once.
	 */
	public function test_reports_duplicate_symbol(): void {
		$result = $this->import(
			[
				0 => self::company( 'DUP' ),
				1 => self::company( 'DUP', 'Other Inc.' ),
			]
		);

		self::assertSame( 1, $result['created'] );
		self::assertSame( 1, $result['failed'] );
		self::assertSame(
			[
				[
					'index'   => 1,
					'symbol'  => 'DUP',
					'message' => 'The symbol appears twice in this batch.',
				],
			],
			$result['errors']
		);
	}

	/**
	 * A storage failure fails that record only.
	 */
	public function test_reports_storage_failure_and_continues(): void {
		$this->store->failing = [ 'BAD' ];

		$result = $this->import( [ 0 => self::company( 'BAD' ), 1 => self::company( 'OK' ) ] );

		self::assertSame( 1, $result['created'] );
		self::assertSame( 1, $result['failed'] );
		self::assertSame( 'Could not insert the post into the database.', $result['errors'][0]['message'] );
	}

	/**
	 * Earlier failures in the given result are kept and counted.
	 */
	public function test_adds_to_existing_result(): void {
		$result = new ImportResult();
		$result->failed( 0, '<b>X$</b>', 'The symbol is missing or invalid.' );

		$summary = $this->import( [ 1 => self::company( 'OK' ) ], $result );

		self::assertSame( 1, $summary['created'] );
		self::assertSame( 1, $summary['failed'] );
		self::assertSame( 'X$', $summary['errors'][0]['symbol'] );
	}

	/**
	 * The filter can make new companies drafts; an unknown status falls
	 * back to publish.
	 */
	public function test_new_post_status_filter(): void {
		Filters\expectApplied( 'mdsm_company_sync_post_status' )->once()->with( 'publish' )->andReturn( 'draft' );
		$this->import( [ self::company( 'DRA' ) ] );

		Filters\expectApplied( 'mdsm_company_sync_post_status' )->once()->andReturn( 'trash' );
		$this->import( [ self::company( 'PUB' ) ] );

		self::assertSame( [ 'insert:DRA:draft', 'insert:PUB:publish' ], $this->store->log );
	}

	/**
	 * An empty batch touches nothing.
	 */
	public function test_empty_batch(): void {
		self::assertSame( 0, $this->import( [] )['created'] );
		self::assertSame( [], $this->store->lookups );
	}
}
