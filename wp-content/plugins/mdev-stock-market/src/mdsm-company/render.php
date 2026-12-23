<?php
/**
 * Server-side render for mdsm/mdsm-company: the selected company's name,
 * linked to its page, and its description.
 *
 * Renders nothing when no company is selected or the company cannot be shown
 * (see CompanyView for the rules).
 *
 * Escaping: the name is plain text (esc_html()), the link goes through
 * esc_url(), and the description is post content run through the_content and
 * then wp_kses_post().
 *
 * @see https://github.com/WordPress/gutenberg/blob/trunk/docs/reference-guides/block-api/block-metadata.md#render
 *
 * @package MDSM
 */

use MDSM\MdsmCompany\CompanyView;

/**
 * Block render variables.
 *
 * @var array<string, mixed> $attributes Block attributes.
 * @var string               $content    Inner block content.
 * @var \WP_Block            $block      Block instance.
 */

defined( 'ABSPATH' ) || exit;

$mdsm_company = ( new CompanyView() )->build( $attributes );

if ( null === $mdsm_company ) {
	return;
}
?>
<div <?php echo get_block_wrapper_attributes(); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- get_block_wrapper_attributes() escapes every attribute value. ?>>
	<h2 class="wp-block-mdsm-mdsm-company__name">
		<?php if ( '' !== $mdsm_company['url'] ) : ?>
			<a href="<?php echo esc_url( $mdsm_company['url'] ); ?>"><?php echo esc_html( $mdsm_company['name'] ); ?></a>
		<?php else : ?>
			<?php echo esc_html( $mdsm_company['name'] ); ?>
		<?php endif; ?>
	</h2>
	<?php if ( '' !== $mdsm_company['description'] ) : ?>
		<div class="wp-block-mdsm-mdsm-company__description">
			<?php echo wp_kses_post( $mdsm_company['description'] ); ?>
		</div>
	<?php endif; ?>
</div>
