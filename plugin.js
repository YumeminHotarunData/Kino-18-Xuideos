// Kino plugin: XVideos — v1.8.0
// Pantalla Explorar (móvil 2 columnas): Inicio, Categorías, Historial, Cuenta.
// Ficha enriquecida (details), badges, thumbs 16:9. Cuenta opcional.


const BASE = "https://www.xvideos.com";

function log(...args) {
  try {
    kino.log(...args);
  } catch {
    // ignore
  }
}

function cleanText(s) {
  let t = String(s || "");
  t = t
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#0?39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&comma;/g, ",")
    .replace(/&nbsp;/g, " ")
    .replace(/&ndash;/g, "–")
    .replace(/&mdash;/g, "—")
    .replace(/&hellip;/g, "…")
    .replace(/&ntilde;/g, "ñ")
    .replace(/&Ntilde;/g, "Ñ")
    .replace(/&aacute;/g, "á")
    .replace(/&eacute;/g, "é")
    .replace(/&iacute;/g, "í")
    .replace(/&oacute;/g, "ó")
    .replace(/&uacute;/g, "ú")
    .replace(/&uuml;/g, "ü")
    .replace(/&Aacute;/g, "Á")
    .replace(/&Eacute;/g, "É")
    .replace(/&Iacute;/g, "Í")
    .replace(/&Oacute;/g, "Ó")
    .replace(/&Uacute;/g, "Ú")
    .replace(/&iquest;/g, "¿")
    .replace(/&iexcl;/g, "¡");
  t = t.replace(/&#(\d+);/g, (_, n) => {
    try {
      return String.fromCharCode(Number(n));
    } catch {
      return "";
    }
  });
  t = t.replace(/&#x([0-9a-fA-F]+);/g, (_, h) => {
    try {
      return String.fromCharCode(parseInt(h, 16));
    } catch {
      return "";
    }
  });
  t = t.replace(/_/g, " ");
  t = t.replace(/\s+/g, " ").trim();
  return t;
}

function normalizeTitle(raw) {
  let t = cleanText(raw);
  if (!t) return "";
  if (/^\/video\./i.test(t) || /^video\./i.test(t)) return "";
  t = t.replace(/\s*([|·•])\s*/g, " · ");
  t = t.replace(/\s{2,}/g, " ").trim();
  if (t.length > 180) t = t.slice(0, 177) + "…";
  return t;
}

function parseDuration(text) {
  const t = String(text || "").toLowerCase();
  const h = /(\d+)\s*h/.exec(t);
  const m = /(\d+)\s*min/.exec(t);
  const colon = /(\d+):(\d{1,2})(?::(\d{1,2}))?/.exec(t);
  let minutes = 0;
  if (h) minutes += parseInt(h[1], 10) * 60;
  if (m) minutes += parseInt(m[1], 10);
  if (!minutes && colon) {
    if (colon[3] !== undefined) {
      minutes = parseInt(colon[1], 10) * 60 + parseInt(colon[2], 10);
    } else {
      minutes = parseInt(colon[1], 10);
    }
  }
  return minutes > 0 ? minutes : undefined;
}

function formatViews(n) {
  if (n == null || isNaN(n)) return undefined;
  const v = Number(n);
  if (v >= 1e6) return (v / 1e6).toFixed(v >= 1e7 ? 0 : 1).replace(/\.0$/, "") + "M";
  if (v >= 1e3) return (v / 1e3).toFixed(v >= 1e4 ? 0 : 1).replace(/\.0$/, "") + "K";
  return String(Math.round(v));
}

function preferredQuality() {
  const q = String(kino.config.get("quality") || "hls").toLowerCase();
  if (q === "low" || q === "hls") return q;
  return "high";
}

function searchParams() {
  return {
    sort: String(kino.config.get("sort") || "relevance"),
    duration: String(kino.config.get("duration") || "allduration"),
    onlyHd: kino.config.get("onlyHd") === true,
  };
}

function extractId(ref) {
  const s = String(ref || "").trim();
  if (!s) return "";
  let m = /(?:^|\/)video\.([a-zA-Z0-9._-]+)/.exec(s);
  if (m) return m[1];
  m = /(?:^|\/)video(\d{5,})(?:\/|$)/.exec(s);
  if (m) return m[1];
  return s.split(/[|/]/)[0].replace(/[^a-zA-Z0-9._-]/g, "");
}

/**
 * Ítem enriquecido para listas y ficha:
 * - badges (HD, duración, vistas)
 * - overview no se rellena con la duración (details lo hace)
 * - genres si hay tags
 */
function toItem(v) {
  const thumb = v.thumb || undefined;
  const badges = [];
  if (v.hd) badges.push(v.hdLabel || "HD");
  if (v.duration) badges.push(String(v.duration).slice(0, 12));
  if (v.viewsLabel) badges.push(v.viewsLabel);

  const item = {
    id: v.id,
    ref: v.id,
    title: v.title,
    kind: "movie",
    poster: thumb,
    backdrop: thumb,
    quality: v.hd ? v.hdLabel || "HD" : undefined,
    runtimeMinutes: v.durationMin,
    adult: true,
  };
  if (badges.length) item.badges = badges.slice(0, 3);
  if (v.tags && v.tags.length) item.genres = v.tags.slice(0, 6);
  // overview ligero solo si hay texto de descripción corto; si no, details lo completa
  if (v.overview && v.overview.length > 8) item.overview = v.overview.slice(0, 400);
  return item;
}

/** Prefer a 16:9 landscape thumbnail URL from a card block. */
function pickLandscapeThumb(block) {
  const candidates = [];
  const re =
    /(?:data-src|data-sfwthumb|src)="(https?:\/\/[^"]+\.(?:jpg|jpeg|webp|png)[^"]*)"/gi;
  let m;
  while ((m = re.exec(block))) {
    const u = m[1];
    if (/blank\.gif|lightbox|sprite|logo|icon/i.test(u)) continue;
    candidates.push(u);
  }
  const score = (u) => {
    let s = 0;
    if (/thumbs?169|16x9|16-9|\/169\//i.test(u)) s += 5;
    if (/xv_\d+_t\.jpg/i.test(u)) s += 3;
    if (/thumb-cdn|thumbs-gcore|xvideos-cdn/i.test(u)) s += 2;
    if (/\/thumbs?\//i.test(u)) s += 1;
    return s;
  };
  candidates.sort((a, b) => score(b) - score(a));
  return candidates[0] || undefined;
}

function parseViewsFromBlock(block) {
  // "1.2M Views", "345K views", "12 345 views"
  const m =
    /([\d.,]+)\s*([KkMm])?\s*(?:views?|visitas)/i.exec(block) ||
    /class="[^"]*metadata[^"]*"[^>]*>[\s\S]*?([\d.,]+)\s*([KkMm])?/i.exec(block);
  if (!m) return { views: undefined, viewsLabel: undefined };
  let n = parseFloat(String(m[1]).replace(/,/g, "").replace(/\s/g, ""));
  if (isNaN(n)) return { views: undefined, viewsLabel: undefined };
  const unit = (m[2] || "").toUpperCase();
  if (unit === "K") n *= 1e3;
  if (unit === "M") n *= 1e6;
  return { views: n, viewsLabel: formatViews(n) };
}

function parseTagsFromBlock(block) {
  const tags = [];
  const re = /href="\/(?:tags|c)\/([^"/?#]+)"[^>]*>([^<]{2,40})</gi;
  let m;
  while ((m = re.exec(block)) && tags.length < 8) {
    const label = cleanText(m[2] || m[1].replace(/-/g, " "));
    if (label && label.length > 1 && !/^(hd|video|more|ver)$/i.test(label)) {
      if (!tags.includes(label)) tags.push(label);
    }
  }
  return tags;
}

function parseVideoCards(html) {
  const items = [];
  const seen = new Set();
  const starts = [];
  // Home / categories: id="video_XXXX"
  // /best and some listings: id="video-thumb-XXXX" (hyphen, not underscore)
  const startRe =
    /<div[^>]*\bid="video(?:-thumb)?[_-]([a-zA-Z0-9._-]+)"[^>]*>/gi;
  let sm;
  while ((sm = startRe.exec(html)) !== null) {
    starts.push({ id: sm[1], index: sm.index });
  }

  for (let i = 0; i < starts.length; i++) {
    const id = starts[i].id;
    if (seen.has(id)) continue;
    const from = starts[i].index;
    const to = i + 1 < starts.length ? starts[i + 1].index : from + 4000;
    const block = html.slice(from, Math.min(to, from + 4500));

    let title = "";
    const titleAttr =
      /<p[^>]*class="[^"]*title[^"]*"[^>]*>[\s\S]*?<a[^>]*title="([^"]+)"/i.exec(
        block
      ) ||
      /<a[^>]*href="\/video\.[^"]*"[^>]*title="([^"]+)"/i.exec(block) ||
      /title="([^"]{4,200})"/i.exec(block);
    if (titleAttr) title = normalizeTitle(titleAttr[1]);
    if (!title || title.length < 2) {
      const titleText =
        /<p[^>]*class="[^"]*title[^"]*"[^>]*>[\s\S]*?<a[^>]*href="\/video\.[^"]*"[^>]*>([\s\S]*?)<\/a>/i.exec(
          block
        );
      if (titleText) {
        title = normalizeTitle(
          titleText[1].replace(/<span[^>]*>[\s\S]*?<\/span>/gi, "")
        );
      }
    }
    if (!title || title.length < 2) {
      const hrefM =
        /href="\/video\.[a-zA-Z0-9._-]+\/(?:\d+\/\d+\/)?([^"?#]+)/i.exec(block);
      if (hrefM) {
        try {
          title = normalizeTitle(decodeURIComponent(hrefM[1]));
        } catch (_) {
          title = normalizeTitle(hrefM[1]);
        }
      }
    }
    if (!title || title.length < 2) continue;

    const thumb = pickLandscapeThumb(block);

    let duration;
    let durationMin;
    const dur =
      /<span[^>]*class="[^"]*duration[^"]*"[^>]*>([^<]+)</i.exec(block) ||
      /class="duration"[^>]*>([^<]+)</i.exec(block);
    if (dur) {
      duration = cleanText(dur[1]);
      durationMin = parseDuration(duration);
    }

    const hdMark =
      /<span[^>]*class="[^"]*video-hd-mark[^"]*"[^>]*>([^<]*)</i.exec(block);
    const hd = !!hdMark || /video-hd-mark/i.test(block);
    let hdLabel = hdMark ? cleanText(hdMark[1]) || "HD" : hd ? "HD" : undefined;
    if (/1080|4k/i.test(block)) hdLabel = hdLabel || "1080p";

    const { views, viewsLabel } = parseViewsFromBlock(block);
    const tags = parseTagsFromBlock(block);

    seen.add(id);
    items.push({
      id,
      title: title.slice(0, 200),
      thumb,
      duration,
      durationMin,
      hd,
      hdLabel,
      views,
      viewsLabel,
      tags: tags.length ? tags : undefined,
    });
  }

  if (items.length < 8) {
    const linkRe =
      /<a[^>]*href="\/video\.([a-zA-Z0-9._-]+)\/[^"]*"[^>]*title="([^"]+)"[^>]*>/gi;
    let lm;
    while ((lm = linkRe.exec(html)) !== null) {
      const id = lm[1];
      if (seen.has(id)) continue;
      const title = normalizeTitle(lm[2]);
      if (!title || title.length < 2) continue;
      seen.add(id);
      const around = html.slice(Math.max(0, lm.index - 800), lm.index + 200);
      const { views, viewsLabel } = parseViewsFromBlock(around);
      items.push({
        id,
        title: title.slice(0, 200),
        thumb: pickLandscapeThumb(around),
        duration: undefined,
        durationMin: undefined,
        hd: /video-hd-mark/i.test(around),
        hdLabel: undefined,
        views,
        viewsLabel,
      });
    }
  }

  return items;
}

async function fetchPage(path, opts) {
  const url = path.startsWith("http") ? path : BASE + path;
  const r = await kino.fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "es-ES,es;q=0.95,en-US;q=0.5,en;q=0.4",
      Referer: BASE + "/",
      ...(opts && opts.headers),
    },
    method: (opts && opts.method) || "GET",
    body: opts && opts.body,
    cookies: true,
    timeoutMs: 15000,
  });
  return r;
}

function buildSearchPath(q, page, params) {
  const parts = ["k=" + encodeURIComponent(q)];
  if (params.sort && params.sort !== "relevance") {
    parts.push("sort=" + encodeURIComponent(params.sort));
  }
  if (params.duration && params.duration !== "allduration") {
    parts.push("durf=" + encodeURIComponent(params.duration));
  }
  if (params.onlyHd) parts.push("quality=hd");
  if (page > 0) parts.push("p=" + page);
  return "/?" + parts.join("&");
}

function extractStreams(html) {
  const pick = (...pats) => {
    for (const p of pats) {
      const m = p.exec(html);
      if (m && m[1]) return m[1];
    }
    return null;
  };
  return {
    hls: pick(
      /setVideoHLS\(['"]([^'"]+)['"]\)/,
      /html5player\.setVideoHLS\(['"]([^'"]+)['"]\)/,
      /"(https?:\/\/[^"]+\.m3u8[^"]*)"/,
      /'(https?:\/\/[^']+\.m3u8[^']*)'/
    ),
    high: pick(
      /setVideoUrlHigh\(['"]([^'"]+)['"]\)/,
      /html5player\.setVideoUrlHigh\(['"]([^'"]+)['"]\)/
    ),
    low: pick(
      /setVideoUrlLow\(['"]([^'"]+)['"]\)/,
      /html5player\.setVideoUrlLow\(['"]([^'"]+)['"]\)/
    ),
    mp4: pick(/"(https?:\/\/[^"]+\.mp4[^"]*)"/, /'(https?:\/\/[^']+\.mp4[^']*)'/),
    og: pick(
      /property="og:video(?::url)?"\s+content="([^"]+)"/i,
      /content="([^"]+)"\s+property="og:video(?::url)?"/i
    ),
  };
}

function expirySeconds(url) {
  if (!url) return undefined;
  const m =
    /[?&,]secure=[^,&]+,(\d{9,12})/.exec(url) || /[?&]e=(\d{9,12})/.exec(url);
  if (!m) return undefined;
  const exp = Number(m[1]);
  if (!exp) return undefined;
  const now = Math.floor(Date.now() / 1000);
  const ts = exp > 1e12 ? Math.floor(exp / 1000) : exp;
  const left = ts - now;
  if (left < 30) return 30;
  if (left > 86400) return 3600;
  return left;
}

// ---- account / login ------------------------------------------------------

function hasCredentials() {
  const email = String(kino.config.get("email") || "").trim();
  const password = String(kino.config.get("password") || "");
  return !!(email && password);
}

/** True if the HTML looks like a logged-in account page (not the login form). */
function pageLooksLoggedIn(html) {
  if (!html) return false;
  if (/id="signin-form"/i.test(html) && /signin-form\[password\]/i.test(html)) {
    if (
      !/sign.?out|log.?out|cerrar sesión|my account|mi cuenta|account\/logout/i.test(
        html
      )
    ) {
      return false;
    }
  }
  return /account\/logout|sign.?out|log.?out|data-user-id|my-favourites|\/favorite\//i.test(
    html
  );
}

async function isLoggedIn() {
  try {
    const r = await fetchPage("/account");
    if (!r.ok) return false;
    return pageLooksLoggedIn(r.text());
  } catch (e) {
    log("isLoggedIn", e.message || e);
    return false;
  }
}

async function doLogin() {
  const email = String(kino.config.get("email") || "").trim();
  const password = String(kino.config.get("password") || "");
  if (!email || !password) {
    return { ok: false, message: "Escribe correo y contraseña" };
  }

  let loginHtml;
  try {
    const r = await fetchPage("/account");
    if (!r.ok)
      return { ok: false, message: "No se pudo abrir la página de cuenta" };
    loginHtml = r.text();
  } catch (e) {
    return { ok: false, message: "Error de red al abrir cuenta" };
  }

  if (pageLooksLoggedIn(loginHtml) && !/id="signin-form"/i.test(loginHtml)) {
    return { ok: true, message: "Ya había sesión iniciada" };
  }

  const csrfM =
    /name="signin-form\[csrf_token\]"[^>]*value="([^"]+)"/i.exec(loginHtml) ||
    /value="([^"]+)"[^>]*name="signin-form\[csrf_token\]"/i.exec(loginHtml);
  if (!csrfM) {
    return { ok: false, message: "No se encontró el token de acceso" };
  }

  const form = {
    "signin-form[csrf_token]": csrfM[1],
    "signin-form[votes]": "",
    "signin-form[subs]": "",
    "signin-form[post_referer]": "",
    "signin-form[login]": email,
    "signin-form[password]": password,
    "signin-form[rememberme]": "on",
  };

  try {
    const r = await kino.fetch(BASE + "/account", {
      method: "POST",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
        Referer: BASE + "/account",
        Origin: BASE,
      },
      body: { form },
      cookies: true,
      timeoutMs: 20000,
    });
    const body = r.text();
    if (
      pageLooksLoggedIn(body) ||
      (r.ok && !/signin-form\[password\]/i.test(body))
    ) {
      if (await isLoggedIn()) {
        return { ok: true, message: "Sesión iniciada" };
      }
    }
    if (
      /invalid|incorrect|wrong password|error/i.test(body) &&
      /signin-form/i.test(body)
    ) {
      return { ok: false, message: "Usuario o contraseña incorrectos" };
    }
    if (await isLoggedIn()) return { ok: true, message: "Sesión iniciada" };
    return { ok: false, message: "No se pudo iniciar sesión" };
  } catch (e) {
    log("doLogin", e.message || e);
    return { ok: false, message: "Error al iniciar sesión" };
  }
}

async function doLogout() {
  try {
    await fetchPage("/account/logout");
  } catch (e) {
    log("logout get", e.message || e);
  }
  try {
    kino.cookies.clear();
  } catch (e) {
    log("cookies.clear", e.message || e);
  }
  return { message: "Sesión cerrada", clearSettings: [] };
}

/** Try several account list URLs and return cards if any look like video lists. */
async function fetchAccountLists() {
  const paths = [
    "/account",
    "/account/favorites",
    "/account/favourites",
    "/account/playlists",
    "/my-favourites",
  ];
  const out = [];
  const seenIds = new Set();

  for (const path of paths) {
    try {
      const r = await fetchPage(path);
      if (!r.ok) continue;
      const html = r.text();
      if (!pageLooksLoggedIn(html) && /signin-form\[password\]/i.test(html))
        continue;
      const cards = parseVideoCards(html);
      if (!cards.length) continue;
      let title = "Favoritos";
      if (/playlist/i.test(path)) title = "Playlists";
      else if (/favorite|favour/i.test(path)) title = "Favoritos";
      else title = "Mi cuenta";
      const fresh = cards.filter((c) => {
        if (seenIds.has(c.id)) return false;
        seenIds.add(c.id);
        return true;
      });
      if (fresh.length) {
        out.push({
          id: "acc-" + path.replace(/\W+/g, "-"),
          title,
          items: fresh.slice(0, 60).map(toItem),
          ref: path.replace(/^\//, ""),
        });
      }
    } catch (e) {
      log("account list", path, e.message || e);
    }
  }

  try {
    const r = await fetchPage("/account");
    if (r.ok) {
      const html = r.text();
      const prof =
        /href="(\/profiles\/[^"/]+)/i.exec(html) ||
        /href="(\/[^"/]+\/favorites)/i.exec(html) ||
        /href="(\/favorite\/\d+)/i.exec(html);
      if (prof) {
        const path = prof[1];
        const r2 = await fetchPage(path);
        if (r2.ok) {
          const cards = parseVideoCards(r2.text()).filter(
            (c) => !seenIds.has(c.id)
          );
          if (cards.length) {
            out.push({
              id: "acc-profile-fav",
              title: "Favoritos",
              items: cards.slice(0, 60).map(toItem),
              ref: path.replace(/^\//, ""),
            });
          }
        }
      }
    }
  } catch (e) {
    log("profile fav", e.message || e);
  }

  return out;
}

// Settings UI hooks
export async function settingsStatus() {
  const email = String(kino.config.get("email") || "").trim();
  if (!email) return { status: "Sin cuenta configurada" };
  try {
    const ok = await isLoggedIn();
    return {
      status: ok
        ? "Sesión activa (" + email + ")"
        : "Sin sesión — pulsa Iniciar sesión",
    };
  } catch {
    return { status: "No se pudo comprobar la sesión" };
  }
}

export async function action(key) {
  if (key === "login") {
    const res = await doLogin();
    return { message: res.message };
  }
  if (key === "logout") {
    return await doLogout();
  }
  return null;
}

// ---- search ---------------------------------------------------------------

export async function search(query) {
  const q = String(query.q || "").trim();
  if (!q) return [];

  const page = query.cursor ? Math.max(0, Number(query.cursor) || 0) : 0;
  const params = searchParams();

  let html;
  try {
    const r = await fetchPage(buildSearchPath(q, page, params));
    if (!r.ok) throw new Error("xvideos respondió " + r.status);
    html = r.text();
  } catch (e) {
    log("search failed", e.message);
    throw kino.error("unavailable", e.message);
  }

  let cards = parseVideoCards(html);
  if (params.onlyHd) cards = cards.filter((c) => c.hd);

  const qLower = q.toLowerCase();
  const qWords = qLower.split(/\s+/).filter((w) => w.length > 1);
  cards.sort((a, b) => {
    const at = a.title.toLowerCase();
    const bt = b.title.toLowerCase();
    const aExact = at.includes(qLower) ? 2 : 0;
    const bExact = bt.includes(qLower) ? 2 : 0;
    const aAll = qWords.length && qWords.every((w) => at.includes(w)) ? 1 : 0;
    const bAll = qWords.length && qWords.every((w) => bt.includes(w)) ? 1 : 0;
    const aScore =
      aExact +
      aAll +
      qWords.reduce((s, w) => s + (at.includes(w) ? 1 : 0), 0) +
      (a.hd ? 0.25 : 0);
    const bScore =
      bExact +
      bAll +
      qWords.reduce((s, w) => s + (bt.includes(w) ? 1 : 0), 0) +
      (b.hd ? 0.25 : 0);
    return bScore - aScore;
  });

  const items = cards.slice(0, 100).map(toItem);
  const next = cards.length >= 20 ? String(page + 1) : undefined;
  return next ? { items, next } : items;
}

// ---- home -----------------------------------------------------------------

export async function home() {
  const rows = [];
  const ROW_MAX = 60;
  const seenIds = new Set();

  const sections = [
    { id: "fresh", title: "Recientes", path: "/" },
    { id: "best", title: "Mejor valorados", path: "/best" },
    { id: "asian", title: "Asian", path: "/c/Asian_Woman-32" },
    { id: "japanese", title: "Japanese", path: "/tags/japanese" },
    { id: "latina", title: "Latina", path: "/c/Latina-16" },
    { id: "big-tits", title: "Big Tits", path: "/c/Big_Tits-23" },
    { id: "big-ass", title: "Big Ass", path: "/c/Big_Ass-24" },
    { id: "milf", title: "MILF", path: "/c/Milf-19" },
    { id: "amateur", title: "Amateur", path: "/c/Amateur-65" },
    { id: "teen", title: "Teen", path: "/c/Teen-13" },
    { id: "schoolgirl", title: "Schoolgirl", path: "/tags/schoolgirl" },
    { id: "cosplay", title: "Cosplay", path: "/tags/cosplay" },
    { id: "uncensored", title: "Uncensored", path: "/tags/uncensored" },
    { id: "hentai", title: "Hentai", path: "/tags/hentai" },
    { id: "hairy-pussy", title: "Hairy Pussy", path: "/tags/hairy-pussy" },
    { id: "creampie", title: "Creampie", path: "/c/Creampie-40" },
    { id: "lesbian", title: "Lesbian", path: "/c/Lesbian-26" },
    { id: "blonde", title: "Blonde", path: "/c/Blonde-20" },
    { id: "pov", title: "POV", path: "/tags/pov" },
    { id: "squirting", title: "Squirting", path: "/c/Squirting-56" },
  ];

  if (typeof hasCredentials === "function" && hasCredentials()) {
    try {
      let logged = await isLoggedIn();
      if (!logged) {
        const res = await doLogin();
        logged = res.ok;
      }
      if (logged) {
        const accRows = await fetchAccountLists();
        for (const row of accRows) {
          if (row && row.items && row.items.length) {
            const unique = row.items.filter(function (it) {
              if (!it || !it.id || seenIds.has(it.id)) return false;
              seenIds.add(it.id);
              return true;
            });
            if (unique.length) {
              rows.push({
                id: row.id,
                title: row.title,
                items: unique.slice(0, ROW_MAX),
                ref: row.ref,
              });
            }
          }
        }
      }
    } catch (e) {
      log("home account", e.message || e);
    }
  }

  for (const sec of sections) {
    if (rows.length >= 20) break;
    try {
      const r = await fetchPage(sec.path);
      if (!r.ok) continue;
      let cards = parseVideoCards(r.text());
      if (!cards.length) continue;
      cards = cards.filter(function (c) {
        if (!c.id || seenIds.has(c.id)) return false;
        return true;
      });
      if (cards.length < 6) continue;
      const slice = cards.slice(0, ROW_MAX);
      for (let i = 0; i < slice.length; i++) seenIds.add(slice[i].id);
      rows.push({
        id: sec.id,
        title: sec.title,
        items: slice.map(toItem),
        ref: sec.path.replace(/^\//, "") || "fresh",
      });
    } catch (e) {
      log("home", sec.id, e.message || e);
    }
  }

  return rows;
}

// ---- browse ---------------------------------------------------------------

export async function browse(ref, cursor) {
  const page = cursor ? Math.max(0, Number(cursor) || 0) : 0;
  let path = "/" + String(ref || "fresh").replace(/^\/+/, "");
  if (path === "/fresh" || path === "/") path = "/";

  if (page > 0) {
    if (
      path.startsWith("/c/") ||
      path.startsWith("/tags/") ||
      path.startsWith("/best")
    ) {
      if (!/\/\d+$/.test(path))
        path = path.replace(/\/$/, "") + "/" + (page + 1);
      else path = path.replace(/\/\d+$/, "/" + (page + 1));
    } else {
      path += (path.includes("?") ? "&" : "?") + "p=" + page;
    }
  }

  let html;
  try {
    const r = await fetchPage(path);
    if (!r.ok) throw new Error("xvideos respondió " + r.status);
    html = r.text();
  } catch (e) {
    log("browse failed", e.message);
    throw kino.error("unavailable", e.message);
  }

  const cards = parseVideoCards(html);
  const items = cards.slice(0, 100).map(toItem);
  const next = cards.length >= 20 ? String(page + 1) : undefined;
  return { items, next };
}

// ---- details (ficha de contenido) ----------------------------------------
/**
 * Enriquecer la pantalla de contenido: overview, géneros (tags),
 * duración, backdrop de mejor calidad y año si aparece.
 * Kino lo llama al abrir la ficha (apiVersion 8+).
 */
export async function details(ref) {
  const id = extractId(ref);
  if (!id) return null;

  const candidates = [
    BASE + "/video." + id + "/x",
    BASE + "/video." + id + "/watch",
    BASE + "/video." + id + "/" + id,
    BASE + "/video" + id + "/",
  ];

  let html = null;
  for (const url of candidates) {
    try {
      const r = await kino.fetch(url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
          Accept: "text/html",
          Referer: BASE + "/",
        },
        cookies: true,
        timeoutMs: 12000,
      });
      if (!r.ok) continue;
      const body = r.text();
      if (
        /not found|página no encontrada|video not found/i.test(body) &&
        !/setVideoHLS|setVideoUrlHigh|video-title/i.test(body)
      ) {
        continue;
      }
      html = body;
      break;
    } catch (e) {
      log("details fetch", url, e.message || e);
    }
  }

  if (!html) return null;

  // Título (por si Kino quiere refrescarlo)
  let title;
  const titleM =
    /<h2[^>]*class="[^"]*page-title[^"]*"[^>]*>([\s\S]*?)<\/h2>/i.exec(html) ||
    /<title>([^<]+)</i.exec(html);
  if (titleM) {
    title = normalizeTitle(
      titleM[1]
        .replace(/<[^>]+>/g, " ")
        .replace(/\s*-\s*XVideos\.com.*/i, "")
        .trim()
    );
  }

  // Descripción / overview
  let overview;
  const descM =
    /id="video-description"[^>]*>([\s\S]*?)<\/(?:div|p|span)/i.exec(html) ||
    /class="[^"]*video-description[^"]*"[^>]*>([\s\S]*?)<\/(?:div|p)/i.exec(
      html
    ) ||
    /property="og:description"\s+content="([^"]+)"/i.exec(html) ||
    /name="description"\s+content="([^"]+)"/i.exec(html);
  if (descM) {
    overview = cleanText(descM[1].replace(/<[^>]+>/g, " ")).slice(0, 600);
    if (overview.length < 12) overview = undefined;
  }

  // Tags → genres
  const genres = [];
  const tagRe =
    /href="\/(?:tags|c)\/([^"/?#]+)"[^>]*(?:class="[^"]*tag[^"]*")?[^>]*>([^<]{2,40})</gi;
  let tm;
  while ((tm = tagRe.exec(html)) && genres.length < 10) {
    const label = cleanText(tm[2] || tm[1].replace(/[-_]/g, " "));
    if (
      label &&
      label.length > 1 &&
      !/^(hd|video|more|ver|xvideos)$/i.test(label) &&
      !genres.includes(label)
    ) {
      genres.push(label);
    }
  }

  // Duración
  let runtimeMinutes;
  const durM =
    /class="[^"]*duration[^"]*"[^>]*>([^<]+)</i.exec(html) ||
    /Duration[:\s]*([0-9:hmin\s]+)/i.exec(html);
  if (durM) runtimeMinutes = parseDuration(durM[1]);

  // Vistas (opcional, no hay campo views en SeriesInfo; se puede meter en overview)
  const viewsM =
    /([\d.,]+)\s*([KkMm])?\s*(?:Views?|visitas)/i.exec(html) ||
    /id="v-views"[^>]*>[\s\S]*?([\d.,]+)/i.exec(html);
  let viewsLabel;
  if (viewsM) {
    let n = parseFloat(String(viewsM[1]).replace(/,/g, ""));
    const unit = (viewsM[2] || "").toUpperCase();
    if (unit === "K") n *= 1e3;
    if (unit === "M") n *= 1e6;
    viewsLabel = formatViews(n);
  }

  // Año / fecha de subida
  let year;
  const dateM =
    /(?:upload|publicado|added)[^<]{0,40}?(\d{4})/i.exec(html) ||
    /(\d{1,2})\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{4})/i.exec(
      html
    );
  if (dateM) {
    year = String(dateM[2] || dateM[1]);
    if (year.length !== 4) year = undefined;
  }

  // Backdrop / poster de mejor calidad
  let backdrop =
    pickLandscapeThumb(html.slice(0, 12000)) ||
    (() => {
      const og = /property="og:image"\s+content="([^"]+)"/i.exec(html);
      return og ? og[1] : undefined;
    })();

  // Si no hay overview útil, construir uno corto con duración + vistas + tags
  if (!overview) {
    const bits = [];
    if (runtimeMinutes) bits.push(runtimeMinutes + " min");
    if (viewsLabel) bits.push(viewsLabel + " vistas");
    if (genres.length) bits.push(genres.slice(0, 4).join(" · "));
    if (bits.length) overview = bits.join(" · ");
  } else if (viewsLabel && !/vistas|views/i.test(overview)) {
    overview = overview + " · " + viewsLabel + " vistas";
  }

  const out = {};
  if (overview) out.overview = overview;
  if (genres.length) out.genres = genres.slice(0, 8);
  if (runtimeMinutes) out.runtimeMinutes = runtimeMinutes;
  if (year) out.year = year;
  if (backdrop) out.backdrop = backdrop;
  // title solo si lo obtuvimos limpio
  if (title && title.length > 2) out.title = title;

  return Object.keys(out).length ? out : null;
}

// ---- resolve --------------------------------------------------------------

export async function resolve(ref) {
  await Promise.resolve();

  const id = extractId(ref);
  if (!id) throw kino.error("not_found", "ref vacío");

  const candidates = [
    BASE + "/video." + id + "/x",
    BASE + "/video." + id + "/watch",
    BASE + "/video." + id + "/" + id,
    BASE + "/video" + id + "/",
  ];

  let html = null;
  let finalUrl = null;

  for (const url of candidates) {
    try {
      const r = await kino.fetch(url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
          Accept: "text/html",
          Referer: BASE + "/",
        },
        cookies: true,
        timeoutMs: 15000,
      });
      if (!r.ok) continue;
      const body = r.text();
      if (
        /not found|página no encontrada|video not found/i.test(body) &&
        !/setVideoHLS|setVideoUrlHigh/i.test(body)
      ) {
        continue;
      }
      html = body;
      finalUrl = r.url;
      break;
    } catch (e) {
      log("resolve fetch", url, e.message || e);
    }
  }

  if (!html) throw kino.error("not_found", "vídeo no encontrado");

  const streams = extractStreams(html);
  const mp4Url = streams.high || streams.low || streams.mp4 || null;
  const hlsUrl = streams.hls || null;
  const pref = preferredQuality();

  const headers = {
    Referer: finalUrl || BASE + "/",
    "User-Agent":
      "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
    Origin: BASE,
  };

  let streamUrl = null;
  let label = "Directo";

  if (pref === "hls") {
    streamUrl = hlsUrl || mp4Url || streams.og;
    label = hlsUrl ? "HLS" : "MP4";
  } else if (pref === "low") {
    streamUrl = streams.low || mp4Url || hlsUrl || streams.og;
    label = streams.low || mp4Url ? "MP4" : "HLS";
  } else {
    streamUrl = mp4Url || hlsUrl || streams.og;
    label = mp4Url ? "MP4" : hlsUrl ? "HLS" : "Directo";
  }

  if (!streamUrl) throw kino.error("unavailable", "no se encontró el stream");

  const isHls = /\.m3u8(\?|$)/i.test(streamUrl);
  const alternatives = [];
  const addAlt = (url, altLabel) => {
    if (url && url !== streamUrl) {
      alternatives.push({
        url,
        label: altLabel,
        headers,
        mime: /\.m3u8(\?|$)/i.test(url) ? "application/x-mpegURL" : "video/mp4",
      });
    }
  };
  if (!isHls && hlsUrl) addAlt(hlsUrl, "HLS");
  if (isHls && mp4Url) addAlt(mp4Url, "MP4");
  if (streams.low && streams.low !== streamUrl) addAlt(streams.low, "Baja");

  // Historial local de la pantalla Explorar (no bloquea si falla)
  try {
    pushHistoryFromHtml(id, html);
  } catch (e) {
    log("history", e.message || e);
  }

  return {
    url: streamUrl,
    mime: isHls ? "application/x-mpegURL" : "video/mp4",
    headers,
    label,
    expiresInSeconds: expirySeconds(streamUrl),
    alternatives: alternatives.length ? alternatives : undefined,
  };
}

// ---- historial local (pantalla Explorar) ---------------------------------

const HISTORY_KEY = "xv_history_v1";
const HISTORY_MAX = 40;

function pushHistoryFromHtml(id, html) {
  if (!id || !html || typeof kino.storage === "undefined") return;
  let title = "";
  const titleM =
    /<h2[^>]*class="[^"]*page-title[^"]*"[^>]*>([\s\S]*?)<\/h2>/i.exec(html) ||
    /<title>([^<]+)</i.exec(html);
  if (titleM) {
    title = normalizeTitle(
      titleM[1]
        .replace(/<[^>]+>/g, " ")
        .replace(/\s*-\s*XVideos\.com.*/i, "")
        .trim()
    );
  }
  if (!title || title.length < 2) title = "Video " + id;

  let thumb =
    pickLandscapeThumb(html.slice(0, 12000)) ||
    (() => {
      const og = /property="og:image"\s+content="([^"]+)"/i.exec(html);
      return og ? og[1] : undefined;
    })();

  let durationMin;
  const durM =
    /class="[^"]*duration[^"]*"[^>]*>([^<]+)</i.exec(html) ||
    /Duration[:\s]*([0-9:hmin\s]+)/i.exec(html);
  if (durM) durationMin = parseDuration(durM[1]);

  const entry = {
    id,
    ref: id,
    title: title.slice(0, 180),
    kind: "movie",
    poster: thumb,
    backdrop: thumb,
    runtimeMinutes: durationMin,
    adult: true,
    at: Date.now(),
  };

  let list = [];
  try {
    const raw = kino.storage.get(HISTORY_KEY);
    if (Array.isArray(raw)) list = raw;
    else if (typeof raw === "string") list = JSON.parse(raw) || [];
  } catch (_) {
    list = [];
  }
  list = list.filter((x) => x && x.id !== id);
  list.unshift(entry);
  if (list.length > HISTORY_MAX) list = list.slice(0, HISTORY_MAX);
  try {
    kino.storage.set(HISTORY_KEY, list);
  } catch (e) {
    log("history set", e.message || e);
  }
}

function loadHistory() {
  try {
    if (typeof kino.storage === "undefined") return [];
    const raw = kino.storage.get(HISTORY_KEY);
    let list = [];
    if (Array.isArray(raw)) list = raw;
    else if (typeof raw === "string") list = JSON.parse(raw) || [];
    return list
      .filter((x) => x && x.id && x.title)
      .map((x) => ({
        id: x.id,
        ref: x.ref || x.id,
        title: x.title,
        kind: "movie",
        poster: x.poster,
        backdrop: x.backdrop || x.poster,
        runtimeMinutes: x.runtimeMinutes,
        adult: true,
      }));
  } catch (e) {
    log("loadHistory", e.message || e);
    return [];
  }
}

function clearHistory() {
  try {
    if (typeof kino.storage !== "undefined") kino.storage.set(HISTORY_KEY, []);
  } catch (e) {
    log("clearHistory", e.message || e);
  }
}

// ---- pantalla Explorar (apiVersion 14 / enhancements) --------------------

const SCREEN_SECTIONS = [
  { id: "fresh", title: "Recientes", titleEn: "Recent", path: "/" },
  { id: "best", title: "Mejor valorados", titleEn: "Best", path: "/best" },
  { id: "latina", title: "Latina", titleEn: "Latina", path: "/c/Latina-16" },
  { id: "asian", title: "Asian", titleEn: "Asian", path: "/c/Asian_Woman-32" },
  { id: "japanese", title: "Japanese", titleEn: "Japanese", path: "/tags/japanese" },
  { id: "milf", title: "MILF", titleEn: "MILF", path: "/c/Milf-19" },
  { id: "amateur", title: "Amateur", titleEn: "Amateur", path: "/c/Amateur-65" },
  { id: "teen", title: "Teen", titleEn: "Teen", path: "/c/Teen-13" },
  { id: "big-tits", title: "Big Tits", titleEn: "Big Tits", path: "/c/Big_Tits-23" },
  { id: "big-ass", title: "Big Ass", titleEn: "Big Ass", path: "/c/Big_Ass-24" },
  { id: "lesbian", title: "Lesbian", titleEn: "Lesbian", path: "/c/Lesbian-26" },
  { id: "hentai", title: "Hentai", titleEn: "Hentai", path: "/tags/hentai" },
  { id: "cosplay", title: "Cosplay", titleEn: "Cosplay", path: "/tags/cosplay" },
  { id: "pov", title: "POV", titleEn: "POV", path: "/tags/pov" },
  { id: "creampie", title: "Creampie", titleEn: "Creampie", path: "/c/Creampie-40" },
];

const CATEGORY_CHIPS = SCREEN_SECTIONS.filter((s) => s.id !== "fresh" && s.id !== "best");

async function fetchSectionItems(path, limit) {
  const lim = limit || 24;
  try {
    const r = await fetchPage(path);
    if (!r.ok) return [];
    return parseVideoCards(r.text()).slice(0, lim).map(toItem);
  } catch (e) {
    log("fetchSection", path, e.message || e);
    return [];
  }
}

function navBar(nav) {
  return {
    type: "NavigationBar",
    value: nav || "home",
    onChanged: "nav",
    items: [
      { key: "home", icon: "home", label: "Inicio", labelEn: "Home" },
      { key: "cats", icon: "grid", label: "Categorías", labelEn: "Categories" },
      { key: "history", icon: "list", label: "Historial", labelEn: "History" },
      { key: "me", icon: "person", label: "Cuenta", labelEn: "Account" },
    ],
  };
}

function screenAppBar(title, titleEn, actions) {
  return {
    type: "AppBar",
    mergeWithKinoBar: true,
    dense: true,
    title: title || "XVideos",
    titleEn: titleEn || "XVideos",
    leading: {
      type: "IconButton",
      icon: "close",
      labelText: "Cerrar",
      labelTextEn: "Close",
      onPressed: { close: true },
    },
    actions: actions || [
      {
        type: "IconButton",
        icon: "search",
        labelText: "Buscar",
        labelTextEn: "Search",
        onPressed: { search: {} },
      },
    ],
  };
}

function buildHomeBody(state) {
  const children = [];
  if (state.loadingHome) {
    children.push({
      type: "Column",
      padding: 16,
      gap: 12,
      children: [
        { type: "Skeleton", height: 24, width: 160 },
        { type: "Skeleton", height: 120 },
        { type: "Skeleton", height: 24, width: 140 },
        { type: "Skeleton", height: 120 },
      ],
    });
    return {
      type: "SingleChildScrollView",
      key: "homeBody",
      children: [{ type: "Column", padding: 12, gap: 16, children }],
    };
  }

  const rails = [];
  const addRail = (title, titleEn, items, ref) => {
    if (!items || !items.length) return;
    rails.push({
      type: "titleRail",
      title,
      titleEn,
      size: "medium",
      items: items.slice(0, 40),
      ref: ref || undefined,
    });
  };

  addRail("Recientes", "Recent", state.fresh, "fresh");
  addRail("Mejor valorados", "Best rated", state.best, "best");
  if (state.loggedIn && state.favorites && state.favorites.length) {
    addRail("Tus favoritos", "Your favorites", state.favorites, state.favRef);
  }
  addRail("Latina", "Latina", state.latina, "c/Latina-16");
  addRail("Asian", "Asian", state.asian, "c/Asian_Woman-32");
  addRail("Japanese", "Japanese", state.japanese, "tags/japanese");
  addRail("Amateur", "Amateur", state.amateur, "c/Amateur-65");

  // Dos columnas en pantallas anchas: filas de 2 rails lado a lado
  const layoutChildren = [];
  for (let i = 0; i < rails.length; i += 2) {
    const left = rails[i];
    const right = rails[i + 1];
    if (right) {
      layoutChildren.push({
        type: "Row",
        gap: 12,
        stackOnNarrow: true,
        crossAxisAlignment: "start",
        children: [
          { type: "Column", flex: 1, children: [left] },
          { type: "Column", flex: 1, children: [right] },
        ],
      });
    } else {
      layoutChildren.push(left);
    }
  }

  if (!layoutChildren.length) {
    layoutChildren.push({
      type: "emptyState",
      title: "Sin vídeos",
      titleEn: "No videos",
      text: "Tira hacia abajo o pulsa actualizar",
      textEn: "Pull or tap refresh",
      icon: "play",
    });
  }

  return {
    type: "SingleChildScrollView",
    key: "homeBody",
    children: [
      {
        type: "Column",
        padding: { compact: 8, medium: 12, expanded: 16 },
        gap: 16,
        children: layoutChildren,
      },
    ],
  };
}

function buildCatsBody(state) {
  const selected =
    (state.inputs && state.inputs.catChip) ||
    state.catId ||
    CATEGORY_CHIPS[0].id;
  const chips = {
    type: "Chips",
    key: "catChip",
    value: selected,
    onChanged: "pickCat",
    options: CATEGORY_CHIPS.map((c) => ({
      value: c.id,
      label: c.title,
      labelEn: c.titleEn || c.title,
    })),
  };

  const items = state.catItems || [];
  const pathRef = (CATEGORY_CHIPS.find((c) => c.id === selected) || {}).path;
  const grid =
    state.loadingCat
      ? {
          type: "Column",
          padding: 16,
          gap: 8,
          children: [
            { type: "Skeleton", height: 100 },
            { type: "Skeleton", height: 100 },
            { type: "Skeleton", height: 100 },
          ],
        }
      : items.length
        ? {
            type: "titleGrid",
            key: "catGrid-" + selected,
            columns: { compact: 2, medium: 3, expanded: 4 },
            items: items.slice(0, 60),
            ref: pathRef ? String(pathRef).replace(/^\//, "") : undefined,
          }
        : {
            type: "emptyState",
            title: "Elige una categoría",
            titleEn: "Pick a category",
            icon: "grid",
          };

  return {
    type: "SingleChildScrollView",
    key: "catsBody",
    children: [
      {
        type: "Column",
        padding: 12,
        gap: 12,
        children: [
          { type: "Text", text: "Categorías", textEn: "Categories", style: "h3" },
          chips,
          grid,
        ],
      },
    ],
  };
}

function buildHistoryBody(state) {
  const items = state.history || [];
  const children = [];
  if (items.length) {
    children.push({
      type: "Row",
      mainAxisAlignment: "spaceBetween",
      children: [
        {
          type: "Text",
          text: "Vistos recientemente",
          textEn: "Recently watched",
          style: "h3",
        },
        {
          type: "TextButton",
          labelText: "Borrar",
          labelTextEn: "Clear",
          onPressed: "clearHistory",
        },
      ],
    });
    children.push({
      type: "titleGrid",
      key: "historyGrid",
      columns: { compact: 2, medium: 3, expanded: 4 },
      items: items.slice(0, 40),
    });
  } else {
    children.push({
      type: "emptyState",
      title: "Sin historial",
      titleEn: "No history",
      text: "Los vídeos que reproduzcas aparecerán aquí",
      textEn: "Videos you play will show up here",
      icon: "list",
    });
  }
  return {
    type: "SingleChildScrollView",
    key: "historyBody",
    children: [{ type: "Column", padding: 12, gap: 12, children }],
  };
}

function buildMeBody(state) {
  const children = [];
  const logged = state.loggedIn === true;
  children.push({
    type: "Card",
    children: [
      {
        type: "Column",
        padding: 16,
        gap: 8,
        children: [
          {
            type: "Text",
            text: logged ? "Sesión iniciada" : "Sin sesión",
            textEn: logged ? "Signed in" : "Not signed in",
            style: "h3",
          },
          {
            type: "Text",
            text: logged
              ? state.accountEmail || "Cuenta conectada"
              : "Inicia sesión en Ajustes del plugin para ver favoritos y playlists",
            textEn: logged
              ? state.accountEmail || "Account linked"
              : "Sign in from plugin Settings to see favorites and playlists",
            color: "muted",
          },
          logged
            ? {
                type: "OutlinedButton",
                labelText: "Cerrar sesión",
                labelTextEn: "Sign out",
                onPressed: "screenLogout",
              }
            : {
                type: "ElevatedButton",
                labelText: "Cerrar y abrir ajustes",
                labelTextEn: "Close and open settings",
                onPressed: { close: true },
              },
        ],
      },
    ],
  });

  if (logged) {
    if (state.loadingFav) {
      children.push({ type: "Skeleton", height: 120 });
    } else if (state.favorites && state.favorites.length) {
      children.push({
        type: "titleRail",
        title: "Favoritos",
        titleEn: "Favorites",
        size: "medium",
        items: state.favorites.slice(0, 40),
        ref: state.favRef,
      });
    } else {
      children.push({
        type: "emptyState",
        title: "Sin favoritos",
        titleEn: "No favorites",
        text: "Marca vídeos en xvideos.com y aparecerán aquí",
        textEn: "Star videos on xvideos.com and they will show here",
        icon: "star",
      });
    }
  }

  children.push({
    type: "Text",
    text: "Busca desde la lupa del encabezado. El historial se guarda solo en este aparato.",
    textEn: "Search from the header magnifier. History stays on this device only.",
    color: "muted",
    style: "caption",
  });

  return {
    type: "SingleChildScrollView",
    key: "meBody",
    children: [{ type: "Column", padding: 12, gap: 16, children }],
  };
}

export async function screen({ state, device, size, lang }) {
  const nav = state.nav || "home";
  let body;
  if (nav === "cats") body = buildCatsBody(state);
  else if (nav === "history") body = buildHistoryBody(state);
  else if (nav === "me") body = buildMeBody(state);
  else body = buildHomeBody(state);

  const titleMap = {
    home: ["Explorar", "Browse"],
    cats: ["Categorías", "Categories"],
    history: ["Historial", "History"],
    me: ["Cuenta", "Account"],
  };
  const [t, tEn] = titleMap[nav] || titleMap.home;

  const actions = [
    {
      type: "IconButton",
      icon: "search",
      labelText: "Buscar",
      labelTextEn: "Search",
      onPressed: { search: {} },
    },
  ];
  if (nav === "home") {
    actions.unshift({
      type: "IconButton",
      icon: "refresh",
      labelText: "Actualizar",
      labelTextEn: "Refresh",
      onPressed: "refreshHome",
    });
  }

  return {
    type: "Scaffold",
    appBar: screenAppBar(t, tEn, actions),
    body,
    bottomNavigationBar: navBar(nav),
  };
}

export async function screenEvent({ name, arg, value, state, lang }) {
  // Primera apertura: cargar Inicio
  if (name === "open") {
    const patch = {
      nav: "home",
      loadingHome: true,
      history: loadHistory(),
    };
    // Responder ya con loading y luego rellenar (un solo ciclo: cargamos aquí)
    const fresh = await fetchSectionItems("/", 30);
    const best = await fetchSectionItems("/best", 24);
    const latina = await fetchSectionItems("/c/Latina-16", 20);
    const asian = await fetchSectionItems("/c/Asian_Woman-32", 20);
    const japanese = await fetchSectionItems("/tags/japanese", 20);
    const amateur = await fetchSectionItems("/c/Amateur-65", 20);

    let loggedIn = false;
    let favorites = [];
    let favRef;
    let accountEmail = String(kino.config.get("email") || "").trim();
    if (hasCredentials()) {
      try {
        loggedIn = await isLoggedIn();
        if (!loggedIn) {
          const res = await doLogin();
          loggedIn = res.ok;
        }
        if (loggedIn) {
          const acc = await fetchAccountLists();
          if (acc.length && acc[0].items) {
            favorites = acc[0].items;
            favRef = acc[0].ref;
          }
        }
      } catch (e) {
        log("screen open account", e.message || e);
      }
    }

    return {
      state: {
        ...patch,
        loadingHome: false,
        fresh,
        best,
        latina,
        asian,
        japanese,
        amateur,
        loggedIn,
        favorites,
        favRef,
        accountEmail,
      },
    };
  }

  if (name === "nav") {
    const next = String(value || arg || "home");
    const patch = { nav: next };
    if (next === "history") {
      patch.history = loadHistory();
    }
    if (next === "cats" && !state.catItems) {
      const first = CATEGORY_CHIPS[0];
      patch.catId = first.id;
      patch.loadingCat = true;
      // load after returning? load here
      const items = await fetchSectionItems(first.path, 36);
      patch.catItems = items;
      patch.loadingCat = false;
    }
    if (next === "me") {
      patch.accountEmail = String(kino.config.get("email") || "").trim();
      if (hasCredentials()) {
        try {
          let logged = await isLoggedIn();
          if (!logged) {
            const res = await doLogin();
            logged = res.ok;
          }
          patch.loggedIn = logged;
          if (logged) {
            patch.loadingFav = true;
            const acc = await fetchAccountLists();
            patch.loadingFav = false;
            if (acc.length && acc[0].items) {
              patch.favorites = acc[0].items;
              patch.favRef = acc[0].ref;
            } else {
              patch.favorites = [];
            }
          }
        } catch (e) {
          log("me nav", e.message || e);
          patch.loggedIn = false;
        }
      } else {
        patch.loggedIn = false;
      }
    }
    return { state: patch };
  }

  if (name === "refreshHome") {
    const fresh = await fetchSectionItems("/", 30);
    const best = await fetchSectionItems("/best", 24);
    const latina = await fetchSectionItems("/c/Latina-16", 20);
    const asian = await fetchSectionItems("/c/Asian_Woman-32", 20);
    const japanese = await fetchSectionItems("/tags/japanese", 20);
    const amateur = await fetchSectionItems("/c/Amateur-65", 20);
    return {
      state: {
        fresh,
        best,
        latina,
        asian,
        japanese,
        amateur,
        loadingHome: false,
      },
      toast: lang === "en" ? "Updated" : "Actualizado",
    };
  }

  if (name === "pickCat") {
    const catId = String(value || arg || "");
    const sec = CATEGORY_CHIPS.find((c) => c.id === catId) || CATEGORY_CHIPS[0];
    const items = await fetchSectionItems(sec.path, 36);
    return {
      state: {
        catId: sec.id,
        catItems: items,
        loadingCat: false,
      },
    };
  }

  if (name === "clearHistory") {
    clearHistory();
    return {
      state: { history: [] },
      toast: lang === "en" ? "History cleared" : "Historial borrado",
    };
  }

  if (name === "screenLogout") {
    await doLogout();
    return {
      state: {
        loggedIn: false,
        favorites: [],
        favRef: undefined,
      },
      toast: lang === "en" ? "Signed out" : "Sesión cerrada",
    };
  }

  return null;
}

