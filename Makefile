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

# Custom plugins. Each has its own composer.json (runtime autoloader in vendor/)
# and tools/composer.json (PHPCS, PHPStan, PHPUnit); there is no root composer.json.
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
	@echo "Created .env from .env.example - review it."

.PHONY: network
network: ## Create the external traenet network if missing
	@docker network inspect traenet >/dev/null 2>&1 || docker network create traenet

.PHONY: install
install: composer-install npm-install ## Install Composer and npm dependencies

.PHONY: composer-install
composer-install: ## Composer install in each plugin: autoloader + tools/ (needs make up)
	@for p in $(PLUGINS); do echo "== $$p"; $(call plugin_composer,$$p) install --no-interaction --no-progress || exit 1; done

.PHONY: composer-update
composer-update: ## Composer update in each plugin (refreshes tools/composer.lock)
	@for p in $(PLUGINS); do echo "== $$p"; $(call plugin_composer,$$p) update --no-interaction --no-progress || exit 1; done

.PHONY: npm-install
npm-install: ## npm ci for mdev-gb
	$(NPM) ci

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

.PHONY: test
test: ## PHPUnit per plugin (needs make up) and Vitest
	@for p in $(PLUGINS); do echo "== $$p: PHPUnit"; $(call plugin_composer,$$p) test || exit 1; done
	$(NPM) run test:unit

.PHONY: test-integration
test-integration: ## Integration tests: real WordPress on a separate <DB_NAME>_test database, e.g. make test-integration ARGS="--filter Render"
	@$(COMPOSE) exec -T db sh -c 'mariadb -uroot -p"$$MARIADB_ROOT_PASSWORD" -e "CREATE DATABASE IF NOT EXISTS \`$${MARIADB_DATABASE}_test\`; GRANT ALL PRIVILEGES ON \`$${MARIADB_DATABASE}_test\`.* TO \`$$MARIADB_USER\`@\`%\`;"'
	$(COMPOSE) exec -T -u www-data -e COMPOSER_HOME=/tmp/composer -w /app/wp-content/plugins/mdev-gb wordpress composer --working-dir=tools/integration install --no-interaction --no-progress --quiet
	$(COMPOSE) exec -T -u www-data $(XDEBUG_EXEC) -w /app/wp-content/plugins/mdev-gb wordpress tools/integration/vendor/bin/phpunit -c phpunit.integration.xml.dist $(ARGS)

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
	$(COMPOSE) exec -T -u "$(MDEV_UID):$(MDEV_GID)" $(XDEBUG_ENV) -w /app/wp-content/plugins/$(PLUGIN) wordpress tools/vendor/bin/phpunit $(ARGS)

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

.PHONY: salts-write
salts-write:
	@for k in AUTH_KEY SECURE_AUTH_KEY LOGGED_IN_KEY NONCE_KEY AUTH_SALT SECURE_AUTH_SALT LOGGED_IN_SALT NONCE_SALT; do \
		v=$$(openssl rand -base64 48 | tr -d '\n=+/'); \
		sed -i.bak "s|^WORDPRESS_$$k=.*|WORDPRESS_$$k=$$v|" .env; \
	done; rm -f .env.bak
