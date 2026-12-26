// Copyright the Shelf contributors
// SPDX-License-Identifier: MIT

const AGENT = "Shelf (https://github.com/shelf-books/android)";
const BOOK = { widths: [160, 320, 640], ratio: 1.5 };
const AUTHOR = { widths: [96, 192], ratio: 1 };
const SHARDS = 512;
const SYNTHETIC = 1e9;
const MIN_BYTES = 1000;
const MAX_BYTES = 8 << 20;
const MIN_AVIF_BYTES = 700;
const HEADER_BYTES = 1800;
const MIN_SIDE = 60;
const MAX_RATIO = 4;
const MIN_GROWTH = 1.3;
const SOURCE_TIMEOUT = 6000;
const SECOND_TRY_WAIT = 1000;
const ANSWER_WAIT = 8000;
const FOUND = "public, max-age=31536000, immutable";
const MISSING = { status: 404, cache: "public, max-age=86400, s-maxage=604800" };
const NOT_ASKED = { status: 404, cache: "public, max-age=86400" };
const UNAVAILABLE = { status: 503, cache: "public, max-age=900" };
const PLACEHOLDERS = new Set([
  "8bf2a9cd37b94da1ed83f086f43a738f1f019deb65cf985e3e0e3c67c1cccfdf",
  "bb49df40d81c350fec267825e160f2c535df58a90e2196e6576095983e5aa36d",
  "a9af512c1e52ed9cafd06b8f212bf13940976703ee3a38573df558e28ce31a21",
  "e3f8c414b288cbdf4e6d1e00eb6d3826157d10a5b5628b9318f726ea490eca12",
  "9a7d8d19a70d6b6011b74850b98f18228e8a97bfb673e0268fa2ab8ce54f1690",
  "b5ef1d4bff2d0f057b6b8239c03c08bfe44206c7f5ae92fe05864f22ad3eb7b9",
  "f84e75694fef8121d7fed94ab7f1a92751e48188e512d66207498f6825fc9408",
  "5acac714aa0a2e0fe540b28d371d10248a0f3e1ddd466a92233be75f3cc7047f",
  "064f59cc5c082ad3c25499d4428076fa0ebb38810015ecacd6135b99573e96c7",
]);
const MARC = {
  cs: "cze",
  de: "ger",
  en: "eng",
  es: "spa",
  et: "est",
  fi: "fin",
  fr: "fre",
  hi: "hin",
  it: "ita",
  ja: "jpn",
  ko: "kor",
  lv: "lav",
  pl: "pol",
  pt: "por",
  ru: "rus",
  sv: "swe",
  te: "tel",
  zh: "chi",
};

const OPEN_LIBRARY_ISBN = "https://covers.openlibrary.org/b/isbn/";

function archived(id) {
  const millions = String(Math.floor(id / 1e6)).padStart(4, "0");
  const hundreds = String(Math.floor(id / 1e4) % 100).padStart(2, "0");
  const old = `olcovers${Math.floor(id / 1e4)}`;
  const path =
    id < 8e6
      ? `${old}/${old}-L.zip/${id}-L.jpg`
      : `l_covers_${millions}/l_covers_${millions}_${hundreds}.zip/` +
        `${String(id).padStart(10, "0")}-L.jpg`;
  return `https://archive.org/download/${path}`;
}

const openLibrary = (id) => [
  `https://covers.openlibrary.org/b/id/${id}-L.jpg`,
  archived(id),
];

function amazon(isbn) {
  if (!isbn.startsWith("978")) return null;
  const body = isbn.slice(3, 12);
  const sum = [...body].reduce((total, digit, index) => total + (10 - index) * digit, 0);
  const check = (11 - (sum % 11)) % 11;
  const isbn10 = body + (check === 10 ? "X" : check);
  return `https://images-na.ssl-images-amazon.com/images/P/${isbn10}.01.L.jpg`;
}

const byIsbn = (isbn) =>
  [
    `https://books.google.com/books/content?vid=ISBN${isbn}` +
      "&printsec=frontcover&img=1&zoom=1&fife=w800",
    amazon(isbn),
  ].filter(Boolean);

const LIBRARIES = {
  d: (key) => [`https://portal.dnb.de/opac/mvb/cover?isbn=${key}`],
  e: (key) => [`https://www.digar.ee/arhiiv/nlib-digar:${key}?thumb=1`],
  i: (key) => [...byIsbn(key), `${OPEN_LIBRARY_ISBN}${key}-L.jpg?default=false`],
  b: (key) => [`https://bookbites-prod-se.covers.bookbites.com/${key}`],
};

const catalogueCover = (cover) =>
  /^\d+$/.test(cover)
    ? openLibrary(+cover)
    : (LIBRARIES[cover[0]]?.(cover.slice(1)) ?? []);

async function ask(url) {
  const response = await fetch(url, {
    headers: { "User-Agent": AGENT },
    signal: AbortSignal.timeout(SOURCE_TIMEOUT),
    cf: { cacheEverything: true },
  }).catch(() => null);
  const isRefused = [403, 429].includes(response?.status) || response?.status >= 500;
  return isRefused ? null : response;
}

async function sha256(bytes) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function isPlaceholder(bytes) {
  const hashes = await Promise.all([bytes, bytes.slice(0, HEADER_BYTES)].map(sha256));
  return hashes.some((hash) => PLACEHOLDERS.has(hash));
}

async function download(env, url) {
  const response = await ask(url);
  if (!response) return UNAVAILABLE;
  const isImage = response.headers.get("Content-Type")?.startsWith("image/");
  const isTooLarge = response.headers.get("Content-Length") > MAX_BYTES;
  if (!response.ok || !isImage || isTooLarge) return MISSING;

  const bytes = await response.arrayBuffer().catch(() => null);
  if (!bytes) return UNAVAILABLE;
  const isExpectedSize = bytes.byteLength >= MIN_BYTES && bytes.byteLength <= MAX_BYTES;
  if (!isExpectedSize || (await isPlaceholder(bytes))) return MISSING;

  const size = await env.IMAGES.info(new Response(bytes).body).catch(() => null);
  if (!size?.width) return MISSING;
  const { width, height } = size;
  const [shorter, longer] = [Math.min(width, height), Math.max(width, height)];
  const isUsable = shorter >= MIN_SIDE && longer <= shorter * MAX_RATIO;
  return isUsable ? { bytes, width, height } : MISSING;
}

const delay = (duration) => new Promise((resolve) => setTimeout(resolve, duration));

async function downloadTwice(env, url) {
  const found = await download(env, url);
  if (found !== UNAVAILABLE) return found;
  await delay(SECOND_TRY_WAIT);
  return download(env, url);
}

// Open Library allows 100 requests by ISBN in 5 minutes, then refuses all others too.
async function mayAsk(env, url) {
  if (!url.startsWith(OPEN_LIBRARY_ISBN)) return true;
  return (await env.OPEN_LIBRARY_LIMIT.limit({ key: "isbn" })).success;
}

// Other editions only count if the chosen cover does not exist, not if its source is down.
async function firstImage(env, groups) {
  for (const group of groups) {
    let failure = MISSING;
    for (const url of group) {
      if (!(await mayAsk(env, url))) return failure === MISSING ? NOT_ASKED : failure;
      const found = await downloadTwice(env, url);
      if (found.bytes) return found;
      if (found !== MISSING) failure = found;
    }
    if (failure !== MISSING) return failure;
  }
  return MISSING;
}

async function lookup(env, work, language) {
  if (!MARC[language] || !env.ASSETS) return null;
  const url = `https://data/${language}/${work % SHARDS}.tsv`;
  const response = await env.ASSETS.fetch(url);
  if (!response.ok) return null;
  const text = `\n${await response.text()}`;
  const start = text.indexOf(`\n${work}\t`);
  if (start < 0) return null;
  const line = text.slice(start + 1, text.indexOf("\n", start + 1));
  const [, cover, isbns] = line.split("\t");
  return { cover, isbns: isbns ? isbns.split(",") : [] };
}

async function editionSources(work, language) {
  if (work >= SYNTHETIC) return [];
  const url = `https://openlibrary.org/works/OL${work}W/editions.json?limit=200`;
  const response = await ask(url);
  if (!response) return null;

  const answer = response.ok ? await response.json().catch(() => null) : null;
  const entries = answer?.entries ?? [];
  const key = `/languages/${MARC[language]}`;
  const local = entries.filter((edition) =>
    edition.languages?.some((entry) => entry.key === key),
  );
  const others = entries.filter((edition) => !local.includes(edition));
  return [local, others].flatMap((editions) => {
    const covers = editions.flatMap((edition) => edition.covers ?? []);
    const isbns = editions.flatMap((edition) => edition.isbn_13 ?? []);
    const chosen = covers.filter((id) => id > 0).slice(0, 4);
    return [chosen.flatMap(openLibrary), isbns.slice(0, 2).flatMap(byIsbn)];
  });
}

async function bookCover(env, work, language) {
  const known = await lookup(env, work, language);
  const sources = known
    ? [catalogueCover(known.cover), known.isbns.flatMap(byIsbn)]
    : await editionSources(work, language);
  return sources ? firstImage(env, sources) : UNAVAILABLE;
}

async function authorPhoto(env, author) {
  if (author >= SYNTHETIC) return MISSING;
  const url = `https://covers.openlibrary.org/a/olid/OL${author}A-L.jpg?default=false`;
  return firstImage(env, [[url]]);
}

function route(env, url) {
  const book = url.pathname.match(/^(\/b\/\d+\/[a-z]{2}\/)(\d+)\.avif$/);
  const author = url.pathname.match(/^(\/a\/\d+\/)(\d+)\.avif$/);
  const [match, shape] = book ? [book, BOOK] : [author, AUTHOR];
  if (!match || !shape.widths.includes(+match[2])) return null;
  const [, number, language] = match[1].split("/").filter(Boolean);
  const source = book
    ? () => bookCover(env, +number, language)
    : () => authorPhoto(env, +number);
  return { shape, source, width: +match[2], base: url.origin + match[1] };
}

// A size hardly smaller than the one before is not made, both share the larger.
function encodedWidths({ widths, ratio }, { width, height }) {
  const encoded = [];
  for (const wanted of widths.toReversed()) {
    const covering = Math.max(wanted, Math.round((wanted * ratio * width) / height));
    const scaled = Math.min(covering, width);
    const larger = encoded[0];
    encoded.unshift(larger < scaled * MIN_GROWTH ? larger : scaled);
  }
  return encoded;
}

async function avif(env, bytes, width) {
  const image = await env.IMAGES.input(new Response(bytes).body)
    .transform({ width })
    .output({ format: "image/avif", quality: width <= 200 ? 56 : 50 });
  return image.response().arrayBuffer();
}

async function encode(env, image, shape) {
  const widths = encodedWidths(shape, image);
  const encoding = new Map();
  for (const width of new Set(widths)) {
    encoding.set(width, avif(env, image.bytes, width));
  }
  const images = await Promise.all(widths.map((width) => encoding.get(width)));
  return images[0].byteLength < MIN_AVIF_BYTES ? null : images;
}

const failed = ({ status, cache }) =>
  new Response(null, { status, headers: { "Cache-Control": cache } });

const later = () =>
  new Response(null, {
    status: 503,
    headers: { "Retry-After": "2", "Cache-Control": "no-store" },
  });

// The stored failure keeps a source that is down from being asked for a while.
const answer = (stored) => (stored.status === UNAVAILABLE.status ? later() : stored);

// Every size is made at once, so all show the same picture.
async function responses(env, { shape, source }) {
  const image = await source();
  const images = image.bytes && (await encode(env, image, shape));
  if (!images) return shape.widths.map(() => failed(image.bytes ? MISSING : image));
  const headers = { "Content-Type": "image/avif", "Cache-Control": FOUND };
  return images.map((encoded) => new Response(encoded, { headers }));
}

async function create(env, target) {
  const { widths } = target.shape;
  const created = await responses(env, target).catch((error) => {
    console.error("Creating a cover failed:", error);
    return widths.map(() => failed(UNAVAILABLE));
  });
  const wanted = answer(created[widths.indexOf(target.width)].clone());
  const storing = created.map((response, index) =>
    caches.default.put(`${target.base}${widths[index]}.avif`, response),
  );
  await Promise.all(storing);
  return wanted;
}

async function isAllowed(request, key) {
  if (!key) return true;
  const given = request.headers.get("Authorization") ?? "";
  const hashes = [given, `Bearer ${key}`].map((text) =>
    sha256(new TextEncoder().encode(text)),
  );
  const [sent, expected] = await Promise.all(hashes);
  return sent === expected;
}

const unauthorized = () =>
  new Response(null, {
    status: 401,
    headers: { "WWW-Authenticate": "Bearer", "Cache-Control": "no-store" },
  });

export default {
  async fetch(request, env, context) {
    if (request.method !== "GET") return new Response(null, { status: 405 });
    if (!(await isAllowed(request, env.ACCESS_KEY))) return unauthorized();
    const url = new URL(request.url);
    const target = route(env, url);
    if (!target) return new Response(null, { status: 404 });
    const key = url.origin + url.pathname;
    const cached = await caches.default.match(key);
    if (cached) return answer(cached);

    const creating = create(env, target);
    context.waitUntil(creating);
    return Promise.race([creating, delay(ANSWER_WAIT).then(later)]);
  },
};
