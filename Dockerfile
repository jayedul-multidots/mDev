# syntax=docker/dockerfile:1.7
#
# mdev WordPress image.
#
#   dev        WordPress core + tooling; custom code is bind-mounted locally.
#   production Immutable image: core + the custom themes and plugins. Only
#              wp-content/uploads is writable state.

ARG WP_VERSION=7.1
ARG PHP_VERSION=8.3
ARG NODE_VERSION=22

# -----------------------------------------------------------------------------
# Block editor assets, one stage per plugin (BuildKit builds them in parallel).
# -----------------------------------------------------------------------------
FROM node:22-alpine AS gb-assets
WORKDIR /build/mdev-gb
COPY wp-content/plugins/mdev-gb/package.json wp-content/plugins/mdev-gb/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY wp-content/plugins/mdev-gb/ ./
RUN npm run build

FROM node:22-alpine AS stock-market-assets
WORKDIR /build/mdev-stock-market
COPY wp-content/plugins/mdev-stock-market/package.json wp-content/plugins/mdev-stock-market/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY wp-content/plugins/mdev-stock-market/ ./
RUN npm run build

# -----------------------------------------------------------------------------
# Composer: each custom plugin's runtime autoloader only (--no-dev: the dev
# tools in require-dev are never installed in the image).
# -----------------------------------------------------------------------------
FROM composer:2 AS vendor
WORKDIR /app
COPY wp-content/plugins/mdev-gb/composer.json wp-content/plugins/mdev-gb/
COPY wp-content/plugins/mdev-gb/src/ wp-content/plugins/mdev-gb/src/
RUN composer dump-autoload --no-dev --classmap-authoritative --working-dir=wp-content/plugins/mdev-gb
# mdev-stock-market autoloads MDSM\ from classes/ and each block's classes
# from src/<block>/classes/, so both folders must be present when the
# authoritative classmap is generated.
COPY wp-content/plugins/mdev-stock-market/composer.json wp-content/plugins/mdev-stock-market/
COPY wp-content/plugins/mdev-stock-market/classes/ wp-content/plugins/mdev-stock-market/classes/
COPY wp-content/plugins/mdev-stock-market/src/ wp-content/plugins/mdev-stock-market/src/
RUN composer dump-autoload --no-dev --classmap-authoritative --working-dir=wp-content/plugins/mdev-stock-market

# -----------------------------------------------------------------------------
# Runtime base.
# -----------------------------------------------------------------------------
FROM wordpress:${WP_VERSION}-php${PHP_VERSION}-apache AS base

# WP-CLI. `wp` is a wrapper that runs it as www-data when called as root, so
# `docker compose exec wordpress wp ...` needs no --allow-root (see wp-cli.sh).
ADD --chmod=0755 https://raw.githubusercontent.com/wp-cli/builds/gh-pages/phar/wp-cli.phar /usr/local/lib/wp-cli.phar
COPY --chmod=0755 docker/wordpress/wp-cli.sh /usr/local/bin/wp

COPY docker/wordpress/php.ini /usr/local/etc/php/conf.d/zz-mdev.ini
COPY docker/wordpress/wp-config-mdev.php /usr/local/etc/mdev/wp-config-mdev.php
COPY --chmod=0755 docker/wordpress/mdev-provision.sh /usr/local/bin/mdev-provision

# Optional HTTPS vhost; it only activates when certificates are mounted at
# /etc/ssl/mdev (SSL_DIR in .env), e.g. a Cloudflare Origin Certificate.
# ports.conf is reduced to :80 because the vhost file declares `Listen 443`
# itself, only when the certificate files exist.
COPY docker/wordpress/apache-ssl.conf /etc/apache2/sites-available/mdev-ssl.conf
RUN a2enmod ssl headers && a2ensite mdev-ssl && echo 'Listen 80' > /etc/apache2/ports.conf

# Bake core into the docroot so the upstream entrypoint never copies files at
# start-up (which would also write into bind mounts). Bundled sample plugins
# are dropped; the image ships only the repository's custom plugins.
RUN set -eux; \
	rm -rf /usr/src/wordpress/wp-content/plugins/akismet /usr/src/wordpress/wp-content/plugins/hello.php; \
	cp -a /usr/src/wordpress/. /var/www/html/; \
	mkdir -p /var/www/html/wp-content/uploads; \
	chown -R www-data:www-data /var/www/html

# Loaded by wp-config-docker.php when the entrypoint generates wp-config.php.
ENV WORDPRESS_CONFIG_EXTRA="require_once '/usr/local/etc/mdev/wp-config-mdev.php';" \
	WP_CLI_CACHE_DIR=/tmp/wp-cli-cache

# -----------------------------------------------------------------------------
# Node.js runtime for the dev image (glibc build, to match the Debian base).
# -----------------------------------------------------------------------------
FROM node:${NODE_VERSION}-slim AS node

# -----------------------------------------------------------------------------
# Local development.
# -----------------------------------------------------------------------------
FROM base AS dev

# Composer and Node/npm for each plugin's quality tools and JS tests inside
# the container (the repository is mounted at /app by docker-compose.override.yml).
COPY --from=composer:2 /usr/bin/composer /usr/local/bin/composer
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
	&& ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx
ENV COMPOSER_HOME=/tmp/composer \
	COMPOSER_ALLOW_SUPERUSER=1 \
	npm_config_cache=/tmp/npm-cache \
	npm_config_update_notifier=false

# Xdebug for step debugging, local only: never part of the production image.
# Idle unless the container's XDEBUG_MODE is `debug` (see xdebug.ini and the
# README's "Step debugging"). install-php-extensions fetches the build tools
# the upstream image removed and cleans them up again.
COPY --from=mlocati/php-extension-installer:2 /usr/bin/install-php-extensions /usr/local/bin/
RUN install-php-extensions xdebug-3.5.3
COPY docker/wordpress/xdebug.ini /usr/local/etc/php/conf.d/zz-xdebug.ini

# -----------------------------------------------------------------------------
# Production.
# -----------------------------------------------------------------------------
FROM base AS production

COPY --from=vendor --chown=www-data:www-data /app/wp-content/plugins/ /var/www/html/wp-content/plugins/

COPY --chown=www-data:www-data wp-content/themes/mdev-block/ /var/www/html/wp-content/themes/mdev-block/
COPY --chown=www-data:www-data wp-content/themes/mdev-fse/ /var/www/html/wp-content/themes/mdev-fse/
# Active site theme. Its compiled CSS/JS (assets/build/) is committed.
COPY --chown=www-data:www-data wp-content/themes/vaultrix/ /var/www/html/wp-content/themes/vaultrix/

COPY --chown=www-data:www-data wp-content/plugins/mdev-gb/mdev-gb.php wp-content/plugins/mdev-gb/readme.txt /var/www/html/wp-content/plugins/mdev-gb/
COPY --chown=www-data:www-data wp-content/plugins/mdev-gb/src/ /var/www/html/wp-content/plugins/mdev-gb/src/
COPY --chown=www-data:www-data wp-content/plugins/mdev-gb/views/ /var/www/html/wp-content/plugins/mdev-gb/views/
COPY --from=gb-assets --chown=www-data:www-data /build/mdev-gb/build/ /var/www/html/wp-content/plugins/mdev-gb/build/

# src/ is needed at runtime: block classes autoload from src/<block>/classes/.
# The blocks themselves (block.json, render.php, assets) register from build/.
COPY --chown=www-data:www-data wp-content/plugins/mdev-stock-market/mdev-stock-market.php /var/www/html/wp-content/plugins/mdev-stock-market/
COPY --chown=www-data:www-data wp-content/plugins/mdev-stock-market/classes/ /var/www/html/wp-content/plugins/mdev-stock-market/classes/
COPY --chown=www-data:www-data wp-content/plugins/mdev-stock-market/src/ /var/www/html/wp-content/plugins/mdev-stock-market/src/
COPY --from=stock-market-assets --chown=www-data:www-data /build/mdev-stock-market/build/ /var/www/html/wp-content/plugins/mdev-stock-market/build/
