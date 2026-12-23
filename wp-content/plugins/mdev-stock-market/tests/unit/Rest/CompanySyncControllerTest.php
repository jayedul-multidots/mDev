<?php
/**
 * Covers MDSM\Rest\CompanySyncController.
 *
 * @package MDSM\Tests
 */

declare( strict_types=1 );

namespace MDSM\Tests\Unit\Rest;

use Brain\Monkey;
use Brain\Monkey\Functions;
use MDSM\Companies\CompanyImporter;
use MDSM\Rest\CompanySyncController;
use MDSM\Rest\FeedAuthenticator;
use MDSM\Tests\Support\InMemoryCompanyStore;
use Mockery\Adapter\Phpunit\MockeryPHPUnitIntegration;
use PHPUnit\Framework\TestCase;
use WP_REST_Request;
use WP_REST_Response;

/**
 * The sync route is a POST guarded by the feed authenticator, with a schema
 * capping batches at 100 companies; its callback imports the valid records
 * and reports the invalid ones by position.
 */
final class CompanySyncControllerTest extends TestCase {

	use MockeryPHPUnitIntegration;

	/**
	 * In-memory storage behind the importer.
	 *
	 * @var InMemoryCompanyStore
	 */
	private InMemoryCompanyStore $store;

	/**
	 * Controller under test.
	 *
	 * @var CompanySyncController
	 */
	private CompanySyncController $controller;

	/**
	 * Authenticator the controller is wired to.
	 *
	 * @var FeedAuthenticator
	 */
	private FeedAuthenticator $authenticator;

	/**
	 * Set up Brain Monkey and the controller.
	 */
	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();
		Functions\stubTranslationFunctions();
		Functions\stubs(
			[
				'sanitize_text_field' => static fn ( string $value ): string => trim( strip_tags( $value ) ),
				'absint'              => static fn ( mixed $value ): int => abs( (int) $value ),
			]
		);

		$this->store         = new InMemoryCompanyStore();
		$this->authenticator = new FeedAuthenticator( str_repeat( 'k', 64 ) );
		$this->controller    = new CompanySyncController(
			$this->authenticator,
			new CompanyImporter( $this->store ),
			static fn (): int => 1_766_000_000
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
	 * The route is POST /mdsm/v1/companies/sync, authorized by the feed
	 * authenticator and validated by the schema callbacks.
	 */
	public function test_registers_route(): void {
		Functions\expect( 'register_rest_route' )
			->once()
			->andReturnUsing(
				function ( string $route_namespace, string $route, array $args ): bool {
					self::assertSame( 'mdsm/v1', $route_namespace );
					self::assertSame( '/companies/sync', $route );
					self::assertSame( 'POST', $args['methods'] );
					self::assertSame( [ $this->controller, 'sync' ], $args['callback'] );
					self::assertSame( [ $this->authenticator, 'authorize' ], $args['permission_callback'] );
					self::assertSame( 'rest_validate_request_arg', $args['args']['companies']['validate_callback'] );
					self::assertSame( 'rest_sanitize_request_arg', $args['args']['companies']['sanitize_callback'] );
					return true;
				}
			);

		$this->controller->register_routes();
	}

	/**
	 * The body must hold 1 to 100 objects, each with a string symbol and name.
	 */
	public function test_schema(): void {
		$companies = $this->controller->args()['companies'];

		self::assertSame( 'array', $companies['type'] );
		self::assertTrue( $companies['required'] );
		self::assertSame( 1, $companies['minItems'] );
		self::assertSame( 100, $companies['maxItems'] );
		self::assertSame( 'object', $companies['items']['type'] );
		self::assertTrue( $companies['items']['properties']['symbol']['required'] );
		self::assertTrue( $companies['items']['properties']['name']['required'] );
		self::assertSame( 'integer', $companies['items']['properties']['round_lot_size']['type'] );
	}

	/**
	 * Valid records are imported; invalid ones are reported by position
	 * without stopping the batch.
	 */
	public function test_imports_valid_and_reports_invalid_records(): void {
		$request = new WP_REST_Request( 'POST', '/mdsm/v1/companies/sync' );
		$request->set_param(
			'companies',
			[
				[
					'symbol'         => 'AAPL',
					'name'           => 'Apple Inc.',
					'round_lot_size' => 100,
				],
				[
					'symbol' => '<b>1BAD</b>',
					'name'   => 'Bad',
				],
				[
					'symbol' => 'NONAME',
					'name'   => '',
				],
				'not an object',
			]
		);

		$response = $this->controller->sync( $request );

		self::assertInstanceOf( WP_REST_Response::class, $response );
		self::assertSame( 200, $response->get_status() );
		self::assertSame(
			[
				'created'   => 1,
				'updated'   => 0,
				'unchanged' => 0,
				'skipped'   => 0,
				'failed'    => 3,
				'errors'    => [
					[
						'index'   => 1,
						'symbol'  => '1BAD',
						'message' => 'The symbol is missing or invalid.',
					],
					[
						'index'   => 2,
						'symbol'  => 'NONAME',
						'message' => 'The company name is missing.',
					],
					[
						'index'   => 3,
						'symbol'  => '',
						'message' => 'The symbol is missing or invalid.',
					],
				],
			],
			$response->get_data()
		);
		self::assertSame( [ 'insert:AAPL:publish' ], $this->store->log );
		self::assertSame( '1766000000', $this->store->companies['AAPL']->meta['mdsm_synced_at'] );
	}

	/**
	 * A request whose records are all invalid imports nothing.
	 */
	public function test_all_invalid_imports_nothing(): void {
		$request = new WP_REST_Request( 'POST', '/mdsm/v1/companies/sync' );
		$request->set_param( 'companies', [ [ 'symbol' => '', 'name' => '' ] ] );

		$data = $this->controller->sync( $request )->get_data();

		self::assertIsArray( $data );
		self::assertSame( 1, $data['failed'] );
		self::assertSame( [], $this->store->lookups );
	}
}
