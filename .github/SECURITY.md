# Security Policy

## Supported versions

The latest `main`.

## Reporting a vulnerability

Report privately through [GitHub Security
Advisories](https://github.com/shelf-books/covers/security/advisories/new). Please do not
open a public issue.

Include the commit, steps to reproduce and the impact you see. Expect a first reply within
seven days and a fix or a plan before any public disclosure.

## Scope

Relevant reports: ways around the access key, requests that make the Worker ask other
servers than its sources, wrong images in the cache, and ways to cause high costs despite
an access key.

A wrong cover is not a security problem: [correct it](https://shlf.bid/edit) instead.

## What you can expect

- The Worker only reads. It stores nothing but finished images, in the cache of
  Cloudflare.
- It writes no log of who asks for which book.
- The sources see the request of Cloudflare, not the address of the reader.
- With an access key, every request without it gets 401, for cached images too.

## How the Worker is protected

Everything that comes from outside is untrusted:

| From outside | What could go wrong | Protection |
|---|---|---|
| Addresses | Requests to servers of someone's choice | Only numbers, a language of two letters and fixed widths are accepted. The servers are fixed in the code. Random addresses are tested on every change |
| Access keys | Guessing a key by timing | Only SHA-256 hashes are compared |
| Images of the sources | Broken or huge files | Limits on bytes, sides and time. Cloudflare Images decodes them, outside the Worker, and only its AVIF is served |
| Lists of editions | Crafted answers crash the Worker | Read as JSON, never run as code. Random answers are tested on every change |
| Pull requests | Workflows that leak a token | Workflows can only read the repository and have no secrets. Actions are pinned to a commit |

The Worker has no dependencies at runtime. CodeQL and Semgrep check every change, and
Dependabot reports vulnerable development tools.

## Verify what you run

There are no releases: you deploy the source yourself. Commits on `main` are signed:
`git verify-commit HEAD`. `npm ci` installs only packages that match the checksums in
`package-lock.json`.

## Known limits

- Without an access key, anyone who knows the address can use the Worker at your cost.
- The key is one for all, so changing it locks out everyone who has the old one.
- What an image shows is not checked.
