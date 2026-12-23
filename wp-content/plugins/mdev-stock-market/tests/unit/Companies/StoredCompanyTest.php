<?php
/**
 * Covers MDSM\Companies\StoredCompany.
 *
 * @package MDSM\Tests
 */

declare( strict_types=1 );

namespace MDSM\Tests\Unit\Companies;

use MDSM\Companies\Company;
use MDSM\Companies\CompanyMeta;
use MDSM\Companies\StoredCompany;
use PHPUnit\Framework\TestCase;

/**
 * A stored company knows whether the feed's data differs from it, whether
 * its listed name changed, and whether it is trashed.
 */
final class StoredCompanyTest extends TestCase {

	/**
	 * Company used by the tests.
	 *
	 * @param string $name     Name.
	 * @param int    $lot_size Round lot size.
	 * @return Company
	 */
	private static function company( string $name = 'Apple Inc.', int $lot_size = 100 ): Company {
		return new Company( 'AAPL', $name, 'Apple Inc. - Common Stock', 'NASDAQ', 'Q', 'N', $lot_size );
	}

	/**
	 * Stored copy of company(), as WordPress returns meta (strings).
	 *
	 * @param string $status Post status.
	 * @return StoredCompany
	 */
	private static function stored( string $status = 'publish' ): StoredCompany {
		return new StoredCompany(
			7,
			$status,
			array_map( 'strval', self::company()->to_meta() + [ CompanyMeta::SYNCED_AT => 1 ] )
		);
	}

	/**
	 * Same data (an integer stored as a string included) is no change.
	 */
	public function test_same_data_does_not_differ(): void {
		self::assertFalse( self::stored()->differs_from( self::company() ) );
		self::assertFalse( self::stored()->name_changed( self::company() ) );
	}

	/**
	 * A changed value differs; only a changed name counts as a name change.
	 */
	public function test_detects_changes(): void {
		self::assertTrue( self::stored()->differs_from( self::company( 'Apple Inc.', 10 ) ) );
		self::assertFalse( self::stored()->name_changed( self::company( 'Apple Inc.', 10 ) ) );

		self::assertTrue( self::stored()->differs_from( self::company( 'Apple' ) ) );
		self::assertTrue( self::stored()->name_changed( self::company( 'Apple' ) ) );
	}

	/**
	 * Missing stored meta counts as a difference.
	 */
	public function test_missing_meta_differs(): void {
		$stored = new StoredCompany( 7, 'publish', [ CompanyMeta::SYMBOL => 'AAPL' ] );

		self::assertTrue( $stored->differs_from( self::company() ) );
	}

	/**
	 * Only the trash status counts as trashed.
	 */
	public function test_trashed(): void {
		self::assertTrue( self::stored( 'trash' )->is_trashed() );
		self::assertFalse( self::stored( 'draft' )->is_trashed() );
	}
}
