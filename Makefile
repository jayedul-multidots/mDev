# mdev local development helpers. Run `make help`.
# Everything runs in containers: no host PHP/Composer required.

SHELL := /bin/bash
COMPOSE := docker compose
TOOLS := $(COMPOSE) --profile tools run --rm
# XDEBUG=1 step-debugs the PHP that `make wp`, `make shell` and
# `make test-integration` run in the wordpress container (README: Step debugging).
XDEBUG_ENV := -e XDEBUG_MODE=debug -e XDEBUG_SESSION=1
XDEBUG_EXEC := $(if $(filter 1,$(XDEBUG)),$(XDEBUG_ENV))
WP := $(COMPOSE) exec -u www-data $(XDEBUG_EXEC) wordpress wp
# Host npm is much faster than a bind-mounted container on macOS; fall back to the container.
NPM := $(shell command -v npm >/dev/null 2>&1 && echo "npm --prefix wp-content/plugins/mdev-gb" || echo "$(TOOLS) node npm")
# The stock feed service (Node.js, services/stock-feed): same host/container choice.
FEED_DIR := services/stock-feed
FEED_NPM := $(shell command -v npm >/dev/null 2>&1 && echo "npm --prefix $(FEED_DIR)" || echo "$(TOOLS) -w /app/$(FEED_DIR) node npm")

# Custom plugins. Each has a single composer.json: its runtime autoloader, plus
# PHPCS, PHPStan and PHPUnit in require-dev (all in the plugin's vendor/).
# There is no root composer.json.
PLUGINS := mdev-gb mdev-stock-market
# Plugin whose unit tests `make test-debug` runs.
PLUGIN ?= mdev-gb
# Composer in a plugin folder, inside the running wordpress container (PHP 8.3,
# like production), as the host user so generated files stay yours.
# Usage: $(call plugin_composer,<plugin>) <composer arguments>
plugin_composer = $(COMPOSE) exec -T -u "$(MDEV_UID):$(MDEV_GID)" -w /app/wp-content/plugins/$(1) wordpress composer

export MDEV_UID := $(shell id -u)
export MDEV_GID := $(shell id -g)

.DEFAULT_GOAL := help

.PHONY: help
help: ## List available targets
	@grep -E '^[a-zA-Z0-9_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-16s\033[0m %s\n", $$1, $$2}'

.PHONY: init
init: .env network up install build provision ## First-time setup: containers, deps, assets, WordPress install
	@echo "Ready: $$(grep '^WP_HOME=' .env | cut -d= -f2)/wp-admin"

.env:
	cp .env.example .env
	@$(MAKE) --no-print-directory salts-write
	@$(MAKE) --no-print-directory feed-token-write
	@echo "Created .env from .env.example - review it."

.PHONY: network
network: ## Create the external traenet network if missing
	@docker network inspect traenet >/dev/null 2>&1 || docker network create traenet

.PHONY: install
install: composer-install npm-install ## Install Composer and npm dependencies

.PHONY: composer-install
composer-install: ## Composer install in each plugin: autoloader + dev tools (needs make up)
	@for p in $(PLUGINS); do echo "== $$p"; $(call plugin_composer,$$p) install --no-interaction --no-progress || exit 1; done

.PHONY: composer-update
composer-update: ## Composer update in each plugin (refreshes its composer.lock)
	@for p in $(PLUGINS); do echo "== $$p"; $(call plugin_composer,$$p) update --no-interaction --no-progress || exit 1; done

.PHONY: npm-install
npm-install: ## npm ci for mdev-gb and the stock feed service
	$(NPM) ci
	$(FEED_NPM) ci

.PHONY: build
build: ## Build mdev-gb block assets
	$(NPM) run build

.PHONY: watch
watch: ## Rebuild mdev-gb block assets on change
	$(NPM) run start

.PHONY: up
up: network ## Start containers
	$(COMPOSE) up -d --build --wait

.PHONY: down
down: ## Stop containers
	$(COMPOSE) down

.PHONY: provision
provision: ## Install/upgrade WordPress, activate theme and plugins
	$(COMPOSE) exec -T -u www-data wordpress mdev-provision

.PHONY: logs
logs: ## Follow container logs
	$(COMPOSE) logs -f

.PHONY: debug-log
debug-log: ## Follow the WordPress debug log (PHP notices, warnings, errors)
	$(COMPOSE) exec wordpress tail -n 50 -f /tmp/wp-debug.log

.PHONY: shell
shell: ## Shell in the wordpress container (www-data); XDEBUG=1 debugs every PHP command in it
	$(COMPOSE) exec -u www-data $(XDEBUG_EXEC) wordpress bash

.PHONY: wp
wp: ## Run WP-CLI, e.g. make wp ARGS="plugin list"
	$(WP) $(ARGS)

.PHONY: npm
npm: ## Run npm for mdev-gb inside the container, e.g. make npm ARGS="run test:unit" (first time: ARGS=ci)
	$(COMPOSE) exec -w /var/www/html/wp-content/plugins/mdev-gb wordpress npm $(ARGS)

.PHONY: check
check: lint test ## Run the full quality gate (PHP + JS)

.PHONY: lint
lint: ## PHPCS and PHPStan per plugin (needs make up), ESLint, Stylelint, TypeScript
	@for p in $(PLUGINS); do \
		echo "== $$p: PHPCS"; $(call plugin_composer,$$p) phpcs || exit 1; \
		echo "== $$p: PHPStan"; $(call plugin_composer,$$p) phpstan || exit 1; \
	done
	$(NPM) run lint:js
	$(NPM) run lint:css
	$(NPM) run typecheck
	$(FEED_NPM) run lint
	$(FEED_NPM) run typecheck

.PHONY: test
test: ## PHPUnit per plugin (needs make up), Vitest and the stock feed's node:test suite
	@for p in $(PLUGINS); do echo "== $$p: PHPUnit"; $(call plugin_composer,$$p) test || exit 1; done
	$(NPM) run test:unit
	$(FEED_NPM) test

.PHONY: feed-logs
feed-logs: ## Follow the stock feed service's logs (company syncs, price stream)
	$(COMPOSE) logs -f stock-feed

.PHONY: feed-sync
feed-sync: ## Sync the company list now (restarts the stock feed, which syncs at start-up)
	$(COMPOSE) restart stock-feed

.PHONY: prices
prices: ## Show the latest prices the stock feed stored in Redis
	@$(COMPOSE) exec -T redis sh -c 'for s in $$(redis-cli --no-auth-warning ZREVRANGE mdsm:prices 0 -1); do printf "%-8s " "$$s"; redis-cli --no-auth-warning HMGET "mdsm:price:$$s" price timestamp | paste -sd " " -; done'

.PHONY: feed-token
feed-token: ## Print a fresh MDSM_FEED_TOKEN for .env
	@echo "MDSM_FEED_TOKEN=$$(openssl rand -hex 32)"

.PHONY: test-integration
test-integration: ## Integration tests: real WordPress on a separate <DB_NAME>_test database, e.g. make test-integration ARGS="--filter Render"
	@$(COMPOSE) exec -T db sh -c 'mariadb -uroot -p"$$MARIADB_ROOT_PASSWORD" -e "CREATE DATABASE IF NOT EXISTS \`$${MARIADB_DATABASE}_test\`; GRANT ALL PRIVILEGES ON \`$${MARIADB_DATABASE}_test\`.* TO \`$$MARIADB_USER\`@\`%\`;"'
	@# From WordPress's own path to the plugin (not /app): WordPress loads the plugin, and so
	@# its vendor/autoload.php, from there, and the same file reached by two paths loads twice.
	$(COMPOSE) exec -T -u www-data $(XDEBUG_EXEC) -w /var/www/html/wp-content/plugins/mdev-gb wordpress vendor/bin/phpunit -c phpunit.integration.xml.dist $(ARGS)

.PHONY: xdebug-on
xdebug-on: network ## Step-debug browser requests: restart wordpress with Xdebug on (until the next make up)
	XDEBUG_MODE=debug $(COMPOSE) up -d --build --wait wordpress

.PHONY: xdebug-off
xdebug-off: network ## Restart wordpress with Xdebug off
	XDEBUG_MODE=off $(COMPOSE) up -d --build --wait wordpress

.PHONY: xdebug-core
xdebug-core: ## Copy WordPress core from the container to .wp-core/, so the debugger can step into it
	rm -rf .wp-core && mkdir .wp-core
	$(COMPOSE) exec -T wordpress tar -C /var/www/html --exclude=./wp-content --exclude=./wp-config.php -cf - . | tar -C .wp-core -xf -

.PHONY: test-debug
test-debug: ## Unit tests under Xdebug (VS Code: "Xdebug: unit tests"), e.g. make test-debug ARGS="--filter GalleryQueryTest" [PLUGIN=mdev-stock-market]
	$(COMPOSE) exec -T -u "$(MDEV_UID):$(MDEV_GID)" $(XDEBUG_ENV) -w /app/wp-content/plugins/$(PLUGIN) wordpress vendor/bin/phpunit $(ARGS)

.PHONY: e2e
e2e: ## Playwright e2e tests, headless, against WP_HOME from .env (host Node; first time: make e2e-install)
	npm --prefix wp-content/plugins/mdev-gb run test:e2e $(if $(ARGS),-- $(ARGS))

.PHONY: e2e-gui
e2e-gui: ## Playwright e2e tests in a visible browser window
	npm --prefix wp-content/plugins/mdev-gb run test:e2e:gui $(if $(ARGS),-- $(ARGS))

.PHONY: e2e-ui
e2e-ui: ## Playwright e2e tests in Playwright's UI mode (pick, run, watch and debug tests)
	npm --prefix wp-content/plugins/mdev-gb run test:e2e:ui $(if $(ARGS),-- $(ARGS))

.PHONY: e2e-install
e2e-install: ## Install npm dependencies and the Chromium browser for make e2e
	npm --prefix wp-content/plugins/mdev-gb ci
	npm --prefix wp-content/plugins/mdev-gb exec -- playwright install chromium

.PHONY: image
image: ## Build the production image locally (mdev/wordpress:prod)
	docker build --target production -t mdev/wordpress:prod .

.PHONY: salts
salts: ## Print fresh WordPress salts for .env
	@for k in AUTH_KEY SECURE_AUTH_KEY LOGGED_IN_KEY NONCE_KEY AUTH_SALT SECURE_AUTH_SALT LOGGED_IN_SALT NONCE_SALT; do \
		echo "WORDPRESS_$$k=$$(openssl rand -base64 48 | tr -d '\n=+/')"; \
	done

.PHONY: feed-token-write
feed-token-write:
	@perl -pi -e "s|^MDSM_FEED_TOKEN=.*|MDSM_FEED_TOKEN=$$(openssl rand -hex 32)|" .env

.PHONY: salts-write
salts-write:
	@for k in AUTH_KEY SECURE_AUTH_KEY LOGGED_IN_KEY NONCE_KEY AUTH_SALT SECURE_AUTH_SALT LOGGED_IN_SALT NONCE_SALT; do \
		v=$$(openssl rand -base64 48 | tr -d '\n=+/'); \
		sed -i.bak "s|^WORDPRESS_$$k=.*|WORDPRESS_$$k=$$v|" .env; \
	done; rm -f .env.bak
