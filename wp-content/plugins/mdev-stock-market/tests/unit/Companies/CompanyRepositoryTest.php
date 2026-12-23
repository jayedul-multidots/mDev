<?php
/**
 * Covers MDSM\Companies\CompanyRepository.
 *
 * @package MDSM\Tests
 */

declare( strict_types=1 );

namespace MDSM\Tests\Unit\Companies;

use Brain\Monkey;
use Brain\Monkey\Functions;
use MDSM\Companies\Company;
use MDSM\Companies\CompanyMeta;
use MDSM\Companies\CompanyRepository;
use MDSM\Companies\StoredCompany;
use Mockery\Adapter\Phpunit\MockeryPHPUnitIntegration;
use PHPUnit\Framework\TestCase;
use RuntimeException;
use WP_Error;
use WP_Post;

/**
 * The repository looks companies up by symbol in one bounded query (trash
 * included), and writes them with slashed data through the post and meta
 * APIs, turning WordPress errors into exceptions.
 */
final class CompanyRepositoryTest extends TestCase {

	use MockeryPHPUnitIntegration;

	/**
	 * Post meta by post ID, returned by the get_post_meta() stub.
	 *
	 * @var array<int, array<string, mixed>>
	 */
	private array $meta = [];

	/**
	 * Set up Brain Monkey.
	 */
	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();
		Functions\stubs(
			[
				'get_post_meta' => fn ( int $id, string $key, bool $single ): mixed => $this->meta[ $id ][ $key ] ?? '',
				'wp_slash'      => static fn ( mixed $value ): mixed => is_array( $value )
					? array_map( static fn ( mixed $item ): mixed => is_string( $item ) ? addslashes( $item ) : $item, $value )
					: ( is_string( $value ) ? addslashes( $value ) : $value ),
				'is_wp_error'   => static fn ( mixed $value ): bool => $value instanceof WP_Error,
				'sanitize_title' => static fn ( string $title ): string => strtolower( str_replace( '.', '-', $title ) ),
				'esc_html'      => static fn ( string $text ): string => htmlspecialchars( $text, ENT_QUOTES ),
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
	 * Company used by the tests.
	 *
	 * @param string $name Name.
	 * @return Company
	 */
	private static function company( string $name = "Example's \\ Inc." ): Company {
		return new Company( 'BRK.B', $name, 'Example - Common Stock', 'NASDAQ', 'Q', 'N', 100 );
	}

	/**
	 * One meta query for all symbols, trash included, bounded by the number
	 * of symbols; results are keyed by symbol, the oldest post winning.
	 */
	public function test_finds_by_symbols(): void {
		$this->meta = [
			3 => [
				CompanyMeta::SYMBOL         => 'AAPL',
				CompanyMeta::ROUND_LOT_SIZE => 100,
			],
			4 => [ CompanyMeta::SYMBOL => 'MSFT' ],
			9 => [ CompanyMeta::SYMBOL => 'AAPL' ],
		];

		Functions\expect( 'get_posts' )
			->once()
			->andReturnUsing(
				static function ( array $args ): array {
					self::assertSame( 'mdsm-company', $args['post_type'] );
					self::assertContains( 'trash', $args['post_status'] );
					self::assertNotContains( 'auto-draft', $args['post_status'] );
					self::assertSame( 2, $args['posts_per_page'] );
					self::assertTrue( $args['no_found_rows'] );
					self::assertSame( 'ID', $args['orderby'] );
					self::assertSame( 'ASC', $args['order'] );
					self::assertSame(
						[
							[
								'key'     => 'mdsm_symbol',
								'value'   => [ 'AAPL', 'MSFT' ],
								'compare' => 'IN',
							],
						],
						$args['meta_query']
					);

					return [
						new WP_Post( [ 'ID' => 3, 'post_status' => 'publish' ] ),
						new WP_Post( [ 'ID' => 4, 'post_status' => 'trash' ] ),
						new WP_Post( [ 'ID' => 9, 'post_status' => 'publish' ] ),
					];
				}
			);

		$found = ( new CompanyRepository() )->find_by_symbols( [ 'AAPL', 'MSFT', 'AAPL' ] );

		self::assertSame( [ 'AAPL', 'MSFT' ], array_keys( $found ) );
		self::assertInstanceOf( StoredCompany::class, $found['AAPL'] );
		self::assertSame( 3, $found['AAPL']->post_id );
		self::assertSame( '100', $found['AAPL']->meta[ CompanyMeta::ROUND_LOT_SIZE ] );
		self::assertSame( '', $found['AAPL']->meta[ CompanyMeta::EXCHANGE ] );
		self::assertTrue( $found['MSFT']->is_trashed() );
	}

	/**
	 * No symbols, no query.
	 */
	public function test_finds_nothing_without_symbols(): void {
		Functions\expect( 'get_posts' )->never();

		self::assertSame( [], ( new CompanyRepository() )->find_by_symbols( [] ) );
	}

	/**
	 * A lookup never asks for more than 100 posts.
	 */
	public function test_lookup_is_bounded(): void {
		Functions\expect( 'get_posts' )
			->once()
			->andReturnUsing(
				static function ( array $args ): array {
					self::assertSame( 100, $args['posts_per_page'] );
					self::assertCount( 100, $args['meta_query'][0]['value'] );
					return [];
				}
			);

		$symbols = array_map( static fn ( int $i ): string => "S{$i}", range( 1, 150 ) );
		( new CompanyRepository() )->find_by_symbols( $symbols );
	}

	/**
	 * A new company is a post titled with its name, slugged with its symbol,
	 * holding its meta and sync time; the data is slashed for wp_insert_post().
	 */
	public function test_inserts_company(): void {
		Functions\expect( 'wp_insert_post' )
			->once()
			->andReturnUsing(
				static function ( array $post, bool $wp_error ): int {
					self::assertTrue( $wp_error );
					self::assertSame( 'mdsm-company', $post['post_type'] );
					self::assertSame( 'draft', $post['post_status'] );
					self::assertSame( "Example\\'s \\\\ Inc.", $post['post_title'] );
					self::assertSame( 'brk-b', $post['post_name'] );
					self::assertSame( 'BRK.B', $post['meta_input'][ CompanyMeta::SYMBOL ] );
					self::assertSame( 1_766_000_000, $post['meta_input'][ CompanyMeta::SYNCED_AT ] );
					return 42;
				}
			);

		self::assertSame( 42, ( new CompanyRepository() )->insert( self::company(), 'draft', 1_766_000_000 ) );
	}

	/**
	 * A refused insert becomes an exception with WordPress's message.
	 */
	public function test_insert_failure_throws(): void {
		Functions\when( 'wp_insert_post' )->justReturn( new WP_Error( 'db_insert_error', 'Could not insert post into the database.' ) );

		$this->expectException( RuntimeException::class );
		$this->expectExceptionMessage( 'Could not insert post into the database.' );

		( new CompanyRepository() )->insert( self::company(), 'publish', 1 );
	}

	/**
	 * An update rewrites every synced value (slashed) and the sync time, and
	 * the title only when asked.
	 */
	public function test_updates_meta_and_optionally_title(): void {
		$stored  = new StoredCompany( 7, 'publish', [] );
		$written = [];

		Functions\when( 'update_post_meta' )->alias(
			static function ( int $id, string $key, mixed $value ) use ( &$written ): bool {
				$written[ $key ] = $value;
				return true;
			}
		);
		Functions\expect( 'wp_update_post' )->never();

		( new CompanyRepository() )->update( $stored, self::company(), false, 5 );

		self::assertSame( array_merge( CompanyMeta::KEYS ), array_keys( $written ) );
		self::assertSame( "Example\\'s \\\\ Inc.", $written[ CompanyMeta::COMPANY_NAME ] );
		self::assertSame( 5, $written[ CompanyMeta::SYNCED_AT ] );
	}

	/**
	 * A title update goes through wp_update_post(); its failure throws
	 * before any meta is written.
	 */
	public function test_title_update_failure_throws(): void {
		Functions\expect( 'wp_update_post' )
			->once()
			->andReturnUsing(
				static function ( array $post, bool $wp_error ): WP_Error {
					self::assertSame( 7, $post['ID'] );
					self::assertTrue( $wp_error );
					return new WP_Error( 'invalid_post', 'Invalid post ID.' );
				}
			);
		Functions\expect( 'update_post_meta' )->never();

		$this->expectException( RuntimeException::class );
		$this->expectExceptionMessage( 'Invalid post ID.' );

		( new CompanyRepository() )->update( new StoredCompany( 7, 'publish', [] ), self::company(), true, 5 );
	}

	/**
	 * Touch writes the sync time only.
	 */
	public function test_touch_writes_sync_time(): void {
		Functions\expect( 'update_post_meta' )->once()->with( 7, 'mdsm_synced_at', 99 )->andReturn( true );

		( new CompanyRepository() )->touch( 7, 99 );
	}
}
