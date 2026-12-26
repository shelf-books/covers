# Changelog

What changed for people who host the Worker. It has no version numbers: `main` is what you
deploy, so changes are listed by day.

## 2026-12-26

- The Worker chooses covers like shlf.bid. The cover of the catalogue always wins. Those
  of other editions count only if it does not exist, not if its source is down.
- Sources are asked one after another, and one that fails is asked again after a second.
- A cover that takes longer than 8 seconds is answered with 503 and `Retry-After`, and
  finished in the background. A source that is down is left alone for 15 minutes.
- Open Library is asked by ISBN last and at most 10 times a minute, because it blocks
  those who ask more often. This needs the new `ratelimits` part of `wrangler.toml`.
- With a lookup, Open Library's list of editions is only used for books the lookup lacks.
- Every size is made at once, in smaller files. Sizes that would hardly differ are made
  once.
- Author photos are as wide as asked for, no longer half as wide again.
- Images that are tiny or very long are not taken for covers.
- Fixed: an answer of Open Library that is not JSON no longer causes an error.
- The program that builds the lookup moved to `lookup/`. The README has the new command.
- Security: random addresses and answers are tested and CodeQL and Semgrep check every
  change, and there is a [security policy](SECURITY.md).

## 2026-12-18

- First version: covers and author photos as AVIF from your own Cloudflare account, with
  an optional access key and an optional lookup of the Shelf catalogue.
