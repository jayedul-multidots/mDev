<?php
/**
 * A company post as stored.
 *
 * @package MDSM
 */

declare( strict_types=1 );

namespace MDSM\Companies;

/**
 * Snapshot of an existing company post: its ID, status and synced meta, for
 * comparing with what the stock feed reports now.
 *
 * @since 0.2.0
 */
final class StoredCompany {

	/**
	 * Create the snapshot.
	 *
	 * @since 0.2.0
	 *
	 * @param int                   $post_id     Post ID.
	 * @param string                $post_status Post status.
	 * @param array<string, string> $meta        Stored values by meta key, as
	 *                                           strings (WordPress's storage form).
	 */
	public function __construct(
		public readonly int $post_id,
		public readonly string $post_status,
		public readonly array $meta,
	) {
	}

	/**
	 * Whether any synced value differs from the company's.
	 *
	 * @since 0.2.0
	 *
	 * @param Company $company Company as reported now.
	 * @return bool
	 */
	public function differs_from( Company $company ): bool {
		foreach ( $company->to_meta() as $key => $value ) {
			if ( ( $this->meta[ $key ] ?? '' ) !== (string) $value ) {
				return true;
			}
		}

		return false;
	}

	/**
	 * Whether the listed name changed. Only then does the sync rewrite the
	 * post title, so a title edited by hand survives unchanged listings.
	 *
	 * @since 0.2.0
	 *
	 * @param Company $company Company as reported now.
	 * @return bool
	 */
	public function name_changed( Company $company ): bool {
		return ( $this->meta[ CompanyMeta::COMPANY_NAME ] ?? '' ) !== $company->name;
	}

	/**
	 * Whether the post is in the trash. A trashed company stays trashed: the
	 * sync neither updates it nor creates a duplicate.
	 *
	 * @since 0.2.0
	 *
	 * @return bool
	 */
	public function is_trashed(): bool {
		return 'trash' === $this->post_status;
	}
}
