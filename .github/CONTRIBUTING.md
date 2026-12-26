# Contributing

Bug reports, ideas and code are all welcome.

| You want to | Go to |
|---|---|
| Report a bug or share an idea | [Issues](https://github.com/shelf-books/covers/issues) |
| Report a security problem | [SECURITY.md](SECURITY.md) |
| Correct a cover of a book | [shlf.bid/edit](https://shlf.bid/edit), no account needed |
| Change the code | [Setup](#setup), then [Workflow](#workflow) |

New here? Correcting a cover needs no code. A small first change is a source of covers for
one more language, or an issue marked [good first
issue](https://github.com/shelf-books/covers/labels/good%20first%20issue).

## Who decides

[tn3w](https://github.com/tn3w) maintains the Worker alone: reviews and merges changes and
answers security reports. Decisions are made in the open, in issues and
pull requests, and anyone can argue for a different one there. Contributors write code and
report bugs; that needs no special access. Everyone follows the
[Code of Conduct](CODE_OF_CONDUCT.md).

## Setup

You need Node.js 24, and the current stable [Rust](https://rustup.rs) if you change the
lookup.

```sh
npm ci
npx wrangler dev
```

This runs the Worker at <http://localhost:8787>, without a Cloudflare account.

| Path | Holds |
|---|---|
| `src/index.js` | The Worker: sources, choice of the cover, sizes, access key |
| `lookup/` | Builds the optional lookup in `public/` from the catalogue |
| `test/` | Tests, and `bench.py` to measure a running proxy |

## Workflow

1. For a large feature, open an issue first so we can agree on it.
2. Fork and branch off `main`. One topic per pull request.
3. Make the change. Every bug fix and every major new feature needs automated tests.
4. Run the checks. Warnings fail them:

   ```sh
   npm run check
   npm test
   npx wrangler deploy --dry-run
   ```

   And after a change to the lookup, in `lookup/`:

   ```sh
   cargo fmt --check
   cargo clippy --locked --all-targets -- -D warnings
   ```

5. Update the README if behaviour changed, and [CHANGELOG.md](CHANGELOG.md) if people who
   host the Worker notice it.
6. Open the pull request. Say what changed and how you tested it.

The Worker chooses covers like [shlf.bid](https://github.com/shelf-books/site) does in
`src/covers.rs`. A change to the choice belongs in both.

### Review

Pull requests from contributors are read line by line before they are merged. A change is
accepted when:

- it fits the project, covers one topic and is no larger than needed
- it trusts nothing that comes from an address or a source
- new dependencies and workflow changes have a reason
- its tests fail without the change and pass with it
- all checks on GitHub pass

## Style

- `npm run format` formats the code and Biome checks it.
- `rustfmt` formats the lookup and Clippy checks it.
- Follow the surrounding code. Less code beats more code.
- Self-documenting names, early returns, shallow nesting, at most 90 characters per line.
- No comments that repeat the code.
- Every source file starts with the copyright and license lines the others have.

## License

The code is under the [MIT license](../LICENSE), and so is what you contribute.
