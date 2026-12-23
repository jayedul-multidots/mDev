<?php
/**
 * Company post storage.
 *
 * @package MDSM
 */

declare( strict_types=1 );

namespace MDSM\Companies;

use MDSM\Setup\CompanyPostType;
use RuntimeException;
use WP_Post;

/**
 * Stores companies as `mdsm-company` posts with their synced meta, through
 * the core post and meta APIs.
 *
 * @since 0.2.0
 */
final class CompanyRepository implements CompanyStore {

	/**
	 * Most symbols looked up at once (the sync route's batch limit).
	 *
	 * @since 0.2.0
	 */
	public const MAX_LOOKUP = 100;

	/**
	 * Statuses a company post can have. Trash is included so that a trashed
	 * company is found, and not created again.
	 */
	private const STATUSES = [ 'publish', 'future', 'draft', 'pending', 'private', 'trash' ];

	/**
	 * Find the posts of the given symbols.
	 *
	 * @since 0.2.0
	 *
	 * @param string[] $symbols Symbols (at most MAX_LOOKUP; extra ones are ignored).
	 * @return array<string, StoredCompany> Found companies by symbol. Should a
	 *                                      symbol have several posts, the oldest wins.
	 */
	public function find_by_symbols( array $symbols ): array {
		$symbols = array_slice( array_values( array_unique( $symbols ) ), 0, self::MAX_LOOKUP );
		if ( [] === $symbols ) {
			return [];
		}

		$posts = get_posts(
			[
				'post_type'              => CompanyPostType::POST_TYPE,
				'post_status'            => self::STATUSES,
				'posts_per_page'         => count( $symbols ),
				'orderby'                => 'ID',
				'order'                  => 'ASC',
				'no_found_rows'          => true,
				'update_post_term_cache' => false,
				// phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_query -- Exact match on the purpose-built, unique mdsm_symbol key, at most 100 values per sync request.
				'meta_query'             => [
					[
						'key'     => CompanyMeta::SYMBOL,
						'value'   => $symbols,
						'compare' => 'IN',
					],
				],
			]
		);

		$found = [];
		foreach ( $posts as $post ) {
			$stored = $this->snapshot( $post );
			$symbol = $stored->meta[ CompanyMeta::SYMBOL ];
			if ( '' !== $symbol && ! isset( $found[ $symbol ] ) ) {
				$found[ $symbol ] = $stored;
			}
		}

		return $found;
	}

	/**
	 * Create a company post with its meta. The slug is the symbol, so the
	 * company lives at /companies/<symbol>/.
	 *
	 * @since 0.2.0
	 *
	 * @param Company $company     Company.
	 * @param string  $post_status Status of the new post.
	 * @param int     $synced_at   Sync time (Unix).
	 * @return int Post ID.
	 *
	 * @throws RuntimeException When WordPress refuses the post.
	 */
	public function insert( Company $company, string $post_status, int $synced_at ): int {
		$post_id = wp_insert_post(
			wp_slash(
				[
					'post_type'    => CompanyPostType::POST_TYPE,
					'post_status'  => $post_status,
					'post_title'   => $company->name,
					'post_name'    => sanitize_title( $company->symbol ),
					'post_content' => '',
					'meta_input'   => $company->to_meta() + [ CompanyMeta::SYNCED_AT => $synced_at ],
				]
			),
			true
		);

		if ( is_wp_error( $post_id ) ) {
			throw new RuntimeException( esc_html( $post_id->get_error_message() ) );
		}

		return $post_id;
	}

	/**
	 * Write a company's changed data to its post.
	 *
	 * @since 0.2.0
	 *
	 * @param StoredCompany $stored       Existing post.
	 * @param Company       $company      Company as reported now.
	 * @param bool          $update_title Also set the post title to the company name.
	 * @param int           $synced_at    Sync time (Unix).
	 * @return void
	 *
	 * @throws RuntimeException When WordPress refuses the title update.
	 */
	public function update( StoredCompany $stored, Company $company, bool $update_title, int $synced_at ): void {
		if ( $update_title ) {
			$result = wp_update_post(
				wp_slash(
					[
						'ID'         => $stored->post_id,
						'post_title' => $company->name,
					]
				),
				true
			);
			if ( is_wp_error( $result ) ) {
				throw new RuntimeException( esc_html( $result->get_error_message() ) );
			}
		}

		foreach ( $company->to_meta() as $key => $value ) {
			update_post_meta( $stored->post_id, $key, wp_slash( $value ) );
		}
		$this->touch( $stored->post_id, $synced_at );
	}

	/**
	 * Record that a sync listed the company.
	 *
	 * @since 0.2.0
	 *
	 * @param int $post_id   Post ID.
	 * @param int $synced_at Sync time (Unix).
	 * @return void
	 */
	public function touch( int $post_id, int $synced_at ): void {
		update_post_meta( $post_id, CompanyMeta::SYNCED_AT, $synced_at );
	}

	/**
	 * Snapshot of a post and its synced meta (the meta cache is already
	 * primed by get_posts()).
	 *
	 * @param WP_Post $post Company post.
	 * @return StoredCompany
	 */
	private function snapshot( WP_Post $post ): StoredCompany {
		$meta = [];
		foreach ( CompanyMeta::KEYS as $key ) {
			$value        = get_post_meta( $post->ID, $key, true );
			$meta[ $key ] = is_scalar( $value ) ? (string) $value : '';
		}

		return new StoredCompany( $post->ID, $post->post_status, $meta );
	}
}
