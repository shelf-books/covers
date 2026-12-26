// Copyright the Shelf contributors
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import * as fc from "fast-check";
import worker from "../src/index.js";

const BOOK = "https://covers.example/b/7/en/160.avif";
const AUTHOR = "https://covers.example/a/7/96.avif";
const ISBN = "9780306406157";
const CHOSEN = "https://covers.openlibrary.org/b/id/12-L.jpg";
const ARCHIVED = "https://archive.org/download/olcovers0/olcovers0-L.zip/12-L.jpg";
const AMAZON = "https://images-na.ssl-images-amazon.com/images/P/0306406152.01.L.jpg";
const LIMITED = `https://covers.openlibrary.org/b/isbn/${ISBN}-L.jpg?default=false`;
const PHOTO = "https://covers.openlibrary.org/a/olid/OL7A-L.jpg?default=false";
const EDITIONS = "https://openlibrary.org/works/OL7W/editions.json?limit=200";

const image = (fill) => () =>
  new Response(new Uint8Array(3000).fill(fill), {
    headers: { "Content-Type": "image/jpeg" },
  });
const down = () => new Response(null, { status: 503 });
const lookup = `7\t12\t${ISBN}\n`;

let sources;
let asked;
let cache;
let size;
let encoded;
let mayAsk;

const realTimeout = globalThis.setTimeout;
globalThis.setTimeout = (callback, duration) => realTimeout(callback, duration / 100);

beforeEach(() => {
  sources = {};
  asked = [];
  cache = new Map();
  size = { width: 1000, height: 1500 };
  encoded = [];
  mayAsk = true;
  globalThis.caches = {
    default: {
      match: async (key) => cache.get(key)?.clone(),
      put: async (key, response) => void cache.set(key, response),
    },
  };
  globalThis.fetch = async (url) => {
    asked.push(url);
    return sources[url]?.() ?? new Response(null, { status: 404 });
  };
});

const images = {
  info: async () => size,
  input: (stream) => ({
    transform: ({ width }) => ({
      output: async () => {
        encoded.push(width);
        return { response: () => new Response(stream) };
      },
    }),
  }),
};

async function ask({ key, headers = {}, url = BOOK, data = lookup } = {}) {
  const env = {
    ACCESS_KEY: key,
    IMAGES: images,
    ASSETS: { fetch: async () => new Response(data) },
    OPEN_LIBRARY_LIMIT: { limit: async () => ({ success: mayAsk }) },
  };
  const waiting = [];
  const context = { waitUntil: (promise) => waiting.push(promise) };
  const response = await worker.fetch(new Request(url, { headers }), env, context);
  const bytes = new Uint8Array(await response.arrayBuffer());
  await Promise.all(waiting);
  const cacheControl = response.headers.get("Cache-Control");
  return { status: response.status, fill: bytes[0], cacheControl };
}

test("without a key everyone is served", async () => {
  sources[CHOSEN] = image(1);
  assert.equal((await ask()).fill, 1);
});

test("with a key only requests that send it are served, cached covers too", async () => {
  sources[CHOSEN] = image(1);
  const allowed = { Authorization: "Bearer secret" };
  assert.equal((await ask({ key: "secret", headers: allowed })).status, 200);
  assert.ok(cache.has(BOOK));
  assert.equal((await ask({ key: "secret" })).status, 401);
  const wrong = { Authorization: "Bearer other" };
  assert.equal((await ask({ key: "secret", headers: wrong })).status, 401);
});

test("the chosen cover wins and other editions are not asked", async () => {
  sources[ARCHIVED] = image(1);
  sources[AMAZON] = image(2);
  assert.equal((await ask()).fill, 1);
  assert.deepEqual(asked, [CHOSEN, ARCHIVED]);
});

test("another edition counts if the chosen cover does not exist", async () => {
  sources[AMAZON] = image(2);
  assert.equal((await ask()).fill, 2);
});

test("another edition does not count if the source of the cover is down", async () => {
  sources[CHOSEN] = down;
  sources[AMAZON] = image(2);
  assert.deepEqual(await ask(), {
    status: 503,
    fill: undefined,
    cacheControl: "no-store",
  });

  asked = [];
  assert.equal((await ask()).status, 503);
  assert.deepEqual(asked, []);
});

test("a source that fails once is asked again", async () => {
  sources[CHOSEN] = () => {
    sources[CHOSEN] = image(1);
    return down();
  };
  assert.equal((await ask()).fill, 1);
});

test("a slow source is answered later and its cover kept", async () => {
  sources[CHOSEN] = () =>
    new Promise((resolve) => realTimeout(() => resolve(image(1)()), 200));
  assert.equal((await ask()).status, 503);
  assert.equal((await ask()).fill, 1);
});

test("Open Library is asked by ISBN last and only within its limit", async () => {
  const data = `7\ti${ISBN}\t\n`;
  sources[LIMITED] = image(1);
  mayAsk = false;
  assert.deepEqual(await ask({ data }), {
    status: 404,
    fill: undefined,
    cacheControl: "public, max-age=86400",
  });
  assert.ok(!asked.includes(LIMITED));

  cache.clear();
  mayAsk = true;
  assert.equal((await ask({ data })).fill, 1);
  assert.equal(asked.at(-1), LIMITED);
});

test("every size is made at once and hardly different ones are shared", async () => {
  sources[CHOSEN] = image(1);
  await ask();
  assert.equal(cache.size, 3);
  assert.deepEqual(encoded, [160, 320, 640]);

  cache.clear();
  encoded = [];
  size = { width: 350, height: 525 };
  await ask();
  assert.equal(cache.size, 3);
  assert.deepEqual(encoded, [160, 350]);
});

test("author photos cover a square", async () => {
  sources[PHOTO] = image(3);
  size = { width: 1000, height: 500 };
  assert.equal((await ask({ url: AUTHOR })).fill, 3);
  assert.deepEqual(encoded, [192, 384]);
});

test("tiny and very long images are no covers", async () => {
  sources[CHOSEN] = image(1);
  size = { width: 50, height: 75 };
  assert.equal((await ask()).status, 404);
  cache.clear();
  size = { width: 100, height: 500 };
  assert.equal((await ask()).status, 404);
});

test("a failing image service is temporary", async (context) => {
  context.mock.method(console, "error", () => {});
  context.mock.method(images, "input", () => {
    throw new Error("quota");
  });
  sources[CHOSEN] = image(1);
  assert.equal((await ask()).status, 503);
});

test("without a lookup the editions of Open Library are used, local first", async () => {
  const entries = [
    { covers: [13] },
    { covers: [12], languages: [{ key: "/languages/eng" }] },
  ];
  sources[EDITIONS] = () => Response.json({ entries });
  sources[CHOSEN] = image(1);
  sources[CHOSEN.replace("12", "13")] = image(2);
  assert.equal((await ask({ data: "" })).fill, 1);

  cache.clear();
  sources[EDITIONS] = down;
  assert.equal((await ask({ data: "" })).status, 503);
});

test("a book without any cover is missing", async () => {
  assert.equal((await ask()).status, 404);
});

test("a broken list of editions counts as no cover", async () => {
  sources[EDITIONS] = () => new Response("<html>");
  assert.equal((await ask({ data: "" })).status, 404);
});

test("any address is answered without an error", async () => {
  const path = fc.oneof(
    fc.webPath(),
    fc
      .tuple(fc.constantFrom("a", "b"), fc.bigInt({ min: 0n }), fc.string(), fc.nat())
      .map(([kind, id, language, width]) =>
        ["", kind, id, encodeURIComponent(language), `${width}.avif`].join("/"),
      ),
  );
  await fc.assert(
    fc.asyncProperty(path, async (path) => {
      assert.equal((await ask({ url: `https://covers.example${path}` })).status, 404);
    }),
    { numRuns: 1000 },
  );
});

test("any lookup and any list of editions are read without an error", async () => {
  const id = fc.oneof(fc.integer(), fc.string());
  const edition = fc.record(
    {
      covers: fc.array(id),
      isbn_13: fc.array(fc.string()),
      languages: fc.array(fc.record({ key: fc.constantFrom("/languages/eng", "") })),
    },
    { requiredKeys: [] },
  );
  const row = fc.tuple(fc.string(), fc.string()).map((row) => `7\t${row.join("\t")}\n`);
  const data = fc.oneof(fc.constant(""), row);
  await fc.assert(
    fc.asyncProperty(data, fc.array(edition), async (data, entries) => {
      cache.clear();
      sources[EDITIONS] = () => Response.json({ entries });
      assert.equal((await ask({ data })).status, 404);
    }),
    { numRuns: 1000 },
  );
});
