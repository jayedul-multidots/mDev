#!/bin/sh
# WP-CLI entry point, installed as /usr/local/bin/wp.
#
# `docker compose exec wordpress ...` runs as root, and WP-CLI refuses to run
# as root without --allow-root. Running it as root would also leave root-owned
# files (uploads, caches, translations) that Apache, as www-data, cannot write.
# So when called as root, WP-CLI runs as www-data instead, as `make wp` does.
# To run as root deliberately, pass --allow-root or set WP_CLI_ALLOW_ROOT.
set -eu

phar=/usr/local/lib/wp-cli.phar

if [ "$(id -u)" -ne 0 ] || [ -n "${WP_CLI_ALLOW_ROOT:-}" ]; then
	exec "$phar" "$@"
fi

for arg in "$@"; do
	if [ "$arg" = --allow-root ]; then
		exec "$phar" "$@"
	fi
done

# Same HOME as `docker compose exec -u www-data`; the rest of the environment
# (e.g. XDEBUG_MODE, XDEBUG_SESSION) is kept.
export HOME=/var/www
exec setpriv --reuid=www-data --regid=www-data --init-groups "$phar" "$@"
