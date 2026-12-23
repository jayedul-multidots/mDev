<?php
/**
 * Company sync REST route.
 *
 * @package MDSM
 */

declare( strict_types=1 );

namespace MDSM\Rest;

use Closure;
use MDSM\Companies\Company;
use MDSM\Companies\CompanyImporter;
use MDSM\Companies\ImportResult;
use MDSM\Companies\InvalidCompanyException;
use WP_REST_Request;
use WP_REST_Response;

/**
 * POST /wp-json/mdsm/v1/companies/sync: the stock feed service sends up to
 * 100 companies per request; each becomes (or updates) an `mdsm-company`
 * post with its listing data as post meta.
 *
 * Request:  {"companies": [{"symbol": "AAPL", "name": "Apple Inc.", ...}]}
 * Response: {"created": 1, "updated": 0, "unchanged": 0, "skipped": 0,
 *            "failed": 0, "errors": [{"index": 3, "symbol": "", "message": "..."}]}
 *
 * The JSON schema rejects malformed requests as a whole (400); a record that
 * is well-formed but invalid (e.g. a bad symbol) is reported in `errors` and
 * the rest of the batch is still imported.
 *
 * @since 0.2.0
 */
final class CompanySyncController {

	/**
	 * REST namespace.
	 *
	 * @since 0.2.0
	 */
	public const NAMESPACE = 'mdsm/v1';

	/**
	 * Route within the namespace.
	 *
	 * @since 0.2.0
	 */
	public const ROUTE = '/companies/sync';

	/**
	 * Most companies per request.
	 *
	 * @since 0.2.0
	 */
	public const MAX_BATCH = 100;

	/**
	 * Create the controller.
	 *
	 * @since 0.2.0
	 *
	 * @param FeedAuthenticator $authenticator Authorizes the stock feed.
	 * @param CompanyImporter   $importer      Writes the companies.
	 * @param Closure           $clock         Returns the current Unix time.
	 *
	 * @phpstan-param Closure(): int $clock
	 */
	public function __construct(
		private readonly FeedAuthenticator $authenticator,
		private readonly CompanyImporter $importer,
		private readonly Closure $clock,
	) {
	}

	/**
	 * Register the route. Hooked to `rest_api_init`.
	 *
	 * @since 0.2.0
	 *
	 * @return void
	 */
	public function register_routes(): void {
		register_rest_route(
			self::NAMESPACE,
			self::ROUTE,
			[
				'methods'             => 'POST',
				'callback'            => [ $this, 'sync' ],
				'permission_callback' => [ $this->authenticator, 'authorize' ],
				'args'                => $this->args(),
			]
		);
	}

	/**
	 * Route arguments: the JSON schema of the request body.
	 *
	 * @since 0.2.0
	 *
	 * @return array<string, array<string, mixed>>
	 */
	public function args(): array {
		$string = [ 'type' => 'string' ];

		return [
			'companies' => [
				'description'       => __( 'Companies to create or update.', 'mdev-stock-market' ),
				'type'              => 'array',
				'required'          => true,
				'minItems'          => 1,
				'maxItems'          => self::MAX_BATCH,
				'items'             => [
					'type'       => 'object',
					'properties' => [
						'symbol'           => $string + [ 'required' => true ],
						'name'             => $string + [ 'required' => true ],
						'security_name'    => $string,
						'exchange'         => $string,
						'market_category'  => $string,
						'financial_status' => $string,
						'round_lot_size'   => [
							'type'    => 'integer',
							'minimum' => 0,
						],
					],
				],
				'validate_callback' => 'rest_validate_request_arg',
				'sanitize_callback' => 'rest_sanitize_request_arg',
			],
		];
	}

	/**
	 * Route callback: validate each record, then import the valid ones.
	 *
	 * @since 0.2.0
	 *
	 * @param WP_REST_Request $request Authorized, schema-validated request.
	 * @return WP_REST_Response Import summary (200).
	 *
	 * @phpstan-param WP_REST_Request<array<string, mixed>> $request
	 */
	public function sync( WP_REST_Request $request ): WP_REST_Response {
		$records   = $request->get_param( 'companies' );
		$result    = new ImportResult();
		$companies = [];

		foreach ( is_array( $records ) ? array_values( $records ) : [] as $index => $record ) {
			$record = is_array( $record ) ? $record : [];

			try {
				$companies[ $index ] = Company::from_array( $record );
			} catch ( InvalidCompanyException $exception ) {
				$symbol = isset( $record['symbol'] ) && is_scalar( $record['symbol'] ) ? (string) $record['symbol'] : '';
				$result->failed( $index, $symbol, $exception->getMessage() );
			}
		}

		$this->importer->import( $companies, ( $this->clock )(), $result );

		return new WP_REST_Response( $result->to_array(), 200 );
	}
}
