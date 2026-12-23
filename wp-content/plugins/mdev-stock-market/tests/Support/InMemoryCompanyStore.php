<?php
/**
 * In-memory company storage for unit tests.
 *
 * @package MDSM\Tests
 */

declare( strict_types=1 );

namespace MDSM\Tests\Support;

use MDSM\Companies\Company;
use MDSM\Companies\CompanyMeta;
use MDSM\Companies\CompanyStore;
use MDSM\Companies\StoredCompany;
use RuntimeException;

/**
 * CompanyStore backed by arrays; records every write.
 */
final class InMemoryCompanyStore implements CompanyStore {

	/**
	 * Stored companies by symbol.
	 *
	 * @var array<string, StoredCompany>
	 */
	public array $companies = [];

	/**
	 * Post titles by post ID.
	 *
	 * @var array<int, string>
	 */
	public array $titles = [];

	/**
	 * Write log: "insert:AAPL:publish", "update:AAPL:title", "touch:7", ...
	 *
	 * @var list<string>
	 */
	public array $log = [];

	/**
	 * Symbols whose insert fails.
	 *
	 * @var list<string>
	 */
	public array $failing = [];

	/**
	 * Symbols passed to find_by_symbols(), per call.
	 *
	 * @var list<list<string>>
	 */
	public array $lookups = [];

	/**
	 * Next post ID.
	 *
	 * @var int
	 */
	private int $next_id = 100;

	/**
	 * Add an existing company.
	 *
	 * @param Company $company   Company.
	 * @param string  $status    Post status.
	 * @param int     $synced_at Last sync time.
	 * @return int Post ID.
	 */
	public function seed( Company $company, string $status = 'publish', int $synced_at = 1 ): int {
		$post_id = $this->next_id++;
		$meta    = array_map( 'strval', $company->to_meta() + [ CompanyMeta::SYNCED_AT => $synced_at ] );

		$this->companies[ $company->symbol ] = new StoredCompany( $post_id, $status, $meta );
		$this->titles[ $post_id ]            = $company->name;

		return $post_id;
	}

	/**
	 * {@inheritDoc}
	 *
	 * @param list<string> $symbols Symbols.
	 * @return array<string, StoredCompany>
	 */
	public function find_by_symbols( array $symbols ): array {
		$this->lookups[] = $symbols;

		return array_intersect_key( $this->companies, array_flip( $symbols ) );
	}

	/**
	 * {@inheritDoc}
	 *
	 * @param Company $company     Company.
	 * @param string  $post_status Status.
	 * @param int     $synced_at   Sync time.
	 * @return int
	 */
	public function insert( Company $company, string $post_status, int $synced_at ): int {
		if ( in_array( $company->symbol, $this->failing, true ) ) {
			throw new RuntimeException( 'Could not insert the post into the database.' );
		}
		$this->log[] = "insert:{$company->symbol}:{$post_status}";

		return $this->seed( $company, $post_status, $synced_at );
	}

	/**
	 * {@inheritDoc}
	 *
	 * @param StoredCompany $stored       Existing.
	 * @param Company       $company      New data.
	 * @param bool          $update_title Update title.
	 * @param int           $synced_at    Sync time.
	 * @return void
	 */
	public function update( StoredCompany $stored, Company $company, bool $update_title, int $synced_at ): void {
		$this->log[] = "update:{$company->symbol}:" . ( $update_title ? 'title' : 'meta' );
		if ( $update_title ) {
			$this->titles[ $stored->post_id ] = $company->name;
		}
		$this->companies[ $company->symbol ] = new StoredCompany(
			$stored->post_id,
			$stored->post_status,
			array_map( 'strval', $company->to_meta() + [ CompanyMeta::SYNCED_AT => $synced_at ] )
		);
	}

	/**
	 * {@inheritDoc}
	 *
	 * @param int $post_id   Post ID.
	 * @param int $synced_at Sync time.
	 * @return void
	 */
	public function touch( int $post_id, int $synced_at ): void {
		$this->log[] = "touch:{$post_id}:{$synced_at}";
	}
}
