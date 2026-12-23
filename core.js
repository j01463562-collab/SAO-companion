// Reading the chat: header, level, vitals, place, fight, people. Pure functions, no page access.
import { CAST, LOOKS, PLACES, FLOORS, ERAS, MONSTERS } from './data.js';

export const byId = new Map(CAST.map((c) => [c.id, c]));
export const placeById = new Map(PLACES.map((p) => [p.id, p]));
export const norm = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[‘’`´]/g, "'").replace(/[‐-―]/g, '-').toLowerCase().replace(/\s+/g, ' ').trim();
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---------------------------------------------------------------- people
const NAMES = new Map();                       // every full name and nickname -> id, the first owner wins
for (const c of CAST) for (const a of [c.n, c.f, ...c.al]) { const k = norm(a); if (k && !NAMES.has(k)) NAMES.set(k, c.id); }
const LONG = [...NAMES.keys()].filter((k) => k.length > 2).sort((a, b) => b.length - a.length).map((k) => [k, new RegExp(`(?<![a-z0-9])${escRe(k)}(?![a-z0-9])`)]);
const TITLES = /^(?:the|lady|lord|sir|commander|captain|vice commander|knight|integrity knight|dr\.?|professor|mr\.?|mrs\.?|ms\.?|young|old|little) /;
/** "Asuna (Undine)" -> "asuna". A name of several words must match whole, or by its first word. */
export function whoIs(name) {
  let s = norm(String(name || '').replace(/\([^)]*\)?|\[[^\]]*\]?/g, ' ')).replace(/["“”.:*_]+/g, ' ').replace(/'s?(?= |$)/g, '').replace(/\s+/g, ' ').trim();
  if (NAMES.has(s)) return NAMES.get(s);
  while (TITLES.test(s)) { s = s.replace(TITLES, ''); if (NAMES.has(s)) return NAMES.get(s); }
  for (const [k, re] of LONG) { const m = s.match(re); if (m && m.index === 0) return NAMES.get(k); }
  return null;
}
/** Known people named in a line of prose such as "Klein and Fuurinkazan arriving". */
export function namesIn(text) {
  let t = norm(text);
  const found = [];
  for (const [k, re] of LONG) { const m = t.match(re); if (m) { found.push([m.index, NAMES.get(k)]); t = t.slice(0, m.index) + '_'.repeat(k.length) + t.slice(m.index + k.length); } }
  return [...new Set(found.sort((a, b) => a[0] - b[0]).map((x) => x[1]))];
}

// ---------------------------------------------------------------- header
const field = (h, label) => { const m = h.match(new RegExp(`^[ \\t>*_]*(?:${label})[ \\t*_]*:[ \\t*_]*(.+)$`, 'im')); return m ? m[1].replace(/\*\*|__/g, '').trim() : ''; };
const pct = (s) => { const n = Math.round(Number(s)); return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : null; };
const num = (s) => { const m = String(s).match(/\b(?:lv\.?|level)\s*\.?\s*(\d{1,3})\b/i); return m ? Number(m[1]) : null; };
/** One gauge out of "HP 90% · MP – · SP 40%": number, false when the world has none, undefined when not written. */
function gauge(line, label) {
  const m = String(line).match(new RegExp(`\\b(?:${label})\\s*:?\\s*\\[?\\s*(?:(\\d{1,3})(?:\\s*\\/\\s*(\\d{1,3}))?|([–—-]|none|n\\/a))`, 'i'));
  if (!m) return undefined;
  if (m[3]) return false;
  return m[2] ? pct(m[1] / Math.max(1, m[2]) * 100) : pct(m[1]);
}
const G = { hp: 'HP|Life|Durability', mp: 'MP|Mana|Sacred power', sp: 'SP|Stamina|Will|Hunger', tp: 'TP|Thirst' };
const gauges = (line) => Object.fromEntries(Object.entries(G).map(([k, l]) => [k, gauge(line, l)]));
const NOBODY = /^(?:none|nobody|no one|alone|solo|empty|[–—-]|you|player|others?|strangers?)$/i;

function readParty(text) {
  const out = [];
  for (const raw of String(text || '').split(/\s*;\s*/)) {
    const m = raw.match(/^[\s*_[-]*([^\d%:|(]+?)(?:\s*\([^)]*\))?[\s:,|·]+(?=(?:lv|level|hp)\b)(.+)$/i);
    if (!m) continue;
    const name = m[1].trim();
    if (!name || name.length > 40 || NOBODY.test(name)) continue;
    const role = m[2].match(/\(([^)]*)\)/);
    out.push({ id: whoIs(name), name, lv: num(m[2]), ...gauges(m[2]), role: role ? role[1] : '' });
  }
  return out;
}

const ERA_CODES = Object.keys(ERAS);
/** In-story order, months since May 2022. Used to pick the nearest look. */
export const WHEN = { 'SAO-00': 0, 'SAO-AIN-01': 6, 'SAO-AIN-02': 14, 'SAO-AIN-03': 29, 'SAO-ALO-01': 32, 'SAO-ALO-02': 38, 'SAO-PB': 42.5, 'SAO-MR': 44.4, 'GGOA-01': 45, 'CR-01': 46, 'GGOA-02': 47, 'SAO-OS': 47.8, 'CR-02': 48.5, 'CR-03': 49, 'SAO-ALC-01': 49.4, 'GGOA-03': 49.6, 'SAO-ALC-02': 49.8, 'SAO-ALC-03': 50, 'SAO-ALC-04': 51, 'GGOA-04': 51.3, 'GGOA-05': 51.8, 'SAO-UR-01': 52.6, 'SAO-UR-02': 53 };
export function readEra(h) {
  const line = `${field(h, 'Era')} | ${field(h, 'Source')}`.toUpperCase().replace(/[‐-―]/g, '-');
  return ERA_CODES.filter((c) => line.includes(c)).sort((a, b) => line.indexOf(a) - line.indexOf(b) || b.length - a.length)[0] || null;
}

/** The second panel: fighters, enemies and what is about to happen. */
export function readFight(text) {
  const at = text.search(/###[ \t]*(?:⚔\uFE0F?[ \t]*)?COMBAT[ \t]*(?:⚔\uFE0F?[ \t]*)?###(?![\s\S]*###[ \t]*(?:⚔\uFE0F?[ \t]*)?COMBAT)/i);
  if (at < 0) return null;
  const b = text.slice(at).split(/\n[ \t]*\*{3,}[ \t]*(?:\n|$)/)[0].split('\n').slice(1).map((l) => l.replace(/^[ \t>*_-]+|\*\*|__/g, '').trim()).filter(Boolean);
  const out = { exchange: null, field: '', exits: '', stakes: '', side: [], foes: [] };
  for (const l of b) {
    if (/^Exchange\b/i.test(l)) { out.exchange = Number((l.match(/\d+/) || [])[0]) || null; out.field = (l.match(/Field:\s*([^·]+)/i) || ['', ''])[1].trim(); out.exits = (l.match(/Exits:\s*([^·]+)/i) || ['', ''])[1].trim(); continue; }
    if (/^Stakes\s*:/i.test(l)) { out.stakes = l.replace(/^Stakes\s*:\s*/i, ''); continue; }
    const m = l.match(/^(.{1,60}?)\s+[—–-]\s+(.+)$/) || l.match(/^([^:·]{1,60}):\s+(.+)$/);
    if (!m) continue;
    const name = m[1].trim(), rest = m[2], bits = rest.split(/\s*·\s*/);
    const about = (rest.match(/about to:\s*([^·]+)/i) || ['', ''])[1].trim();
    const bars = rest.match(/(\d{1,2})(?:\s*(?:of|\/)\s*(\d{1,2}))?\s*(?:HP\s*)?bars?/i);
    if (about || bars || !/\b(?:MP|SP|holding)\b/i.test(rest)) {
      out.foes.push({ name, mon: findMonster(name), id: whoIs(name), hp: bars ? null : gauge(rest, 'HP') ?? null, bars: bars ? [Number(bars[1]), bars[2] ? Number(bars[2]) : null] : null, unknown: /unknown/i.test(bits[0]), about, mood: bits.slice(1).filter((x) => !/about to:|\bbars?\b|^HP/i.test(x)).join(' · ') });
    } else {
      out.side.push({ name, id: whoIs(name), ...gauges(rest), holding: (rest.match(/holding:\s*([^·]+)/i) || ['', ''])[1].trim(), note: bits.filter((x) => !/^(?:HP|MP|SP|TP)\b|holding:/i.test(x)).join(' · ') });
    }
  }
  return out.foes.length || out.side.length || out.exchange ? out : null;
}
const BEASTS = MONSTERS.flatMap((m) => [...new Set([m.n, ...m.al])].map((a) => [norm(a), m])).filter(([a]) => a.length > 2).sort((a, b) => b[0].length - a[0].length).map(([a, m]) => [new RegExp(`(?<![a-z])${escRe(a)}(?:s|es)?(?![a-z])`), m]);
export function findMonster(name) { const s = norm(name); for (const [re, m] of BEASTS) if (re.test(s)) return m; return null; }

/** Everything one message says about the world. */
export function readMessage(text) {
  const t = String(text || '').replace(/\r\n?/g, '\n');
  const out = { hasHeader: false, cast: [], party: [], fight: null };
  if (/^\s*(?:<!--\s*)?\[SAO CATALOG PAGE\]/.test(t)) return out;                          // the start menu shows an empty header as an example
  const at = t.search(/###\s*WORLD\s*STATE\s*###(?![\s\S]*###\s*WORLD\s*STATE\s*###)/i);
  let h = '';
  if (at >= 0) h = t.slice(at).split(/\n[ \t]*\*{3,}[ \t]*(?:\n|$)|\n###\s*⚔/)[0].slice(0, 7000);
  else if (/^[ \t>*_]*◆/m.test(t) && /^[ \t>*_]*(?:Vitals|Identity|Level|Era)[ \t*_]*:/im.test(t)) h = t.slice(0, 7000);
  if (!h) return out;
  const pl = h.match(/^[ \t>*_]*◆\uFE0F?[ \t]*(.+)$/im);
  out.place = pl ? pl[1].replace(/[*_`]+/g, '').trim() : '';
  const first = h.replace(/^.*WORLD\s*STATE.*$/im, '').split('\n').map((l) => l.replace(/^[ \t>*_]+|[*_]+/g, '').trim()).find(Boolean) || '';
  out.day = first && !/^(?:◆|Era|Source|Objective|Identity)/.test(first) ? first : '';
  const bits = out.day.split('|');
  out.date = bits[0].trim(); out.period = bits.slice(1).join('|').trim();
  out.hasHeader = !!out.place && !/^\[?world\]? *(?:→|->) *\[?(?:region|floor n)/i.test(out.place);
  if (!out.hasHeader) return out;
  out.era = readEra(h);
  out.real = isReal(out.place);
  out.source = field(h, 'Source').replace(/^\[|\].*$/g, '');
  out.objective = field(h, 'Objective');
  const ident = field(h, 'Identity').split('|');
  out.name = ident[0].replace(/[*_[\]]+/g, '').trim();
  out.role = ident.slice(1).join('·').trim();
  out.player = /^you$/i.test(out.name) ? null : whoIs(out.name);
  const lv = field(h, 'Level');
  out.lv = num(lv) ?? num(`Lv ${lv}`);
  out.noLv = /^(?:lv\.?\s*)?[–—-]/i.test(lv);
  const ex = lv.match(/(\d{1,3})\s*%/), pts = lv.match(/skill points?\s*:?\s*(\d{1,3})/i);
  out.ex = ex ? pct(ex[1]) : null;
  out.points = pts ? Number(pts[1]) : null;
  const [own, cond] = field(h, 'Vitals').split(/\s*(?:—|\||;)?\s*\bCondition\s*:\s*/i);
  out.g = gauges(own || '');
  out.condition = cond || field(h, 'Condition');
  out.tags = out.condition.split(/\s*[,;[\]]\s*/).map((x) => x.trim()).filter((x) => x && !/^(?:fine|none|ok|[–—-])$/i.test(x));
  const list = (l, sep = /\s*(?:·|;|,(?![^(]*\)))\s*/) => field(h, l).split(sep).map((x) => x.trim()).filter((x) => x && !/^(?:none|empty|[–—-])$/i.test(x));
  out.gear = list('Loadout'); out.skills = list('Skills'); out.bag = list('Bag');
  out.threads = list('Threads', /\s*;\s*/); out.clock = field(h, 'UW clock');
  out.party = readParty(field(h, 'Party'));
  out.fight = readFight(t);
  const me = norm(out.name);
  const byEra = (id) => (id === 'yunaaincrad' && (out.era === 'SAO-OS' || out.real) ? 'yunaidol' : id);
  const push = (raw) => {
    const name = raw.replace(/\([^)]*\)?/g, '').replace(/[*_.[\]]+/g, ' ').trim();
    if (!name || name.length > 60 || NOBODY.test(name) || norm(name) === me) return;
    const ids = (whoIs(name) ? [whoIs(name)] : namesIn(name)).map(byEra);
    if (ids.length) { for (const id of ids) if (id !== out.player && !out.cast.some((c) => c.id === id)) out.cast.push({ id, name: byId.get(id).n }); return; }
    const mon = findMonster(name);
    if (!out.cast.some((c) => norm(c.name) === norm(name))) out.cast.push({ id: null, mon, name });
  };
  for (const p of out.party) push(p.name);
  field(h, 'Cast').split(/\s*(?:,|;|、|&|\band\b)\s*/).forEach(push);
  const pair = field(h, 'Pair interaction');
  if (pair && !NOBODY.test(pair)) pair.split(/\s*\/\s*/).slice(0, 3).forEach(push);
  return out;
}

const seen = new WeakMap();
const cachedRead = (m) => { const c = seen.get(m); if (c && c.text === m.mes) return c.info; const info = readMessage(m.mes); seen.set(m, { text: m.mes, info }); return info; };

/**
 * The state of the story up to message `upto`. Worked out from the messages every time,
 * so swipes, edits and deletes are always right. A line the model forgets keeps its last value.
 */
export function readChat(chat, upto = chat.length - 1) {
  let head = null, headAt = -1, prev = null;
  const v = { hp: null, mp: null, sp: null, tp: null, lv: null, ex: null, points: null, d: {} };
  const log = [], met = new Map();
  for (let i = 0; i <= upto && i < chat.length; i++) {
    const m = chat[i];
    if (!m || typeof m.mes !== 'string') continue;
    const r = cachedRead(m);
    if (!r.hasHeader) continue;
    if (prev && norm(prev.name) !== norm(r.name)) { v.lv = v.ex = v.points = null; log.length = 0; }
    const w = worldOf(r.place), moved = head && worldOf(head.place) !== w;                    // another game, another level and other gauges
    const old = moved ? {} : { ...v };
    if (moved) { v.lv = v.ex = v.points = v.tp = v.mp = null; }
    for (const k of ['hp', 'mp', 'sp', 'tp']) if (r.g[k] !== undefined) v[k] = r.g[k] === false ? null : r.g[k];
    if (r.noLv) { v.lv = v.ex = v.points = null; }
    if (r.lv != null) v.lv = r.lv;
    if (r.ex != null) v.ex = r.ex;
    if (r.points != null) v.points = r.points;
    const same = v.lv === old.lv;
    v.d = headAt < 0 ? {} : { hp: diff(v.hp, old.hp), mp: diff(v.mp, old.mp), sp: diff(v.sp, old.sp), tp: diff(v.tp, old.tp), ex: same ? diff(v.ex, old.ex) : 0, lv: diff(v.lv, old.lv) };
    if (v.ex != null && (headAt < 0 || moved || v.d.ex || v.d.lv || !log.length)) log.push({ i, day: r.date, lv: v.lv, ex: v.ex, w });
    for (const c of r.cast) if (c.id) met.set(c.id, i);
    head = r; headAt = i; prev = r;
  }
  return { head, headAt, vitals: { ...v, noLv: !!head?.noLv }, log, met };
}
const diff = (a, b) => (a == null || b == null ? 0 : a - b);

// ---------------------------------------------------------------- places
const matchers = PLACES.map((p) => ({ p, re: new RegExp(`(?<![a-z0-9'])(?:${p.a})(?![a-z0-9])`, 'g') }));
function longest(re, seg) { let n = 0; for (const m of seg.matchAll(re)) n = Math.max(n, m[0].length); return n; }
const segs = (line) => String(line || '').split(/\s*(?:->|→|=>|»|›|\||;|,|\(|\)|\[|\])\s*/).map(norm).filter(Boolean);
export const isReal = (line) => /^(?:real world|japan|tokyo|earth|reality|kawagoe)/.test(segs(line)[0] || '');

export function readFloor(line) {
  const s = norm(line);
  let n = null;
  for (const m of s.matchAll(/\bfloor (\d{1,3})\b|\b(\d{1,3})(?:st|nd|rd|th) floor\b|\bf(\d{1,3})\b/g)) n = Number(m[1] || m[2] || m[3]);
  return n >= 1 && n <= 100 ? n : null;
}
/** Which of the eight maps a location line belongs to. */
export function worldOf(line) {
  const s = segs(line), a = s[0] || '', all = s.join(' > ');
  if (isReal(line)) return 'japan';
  if (/unital/.test(a)) return 'unital';
  if (/underworld|human empire|dark territory/.test(a)) return 'underworld';
  if (/gun gale|^ggo/.test(a)) return 'ggo';
  if (/asuka/.test(a)) return 'asuka';
  if (/alfheim|^alo\b/.test(a)) return /new aincrad/.test(all) && !/yggdrasil city$/.test(all) ? 'aincrad' : /jotun|thrym|ur[dð]r|great void/.test(all) ? 'jotunheim' : 'alfheim';
  if (/aincrad/.test(all)) return 'aincrad';
  return null;
}
const GAME = { jotunheim: 'alfheim' };
/** Find the place a location line talks about, finest part first, inside the right world. */
export function findPlace(line) {
  const S = segs(line), w = worldOf(line), f = w === 'aincrad' ? readFloor(line) : null;
  for (let i = S.length - 1; i >= 0; i--) {
    let best = null;
    for (const { p, re } of matchers) {
      if (w && p.m !== w && !(GAME[p.m] === w)) continue;
      const n = longest(re, S[i]);
      if (!n || (f && p.f && p.f !== f)) continue;
      const score = n * 2 + (n === S[i].length ? 4 : 0) - (p.any ? 9 : 0);
      if (!best || score > best.score) best = { p, score };
    }
    if (best && !(best.p.any && i === 0 && f)) return best.p;
  }
  return null;
}
export function locate(line) {
  const map = worldOf(line);
  let p = findPlace(line);
  const floor = map === 'aincrad' ? readFloor(line) ?? p?.f ?? null : null;
  let rough = false;
  if (!p || (p.any && floor && p.id === 'aincrad')) {                                       // only the floor or the world is known
    const on = floor && PLACES.find((q) => q.f === floor);
    rough = true;
    p = on || PLACES.find((q) => q.m === map && q.any) || p;
  }
  return { place: p || null, floor, map: map || p?.m || null, rough };
}
/** Where the marker stands on a map. */
export function spot(loc, map) {
  if (!loc || loc.map !== map) return null;
  if (map === 'aincrad') { const n = loc.floor ?? loc.place?.f; return n ? { x: FLOORS[n][0], y: FLOORS[n][1] } : null; }
  const p = loc.place;
  return p && !p.any && p.m === map ? { x: p.x, y: p.y } : null;
}
export function readPlace(line) {
  const tr = String(line || '').match(/in[ -]transit\s*:?\s*(.+?)\s*(?:->|=>|\bto\b)\s*([^\]\n]+)/i);
  if (tr) {
    const world = String(line).split(/→/)[0], from = locate(`${world} → ${tr[1]}`), to = locate(`${world} → ${tr[2]}`);
    return { loc: from.place ? from : to, transit: { from, to, fromText: tr[1].trim(), toText: tr[2].trim() } };
  }
  return { loc: locate(line), transit: null };
}

/** d = day, e = sunset, n = night. What is said about the inside of a game wins over the clock outside. */
export function lightOf(period) {
  const p = norm(period), inside = (p.match(/([^,|]*?)\binside\b/) || [])[1] || '';
  for (const s of [inside, p]) {
    if (!s) continue;
    if (/midnight|\bnight|moonlit|moonless|stars|after dark|\bdark\b|before dawn|lantern|torch/.test(s)) return 'n';
    if (/evening|sunset|dusk|twilight|golden|red sky/.test(s)) return 'e';
    if (/morning|noon|midday|\bday\b|daylight|dawn/.test(s)) return 'd';
  }
  const c = p.match(/\b(\d{1,2}):(\d{2})\s*(am|pm)?/);
  if (c) { const h = c[3] ? Number(c[1]) % 12 + (c[3] === 'pm' ? 12 : 0) : Number(c[1]); return h >= 19 || h < 5 ? 'n' : h >= 17 ? 'e' : 'd'; }
  return 'd';
}
export const picturesFor = (place) => (place ? place.img.map((im) => ({ f: im[0], t: im[1] })) : []);

// ---------------------------------------------------------------- portraits
/** The look for this era; everyday looks when the scene is in the real world. */
export function chooseLook(id, head) {
  const list = LOOKS[id];
  if (!list || !list.length) return null;
  const era = head?.era, now = WHEN[era] ?? 14, real = !!head?.real;
  let best = null;
  list.forEach((l, i) => {
    const eras = l.a.filter((x) => x in WHEN), rw = l.a.includes('RW');
    let s;
    if (era && eras.includes(era)) s = 20 + 2 / eras.length;
    else if (l.a.includes('ALWAYS')) s = 11;
    else if (eras.length) s = 9 - Math.min(8, Math.min(...eras.map((a) => Math.abs(WHEN[a] - now) + (WHEN[a] > now ? 1.5 : 0))) / 4);
    else s = rw ? 0.5 : 0.2;
    if (rw) s += real ? 30 : -0.4;
    if (l.g) s -= 1.2;
    s -= i * 0.01;
    if (!best || s > best.s) best = { l, s };
  });
  return best.l;
}
