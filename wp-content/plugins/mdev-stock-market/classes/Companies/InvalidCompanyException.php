<?php
/**
 * Invalid company data.
 *
 * @package MDSM
 */

declare( strict_types=1 );

namespace MDSM\Companies;

use InvalidArgumentException;

/**
 * Thrown by Company::from_array() when an input record is unusable. The
 * message is translated and safe to return to the stock feed.
 *
 * @since 0.2.0
 */
final class InvalidCompanyException extends InvalidArgumentException {
}
