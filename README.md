# mdev

Dockerized WordPress with versioned custom code (self-contained plugins, each
with its own Composer setup) and a GitHub Actions CI/CD pipeline that ships an
immutable image.

| Path | What | Versioned |
|---|---|---|
| `wp-content/plugins/mdev-gb` | Custom block plugin (PSR-4 PHP + `@wordpress/scripts` blocks) | yes |
| `wp-content/plugins/mdev-stock-market` | Stock market blocks and the company post type (PSR-4 PHP + `@wordpress/scripts` blocks) | yes |
| `wp-content/themes/mdev-fse` | Full site editing block theme (templates, parts, patterns, dark style variation) | yes |
| `wp-content/themes/mdev-block` | Lean editorial block theme (minimal template set, serif tokens) | yes |
| `<plugin>/composer.json` | One per plugin (never per block): runtime autoloader, plus dev tools (PHPCS, PHPStan, PHPUnit) in `require-dev`. There is no root `composer.json` | yes |
| other `wp-content/plugins/*` | Third-party plugins, added by hand where needed; never in the image | no |
| `Dockerfile` | `dev` and `production` targets | yes |
| `docker-compose.yml` | Base stack (servers) | yes |
| `docker-compose.override.yml` | Local bind mounts + tool containers | yes, never deployed |
| `.env` | All environment-specific values | **no** (template: `.env.example`) |

## Local setup

Requires Docker and the Traefik stack on the external `traenet` network, with
`mdev.test` in `/etc/hosts`.

```sh
make init     # .env (with fresh salts), up, composer + npm install, build, install WP
```

Then open http://mdev.test/wp-admin. phpMyAdmin is at http://localhost:8081
(local only, bound to `127.0.0.1`, logged in as the WordPress database user;
port via `PMA_PORT` in `.env`). Admin credentials are `WP_ADMIN_USER` /
`WP_ADMIN_PASSWORD` in `.env`.

Daily commands (`make help` lists everything):

```sh
make up / make down       # start / stop
make watch                # rebuild blocks on change
make wp ARGS="plugin list"
make check                # PHPCS, PHPStan, PHPUnit, ESLint, Stylelint, tsc, Vitest
make provision            # re-run install/activation (idempotent)
make image                # build the production image locally
```

Inside the container, `wp` always runs as `www-data`, also from a root shell
(`docker compose exec wordpress wp …`, Docker Desktop's Exec tab). So no
`--allow-root` is needed, and files WP-CLI writes stay writable by Apache. To
run as root deliberately, pass `--allow-root`.

The custom plugins and themes are bind-mounted, so edits are live. Composer
runs inside the `wordpress` container (Composer 2, PHP 8.3 like production), so
`make composer-install`, `make check` and `make test` need `make up` first. npm
uses host Node (22.13 or newer) when available, otherwise a `node:22` container.

Each custom plugin is self-contained, with a single `composer.json` (blocks
never get their own): `autoload` builds the plugin's autoloader and
`require-dev` holds PHPCS, PHPStan and PHPUnit, all in the plugin's `vendor/`.
`composer install` in a plugin folder installs both. Locally, WordPress loads
that same `vendor/autoload.php`, so the dev packages are registered there too
(lazily; nothing runs). Production builds the autoloader with `--no-dev`, so
the image has no dev packages. mdev-gb runs PHPUnit 9, because its integration
tests need it (see below); mdev-stock-market runs PHPUnit 10. The plugin's
Composer scripts are `check` (all three), `phpcs`, `phpcs:fix`, `phpstan` and
`test`:

```sh
docker compose exec -u "$(id -u):$(id -g)" -w /app/wp-content/plugins/mdev-stock-market wordpress composer check
docker compose exec -u "$(id -u):$(id -g)" -w /app/wp-content/plugins/mdev-gb wordpress composer test -- --filter Tone
```

The `wordpress` dev container also has Node/npm:

```sh
make npm ARGS=ci                 # once: Linux node_modules (kept in a Docker volume)
make npm ARGS="run test:unit"    # Vitest
```

The container's `node_modules` lives in the `mdev_gb_node_modules` volume and
hides the host's copy, because packages such as esbuild ship OS-specific
binaries. Your macOS `node_modules` keeps working on the host.

Integration tests (`wp-content/plugins/mdev-gb/tests/integration/`) run the
plugin in a real WordPress (the core test suite) inside the running
`wordpress` container: real database, `WP_Query`, REST server and block
rendering, unlike the unit tests, which mock WordPress. They use a separate
`<DB_NAME>_test` database, which the suite wipes on every run. Their tooling
(PHPUnit 9, which the WordPress test suite requires, and wp-phpunit) is in
mdev-gb's `composer.json` with the unit test tools, which is why mdev-gb's unit
tests use PHPUnit 9 too. Not part of `make check` (needs `make up`).

```sh
make test-integration                          # creates the test database if needed
make test-integration ARGS="--filter Render"   # one test class or method
```

Once `make test-integration` has created the test database, the suite can
also be run directly with Composer inside the `wordpress` container
(`make shell`). Run it from WordPress's path to the plugin, not from `/app`:
the plugin and its `vendor/autoload.php` are loaded from there, and the same
file reached by two paths would load twice (the bootstrap stops with a message
if you try):

```sh
cd /var/www/html/wp-content/plugins/mdev-gb && composer test:integration [-- --filter Render]
```

End-to-end tests (Playwright, `wp-content/plugins/mdev-gb/tests/e2e/`) run on
the host against the running site (`WP_HOME` from `.env`, or `WP_BASE_URL`).
They browse as a visitor and use existing content, e.g. the `/mdev-gallery/`
page; they are not part of `make check`.

```sh
make e2e-install                 # once: npm dependencies and Chromium
make e2e                         # run them (headless)
make e2e-gui                     # run them in a visible browser window
make e2e-ui                      # Playwright UI mode: pick, run and debug tests
```

### Step debugging (Xdebug)

Xdebug is in the `dev` image only (the production image never has it) and is
off until you switch it on. Debugging starts only when a request or command
asks for it. In VS Code, install the **PHP Debug** extension
(`xdebug.php-debug`). `.vscode/launch.json` has two configurations, because
the container sees the repository under two paths. WordPress loads
`wp-content` from `/var/www/html`, while the unit tests load everything from
`/app`. A breakpoint only fires for the path it was set for.

| What you debug | Command | VS Code configuration |
|---|---|---|
| Browser requests, REST/AJAX from the editor | `make xdebug-on`, then a browser trigger (below) | Xdebug: WordPress |
| WP-CLI | `make wp XDEBUG=1 ARGS="post list"` | Xdebug: WordPress |
| Integration tests | `make test-integration XDEBUG=1 ARGS="--filter Render"` | Xdebug: WordPress |
| Unit tests | `make test-debug ARGS="--filter GalleryQueryTest"` (other plugin: add `PLUGIN=mdev-stock-market`) | Xdebug: unit tests |

1. In VS Code, start the configuration (Run and Debug) and set a breakpoint.
2. For browser requests: run `make xdebug-on`, then start a session with the
   "Xdebug helper" browser extension, or open any page with
   `?XDEBUG_SESSION_START=1` (sets a cookie; `?XDEBUG_SESSION_STOP=1` clears
   it). The block editor's REST requests carry the cookie too.
3. Run `make xdebug-off` when you are done. Debug mode slows every request.
   `make up` also turns it off, unless `.env` sets `XDEBUG_MODE=debug`.

Command-line runs need no restart: `XDEBUG=1` sets `XDEBUG_MODE=debug` and
`XDEBUG_SESSION=1` for that one command (`make shell XDEBUG=1` for a whole
shell).

To step into WordPress core, run `make xdebug-core` once, and again after a
WordPress upgrade. It copies core from the container into `.wp-core/`
(git-ignored), which "Xdebug: WordPress" maps to `/var/www/html`.

Integration tests run entirely from WordPress's path (`/var/www/html`), so
breakpoints fire in both plugin code and test files.

If nothing stops, check that the configuration is running (VS Code listens on
port 9003) and look for `Could not connect to debugging client` in
`make logs` (browser) or the command output (CLI).

## Third-party plugins

The repository neither installs nor ships third-party plugins: the production
image holds only the custom plugins and themes. Locally, plugins you add to
`wp-content/plugins/` stay there and are never versioned. On a server, plugins
added to the host `wp-content` folder survive deploys (see
`scripts/sync-wp-content.sh`), but WordPress cannot install them itself there
(`DISALLOW_FILE_MODS` is on).

Activation is controlled per environment by `WP_ACTIVATE_PLUGINS` in `.env`
(space-separated slugs, or `all`). Listed plugins that are not installed are
skipped.

## Adding a block

Create `wp-content/plugins/mdev-gb/blocks/<name>/block.json` (plus `index.ts`,
`edit.tsx`/`save.tsx`, `render.php` for dynamic blocks, styles). `npm run build`
adds it to `build/blocks-manifest.php` and `BlockRegistrar` registers it. No PHP
changes needed. See `blocks/callout` for the pattern.

Block code is TypeScript (strict), checked by `npm run typecheck` (part of
`make check`); webpack only strips the types. `types/` declares what
dependencies do not ship, such as `@wordpress/block-editor`'s API.

## CI/CD

- **CI** (`.github/workflows/ci.yml`): every PR and push to `main` runs, for
  each plugin, PHPCS (WordPress-Extra + Docs), PHPStan level 8 and PHPUnit +
  Brain Monkey; then, again for each plugin, ESLint, Stylelint, the TypeScript
  check (mdev-gb only), the JS unit tests and the block build; and a production
  image build.
- **Deploy** (`.github/workflows/deploy.yml`): pushing to `staging` or
  `production` runs CI, builds and pushes
  `ghcr.io/<owner>/<repo>:sha-<commit>`, then over SSH uploads
  `docker-compose.yml` + `scripts/` and runs `scripts/deploy.sh`. That pins the
  image tag in `.env`, pulls, runs `up --wait`, then runs `mdev-provision`
  (DB upgrade + theme/plugin activation).

### Server preparation (once per environment)

1. Install Docker with the compose plugin and run the Traefik stack on `traenet`.
   The deploy user needs Docker access: either membership of the `docker` group
   (`sudo usermod -aG docker ubuntu`, then log in again), or sudo rights plus the
   `SUDO_PASSWORD` secret below.
2. Create the deploy directory (e.g. `/home/ubuntu/mdev`) and put a `.env` in it
   based on `.env.example`, with:
   - a unique `COMPOSE_PROJECT_NAME` (e.g. `mdev`, `mdev-staging`), which also names the Traefik router
   - `WP_DOMAIN`, `WP_HOME` (`https://…`), `TRAEFIK_ENTRYPOINTS=http`
   - HTTPS settings: see [Cloudflare origin certificate](#cloudflare-origin-certificate-https) below
   - `WP_ENVIRONMENT_TYPE=production`, `WP_DISALLOW_FILE_MODS=true`, `WORDPRESS_DEBUG=`
   - strong DB passwords and salts (`make salts`)
   - `WP_AUTO_INSTALL=true` for a fresh site, or `false` if you import a database
3. In GitHub → Settings → Environments, create `staging` and/or `production` with:
   - secrets: `SSH_HOST`, `SSH_USER`, `SSH_PRIVATE_KEY` (the private key file, not `.pub`),
     `SSH_PASSPHRASE` if that key has a passphrase, `SUDO_PASSWORD` if the user
     needs sudo for Docker, optional `SSH_KNOWN_HOSTS`,
     optional `GHCR_PULL_TOKEN` (a PAT with `read:packages`, so the server can pull for manual rollbacks)
   - variables: `DEPLOY_PATH`, optional `SSH_PORT`, optional `SITE_URL`

### Cloudflare origin certificate (HTTPS)

The site serves HTTPS itself, using a Cloudflare Origin Certificate kept in a
host folder (`SSL_DIR`, default `./ssl`) that is mounted into the container.
The shared Traefik needs **no changes**. A Traefik TCP router (labels in
`docker-compose.yml`) passes TLS for `WP_DOMAIN` through untouched, selected by
SNI, to Apache on `:443`. Every other domain on Traefik's `:443` keeps working.

```
Visitor ─HTTPS─► Cloudflare ─HTTPS (origin cert)─► Traefik :443 ─passthrough─► Apache :443 (mdev)
```

HTTPS turns on only when **both** `origin.crt` and `origin.key` exist in
`SSL_DIR`. With an empty folder (local, CI) Apache does not listen on `:443`.

1. Cloudflare dashboard → your domain → **SSL/TLS → Origin Server → Create
   Certificate** (RSA or ECC, hostnames e.g. `example.com, *.example.com`, PEM).
   Copy the **Origin Certificate** and the **Private Key**. Cloudflare shows the
   key only once.
2. On the server, in `DEPLOY_PATH`:
   ```sh
   mkdir -p ssl && chmod 700 ssl
   nano ssl/origin.crt   # paste the Origin Certificate
   nano ssl/origin.key   # paste the Private Key
   chmod 600 ssl/origin.key
   ```
   Create the folder yourself before the first deploy. Otherwise Docker creates
   it owned by root. Deploys never touch `ssl/`.
3. In the server's `.env`: `WP_HOME=https://example.com`, `WP_FORCE_SSL_PROXY=false`
   (Apache sees the HTTPS connection itself). Keep `SSL_DIR=./ssl` and
   `TRAEFIK_TLS_ENTRYPOINTS=https` (the defaults).
4. Cloudflare → **SSL/TLS → Overview → Full (strict)**, and turn on
   **Edge Certificates → Always Use HTTPS**.
5. Deploy, or on the server run `docker compose -f docker-compose.yml up -d`
   to restart with the certificate (Apache reads it at start-up).

Origin certificates are trusted **only by Cloudflare**, not by browsers, so
the DNS records must stay **Proxied** (orange cloud). Apache allows TLS 1.2+ and
sends an HSTS header (one year). To renew or replace the certificate, swap the
two files and restart the `wordpress` container.

### Rollback

```sh
ssh -t server 'cd /home/ubuntu/mdev && ./scripts/deploy.sh ghcr.io/<owner>/<repo>:sha-<previous>'
```

`-t` lets sudo ask for your password if the user is not in the `docker` group.

Code rollbacks are image swaps. The database (`DB_DATA_DIR`, default
`./data/mariadb` in the deploy directory) and uploads (`uploads` volume) are not
rolled back, so back them up separately.

## Runtime model

- Production containers are immutable. Core, themes and plugins live in the
  image, `DISALLOW_FILE_MODS` is on, and only `wp-content/uploads` (volume) is
  writable.
- `wp-config.php` is generated from environment variables
  (`docker/wordpress/wp-config-mdev.php`). No secrets in the repo.
- MariaDB files live in a host directory, `DB_DATA_DIR` (default
  `./data/mariadb` under the project root). It is git-ignored and excluded from
  the image build context. Deleting it deletes the database.
- The DB is reachable only on the project's private network, under the alias
  `<COMPOSE_PROJECT_NAME>-db`.
- Redis (`redis` service) is reachable on the project network and on `traenet`
  as `<COMPOSE_PROJECT_NAME>-redis:6379`, password `REDIS_PASSWORD` (required).
  Its snapshots live in `REDIS_DATA_DIR` (default `./data/redis`, git-ignored).
- Only WordPress and Redis join `traenet`.

## Standards

The engineering contract is in `AGENTS.md`. Run `make check` before pushing.
