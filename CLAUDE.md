# mdev

Dockerized WordPress site. Custom code: plugins `wp-content/plugins/mdev-gb`
and `wp-content/plugins/mdev-stock-market`, block themes
`wp-content/themes/mdev-block` and `wp-content/themes/mdev-fse`, and the
TypeScript Node.js service `services/stock-feed` (own `package.json`, compose
service `stock-feed`; strict `tsc`, compiled to `dist/` in its image). There is no
root `composer.json`: each plugin has a single `composer.json` (runtime
autoloader, plus PHPCS, PHPStan and PHPUnit in `require-dev`, all in the
plugin's `vendor/`); blocks never get their own. Third-party plugins are not
managed by the repository and are never committed. See README.md for
workflows.

- Host has no working PHP/Composer: use `make` targets (they run in containers).
- Environment-specific values go in `.env` only (template: `.env.example`).
- New blocks go in `wp-content/plugins/mdev-gb/blocks/<name>/`; they are
  auto-registered from the build manifest.
- Block naming: `name` is `mdev-gb/<slug>` (lowercase only, as WordPress
  requires), `title` is prefixed `mDev ` (e.g. "mDev Callout"), and
  `category` is `mdev` (shown as "mDev" in the inserter).

## ewpDOT

Follow all rules in `AGENTS.md`. They are non-negotiable and override
task-specific instructions where they conflict. Before declaring a coding task
complete, run `make check` (PHPCS, PHPStan, PHPUnit, ESLint, Stylelint, Jest)
and fix all failures.
