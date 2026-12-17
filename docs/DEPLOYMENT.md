# Deployment

> **See also: [`OPERATIONS-BRIEF.md`](OPERATIONS-BRIEF.md)** — verified bindings,
> deploy/rollback commands, current security state, and the known traps.
> Several comments in the source contradict reality; the brief says which.


The repository contains three distinct Cloudflare Workers. Deploying one does
not deploy the others.

## Before any deployment

```bash
npm test
npm run assets:check
git status --short
```

Confirm that the intended commit is on the intended branch and that no secrets
or local configuration files are present.

## Static display site

`wrangler.jsonc` configures the `fids` Worker:

- Worker entry: `worker-entry.js`
- Static asset directory: `fids-current/`
- Production site: `https://fids.orionconnected.com`

Deploy from the repository root with the current supported Wrangler version:

```bash
npx wrangler deploy
```

Because `fids-current/` is the asset directory, every file inside it becomes a
public production asset. Documentation, tests, scripts, and private source
material must stay outside that directory.

## Settings page

`settings-site/wrangler.jsonc` configures `fids-settings`, the Settings page
staff sign in to:

- No Worker code: plain files from `settings-site/public/`
- Address: `https://settings.orionconnected.com`, on a route
  (`settings.orionconnected.com/*`), with no workers.dev address and no
  preview addresses

It is a Worker of its own on purpose. Every file in `fids-current/` is served
on every board address, and a staff sign-in must never share an address with
the board code. Its `_headers` file locks the page down: no inline script, the
flight-data Worker as the only server it may talk to, never framed, never
cached, never indexed. All changes are decided by the flight-data Worker,
which checks the sign-in on every request.

The address is a route and not a custom domain because the display site has a
wildcard route for every name under orionconnected.com, and a wildcard DNS
record already sends this name to it. A route beats a custom domain, so a
custom domain would leave the board page answering here. The Settings route is
more specific than the wildcard, so it wins.

**Merges to main do not ship this page.** Each release of the Settings page
is decided on its own, so a merge can wait on main until that decision.
`.github/workflows/deploy-settings.yml` runs only by hand, from the Actions
tab: the page's test, then `wrangler deploy` from `settings-site/`, then a
check that the address answers with this page and its headers, not a board
page. It is a workflow of its own: a failure there leaves the boards as they
were.

The `CLOUDFLARE_API_TOKEN` secret needs **Zone > Workers Routes > Edit** on
orionconnected.com, besides what the site deploy already uses. If the first run
fails on permissions, the route can be added once by hand: Workers & Pages >
fids-settings > Settings > Domains & Routes > Add route,
`settings.orionconnected.com/*` on the orionconnected.com zone.

By hand, from its own folder:

```bash
cd settings-site
npx wrangler deploy
```

## Flight-data Worker

`workers/fids-proxy.js` is the source snapshot for the separately deployed
flight-data Worker. Its production configuration, bindings, and secrets are
not represented by the root `wrangler.jsonc`, so do not deploy it using the
site command above.

Required secret values belong in Cloudflare, never in Git. They include the
AeroDataBox key, JWT signing secret, webhook secret, and any seed credentials.

## Production smoke check

After a site deployment, verify:

1. `index.html`, `fids.html`, `gids.html`, and `bids.html` load without missing
   local CSS, JavaScript, fonts, or images.
2. A gate whose flight is not today prints the day under its Boarding,
   Departure and Arrival times ("Tomorrow | Demain", French first in Québec),
   and a gate showing today's flight prints none (YQM gate 1 after WS813 leaves).
3. The left and right status panels agree.
4. Aircraft enrichment replaces its temporary state with the resolved type.
5. Boarding text remains still for at least twelve seconds.
6. The FIDS and BIDS layouts still render at 1920×1080 and on a phone.

No deployment is complete until those checks pass on the production hostname.
