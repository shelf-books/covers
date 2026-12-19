# Shelf covers

A Cloudflare Worker that serves book covers and author photos as small AVIF images to
[Shelf for Android](https://github.com/shelf-books/android). Shelf uses `https://shlf.bid` by
default; with this Worker you host the images yourself.

| Path | Image |
|---|---|
| `/b/{work}/{language}/{160,320,640}.avif` | Cover of a book |
| `/a/{author}/{96,192}.avif` | Photo of an author |

Numbers are those of Open Library (`OL893414W` is work 893414).

## Deploy

You need a Cloudflare account with Images enabled, and Node.js.

```sh
git clone https://github.com/shelf-books/covers && cd covers
npm ci
npx wrangler deploy
```

Then add a domain of yours to the Worker, in the dashboard or in `wrangler.toml`:

```toml
routes = [{ pattern = "covers.example.org", custom_domain = true }]
```

Use a domain: Cloudflare does not cache on `workers.dev` addresses, so there every request
fetches and converts the image again.

In Shelf, choose the fast covers in the settings and enter the address under
**Cover proxy**.

## Access key

Without a key, anyone who knows the address can use the Worker. To keep it to yourself, set
one:

```sh
openssl rand -hex 32
npx wrangler secret put ACCESS_KEY
```

Enter the same key in Shelf under **Access key**, right below the address. Requests must then
send `Authorization: Bearer <key>`; all others get 401, for cached images too. This needs a
Shelf version newer than 1.8.0. `npx wrangler secret delete ACCESS_KEY` opens the Worker
again.

## Better covers (optional)

A lookup in `public/` names the cover and ISBNs the Shelf catalogue has for each book.
Without it the Worker still finds the covers of Open Library. To build it, with Rust and the
GitHub CLI, for the languages you read (here English and German):

```sh
gh release download -R shelf-books/catalogue -D segments -p 'en-*.bin' -p 'de-*.bin'
cargo run --release -- segments public
npx wrangler deploy
```

Repeat it when you want the covers of a newer catalogue.

## How it works

One request finds the source, converts it to every width and caches them all, so the other
sizes never touch a source again.

Sources, in order: the cover of the catalogue, then Open Library, Google Books and Amazon by
ISBN, then other editions on Open Library, those in the same language first. Each group gets a
short head start over the next. Once one image is found, better ones get at most 300 ms
more. Known "no cover" pictures are skipped.

## Development

```sh
npm test
npx wrangler dev
python3 bench.py <address> <samples.tsv> 320
```

`bench.py` measures a proxy with rows of `language`, `work` and `kind`, separated by tabs.
