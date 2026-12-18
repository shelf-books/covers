import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import worker from "../src/index.js";

const BOOK = "https://covers.example/b/7/en/160.avif";
const CATALOGUE = "https://covers.openlibrary.org/b/id/12-L.jpg";
const ISBN = "https://covers.openlibrary.org/b/isbn/9780000000019-L.jpg?default=false";

const image = (fill) => new Uint8Array(3000).fill(fill);
const lookup = "7\t12\t9780000000019\n";

let sources;
let cache;

beforeEach(() => {
  sources = {};
  cache = new Map();
  globalThis.caches = {
    default: {
      match: async (key) => cache.get(key)?.clone(),
      put: async (key, response) => void cache.set(key, response),
    },
  };
  globalThis.fetch = async (url, { signal }) => {
    const source = sources[url];
    if (!source) return new Response(null, { status: 404 });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, source.after);
      signal.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(signal.reason);
      });
    });
    return new Response(image(source.fill), { headers: { "Content-Type": "image/jpeg" } });
  };
});

const images = {
  info: async () => ({ width: 400, height: 600 }),
  input: (stream) => ({
    transform: () => ({
      output: async () => ({ response: () => new Response(stream) }),
    }),
  }),
};

async function ask({ key, headers = {} } = {}) {
  const env = {
    ACCESS_KEY: key,
    IMAGES: images,
    ASSETS: { fetch: async () => new Response(lookup) },
  };
  const waiting = [];
  const context = { waitUntil: (promise) => waiting.push(promise) };
  const response = await worker.fetch(new Request(BOOK, { headers }), env, context);
  const bytes = new Uint8Array(await response.arrayBuffer());
  await Promise.all(waiting);
  return { status: response.status, fill: bytes[0] };
}

test("without a key everyone is served", async () => {
  sources[CATALOGUE] = { after: 0, fill: 1 };
  assert.deepEqual(await ask(), { status: 200, fill: 1 });
});

test("with a key only requests that send it are served, cached covers too", async () => {
  sources[CATALOGUE] = { after: 0, fill: 1 };
  const allowed = { Authorization: "Bearer secret" };
  assert.equal((await ask({ key: "secret", headers: allowed })).status, 200);
  assert.ok(cache.has(BOOK));
  assert.equal((await ask({ key: "secret" })).status, 401);
  const wrong = { Authorization: "Bearer other" };
  assert.equal((await ask({ key: "secret", headers: wrong })).status, 401);
});

test("a better cover that is little slower is taken", async () => {
  sources[CATALOGUE] = { after: 600, fill: 1 };
  sources[ISBN] = { after: 50, fill: 2 };
  assert.equal((await ask()).fill, 1);
});

test("a better cover that is much slower is not waited for", async () => {
  sources[CATALOGUE] = { after: 5000, fill: 1 };
  sources[ISBN] = { after: 50, fill: 2 };
  const started = performance.now();
  assert.equal((await ask()).fill, 2);
  assert.ok(performance.now() - started < 1500);
});

test("a book without any cover is missing", async () => {
  assert.equal((await ask()).status, 404);
});
