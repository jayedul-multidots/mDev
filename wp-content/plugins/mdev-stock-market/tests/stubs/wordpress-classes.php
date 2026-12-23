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

if ( ! class_exists( 'WP_Error' ) ) {
	/**
	 * Error stand-in.
	 */
	class WP_Error {
		public function __construct(
			public string $code = '',
			public string $message = '',
			public mixed $data = ''
		) {
		}

		public function get_error_code(): string {
			return $this->code;
		}

		public function get_error_message(): string {
			return $this->message;
		}

		public function get_error_data(): mixed {
			return $this->data;
		}
	}
}

if ( ! class_exists( 'WP_REST_Request' ) ) {
	/**
	 * REST request stand-in: parameters and headers (header names are
	 * matched like WordPress does: case-insensitive, dashes as underscores).
	 */
	class WP_REST_Request {
		private array $params  = [];
		private array $headers = [];

		public function __construct( string $method = 'GET', string $route = '' ) {
		}

		public function set_param( string $key, mixed $value ): void {
			$this->params[ $key ] = $value;
		}

		public function get_param( string $key ): mixed {
			return $this->params[ $key ] ?? null;
		}

		public function set_header( string $key, string $value ): void {
			$this->headers[ self::canonicalize( $key ) ] = $value;
		}

		public function get_header( string $key ): ?string {
			return $this->headers[ self::canonicalize( $key ) ] ?? null;
		}

		private static function canonicalize( string $key ): string {
			return str_replace( '-', '_', strtolower( $key ) );
		}
	}
}

if ( ! class_exists( 'WP_REST_Response' ) ) {
	/**
	 * REST response stand-in.
	 */
	class WP_REST_Response {
		public function __construct(
			public mixed $data = null,
			public int $status = 200
		) {
		}

		public function get_data(): mixed {
			return $this->data;
		}

		public function get_status(): int {
			return $this->status;
		}
	}
}
