# Shelf covers

[![OpenSSF Best Practices](https://www.bestpractices.dev/projects/18791/badge)](https://www.bestpractices.dev/projects/18791)

A Cloudflare Worker that serves book covers and author photos as small AVIF images to
[Shelf for Android](https://github.com/shelf-books/android). Shelf uses `https://shlf.bid`
by default; with this Worker you host the images yourself.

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

Without a key, anyone who knows the address can use the Worker. To keep it to yourself,
set one:

```sh
openssl rand -hex 32
npx wrangler secret put ACCESS_KEY
```

Enter the same key in Shelf under **Access key**, right below the address. Requests must
then send `Authorization: Bearer <key>`; all others get 401, for cached images too. This
needs a Shelf version newer than 1.8.0. `npx wrangler secret delete ACCESS_KEY` opens the
Worker again.

## Better covers (optional)

A lookup in `public/` names the cover and ISBNs the Shelf catalogue has for each book.
Without it the Worker still finds the covers of Open Library. To build it, with Rust and
the GitHub CLI, for the languages you read (here English and German):

```sh
gh release download -R shelf-books/catalogue -D segments -p 'en-*.bin' -p 'de-*.bin'
cargo run --release --manifest-path lookup/Cargo.toml -- segments public
npx wrangler deploy
```

Repeat it when you want the covers of a newer catalogue.

## How it works

One request finds the cover, converts it to every width and caches them all, so all sizes
show the same picture and never touch a source again. Sizes that would hardly differ are
made once.

Covers are chosen like on [shlf.bid](https://shlf.bid):

1. The cover the catalogue chose always wins.
2. If it does not exist, Google Books and Amazon are asked for the ISBNs of the catalogue.
3. Books missing in the lookup get a cover from the editions on Open Library, those in the
   same language first.

Sources are asked one after another. If one is down, it is asked again after a second,
then left alone for 15 minutes; other editions do not replace its cover. Known "no cover"
pictures are skipped.

| Answer | Meaning | Kept |
|---|---|---|
| 200 | The image | a year |
| 404 | No cover | a week, or a day if Open Library's limit was reached |
| 503 | Its source is down or takes longer than 8 seconds; ask again after `Retry-After` | not |

## Development

```sh
npm run check
npm test
npx wrangler dev
python3 test/bench.py <address> <samples.tsv> 320
```

`bench.py` measures a proxy with rows of `language`, `work` and `kind`, separated by tabs.

## Contributing

[Issues](https://github.com/shelf-books/covers/issues) and pull requests are welcome: see
[CONTRIBUTING.md](.github/CONTRIBUTING.md). Report security problems
[privately](.github/SECURITY.md). What changed is in the
[changelog](.github/CHANGELOG.md).

The code is mirrored daily on [Codeberg](https://codeberg.org/shelf-books/covers).

## License

[MIT](LICENSE)
