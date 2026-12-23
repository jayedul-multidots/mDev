<?php
/**
 * Company post meta.
 *
 * @package MDSM
 */

declare( strict_types=1 );

namespace MDSM\Companies;

use MDSM\Setup\CompanyPostType;

/**
 * Registers the post meta the stock feed stores on each company: listing
 * data from Nasdaq's symbol directory plus the time of the last sync.
 *
 * The values are readable through the REST API (and so by the blocks), but
 * the feed owns them: nobody can change them through the REST API or the
 * editor, so the next sync never fights an edit.
 *
 * @since 0.2.0
 */
final class CompanyMeta {

	/**
	 * Ticker symbol, e.g. "AAPL". Unique per company: the sync matches on it.
	 *
	 * @since 0.2.0
	 */
	public const SYMBOL = 'mdsm_symbol';

	/**
	 * Company name as listed, e.g. "Apple Inc.". The post title starts as this
	 * name and follows it when the listing changes.
	 *
	 * @since 0.2.0
	 */
	public const COMPANY_NAME = 'mdsm_company_name';

	/**
	 * Full security name, e.g. "Apple Inc. - Common Stock".
	 *
	 * @since 0.2.0
	 */
	public const SECURITY_NAME = 'mdsm_security_name';

	/**
	 * Listing exchange, e.g. "NASDAQ".
	 *
	 * @since 0.2.0
	 */
	public const EXCHANGE = 'mdsm_exchange';

	/**
	 * Nasdaq market tier: Q (Global Select), G (Global Market), S (Capital Market).
	 *
	 * @since 0.2.0
	 */
	public const MARKET_CATEGORY = 'mdsm_market_category';

	/**
	 * Nasdaq financial status code: N (normal), D (deficient), E (delinquent), ...
	 *
	 * @since 0.2.0
	 */
	public const FINANCIAL_STATUS = 'mdsm_financial_status';

	/**
	 * Round lot size (shares).
	 *
	 * @since 0.2.0
	 */
	public const ROUND_LOT_SIZE = 'mdsm_round_lot_size';

	/**
	 * Unix time of the last sync that listed the company. A company whose
	 * value stops advancing is no longer in the listing.
	 *
	 * @since 0.2.0
	 */
	public const SYNCED_AT = 'mdsm_synced_at';

	/**
	 * Every key, in registration order.
	 *
	 * @since 0.2.0
	 */
	public const KEYS = [
		self::SYMBOL,
		self::COMPANY_NAME,
		self::SECURITY_NAME,
		self::EXCHANGE,
		self::MARKET_CATEGORY,
		self::FINANCIAL_STATUS,
		self::ROUND_LOT_SIZE,
		self::SYNCED_AT,
	];

	/**
	 * Every key, with its type and description.
	 *
	 * @since 0.2.0
	 *
	 * @return array<string, array{type: 'string'|'integer', description: string}>
	 */
	public function definitions(): array {
		return [
			self::SYMBOL           => [
				'type'        => 'string',
				'description' => __( 'Ticker symbol.', 'mdev-stock-market' ),
			],
			self::COMPANY_NAME     => [
				'type'        => 'string',
				'description' => __( 'Company name as listed.', 'mdev-stock-market' ),
			],
			self::SECURITY_NAME    => [
				'type'        => 'string',
				'description' => __( 'Full security name as listed.', 'mdev-stock-market' ),
			],
			self::EXCHANGE         => [
				'type'        => 'string',
				'description' => __( 'Listing exchange.', 'mdev-stock-market' ),
			],
			self::MARKET_CATEGORY  => [
				'type'        => 'string',
				'description' => __( 'Nasdaq market tier code.', 'mdev-stock-market' ),
			],
			self::FINANCIAL_STATUS => [
				'type'        => 'string',
				'description' => __( 'Nasdaq financial status code.', 'mdev-stock-market' ),
			],
			self::ROUND_LOT_SIZE   => [
				'type'        => 'integer',
				'description' => __( 'Round lot size in shares.', 'mdev-stock-market' ),
			],
			self::SYNCED_AT        => [
				'type'        => 'integer',
				'description' => __( 'Unix time of the last sync that listed the company.', 'mdev-stock-market' ),
			],
		];
	}

	/**
	 * Register the meta keys. Hooked to `init`.
	 *
	 * @since 0.2.0
	 *
	 * @return void
	 */
	public function register(): void {
		foreach ( $this->definitions() as $key => $definition ) {
			$is_integer = 'integer' === $definition['type'];

			register_post_meta(
				CompanyPostType::POST_TYPE,
				$key,
				[
					'type'              => $definition['type'],
					'description'       => $definition['description'],
					'single'            => true,
					'default'           => $is_integer ? 0 : '',
					'show_in_rest'      => true,
					'sanitize_callback' => $is_integer ? 'absint' : 'sanitize_text_field',
					'auth_callback'     => [ $this, 'can_edit' ],
				]
			);
		}
	}

	/**
	 * Meta auth callback: the stock feed owns these values, so no user may
	 * add, change or delete them through the REST API or the editor. The feed
	 * writes them with update_post_meta(), which does not consult this check.
	 *
	 * @since 0.2.0
	 *
	 * @return bool Always false.
	 */
	public function can_edit(): bool {
		return false;
	}
}
