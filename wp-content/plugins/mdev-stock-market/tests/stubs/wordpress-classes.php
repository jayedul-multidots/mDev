<?php
/**
 * Minimal stand-ins for WordPress classes used by unit tests.
 *
 * Unit tests run without WordPress; these provide just the surface the
 * plugin touches. Each is defined only if the real class is absent.
 *
 * @package MDSM\Tests
 */

// phpcs:disable Squiz.Commenting, WordPress.NamingConventions

if ( ! class_exists( 'WP_Post' ) ) {
	/**
	 * Post stand-in.
	 */
	class WP_Post {
		public int $ID = 0;
		public string $post_title = '';
		public string $post_content = '';
		public string $post_status = 'publish';
		public string $post_type = 'post';
		public string $post_password = '';

		public function __construct( array $props = [] ) {
			foreach ( $props as $key => $value ) {
				$this->$key = $value;
			}
		}
	}
}
