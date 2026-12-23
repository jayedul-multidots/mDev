<?php
/**
 * Company import.
 *
 * @package MDSM
 */

declare( strict_types=1 );

namespace MDSM\Companies;

use RuntimeException;

/**
 * Creates or updates one company post per reported company. Idempotent:
 * importing the same batch twice changes only the sync time.
 *
 * - New symbol: a post is created with the company's meta.
 * - Known symbol, changed data: the meta is updated, and the title too when
 *   the listed name changed.
 * - Known symbol, same data: only the sync time moves.
 * - Trashed company: left alone.
 *
 * @since 0.2.0
 */
final class CompanyImporter {

	/**
	 * Statuses the mdsm_company_sync_post_status filter may choose.
	 */
	private const ALLOWED_STATUSES = [ 'publish', 'draft', 'pending', 'private' ];

	/**
	 * Create the importer.
	 *
	 * @since 0.2.0
	 *
	 * @param CompanyStore $store Company storage.
	 */
	public function __construct(
		private readonly CompanyStore $store,
	) {
	}

	/**
	 * Import a batch.
	 *
	 * @since 0.2.0
	 *
	 * @param array<int, Company> $companies Companies keyed by their position in the request.
	 * @param int                 $synced_at Sync time (Unix).
	 * @param ImportResult        $result    Result to add to (it may already
	 *                                       hold the request's invalid records).
	 * @return ImportResult The same result.
	 */
	public function import( array $companies, int $synced_at, ImportResult $result ): ImportResult {
		if ( [] === $companies ) {
			return $result;
		}

		$post_status = $this->new_post_status();
		$stored      = $this->store->find_by_symbols(
			array_values( array_map( static fn ( Company $company ): string => $company->symbol, $companies ) )
		);
		$seen        = [];

		foreach ( $companies as $index => $company ) {
			if ( isset( $seen[ $company->symbol ] ) ) {
				$result->failed( $index, $company->symbol, __( 'The symbol appears twice in this batch.', 'mdev-stock-market' ) );
				continue;
			}
			$seen[ $company->symbol ] = true;

			try {
				$this->import_one( $company, $stored[ $company->symbol ] ?? null, $post_status, $synced_at, $result );
			} catch ( RuntimeException $exception ) {
				$result->failed( $index, $company->symbol, $exception->getMessage() );
			}
		}

		return $result;
	}

	/**
	 * Create, update or touch one company.
	 *
	 * @param Company            $company     Company as reported.
	 * @param StoredCompany|null $stored      Its existing post, if any.
	 * @param string             $post_status Status for a new post.
	 * @param int                $synced_at   Sync time (Unix).
	 * @param ImportResult       $result      Result to count into.
	 * @return void
	 *
	 * @throws RuntimeException When WordPress refuses a write.
	 */
	private function import_one( Company $company, ?StoredCompany $stored, string $post_status, int $synced_at, ImportResult $result ): void {
		if ( null === $stored ) {
			$this->store->insert( $company, $post_status, $synced_at );
			$result->created();
			return;
		}

		if ( $stored->is_trashed() ) {
			$result->skipped();
			return;
		}

		if ( $stored->differs_from( $company ) ) {
			$this->store->update( $stored, $company, $stored->name_changed( $company ), $synced_at );
			$result->updated();
			return;
		}

		$this->store->touch( $stored->post_id, $synced_at );
		$result->unchanged();
	}

	/**
	 * Status of newly created company posts.
	 *
	 * @return string
	 */
	private function new_post_status(): string {
		/**
		 * Filters the status of company posts the stock feed creates.
		 *
		 * Existing companies keep their status; this applies to new ones only.
		 *
		 * @since 0.2.0
		 *
		 * @param string $status 'publish' (default), 'draft', 'pending' or 'private'.
		 */
		$status = apply_filters( 'mdsm_company_sync_post_status', 'publish' );

		return in_array( $status, self::ALLOWED_STATUSES, true ) ? $status : 'publish';
	}
}
