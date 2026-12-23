<?php
/**
 * Covers MDSM\MdsmCompany\CompanyView.
 *
 * @package MDSM\Tests
 */

declare( strict_types=1 );

namespace MDSM\Tests\Unit\MdsmCompany;

use Brain\Monkey;
use Brain\Monkey\Filters;
use Brain\Monkey\Functions;
use MDSM\MdsmCompany\CompanyView;
use Mockery\Adapter\Phpunit\MockeryPHPUnitIntegration;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use RuntimeException;
use WP_Post;

/**
 * The block shows a published company's name, link and rendered description;
 * it shows nothing without a viewable company, withholds the description of
 * password-protected companies, and never renders a company inside its own
 * description.
 */
final class CompanyViewTest extends TestCase {

	use MockeryPHPUnitIntegration;

	/**
	 * Posts by ID, returned by the get_post() stub.
	 *
	 * @var array<int, WP_Post>
	 */
	private array $posts = [];

	/**
	 * Set up Brain Monkey and an in-memory post store.
	 */
	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();

		Functions\stubTranslationFunctions();
		Functions\stubs(
			[
				'get_post'                  => fn ( int $id ): ?WP_Post => $this->posts[ $id ] ?? null,
				'is_post_publicly_viewable' => static fn ( WP_Post $post ): bool => 'publish' === $post->post_status,
				'get_the_title'             => static fn ( WP_Post $post ): string => $post->post_title,
				'get_permalink'             => static fn ( WP_Post $post ): string => 'https://example.test/companies/' . $post->ID . '/',
				'wp_strip_all_tags'         => static fn ( string $text ): string => strip_tags( $text ),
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
	 * A published company shows its name, link and description rendered
	 * through the_content.
	 */
	public function test_builds_published_company(): void {
		$this->add_company( 7, [ 'post_content' => '<!-- wp:paragraph --><p>Online retail.</p><!-- /wp:paragraph -->' ] );

		Filters\expectApplied( 'the_content' )
			->once()
			->with( '<!-- wp:paragraph --><p>Online retail.</p><!-- /wp:paragraph -->' )
			->andReturn( '<p>Online retail.</p>' );

		self::assertSame(
			[
				'name'        => 'Amazon',
				'url'         => 'https://example.test/companies/7/',
				'description' => '<p>Online retail.</p>',
			],
			( new CompanyView() )->build( [ 'companyId' => 7 ] )
		);
	}

	/**
	 * Nothing renders without a selected company or with an invalid value.
	 *
	 * @param array<string, mixed> $attributes Block attributes.
	 */
	#[DataProvider( 'no_selection_provider' )]
	public function test_renders_nothing_without_a_selection( array $attributes ): void {
		$this->add_company( 7 );

		self::assertSame( 0, CompanyView::company_id( $attributes ) );
		self::assertNull( ( new CompanyView() )->build( $attributes ) );
	}

	/**
	 * Attribute values that mean "no company selected".
	 *
	 * @return array<string, array{array<string, mixed>}>
	 */
	public static function no_selection_provider(): array {
		return [
			'missing'  => [ [] ],
			'default'  => [ [ 'companyId' => 0 ] ],
			'negative' => [ [ 'companyId' => -7 ] ],
			'string'   => [ [ 'companyId' => '7' ] ],
			'float'    => [ [ 'companyId' => 7.0 ] ],
			'array'    => [ [ 'companyId' => [ 7 ] ] ],
		];
	}

	/**
	 * Nothing renders for a company that is gone or another post type.
	 */
	public function test_renders_nothing_for_missing_post_or_other_post_type(): void {
		$this->posts[3] = new WP_Post(
			[
				'ID'         => 3,
				'post_title' => 'Hello world',
				'post_type'  => 'post',
			]
		);

		self::assertNull( ( new CompanyView() )->build( [ 'companyId' => 99 ] ) );
		self::assertNull( ( new CompanyView() )->build( [ 'companyId' => 3 ] ) );
	}

	/**
	 * Companies that are not publicly viewable never reach the front end.
	 *
	 * @param string $status Post status.
	 */
	#[DataProvider( 'hidden_status_provider' )]
	public function test_renders_nothing_for_unpublished_company( string $status ): void {
		$this->add_company( 7, [ 'post_status' => $status ] );

		self::assertNull( ( new CompanyView() )->build( [ 'companyId' => 7 ] ) );
	}

	/**
	 * Statuses anonymous visitors cannot view.
	 *
	 * @return array<string, array{string}>
	 */
	public static function hidden_status_provider(): array {
		return [
			'draft'   => [ 'draft' ],
			'pending' => [ 'pending' ],
			'private' => [ 'private' ],
			'future'  => [ 'future' ],
			'trash'   => [ 'trash' ],
		];
	}

	/**
	 * A password-protected company shows its name and link only, and its
	 * content is never rendered.
	 */
	public function test_withholds_description_of_password_protected_company(): void {
		$this->add_company(
			7,
			[
				'post_password' => 'secret',
				'post_content'  => '<p>Confidential.</p>',
			]
		);

		Filters\expectApplied( 'the_content' )->never();

		$view = ( new CompanyView() )->build( [ 'companyId' => 7 ] );

		self::assertIsArray( $view );
		self::assertSame( 'Amazon', $view['name'] );
		self::assertSame( '', $view['description'] );
	}

	/**
	 * The name is plain text, and untitled companies get a fallback so the
	 * link always has text.
	 */
	public function test_name_is_plain_text_with_fallback(): void {
		$this->add_company( 7, [ 'post_title' => '  <em>Amazon</em> Inc. ' ] );
		$this->add_company( 8, [ 'post_title' => '' ] );

		self::assertSame( 'Amazon Inc.', ( new CompanyView() )->build( [ 'companyId' => 7 ] )['name'] ?? null );
		self::assertSame( '(no title)', ( new CompanyView() )->build( [ 'companyId' => 8 ] )['name'] ?? null );
	}

	/**
	 * A company inside its own description renders nothing, while other
	 * companies nest normally; once its description is done the company
	 * renders again.
	 */
	public function test_company_never_renders_inside_its_own_description(): void {
		$this->add_company( 7 );
		$this->add_company( 8, [ 'post_title' => 'Apple' ] );

		$nested = [];

		Filters\expectApplied( 'the_content' )
			->andReturnUsing(
				static function () use ( &$nested ): string {
					// Blocks inside company 7's description.
					if ( [] === $nested ) {
						$nested['self']  = ( new CompanyView() )->build( [ 'companyId' => 7 ] );
						$nested['other'] = ( new CompanyView() )->build( [ 'companyId' => 8 ] );
					}
					return '<p>Description.</p>';
				}
			);

		$view = ( new CompanyView() )->build( [ 'companyId' => 7 ] );

		self::assertIsArray( $view );
		self::assertNull( $nested['self'] );
		self::assertIsArray( $nested['other'] );
		self::assertSame( 'Apple', $nested['other']['name'] );
		self::assertIsArray( ( new CompanyView() )->build( [ 'companyId' => 7 ] ) );
	}

	/**
	 * The guard is released even when rendering the description fails, so
	 * the company is not hidden for the rest of the request.
	 */
	public function test_guard_is_released_when_description_fails(): void {
		$this->add_company( 7 );

		Filters\expectApplied( 'the_content' )
			->once()
			->andThrow( new RuntimeException( 'Filter failed.' ) );

		try {
			( new CompanyView() )->build( [ 'companyId' => 7 ] );
			self::fail( 'The filter exception should propagate.' );
		} catch ( RuntimeException $e ) {
			self::assertSame( 'Filter failed.', $e->getMessage() );
		}

		Filters\expectApplied( 'the_content' )->once()->andReturn( '<p>Back.</p>' );

		self::assertSame( '<p>Back.</p>', ( new CompanyView() )->build( [ 'companyId' => 7 ] )['description'] ?? null );
	}

	/**
	 * A filter returning a non-string leaves the description empty.
	 */
	public function test_non_string_filter_result_gives_empty_description(): void {
		$this->add_company( 7 );

		Filters\expectApplied( 'the_content' )->once()->andReturn( null );

		self::assertSame( '', ( new CompanyView() )->build( [ 'companyId' => 7 ] )['description'] ?? null );
	}

	/**
	 * Add a published company to the in-memory store.
	 *
	 * @param int                  $id    Post ID.
	 * @param array<string, mixed> $props Properties overriding the defaults.
	 * @return void
	 */
	private function add_company( int $id, array $props = [] ): void {
		$this->posts[ $id ] = new WP_Post(
			$props + [
				'ID'          => $id,
				'post_title'  => 'Amazon',
				'post_type'   => 'mdsm-company',
				'post_status' => 'publish',
			]
		);
	}
}
