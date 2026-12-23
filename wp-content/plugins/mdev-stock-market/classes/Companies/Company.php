<?php
/**
 * Company value object.
 *
 * @package MDSM
 */

declare( strict_types=1 );

namespace MDSM\Companies;

/**
 * One listed company as the stock feed reports it. from_array() sanitizes
 * and validates untrusted input; the object is immutable afterwards.
 *
 * @since 0.2.0
 */
final class Company {

	/**
	 * Ticker: a letter, then letters, digits, dots or dashes (10 at most).
	 *
	 * @since 0.2.0
	 */
	public const SYMBOL_PATTERN = '/^[A-Z][A-Z0-9.\-]{0,9}$/';

	/**
	 * Longest stored company name, in characters.
	 *
	 * @since 0.2.0
	 */
	public const MAX_NAME_LENGTH = 200;

	/**
	 * Longest stored security name, in characters.
	 *
	 * @since 0.2.0
	 */
	public const MAX_SECURITY_NAME_LENGTH = 255;

	/**
	 * Longest stored code (exchange, market category, financial status).
	 *
	 * @since 0.2.0
	 */
	public const MAX_CODE_LENGTH = 20;

	/**
	 * Exchange assumed when the record names none.
	 *
	 * @since 0.2.0
	 */
	public const DEFAULT_EXCHANGE = 'NASDAQ';

	/**
	 * Create a company from already clean values; use from_array() for input.
	 *
	 * @since 0.2.0
	 *
	 * @param string $symbol           Ticker symbol, upper case.
	 * @param string $name             Company name.
	 * @param string $security_name    Full security name.
	 * @param string $exchange         Listing exchange.
	 * @param string $market_category  Market tier code.
	 * @param string $financial_status Financial status code.
	 * @param int    $round_lot_size   Round lot size in shares (0 if unknown).
	 */
	public function __construct(
		public readonly string $symbol,
		public readonly string $name,
		public readonly string $security_name,
		public readonly string $exchange,
		public readonly string $market_category,
		public readonly string $financial_status,
		public readonly int $round_lot_size,
	) {
	}

	/**
	 * Build a company from an untrusted record (one item of the sync
	 * request): every field is sanitized, then symbol and name are validated.
	 *
	 * @since 0.2.0
	 *
	 * @param array<mixed> $record Record with symbol, name, security_name,
	 *                             exchange, market_category, financial_status
	 *                             and round_lot_size; unknown keys are ignored.
	 * @return self
	 *
	 * @throws InvalidCompanyException When the symbol or name is missing or invalid.
	 */
	public static function from_array( array $record ): self {
		$symbol = strtoupper( self::text( $record, 'symbol', self::MAX_CODE_LENGTH ) );
		if ( 1 !== preg_match( self::SYMBOL_PATTERN, $symbol ) ) {
			throw new InvalidCompanyException(
				esc_html__( 'The symbol is missing or invalid.', 'mdev-stock-market' )
			);
		}

		$name = self::text( $record, 'name', self::MAX_NAME_LENGTH );
		if ( '' === $name ) {
			throw new InvalidCompanyException(
				esc_html__( 'The company name is missing.', 'mdev-stock-market' )
			);
		}

		$exchange = strtoupper( self::text( $record, 'exchange', self::MAX_CODE_LENGTH ) );

		return new self(
			$symbol,
			$name,
			self::text( $record, 'security_name', self::MAX_SECURITY_NAME_LENGTH ),
			'' === $exchange ? self::DEFAULT_EXCHANGE : $exchange,
			strtoupper( self::text( $record, 'market_category', self::MAX_CODE_LENGTH ) ),
			strtoupper( self::text( $record, 'financial_status', self::MAX_CODE_LENGTH ) ),
			self::integer( $record, 'round_lot_size' )
		);
	}

	/**
	 * The values stored as post meta, by meta key (sync time excluded).
	 *
	 * @since 0.2.0
	 *
	 * @return array<string, string|int>
	 */
	public function to_meta(): array {
		return [
			CompanyMeta::SYMBOL           => $this->symbol,
			CompanyMeta::COMPANY_NAME     => $this->name,
			CompanyMeta::SECURITY_NAME    => $this->security_name,
			CompanyMeta::EXCHANGE         => $this->exchange,
			CompanyMeta::MARKET_CATEGORY  => $this->market_category,
			CompanyMeta::FINANCIAL_STATUS => $this->financial_status,
			CompanyMeta::ROUND_LOT_SIZE   => $this->round_lot_size,
		];
	}

	/**
	 * A sanitized, length-limited text field ('' when absent or not scalar).
	 *
	 * @param array<mixed> $record     Record.
	 * @param string       $key        Field.
	 * @param int          $max_length Longest value kept, in characters.
	 * @return string
	 */
	private static function text( array $record, string $key, int $max_length ): string {
		$value = $record[ $key ] ?? '';
		if ( ! is_scalar( $value ) ) {
			return '';
		}

		return trim( mb_substr( sanitize_text_field( (string) $value ), 0, $max_length ) );
	}

	/**
	 * A non-negative integer field (0 when absent or not numeric).
	 *
	 * @param array<mixed> $record Record.
	 * @param string       $key    Field.
	 * @return int
	 */
	private static function integer( array $record, string $key ): int {
		$value = $record[ $key ] ?? 0;

		return is_numeric( $value ) ? absint( $value ) : 0;
	}
}
