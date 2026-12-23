<?php
/**
 * Company storage contract.
 *
 * @package MDSM
 */

declare( strict_types=1 );

namespace MDSM\Companies;

use RuntimeException;

/**
 * What the importer needs from company storage. CompanyRepository implements
 * it with posts and post meta; tests use an in-memory implementation.
 *
 * @since 0.2.0
 */
interface CompanyStore {

	/**
	 * Find the stored companies of the given symbols.
	 *
	 * @since 0.2.0
	 *
	 * @param string[] $symbols Symbols (at most 100).
	 * @return array<string, StoredCompany> Found companies by symbol.
	 */
	public function find_by_symbols( array $symbols ): array;

	/**
	 * Create a company.
	 *
	 * @since 0.2.0
	 *
	 * @param Company $company     Company.
	 * @param string  $post_status Status of the new post.
	 * @param int     $synced_at   Sync time (Unix).
	 * @return int Post ID.
	 *
	 * @throws RuntimeException When the company cannot be stored.
	 */
	public function insert( Company $company, string $post_status, int $synced_at ): int;

	/**
	 * Write a company's changed data.
	 *
	 * @since 0.2.0
	 *
	 * @param StoredCompany $stored       Existing company.
	 * @param Company       $company      Company as reported now.
	 * @param bool          $update_title Also set the title to the company name.
	 * @param int           $synced_at    Sync time (Unix).
	 * @return void
	 *
	 * @throws RuntimeException When the change cannot be stored.
	 */
	public function update( StoredCompany $stored, Company $company, bool $update_title, int $synced_at ): void;

	/**
	 * Record that a sync listed the company.
	 *
	 * @since 0.2.0
	 *
	 * @param int $post_id   Post ID.
	 * @param int $synced_at Sync time (Unix).
	 * @return void
	 */
	public function touch( int $post_id, int $synced_at ): void;
}
