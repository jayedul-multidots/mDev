<?php
/**
 * Covers MDSM\Companies\Company.
 *
 * @package MDSM\Tests
 */

declare( strict_types=1 );

namespace MDSM\Tests\Unit\Companies;

use Brain\Monkey;
use Brain\Monkey\Functions;
use MDSM\Companies\Company;
use MDSM\Companies\CompanyMeta;
use MDSM\Companies\InvalidCompanyException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * A company built from a feed record is sanitized (tags stripped, codes
 * upper-cased, lengths capped) and must have a valid symbol and a name.
 */
final class CompanyTest extends TestCase {

	/**
	 * Set up Brain Monkey with sanitizers that behave like WordPress's.
	 */
	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();
		Functions\stubTranslationFunctions();
		Functions\stubs(
			[
				'sanitize_text_field' => static fn ( string $value ): string => trim( (string) preg_replace( '/\s+/', ' ', strip_tags( $value ) ) ),
				'absint'              => static fn ( mixed $value ): int => abs( (int) $value ),
			]
		);
	}

	/**
	 * Tear down Brain Monkey.
	 */
	protected function tearDown(): void {
		Monkey\tearDown();
		parent::tearDown();
	}

	/**
	 * A complete record maps onto the company and its meta.
	 */
	public function test_builds_company_from_record(): void {
		$company = Company::from_array(
			[
				'symbol'           => 'aapl',
				'name'             => 'Apple Inc.',
				'security_name'    => 'Apple Inc. - Common Stock',
				'exchange'         => 'nasdaq',
				'market_category'  => 'q',
				'financial_status' => 'n',
				'round_lot_size'   => 100,
				'unknown'          => 'ignored',
			]
		);

		self::assertSame(
			[
				CompanyMeta::SYMBOL           => 'AAPL',
				CompanyMeta::COMPANY_NAME     => 'Apple Inc.',
				CompanyMeta::SECURITY_NAME    => 'Apple Inc. - Common Stock',
				CompanyMeta::EXCHANGE         => 'NASDAQ',
				CompanyMeta::MARKET_CATEGORY  => 'Q',
				CompanyMeta::FINANCIAL_STATUS => 'N',
				CompanyMeta::ROUND_LOT_SIZE   => 100,
			],
			$company->to_meta()
		);
	}

	/**
	 * Optional fields default: exchange NASDAQ, empty codes, lot size 0.
	 */
	public function test_defaults_optional_fields(): void {
		$company = Company::from_array(
			[
				'symbol' => 'BRK.B',
				'name'   => 'Berkshire Hathaway',
			]
		);

		self::assertSame( 'BRK.B', $company->symbol );
		self::assertSame( 'NASDAQ', $company->exchange );
		self::assertSame( '', $company->security_name );
		self::assertSame( '', $company->market_category );
		self::assertSame( 0, $company->round_lot_size );
	}

	/**
	 * Markup is stripped and over-long values are cut.
	 */
	public function test_sanitizes_hostile_input(): void {
		$company = Company::from_array(
			[
				'symbol'         => 'EVIL',
				'name'           => '<script>alert(1)</script>Evil <b>Corp</b>',
				'security_name'  => str_repeat( 'x', 300 ),
				'exchange'       => [ 'not', 'scalar' ],
				'round_lot_size' => 'lots',
			]
		);

		self::assertSame( 'alert(1)Evil Corp', $company->name );
		self::assertSame( Company::MAX_SECURITY_NAME_LENGTH, mb_strlen( $company->security_name ) );
		self::assertSame( 'NASDAQ', $company->exchange );
		self::assertSame( 0, $company->round_lot_size );
	}

	/**
	 * Symbols that are not tickers are rejected.
	 *
	 * @param mixed $symbol Symbol value.
	 */
	#[DataProvider( 'invalid_symbols' )]
	public function test_rejects_invalid_symbol( mixed $symbol ): void {
		$this->expectException( InvalidCompanyException::class );
		$this->expectExceptionMessage( 'The symbol is missing or invalid.' );

		Company::from_array(
			[
				'symbol' => $symbol,
				'name'   => 'Name',
			]
		);
	}

	/**
	 * Invalid symbols.
	 *
	 * @return array<string, array{mixed}>
	 */
	public static function invalid_symbols(): array {
		return [
			'missing'        => [ null ],
			'empty'          => [ '' ],
			'starts digit'   => [ '1ABC' ],
			'dollar sign'    => [ 'AB$' ],
			'space'          => [ 'AB C' ],
			'eleven chars'   => [ 'ABCDEFGHIJK' ],
			'array'          => [ [ 'AAPL' ] ],
			'markup removed' => [ '<b></b>' ],
		];
	}

	/**
	 * A record without a name is rejected.
	 */
	public function test_rejects_missing_name(): void {
		$this->expectException( InvalidCompanyException::class );
		$this->expectExceptionMessage( 'The company name is missing.' );

		Company::from_array(
			[
				'symbol' => 'AAPL',
				'name'   => '   ',
			]
		);
	}
}
