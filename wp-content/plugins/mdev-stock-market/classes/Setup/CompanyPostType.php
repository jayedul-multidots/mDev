<?php
/**
 * Company custom post type.
 *
 * @package MDSM
 */

declare( strict_types=1 );

namespace MDSM\Setup;

/**
 * Registers the mdsm-company post type: a company with a title and a
 * description (the post content), listed in site search and with a public
 * archive at /companies/.
 *
 * @since 0.1.0
 */
final class CompanyPostType {

	/**
	 * Post type key.
	 *
	 * @since 0.1.0
	 */
	public const POST_TYPE = 'mdsm-company';

	/**
	 * URL base for the archive (/companies/) and single companies (/companies/<slug>/).
	 *
	 * @since 0.1.0
	 */
	public const REWRITE_SLUG = 'companies';

	/**
	 * Register the post type. Hooked to `init`.
	 *
	 * @since 0.1.0
	 *
	 * @return void
	 */
	public function register(): void {
		register_post_type( self::POST_TYPE, $this->args() );
	}

	/**
	 * Plugin activation: register the post type now (init has already run in
	 * the activation request) so its archive and single URLs are included in
	 * the rewrite rules.
	 *
	 * Soft flush only: the rewrite_rules option is rebuilt and .htaccess is
	 * never written (the codebase is treated as read-only).
	 *
	 * @since 0.1.0
	 *
	 * @return void
	 */
	public function activate(): void {
		$this->register();
		flush_rewrite_rules( false );
	}

	/**
	 * Plugin deactivation: drop the post type's rewrite rules. Company posts
	 * are kept.
	 *
	 * @since 0.1.0
	 *
	 * @return void
	 */
	public function deactivate(): void {
		unregister_post_type( self::POST_TYPE );
		flush_rewrite_rules( false );
	}

	/**
	 * Arguments for register_post_type().
	 *
	 * @since 0.1.0
	 *
	 * @return array<string, mixed>
	 */
	private function args(): array {
		return [
			'labels'              => $this->labels(),
			'description'         => __( 'Companies shown by the stock market blocks.', 'mdev-stock-market' ),
			'public'              => true,
			'exclude_from_search' => false,
			'has_archive'         => true,
			'rewrite'             => [
				'slug'       => self::REWRITE_SLUG,
				'with_front' => false,
			],
			// Block editor and REST access (needed by the blocks to query companies).
			'show_in_rest'        => true,
			'menu_icon'           => 'dashicons-building',
			// Company title and description; custom-fields exposes the synced
			// meta (MDSM\Companies\CompanyMeta) in the REST API.
			'supports'            => [ 'title', 'editor', 'custom-fields' ],
		];
	}

	/**
	 * Admin and front-end labels.
	 *
	 * @since 0.1.0
	 *
	 * @return array<string, string>
	 */
	private function labels(): array {
		return [
			// Also used for the admin menu (menu_name defaults to name).
			'name'               => _x( 'mDev Company', 'post type general name', 'mdev-stock-market' ),
			'singular_name'      => _x( 'Company', 'post type singular name', 'mdev-stock-market' ),
			'add_new'            => __( 'Add New Company', 'mdev-stock-market' ),
			'add_new_item'       => __( 'Add New Company', 'mdev-stock-market' ),
			'edit_item'          => __( 'Edit Company', 'mdev-stock-market' ),
			'new_item'           => __( 'New Company', 'mdev-stock-market' ),
			'view_item'          => __( 'View Company', 'mdev-stock-market' ),
			'view_items'         => __( 'View Companies', 'mdev-stock-market' ),
			'search_items'       => __( 'Search Companies', 'mdev-stock-market' ),
			'not_found'          => __( 'No companies found.', 'mdev-stock-market' ),
			'not_found_in_trash' => __( 'No companies found in Trash.', 'mdev-stock-market' ),
			'all_items'          => __( 'All Companies', 'mdev-stock-market' ),
			'archives'           => __( 'Company Archives', 'mdev-stock-market' ),
			'item_published'     => __( 'Company published.', 'mdev-stock-market' ),
			'item_updated'       => __( 'Company updated.', 'mdev-stock-market' ),
		];
	}
}
