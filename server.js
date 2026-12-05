// Node 20.6+ chahiye. Run: npm start   (koi npm install nahi lagta)
// Saari API keys sirf yahin (server par) rehti hain, browser ko kabhi nahi dikhti.
const http = require("http"), fs = require("fs"), path = require("path");
const { TMDB_KEY, OMDB_KEY, MDBLIST_KEY, WATCHMODE_KEY, REGION = "IN", PORT = 3000 } = process.env;
if (!TMDB_KEY) { console.error("TMDB_KEY missing. .env file mein daalo."); process.exit(1); }

const TMDB = "https://api.tmdb.org/3", IMG = "https://image.tmdb.org/t/p";
const cache = new Map();
async function cached(key, ttlMin, fn) {            // quota bachane ke liye memory cache
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now()) return hit.val;
  const val = await fn();
  cache.set(key, { val, exp: Date.now() + ttlMin * 60000 });
  return val;
}
async function j(url, headers) {
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error(`${r.status} ${url.split("?")[0]}`);
  return r.json();
}
// TMDB v3 key (32 chars) ya v4 read-access-token (lamba), dono chalte hain
const tmdb = (p, params = {}) => {
  const q = new URLSearchParams({ language: "en-US", ...params });
  const long = TMDB_KEY.length > 40;
  if (!long) q.set("api_key", TMDB_KEY);
  return j(`${TMDB}${p}?${q}`, long ? { Authorization: `Bearer ${TMDB_KEY}` } : undefined);
};
const norm = m => ({
  id: m.id, title: m.title, year: (m.release_date || "").slice(0, 4), lang: m.original_language,
  rating: +(m.vote_average || 0).toFixed(1), overview: m.overview,
  poster: m.poster_path ? `${IMG}/w500${m.poster_path}` : null,
  backdrop: m.backdrop_path ? `${IMG}/w1280${m.backdrop_path}` : null
});
const list = d => ({ results: d.results.map(norm), page: d.page, pages: Math.min(d.total_pages, 500) });

// ---------- Ratings: OMDb + MDBList + TMDB ----------
async function getOmdb(imdb) {
  if (!OMDB_KEY || !imdb) return null;
  return j(`https://www.omdbapi.com/?apikey=${OMDB_KEY}&i=${imdb}`);
}
async function getMdb(id) {
  if (!MDBLIST_KEY) return null;
  try { return await j(`https://api.mdblist.com/tmdb/movie/${id}?apikey=${MDBLIST_KEY}`); }
  catch { return j(`https://mdblist.com/api/?apikey=${MDBLIST_KEY}&tm=${id}&m=movie`); } // purana endpoint
}
// ---------- Kahan dekhein: Watchmode + TMDB (JustWatch) ----------
async function getWatchmode(id) {
  if (!WATCHMODE_KEY) return [];
  const s = await j(`https://api.watchmode.com/v1/search/?apiKey=${WATCHMODE_KEY}&search_field=tmdb_movie_id&search_value=${id}`);
  const wid = s.title_results?.[0]?.id;
  if (!wid) return [];
  return j(`https://api.watchmode.com/v1/title/${wid}/sources/?apiKey=${WATCHMODE_KEY}&regions=${REGION}`);
}
const WM = { sub: "Stream", free: "Free", rent: "Rent", buy: "Buy", purchase: "Buy" };

async function movieDetail(id) {
  const d = await tmdb(`/movie/${id}`, { append_to_response: "credits,videos,external_ids,watch/providers,recommendations" });
  const imdb = d.external_ids?.imdb_id;
  const [omdb, mdb, wm] = await Promise.allSettled([getOmdb(imdb), getMdb(id), getWatchmode(id)]);
  const O = omdb.value, M = mdb.value, W = wm.value || [];

  const ratings = { tmdb: { score: Math.round(d.vote_average * 10), votes: d.vote_count } };
  if (O && O.Response !== "False") {
    if (O.imdbRating && O.imdbRating !== "N/A") ratings.imdb = { score: Math.round(parseFloat(O.imdbRating) * 10), votes: O.imdbVotes };
    for (const r of O.Ratings || []) {
      if (r.Source === "Rotten Tomatoes") ratings.tomatoes = { score: parseInt(r.Value) };
      if (r.Source === "Metacritic") ratings.metacritic = { score: parseInt(r.Value) };
    }
  }
  for (const r of M?.ratings || []) if (r.score != null) ratings[r.source] = { score: Math.round(r.score), votes: r.votes }; // MDBList extra sources

  const items = [], tmdbProv = d["watch/providers"]?.results?.[REGION] || {};
  const tmap = { flatrate: "Stream", free: "Free", ads: "Free", rent: "Rent", buy: "Buy" };
  for (const k in tmap) for (const p of tmdbProv[k] || [])
    items.push({ name: p.provider_name, type: tmap[k], logo: `${IMG}/w92${p.logo_path}`, url: null });
  for (const s of W) {
    const type = WM[s.type] || s.type, hit = items.find(i => i.name.toLowerCase() === s.name.toLowerCase() && i.type === type);
    if (hit) hit.url ||= s.web_url; else items.push({ name: s.name, type, logo: null, url: s.web_url });
  }
  const trailer = (d.videos?.results || []).find(v => v.site === "YouTube" && v.type === "Trailer");
  return {
    id: d.id, title: d.title, tagline: d.tagline, overview: d.overview, year: (d.release_date || "").slice(0, 4),
    runtime: d.runtime, genres: d.genres.map(g => g.name), lang: d.original_language,
    poster: d.poster_path ? `${IMG}/w500${d.poster_path}` : null, backdrop: d.backdrop_path ? `${IMG}/w1280${d.backdrop_path}` : null,
    director: (d.credits?.crew || []).filter(c => c.job === "Director").map(c => c.name).join(", "),
    cast: (d.credits?.cast || []).slice(0, 6).map(c => c.name), trailer: trailer?.key, imdbId: imdb,
    rated: O?.Rated, awards: O?.Awards !== "N/A" ? O?.Awards : null, boxOffice: O?.BoxOffice !== "N/A" ? O?.BoxOffice : null,
    ratings, providers: { region: REGION, link: tmdbProv.link, items },
    similar: (d.recommendations?.results || []).slice(0, 6).map(norm),
    sources: { omdb: !!OMDB_KEY, mdblist: !!MDBLIST_KEY, watchmode: !!WATCHMODE_KEY }
  };
}

// ---------- Routes ----------
const routes = {
  "/api/trending": () => tmdb("/trending/movie/week").then(list),
  "/api/search": q => tmdb("/search/movie", { query: q.get("q"), page: q.get("page") || 1, include_adult: false }).then(list),
  "/api/discover": q => {
    const sort = q.get("sort") || "popularity.desc", p = { sort_by: sort, page: q.get("page") || 1, include_adult: false,
      "vote_count.gte": sort.startsWith("vote_average") ? 500 : sort.startsWith("primary") ? 20 : 30 };
    if (q.get("genre")) p.with_genres = q.get("genre");
    if (q.get("lang")) p.with_original_language = q.get("lang");
    if (sort.startsWith("primary")) p["primary_release_date.lte"] = new Date().toISOString().slice(0, 10);
    return tmdb("/discover/movie", p).then(list);
  },
  "/api/recommend": async q => {
    const ids = (q.get("ids") || "").split(",").filter(Boolean).slice(-5), score = new Map(), mv = new Map();
    for (const id of ids) for (const [i, m] of (await tmdb(`/movie/${id}/recommendations`)).results.entries()) {
      if (ids.includes(String(m.id))) continue;
      score.set(m.id, (score.get(m.id) || 0) + 20 - i); mv.set(m.id, norm(m));
    }
    return { results: [...score].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([id]) => mv.get(id)) };
  }
};
const mime = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript" };

http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://x");
  const send = (code, body, type = "application/json") => { res.writeHead(code, { "Content-Type": type + "; charset=utf-8" }); res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
  try {
    const m = u.pathname.match(/^\/api\/movie\/(\d+)$/);
    if (m) return send(200, await cached("m" + m[1], 60, () => movieDetail(m[1])));
    if (routes[u.pathname]) return send(200, await cached(u.pathname + u.search, 15, () => routes[u.pathname](u.searchParams)));
    const file = path.join(__dirname, "public", u.pathname === "/" ? "index.html" : path.normalize(u.pathname).replace(/^(\.\.[\/\\])+/, ""));
    if (!file.startsWith(path.join(__dirname, "public")) || !fs.existsSync(file)) return send(404, "Not found", "text/plain");
    send(200, fs.readFileSync(file), mime[path.extname(file)] || "text/plain");
  } catch (e) { console.error(e.message); send(500, { error: e.message }); }
}).listen(PORT, () => console.log(`Site chal rahi hai: http://localhost:${PORT}`));
