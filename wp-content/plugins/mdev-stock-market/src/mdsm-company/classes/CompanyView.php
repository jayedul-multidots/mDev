<?php
/**
 * View data for the mdsm/mdsm-company block.
 *
 * @package MDSM
 */

declare( strict_types=1 );

namespace MDSM\MdsmCompany;

use MDSM\Setup\CompanyPostType;
use WP_Post;

/**
 * Turns the block's companyId attribute into what render.php prints: the
 * company's name, URL and description.
 *
 * Only published, publicly viewable companies are shown, so drafts, private,
 * scheduled and trashed companies never reach the front end. A
 * password-protected company shows its name and link but never its
 * description, even to a visitor who has entered the password: the page that
 * holds the block is not the company's own page and may be served from the
 * full-page cache to everyone.
 *
 * A company's description can itself contain this block. Companies whose
 * descriptions are being rendered are tracked, and a block for one of them
 * renders nothing, so a company never shows inside its own description
 * (directly or through other companies), which would recurse forever.
 *
 * @since 0.1.0
 */
final class CompanyView {

	/**
	 * IDs of the companies whose descriptions are being rendered.
	 *
	 * Static because each render.php call creates its own CompanyView, and a
	 * nested block is rendered while its parent's description is.
	 *
	 * @since 0.1.0
	 *
	 * @var array<int, true>
	 */
	private static array $rendering = [];

	/**
	 * View data for the block, or null when it should render nothing.
	 *
	 * Values are raw: render.php escapes them on output.
	 *
	 * @since 0.1.0
	 *
	 * @param array<string, mixed> $attributes Block attributes.
	 * @return array{name: string, url: string, description: string}|null
	 */
	public function build( array $attributes ): ?array {
		$company = $this->find( self::company_id( $attributes ) );

		if ( null === $company || isset( self::$rendering[ $company->ID ] ) ) {
			return null;
		}

		return [
			'name'        => $this->name( $company ),
			'url'         => (string) get_permalink( $company ),
			'description' => $this->description( $company ),
		];
	}

	/**
	 * Selected company ID from the block attributes; 0 when none is selected.
	 *
	 * WordPress validates attributes against block.json before rendering, so
	 * anything but a positive integer means no selection.
	 *
	 * @since 0.1.0
	 *
	 * @param array<string, mixed> $attributes Block attributes.
	 * @return int
	 */
	public static function company_id( array $attributes ): int {
		$id = $attributes['companyId'] ?? 0;

		return is_int( $id ) && $id > 0 ? $id : 0;
	}

	/**
	 * The company with this ID, if it exists and anyone may view it.
	 *
	 * @since 0.1.0
	 *
	 * @param int $id Company ID, 0 for none.
	 * @return WP_Post|null
	 */
	private function find( int $id ): ?WP_Post {
		if ( 0 === $id ) {
			return null;
		}

		$post = get_post( $id );

		if (
			! $post instanceof WP_Post
			|| CompanyPostType::POST_TYPE !== $post->post_type
			|| ! is_post_publicly_viewable( $post )
		) {
			return null;
		}

		return $post;
	}

	/**
	 * Company name as plain text, with a fallback for untitled companies so
	 * the link always has text.
	 *
	 * @since 0.1.0
	 *
	 * @param WP_Post $company Company.
	 * @return string
	 */
	private function name( WP_Post $company ): string {
		$name = trim( wp_strip_all_tags( get_the_title( $company ) ) );

		return '' !== $name ? $name : __( '(no title)', 'mdsm' );
	}

	/**
	 * Company description: its content, rendered as on its own page (blocks,
	 * shortcodes, embeds). Empty for password-protected companies.
	 *
	 * @since 0.1.0
	 *
	 * @param WP_Post $company Company.
	 * @return string HTML.
	 */
	private function description( WP_Post $company ): string {
		if ( '' !== $company->post_password ) {
			return '';
		}

		self::$rendering[ $company->ID ] = true;

		try {
			/** This filter is documented in wp-includes/post-template.php */
			$description = apply_filters( 'the_content', $company->post_content ); // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- Core filter, applied to render the description like post content.
		} finally {
			unset( self::$rendering[ $company->ID ] );
		}

		return is_string( $description ) ? $description : '';
	}
}
