# Ordinary test isolation (M1 / U-16)

The normal `npm test` commands and `npm --prefix app run test:e2e` run through
`scripts/test.mjs`. Only host/runtime paths survive into child processes. The
runner discards inherited database URLs, provider credentials, `NODE_OPTIONS`,
production flags and rate overrides; it supplies a fresh temporary HOME,
development/test flags, SQLite `:memory:` and disabled real Shopify. Server tests
build before running, so HTTP entrypoint tests cannot use stale `dist` output.
Child failures retain their exit status and stop subsequent steps. No dependency
versions or lockfiles change.

Both Vitest configurations disable env-file loading and do not evaluate the
development Vite configuration. Their explicit include patterns preserve the
domain/server suites and include isolated app regression tests.

Ordinary Playwright uses 127.0.0.1:43179 and its own in-memory backend on
127.0.0.1:43181. Both refuse existing listeners. Test service commands sanitize
their environment even when Playwright is invoked directly. The `m1-test` Vite
mode ignores developer env files/overrides and fixes its API proxy to 43181.
Backend-only test budgets are 6000 ordinary and 1200 auth requests per minute,
allowing the existing full suite with two workers. These settings exist only in
the isolated test child, and do not change development or production defaults.

The unified gate retains its existing 43178/43180 ports, two workers, fixed
`m1-check` proxy and fail-closed listener policy. Development ports and ordinary
configuration behavior remain separate. A busy test port fails the suite; stop
only a process you own rather than reusing or terminating another listener.

The regression fixture creates its own loopback HTTP listener on port 0, invokes
real Playwright with the ordinary configuration's reuse policy, requires refusal,
and proves the original listener still responds. Synthetic developer config is
created only in a temporary directory and checked unchanged. Runtime/environment
tests use synthetic settings; no real service, credentials or existing database
is used. All tooling fixtures run through `test:tooling` in the unified gate.
