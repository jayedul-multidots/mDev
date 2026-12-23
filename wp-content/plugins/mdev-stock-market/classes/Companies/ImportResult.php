<?php
/**
 * Outcome of a company import.
 *
 * @package MDSM
 */

declare( strict_types=1 );

namespace MDSM\Companies;

/**
 * Counts what one sync request did, plus one error entry per rejected record.
 *
 * @since 0.2.0
 */
final class ImportResult {

	/**
	 * Companies created.
	 *
	 * @since 0.2.0
	 *
	 * @var int
	 */
	private int $created = 0;

	/**
	 * Companies whose data changed.
	 *
	 * @since 0.2.0
	 *
	 * @var int
	 */
	private int $updated = 0;

	/**
	 * Companies already up to date (only their sync time moved).
	 *
	 * @since 0.2.0
	 *
	 * @var int
	 */
	private int $unchanged = 0;

	/**
	 * Companies left alone because they are in the trash.
	 *
	 * @since 0.2.0
	 *
	 * @var int
	 */
	private int $skipped = 0;

	/**
	 * Rejected records, by their position in the request.
	 *
	 * @since 0.2.0
	 *
	 * @var list<array{index: int, symbol: string, message: string}>
	 */
	private array $errors = [];

	/**
	 * Count a created company.
	 *
	 * @since 0.2.0
	 *
	 * @return void
	 */
	public function created(): void {
		++$this->created;
	}

	/**
	 * Count an updated company.
	 *
	 * @since 0.2.0
	 *
	 * @return void
	 */
	public function updated(): void {
		++$this->updated;
	}

	/**
	 * Count an unchanged company.
	 *
	 * @since 0.2.0
	 *
	 * @return void
	 */
	public function unchanged(): void {
		++$this->unchanged;
	}

	/**
	 * Count a skipped (trashed) company.
	 *
	 * @since 0.2.0
	 *
	 * @return void
	 */
	public function skipped(): void {
		++$this->skipped;
	}

	/**
	 * Record a rejected record.
	 *
	 * @since 0.2.0
	 *
	 * @param int    $index   Position in the request.
	 * @param string $symbol  Symbol as received ('' if none).
	 * @param string $message Why it was rejected.
	 * @return void
	 */
	public function failed( int $index, string $symbol, string $message ): void {
		$this->errors[] = [
			'index'   => $index,
			'symbol'  => sanitize_text_field( $symbol ),
			'message' => sanitize_text_field( $message ),
		];
	}

	/**
	 * The response body of the sync route.
	 *
	 * @since 0.2.0
	 *
	 * @return array{created: int, updated: int, unchanged: int, skipped: int, failed: int, errors: list<array{index: int, symbol: string, message: string}>}
	 */
	public function to_array(): array {
		return [
			'created'   => $this->created,
			'updated'   => $this->updated,
			'unchanged' => $this->unchanged,
			'skipped'   => $this->skipped,
			'failed'    => count( $this->errors ),
			'errors'    => $this->errors,
		];
	}
}
