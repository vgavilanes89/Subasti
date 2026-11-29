# Tests

```
npm test
```

They need no settings, no network and no database of their own: each test file
gets a private Postgres that runs inside the test (PGlite), built from the files
in `sql/`. Stripe, photo storage and email are stand-ins (`support/`), and any
attempt to reach the network fails the test.

| Folder | What it covers |
| --- | --- |
| `unit/` | Rules shared by the browser and server: passwords, bid steps, what may be edited |
| `api/` | The server endpoints: who may do what, money, auctions, orders, reviews, reports |
| `project.test.mjs` | Security headers, link-preview routing, migration numbering |

Not covered: the screens themselves. Check those in a browser.

The production build runs the tests first (`buildCommand` in `vercel.json`), so a
failing test stops the build.

When you add:

- **an endpoint**: `api/access.test.mjs` fails until it checks who is calling, or
  you list it as public there.
- **a migration**: nothing to do; tests build the database from `sql/`.
- **an outside service**: add its address to the content policy in `vercel.json`,
  or the browser will block it.

The tests need Node 22.15 or newer.

Set `TEST_VERBOSE=1` to see what the server logs while testing.
