// SAO Companion for SillyTavern.
// Reads the WORLD STATE and COMBAT panels that are already in the chat. It never calls a model,
// never adds anything to the prompt and loads every picture from its own folder.
import { CAST, LOOKS, OUTFITS, PLACES, MAPS, ERAS, ERAINFO, FLOORS, FLOORINFO, MONSTERS } from './data.js';
import { byId, placeById, readChat, readMessage, readPlace, spot, lightOf, picturesFor, chooseLook, norm } from './core.js';

import { makeWindow } from './win.js';

const HERE = new URL('.', import.meta.url).href;
const PLACE_PIC = (f) => `${HERE}images/places/${f}.webp`;
const FACE_PIC = (id, look) => `${HERE}images/portraits/${id}_${look}.webp`;
const MAP_PIC = (id, small) => `${HERE}images/maps/${id}${small ? '_s' : ''}.webp`;
const BEAST_PIC = (f) => `${HERE}images/monsters/${f}.webp`;
const FIRST_PIC = placeById.get('aincrad').img[0][0];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');

// ------------------------------------------------------------------ settings
const KEY = 'sao_companion';
const DEFAULTS = { open: true, fold: false, strip: true, pos: null, map: null, pins: {}, places: {}, others: false, beasts: false, wear: false, floor: true, pack: false, era: false };
let S = { ...DEFAULTS };
try { S = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* first run */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* storage full or blocked */ } };

// ------------------------------------------------------------------ state
const ctx = () => window.SillyTavern?.getContext?.();
let view = null;          // what the panel is showing
let viewAt = null;        // message index when looking back, null = now
let picAt = 0, picFor = '', shownPic;
let person = null;        // open character sheet, or "mon:<number>" for a monster
let panel = 'scene';      // scene | settings
let find = '';            // search text in the character list
let card, mapBox;

const chatId = () => { const c = ctx(); return String(c?.getCurrentChatId?.() ?? c?.chatId ?? ''); };
/** Only speak up in chats of this world; other cards stay untouched. */
const ours = () => { const c = ctx(); return /sword art online|\bsao\b|aincrad/i.test(`${c?.name2 || ''} ${c?.characters?.[c?.characterId]?.name || ''}`) || (view?.headAt >= 0 && /aincrad|alfheim|\balo\b|\bggo\b|gun gale|underworld|unital ring|sword art|\bnervegear\b|amusphere/i.test(String(c?.chat?.[view.headAt]?.mes || '').slice(0, 3000))); };

function compute(upto) {
  const chat = ctx()?.chat || [];
  const st = readChat(chat, upto ?? chat.length - 1);
  const found = st.head ? readPlace(st.head.place) : { loc: { place: null, floor: null, map: null }, transit: null };
  const fix = st.head && S.places[st.head.place];
  if (fix && placeById.has(fix)) { const p = placeById.get(fix); found.loc = { place: p, floor: p.f ?? null, map: p.m, rough: false }; found.transit = null; found.fixed = true; }
  return { ...st, ...found, place: found.loc.place, light: lightOf(st.head?.period) };
}

function lookOf(id, v = view) {
  const pin = S.pins[chatId()]?.[id];
  return (LOOKS[id] || []).find((l) => l.id === pin) || chooseLook(id, v?.head);
}
function face(id, name, cls = '', look = lookOf(id)) {
  const c = byId.get(id);
  const tint = `style="--c:${c?.c || '#9fb4c8'}"`;
  const small = look?.h && !/\bxl\b|\btall\b/.test(cls);                                   // whole figures have a head picture for small frames
  if (look) return `<span class="sc-face ${look.b ? 'cut' : ''} ${cls}" ${tint}><img src="${FACE_PIC(id, look.id + (small ? '_h' : ''))}" alt="${esc(c?.f || name)}" loading="lazy" draggable="false"></span>`;
  return `<span class="sc-face sc-noart ${cls}" ${tint} role="img" aria-label="${esc(c?.f || name)}">${esc((c?.n || name || '?').replace(/^(?:a|an|the) /i, '').trim()[0]?.toUpperCase() || '?')}</span>`;
}
const beastFace = (m, cls = '') => (m?.i ? `<span class="sc-face ${cls}" style="--c:#e8755a"><img src="${BEAST_PIC(m.i)}" alt="${esc(m.n)}" loading="lazy" draggable="false"></span>` : `<span class="sc-face sc-noart ${cls}" style="--c:#e8755a" role="img" aria-label="${esc(m?.n || 'Enemy')}">${esc((m?.n || '?').replace(/^The /, '')[0])}</span>`);

// ------------------------------------------------------------------ level and gauges
const delta = (d, unit = '') => (d ? `<b class="sc-d ${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${Math.abs(d)}${unit}</b>` : '');
const hpTone = (v) => (v == null ? '' : v > 50 ? 'ok' : v > 20 ? 'half' : 'low');         // green, yellow, red like in the game
const hpWord = (v) => (v == null ? '' : v >= 95 ? 'Unhurt' : v > 50 ? 'Hurt' : v > 20 ? 'Yellow zone' : v > 0 ? 'Red zone' : 'Down');
const NAME = () => {
  const m = view.loc?.map;
  if (m === 'unital') return { sp: 'SP', spNote: 'hunger', tp: 'TP', tpNote: 'thirst' };
  if (m === 'underworld') return { sp: 'SP', spNote: 'will', tp: 'TP', mpNote: 'sacred power', hpNote: 'Life' };
  return { sp: 'SP', spNote: 'stamina', tp: 'TP', mpNote: 'magic' };
};
function bar(kind, label, v, right) {
  return `<div class="sc-vital ${kind}"><span class="sc-line"><span class="sc-lab">${label}</span>${right}</span>
    <span class="sc-bar" role="meter" aria-label="${esc(label.replace(/<[^>]*>/g, ''))}" aria-valuemin="0" aria-valuemax="100" ${v == null ? '' : `aria-valuenow="${v}"`}>${v == null ? '' : `<i style="width:${v}%"></i>`}</span></div>`;
}
const mini = (k, v) => (v == null || v === false ? '' : `<span class="sc-mini-bar ${k} ${k === 'hp' ? hpTone(v) : ''}" title="${k.toUpperCase()} ${v}%"><i style="width:${v}%"></i></span>`);
function userFace() {
  const img = ctx()?.lumi ? ctx().lumi.userPic() : document.querySelector('#chat .mes[is_user="true"] .avatar img');
  return img ? `<span class="sc-face big" style="--c:#7fc8ff"><img src="${esc(img.src)}" alt="You" draggable="false"></span>` : '';
}
const chips = (list, cls = '') => (list.length ? `<div class="sc-gear ${cls}">${list.slice(0, 14).map((g) => `<span>${esc(g)}</span>`).join('')}</div>` : '');
function me() {
  const h = view.head, v = view.vitals;
  if (!h) return '<p class="sc-empty">Your level, HP, MP and SP appear here after the first reply that carries the WORLD STATE header.</p>';
  const N = NAME(), lab = (a, b) => `${a}${b ? ` <small>${b}</small>` : ''}`;
  const name = /^you$/i.test(h.name) ? (ctx()?.name1 && ctx().name1 !== 'You' ? ctx().name1 : 'You') : h.name || 'You';
  const who = h.player ? `<button class="sc-mebtn" data-person="${h.player}" aria-label="Open ${esc(h.name)}">${face(h.player, h.name, 'big')}</button>` : userFace() || face(null, name, 'big');
  const left = v.ex == null ? null : 100 - v.ex;
  const xp = v.noLv ? '<p class="sc-note">No level in the real world. It comes back at the next dive.</p>'
    : `${bar('ex', `Next level${v.lv != null ? ` <small>Lv ${v.lv} → ${v.lv + 1}</small>` : ''}`, v.ex, `${delta(v.d.ex, '%')}<b class="sc-num">${v.ex ?? '?'}%</b>`)}
    <p class="sc-note">${left == null ? 'Shows after the first reply with a Level line.' : left <= 0 ? 'Ready to level up.' : `${left}% to go until level ${(v.lv ?? 0) + 1}.`}${v.points ? ` <b class="sc-points">${v.points} skill point${v.points === 1 ? '' : 's'} to spend</b>` : ''}</p>`;
  return `<section class="sc-me">
    <div class="sc-who">${who}
      <div class="sc-id"><div class="sc-title">${esc(name)}</div><div class="sc-sub">${esc(cap(h.role) || 'Player')}</div></div>
      <div class="sc-lv ${v.d.lv > 0 ? 'up' : ''}" title="Level"><small>LEVEL</small><b>${v.noLv ? '–' : v.lv ?? '?'}</b>${v.d.lv > 0 ? '<em>Level up</em>' : ''}</div></div>
    ${bar(`hp ${hpTone(v.hp)}`, lab('HP', N.hpNote), v.hp, `<span class="sc-word">${hpWord(v.hp)}</span>${delta(v.d.hp)}<b class="sc-num">${v.hp ?? '?'}%</b>`)}
    ${v.mp == null ? `<p class="sc-nomp">MP <span>no magic in this world</span></p>` : bar('mp', lab('MP', N.mpNote), v.mp, `${delta(v.d.mp)}<b class="sc-num">${v.mp}%</b>`)}
    ${bar('sp', lab(N.sp, N.spNote), v.sp, `${delta(v.d.sp)}<b class="sc-num">${v.sp ?? '?'}%</b>`)}
    ${v.tp == null ? '' : bar('tp', lab(N.tp, N.tpNote), v.tp, `${delta(v.d.tp)}<b class="sc-num">${v.tp}%</b>`)}
    ${xp}
    ${h.tags.length ? `<div class="sc-tags">${h.tags.map((t) => `<span class="${/raw|critical|deep|broken|bleed|poison|paraly|stun|severed/i.test(t) ? 'bad' : 'mid'}">${esc(t)}</span>`).join('')}</div>` : ''}
    ${chips(h.gear)}
    ${h.objective ? `<p class="sc-goal"><b>Goal</b> ${esc(cap(h.objective))}</p>` : ''}
    ${h.skills.length || h.bag.length || h.threads.length ? `<details class="sc-others in" data-keep="pack" ${S.pack ? 'open' : ''}><summary>Skills, bag and open matters</summary>${h.skills.length ? `<h5>Skills</h5>${chips(h.skills)}` : ''}${h.bag.length ? `<h5>Bag</h5>${chips(h.bag)}` : ''}${h.threads.length ? `<h5>Open matters</h5><ul class="sc-list">${h.threads.map((t) => `<li>${esc(cap(t))}</li>`).join('')}</ul>` : ''}</details>` : ''}
  </section>`;
}
function party() {
  const p = view.head?.party || [];
  if (!p.length) return '';
  return `<h4>Party <span>${p.length}</span></h4><div class="sc-party">${p.map((m) => `<button class="sc-row" ${m.id ? `data-person="${m.id}"` : 'disabled'} style="--c:${byId.get(m.id)?.c || '#9fb4c8'}" title="${esc(m.role)}">${face(m.id, m.name)}<span class="sc-rowtext"><span class="sc-line"><span class="sc-name">${esc(byId.get(m.id)?.n || m.name)}</span>${m.lv != null ? `<span class="sc-lvs">Lv ${m.lv}</span>` : ''}</span>${mini('hp', m.hp)}${mini('mp', m.mp)}${mini('sp', m.sp)}</span></button>`).join('')}</div>`;
}

// ------------------------------------------------------------------ fight
const beastId = (m) => `mon:${MONSTERS.indexOf(m)}`;
function foeBars(f) {
  if (f.bars) { const [n, all] = f.bars, t = Math.min(12, all || n); return `<span class="sc-pips" title="${n} HP bar${n === 1 ? '' : 's'} left">${Array.from({ length: t }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`; }
  return f.hp == null || f.hp === false ? '<span class="sc-word">HP unknown</span>' : mini('hp', f.hp);
}
function fight() {
  const f = view.head?.fight;
  if (!f) return '';
  const foe = (x) => { const open = x.mon ? beastId(x.mon) : x.id; const pic = x.mon?.i ? beastFace(x.mon, 'foe') : x.id && LOOKS[x.id] ? face(x.id, x.name, 'foe') : beastFace(x.mon || { n: x.name }, 'foe');
    return `<div class="sc-foe">${open ? `<button data-person="${open}" aria-label="About ${esc(x.name)}">${pic}</button>` : pic}<div><b>${esc(x.name)}</b>${foeBars(x)}${x.mood ? `<small>${esc(cap(x.mood))}</small>` : ''}${x.about ? `<p class="sc-tell"><span>About to</span> ${esc(x.about)}</p>` : ''}</div></div>`; };
  const ally = (x) => `<div class="sc-ally"><b>${esc(x.name)}</b>${mini('hp', x.hp)}${mini('mp', x.mp)}${mini('sp', x.sp)}<small>${esc([x.note, x.holding].filter(Boolean).join(' · '))}</small></div>`;
  return `<section class="sc-fight"><h4>⚔ Fight${f.exchange ? ` <span>exchange ${f.exchange}</span>` : ''}</h4>${f.foes.map(foe).join('')}${f.side.length ? `<div class="sc-allies">${f.side.map(ally).join('')}</div>` : ''}
    ${f.stakes ? `<p class="sc-goal"><b>At stake</b> ${esc(cap(f.stakes))}</p>` : ''}${f.field ? `<p class="sc-goal"><b>Ground</b> ${esc(cap(f.field))}${f.exits ? `. Exits: ${esc(f.exits)}` : ''}</p>` : ''}</section>`;
}

// ------------------------------------------------------------------ maps and place
function pinCss(p, map) { return `left:${(p.x / MAPS[map].w * 100).toFixed(2)}%;top:${(p.y / MAPS[map].h * 100).toFixed(2)}%`; }
function route(map) {
  const t = view.transit;
  const a = t && spot(t.from, map), b = t && spot(t.to, map);
  if (!a || !b || (a.x === b.x && a.y === b.y)) return null;
  return { a, b, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}
const routeSvg = (r, map) => `<svg class="sc-route" viewBox="0 0 ${MAPS[map].w} ${MAPS[map].h}" preserveAspectRatio="none"><line x1="${r.a.x}" y1="${r.a.y}" x2="${r.b.x}" y2="${r.b.y}"/></svg><i class="sc-end" style="${pinCss(r.a, map)}"></i><i class="sc-end" style="${pinCss(r.b, map)}"></i>`;
const homeMap = () => view.loc?.map || view.place?.m || 'aincrad';
const floorText = () => (view.loc?.floor != null ? `Floor ${view.loc.floor}` : '');

function miniMap() {
  const map = homeMap(), M = MAPS[map];
  const r = route(map), p = r || spot(view.loc, map), z = p ? M.z : 1;
  const px = p ? p.x / M.w : 0.5, py = p ? p.y / M.h : 0.5, box = 112 / 100;
  const hPct = z * 100 * (M.h / M.w) / box;                                               // height of the picture in percent of the little window
  const left = Math.min(0, Math.max(100 - z * 100, 50 - px * z * 100)), top = Math.min(0, Math.max(100 - hPct, 50 - py * hPct));
  const cover = hPct < 100 ? `width:${100 * 100 / hPct * z}%;height:100%;left:${(100 - 100 * 100 / hPct * z) / 2}%;top:0` : `width:${z * 100}%;height:${hPct}%;left:${left}%;top:${top}%`;
  const tag = view.loc?.floor != null ? `Floor ${view.loc.floor}` : M.n;
  return `<button class="sc-mini ${view.light}" data-act="map" title="Open the map" aria-label="Open the map">
    <span class="sc-mini-in" style="${cover}"><img src="${MAP_PIC(map, true)}" alt="" draggable="false">${r ? routeSvg(r, map) : ''}${p ? `<i class="sc-dot" style="${pinCss(p, map)}"></i>` : ''}</span><span class="sc-minitag">${esc(tag)}</span></button>`;
}

function hero() {
  const h = view.head, p = view.place;
  const pics = picturesFor(p);
  const key = `${p?.id}|${view.headAt}`;
  if (key !== picFor) { picFor = key; picAt = 0; }
  if (pics.length) picAt = (picAt + pics.length) % pics.length;
  const pic = pics[picAt];
  const tint = pic && view.light === 'n' && !pic.t && !/^s_(casino|bar|library|school|lab|alley|asukacity|aurora|admin|ghostcastle)/.test(pic.f) && !/house|cafe|café|shop|hall|chamber|dungeon|palace|market/i.test(p.n) ? 'dim' : '';
  const fresh = pic?.f !== shownPic;
  shownPic = pic?.f;
  const parts = String(h?.place || '').replace(/^\[|\]$/g, '').split(/\s*(?:->|→|›)\s*/);
  const title = view.transit ? `On the way to ${view.transit.toText}` : (parts[parts.length - 1] || 'Sword Art Online');
  const crumb = view.transit ? `from ${view.transit.fromText}` : parts.slice(0, -1).slice(-3).join(' › ');
  return `<div class="sc-hero">
    <img class="sc-pic ${tint} ${fresh ? 'new' : ''}" src="${PLACE_PIC(pic?.f || FIRST_PIC)}" alt="${esc(p?.n || 'Aincrad')}" draggable="false">
    <div class="sc-shade"></div>
    <div class="sc-top" data-drag><span class="sc-chip" title="${esc(h?.day || '')}">${esc(h?.date || 'Waiting for the first scene')}${h?.period ? ` · ${esc(h.period)}` : ''}</span>
      <span class="sc-btns"><button data-act="fold" title="Fold" aria-label="Fold">–</button><button data-act="settings" title="Settings" aria-label="Settings">⚙</button><button data-act="close" title="Close" aria-label="Close">×</button></span></div>
    ${pics.length > 1 ? '<button class="sc-nav l" data-act="prev" aria-label="Previous picture">‹</button><button class="sc-nav r" data-act="next" aria-label="Next picture">›</button>' : ''}
    <div class="sc-where"><div class="sc-title">${esc(cap(title))}</div><div class="sc-crumb">${esc(crumb)}</div>${h?.era ? `<div class="sc-arc">${esc(ERAS[h.era])}</div>` : ''}</div>
    ${miniMap()}</div>`;
}

const rowsOf = (list) => list.filter((x) => x[1]).map(([a, b]) => `<dt>${a}</dt><dd>${esc(cap(b))}</dd>`).join('');
/** What anybody can know about a floor. The boss and the events of the books wait behind a fold, so that nothing is given away. */
const floorRows = (n) => {
  const f = FLOORINFO[n];
  if (!f) return '';
  const secret = rowsOf([['What the books tell', f[4]], ['The labyrinth and its guardian', f[5]]]);
  return rowsOf([['Look', f[2]], ['Towns', f[1].replace(/;/g, ', ')], ['What lives here', f[3]], ['Things to do', f[6]]]) + (secret ? `<dd><details class="sc-secret"><summary>Show spoilers</summary><dl class="sc-info">${secret}</dl></details></dd>` : '');
};
function placeNote() {
  const p = view.place, f = view.loc?.floor;
  if (!p && f == null) return '';
  const known = p && !view.loc.rough;
  const rows = `${(known || f == null) && p?.d ? `<dd>${esc(p.d)}</dd>` : ''}${f != null ? floorRows(f) || (known ? '' : '<dd>The books say little about this floor. It is yours to discover.</dd>') : ''}`;
  return `<details class="sc-others" data-keep="floor" ${S.floor ? 'open' : ''}><summary>${esc(known || f == null ? p.n : `Floor ${f}`)}${f != null ? ` <span>${esc(FLOORINFO[f]?.[0] ? `Floor ${f}, ${FLOORINFO[f][0]}` : `Floor ${f}`)}</span>` : ''}</summary><dl class="sc-info">${rows}</dl></details>`;
}
function eraNote() {
  const e = view.head?.era;
  if (!e || !ERAINFO[e]) return '';
  return `<details class="sc-others" data-keep="era" ${S.era ? 'open' : ''}><summary>${esc(ERAS[e])} <span>${esc(ERAINFO[e][0].split(',')[0])}</span></summary><p class="sc-text">${esc(ERAINFO[e][1])}</p></details>`;
}

// ------------------------------------------------------------------ people
const chip = (c) => (c.mon && !c.id ? `<button class="sc-person" data-person="${beastId(c.mon)}">${beastFace(c.mon)}<span>${esc(cap(c.name))}</span></button>` : `<button class="sc-person" ${c.id ? `data-person="${c.id}"` : 'disabled'}>${face(c.id, c.name)}<span>${esc(byId.get(c.id)?.n || cap(c.name))}</span></button>`);
function listOthers() {
  const q = norm(find), here = new Set((view.head?.cast || []).map((c) => c.id));
  const list = CAST.filter((c) => !here.has(c.id) && (!q || norm(`${c.f} ${c.r} ${c.al.join(' ')} ${c.t}`).includes(q)));
  list.sort((a, b) => (view.met.get(b.id) ?? -1) - (view.met.get(a.id) ?? -1));
  return list.map((c) => chip({ id: c.id, name: c.n })).join('') || '<p class="sc-empty">Nobody by that name.</p>';
}
const BEASTS = () => { const g = new Map(); MONSTERS.forEach((m) => { if (!g.has(m.g)) g.set(m.g, []); g.get(m.g).push(m); }); return [...g].map(([n, l]) => `<h5>${esc(n)}</h5><div class="sc-people">${l.map((m) => chip({ mon: m, name: m.n })).join('')}</div>`).join(''); };
function people() {
  const inParty = new Set((view.head?.party || []).map((p) => p.id || p.name));
  const cast = (view.head?.cast || []).filter((c) => !inParty.has(c.id || c.name));
  return `
    ${viewAt != null ? '<button class="sc-back" data-act="now">You are looking at an earlier scene. Back to now</button>' : ''}
    ${fight()}${me()}${party()}
    ${cast.length ? `<h4>In this scene</h4><div class="sc-people here">${cast.map(chip).join('')}</div>` : ''}
    ${placeNote()}${eraNote()}
    <details class="sc-others" data-keep="others" ${S.others ? 'open' : ''}><summary>Everyone <span>${CAST.length}</span></summary><input type="search" class="sc-find" data-find placeholder="Name, guild or role" value="${esc(find)}" aria-label="Search characters"><div class="sc-people" data-list>${S.others ? listOthers() : ''}</div></details>
    <details class="sc-others" data-keep="beasts" ${S.beasts ? 'open' : ''}><summary>Monsters and bosses <span>${MONSTERS.length}</span></summary><div data-beasts>${S.beasts ? BEASTS() : ''}</div></details>`;
}

const WHERE = { RW: 'Real world', ALWAYS: 'Every era', Games: 'Games', Childhood: 'Childhood' };
const eraList = (a) => a.map((x) => ERAS[x] || WHERE[x] || x).join(', ');
/** What this person wears, era by era. The current era comes first. */
function wardrobe(id) {
  const all = OUTFITS[id] || [];
  if (!all.length) return '';
  const era = view.head?.era;
  const line = (o, now) => {
    const look = (LOOKS[id] || []).find((l) => l.a.includes(o.a));
    return `<li class="${now ? 'now' : ''}">${look ? face(id, '', 'tall', look) : ''}<span><b>${esc(ERAS[o.a] || o.a)}${o.f ? `, floor ${o.f.join(' and ')}` : ''}</b>${esc(o.t)}</span></li>`;
  };
  const floor = view.loc?.floor, here = all.filter((o) => o.a === era);
  const near = here.some((o) => o.f) ? here.filter((o) => o.f && (floor == null || Math.min(...o.f) <= floor)).slice(-1) : here;   // the clothes of this floor, or of the last one below it
  const now = near.length ? near : here.slice(0, 1), rest = all.filter((o) => !now.includes(o));
  return `<h4>Outfits by era</h4>${now.length ? `<ul class="sc-wear">${now.map((o) => line(o, true)).join('')}</ul>` : ''}
    <details class="sc-others" data-keep="wear" ${S.wear || !now.length ? 'open' : ''}><summary>${now.length ? 'Other eras' : 'All eras'} <span>${rest.length}</span></summary><ul class="sc-wear">${rest.map((o) => line(o)).join('')}</ul></details>`;
}
function chart() {
  const w = view.log.at(-1)?.w, pts = view.log.filter((p) => p.w === w).slice(-24);
  if (pts.length < 2) return '';
  const W = 300, H = 74, low = pts[0].lv ?? 0, val = (p) => ((p.lv ?? low) - low) * 100 + p.ex, most = Math.max(100, ...pts.map(val));
  const xy = pts.map((p, i) => [8 + i * (W - 16) / (pts.length - 1), H - 8 - val(p) / most * (H - 16)]);
  const line = xy.map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' ');
  return `<h4>Your level so far</h4><svg class="sc-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="From level ${pts[0].lv ?? '?'} to level ${pts.at(-1).lv ?? '?'}"><polygon points="8,${H - 8} ${line} ${W - 8},${H - 8}"/><polyline points="${line}"/>${xy.map((p, i) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${i === xy.length - 1 ? 4 : 2.2}"><title>${esc(pts[i].day)}: Lv ${pts[i].lv ?? '?'}, ${pts[i].ex}%</title></circle>`).join('')}</svg>
    <ul class="sc-moves">${pts.slice(-6).reverse().map((e, i, a) => { const b = a[i + 1]; return `<li><button data-goto="${e.i}"><span>${esc(e.day || `Message ${e.i}`)}</span><b>${b && b.lv != null && e.lv > b.lv ? `Lv ${b.lv} → ${e.lv}` : b ? `${b.ex}% → ${e.ex}%` : `Lv ${e.lv ?? '?'}, ${e.ex}%`}</b></button></li>`; }).join('')}</ul>`;
}

function beastSheet(m) {
  const rows = [['Look', m.l], ['How it fights', m.s], [m.t === 'boss' ? 'Weakness' : 'How it falls', m.b], ['HP bars and phases', m.h], ['Where', m.w]].filter((x) => x[1]).map(([a, b]) => `<dt>${a}</dt><dd>${esc(cap(b))}</dd>`).join('');
  return `<div class="sc-sheet" style="--c:#e8755a"><button class="sc-back" data-act="people">‹ Back</button><div class="sc-big">${beastFace(m, 'xl wide')}</div><div class="sc-title">${esc(m.n)}</div><div class="sc-facts"><span>${esc(m.g === 'Bosses' ? 'Boss' : `${m.g}, ${m.t}`)}</span></div><dl class="sc-info sc-left">${rows}</dl></div>`;
}
function sheet(id) {
  if (id.startsWith('mon:')) return beastSheet(MONSTERS[Number(id.slice(4))]);
  const c = byId.get(id), list = LOOKS[id] || [], auto = chooseLook(id, view.head), now = lookOf(id);
  const pinned = !!S.pins[chatId()]?.[id];
  const mate = (view.head?.party || []).find((p) => p.id === id), own = view.head?.player === id;
  const lv = own ? view.vitals.lv : mate?.lv;
  const facts = [c.r, lv != null ? `Level ${lv}` : ''].filter(Boolean);
  return `<div class="sc-sheet" style="--c:${c.c}"><button class="sc-back" data-act="people">‹ Back</button>
    <div class="sc-big">${face(id, c.f, 'xl')}${list.length > 1 ? `<button class="sc-nav l" data-act="look-prev" aria-label="Previous look">‹</button><button class="sc-nav r" data-act="look-next" aria-label="Next look">›</button><span class="sc-count">${list.indexOf(now) + 1}/${list.length}</span>` : ''}</div>
    <div class="sc-title">${esc(c.f)}</div>${facts.length ? `<div class="sc-facts">${facts.map((f) => `<span>${esc(f)}</span>`).join('')}</div>` : ''}<p class="sc-role">${esc(cap(c.t))}</p>
    <div class="sc-crumb">${now ? `${esc(now.l)} · ${esc(eraList(now.a))}${pinned ? ' · pinned' : now === auto ? ' · picked for this scene' : ''}` : 'There is no official picture of this character yet.'}</div>
    ${pinned ? '<button class="sc-link" data-act="unpin">Let the story choose again</button>' : ''}
    ${mate ? `<div class="sc-left">${[['hp', 'HP'], ['mp', 'MP'], ['sp', 'SP']].filter(([k]) => mate[k] != null && mate[k] !== false).map(([k, l]) => bar(`${k} ${k === 'hp' ? hpTone(mate[k]) : ''}`, l, mate[k], `<b class="sc-num">${mate[k]}%</b>`)).join('')}</div>` : ''}
    <dl class="sc-info sc-left"><dt>Look</dt><dd>${esc(c.k)}</dd>${c.p ? `<dt>How they fight</dt><dd>${esc(c.p)}</dd>` : ''}</dl>
    ${own ? chart() : ''}${wardrobe(id)}</div>`;
}

function settings() {
  const box = (k, label, hint) => `<label><input type="checkbox" data-set="${k}" ${S[k] ? 'checked' : ''}><span>${label}<small>${hint}</small></span></label>`;
  const line = view.head?.place || '';
  const pick = Object.entries(MAPS).map(([m, M]) => `<optgroup label="${esc(M.n)}">${PLACES.filter((p) => p.m === m).map((p) => `<option value="${p.id}" ${view.fixed && view.place === p ? 'selected' : ''}>${p.f ? `${p.f} · ` : ''}${esc(p.n)}</option>`).join('')}</optgroup>`).join('');
  return `<div class="sc-settings"><button class="sc-back" data-act="people">‹ Back</button>
    ${chart()}
    <h4>Settings</h4>
    ${box('strip', 'Small scene strip above replies', 'Place picture, HP and faces. Tap one to look back at that scene.')}
    ${line ? `<h4>Wrong place?</h4><p class="sc-empty">The header says “${esc(line)}”. Pick what it should show from now on.</p>
      <select data-act-place aria-label="Place"><option value="">${view.fixed ? 'Choose automatically' : `Automatic (${esc(view.place?.n || 'nothing found')})`}</option>${pick}</select>` : ''}
    <button class="sc-link" data-act="resetpos">Put the panel back in its corner</button></div>`;
}

// ------------------------------------------------------------------ drawing
let cardWin, mapWin;
/** The picture grows with the panel. */
const grow = (el, size) => { if (size?.w) el.style.setProperty('--hero', `${Math.round(Math.max(120, Math.min(Math.max(206, size.w * 0.52), (size.h || innerHeight) * 0.5)))}px`); else el.style.removeProperty('--hero'); };
const place = () => cardWin?.place();
function draw() {
  view = compute(viewAt ?? undefined);
  card.hidden = !S.open || !ours();
  if (card.hidden) return;
  const old = card.querySelector('.sc-body'), scroll = old?.scrollTop || 0;
  const mode = person || panel;
  card.className = `sc-card ${S.fold ? 'folded' : ''}`;
  const v = view.vitals;
  if (S.fold) {
    card.innerHTML = `<div class="sc-pill" data-drag><img src="${PLACE_PIC(picturesFor(view.place)[0]?.f || FIRST_PIC)}" alt="" draggable="false"><span class="sc-pilltext">${esc((view.loc?.rough && floorText()) || view.place?.n || 'SAO Companion')}</span>${v.lv != null ? `<b class="sc-lvs">Lv ${v.lv}</b>` : ''}<span class="sc-pillbars">${mini('hp', v.hp)}${mini('mp', v.mp)}${mini('sp', v.sp)}${mini('ex', v.ex)}</span><button data-act="fold" title="Open" aria-label="Open the panel">+</button></div>`;
  } else {
    card.innerHTML = `${hero()}<div class="sc-body">${person ? sheet(person) : panel === 'settings' ? settings() : people()}</div>`;
    if (mode === draw.mode) card.querySelector('.sc-body').scrollTop = scroll;
  }
  draw.mode = mode;
  place();
}

let queued = false;
function refresh() {           // many chat events arrive together: one redraw is enough
  if (queued) return;
  queued = true;
  setTimeout(() => { queued = false; try { draw(); decorate(); if (mapBox) drawMap(); } catch (e) { console.error('[SAO Companion]', e); } }, 60);
}

// ------------------------------------------------------------------ chat messages
/** The messages on the page, each with the spot for its strip: in SillyTavern, and in Lumiverse. */
const messagesShown = () => ctx()?.lumi?.slots() || [...document.querySelectorAll('#chat .mes')].map((el) => {
  const box = el.querySelector('.mes_text');
  return { i: Number(el.getAttribute('mesid')), box, get node() { return el.querySelector('.sc-strip'); }, put(n) { el.querySelector('.sc-strip')?.remove(); if (n) box.before(n); } };
});
function decorate() {
  const chat = ctx()?.chat || [];
  for (const at of messagesShown()) {
    const { i, box } = at, m = chat[i];
    if (!m || box === null) continue;
    const old = at.node;
    const info = S.strip && !m.is_user && ours() ? readMessage(m.mes) : null;
    if (!info?.hasHeader || !(info.era || readPlace(info.place).loc.map)) { if (old) at.put(null); continue; }
    const key = JSON.stringify([info.place, info.period, info.era, info.g.hp, info.lv, info.cast.map((c) => c.id), S.pins[chatId()], S.places[info.place]]);
    if (old?.dataset.key === key) continue;
    const loc = S.places[info.place] ? { place: placeById.get(S.places[info.place]) } : readPlace(info.place).loc;
    const strip = document.createElement('button');
    strip.className = 'sc-strip'; strip.dataset.key = key; strip.dataset.at = i; strip.title = 'Look at this scene in the companion';
    const name = loc.rough && loc.floor ? `Floor ${loc.floor}` : loc.place && !loc.place.any ? loc.place.n : info.place.split(/→|->/).pop().trim();
    strip.innerHTML = `<img src="${PLACE_PIC(picturesFor(loc.place)[0]?.f || FIRST_PIC)}" alt="" loading="lazy"><span class="sc-striptext"><b>${loc.floor && !loc.rough ? `<em>${loc.floor}F</em> ` : ''}${esc(name)}</b>${mini('hp', info.g.hp)}</span><span class="sc-faces">${info.cast.map((c) => c.id).filter(Boolean).slice(0, 6).map((id) => face(id, '', '', lookOf(id, { head: info }))).join('')}</span>`;
    at.put(strip);
  }
}

// ------------------------------------------------------------------ map
let mapAt = 'aincrad', mapPick = null, zoom = null;
function openMap() {
  mapAt = homeMap(); mapPick = null; zoom = null;
  mapBox = document.createElement('div');
  mapBox.className = 'sc-overlay';
  mapBox.setAttribute('role', 'dialog');
  mapBox.setAttribute('aria-label', 'Map');
  document.body.append(mapBox);
  mapBox.addEventListener('click', onMapClick);
  mapBox.addEventListener('wheel', onWheel, { passive: false });
  mapBox.addEventListener('pointerdown', onPan);
  mapWin = makeWindow({ host: mapBox, el: () => mapBox?.querySelector('.sc-mapcard'), drag: '.sc-maphead', min: [320, 300], get: () => S.map, set: (g, done) => { S.map = g; if (done) save(); }, off: () => innerWidth <= 700, changed: () => { if (zoom) applyZoom(); } });
  document.addEventListener('keydown', onKey, true);
  drawMap();
}
function closeMap() { mapBox?.remove(); mapBox = mapWin = null; document.removeEventListener('keydown', onKey, true); }
const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeMap(); } };

/** Floors the books describe keep their name on the map; the others show it when you come closer. */
const OLD_FLOORS = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 19, 20, 22, 24, 25, 27, 28, 35, 40, 46, 47, 48, 49, 50, 55, 56, 57, 59, 61, 65, 74, 75, 100]);
/** The tower has one pin for each floor, left and right in turn. */
function towerPins() {
  return Object.keys(FLOORINFO).map(Number).map((n) => {
    const [x, y, w] = FLOORS[n], left = n % 2 === 0, ps = PLACES.filter((p) => p.f === n);
    return { key: `floor:${n}`, tight: !ps.length || !OLD_FLOORS.has(n), at: { x: x + (left ? -1 : 1) * (w / 2 + 14), y }, left, label: `<b>${n}</b> ${esc(ps[0]?.n || cap(FLOORINFO[n][0]))}`, here: view.loc?.map === 'aincrad' && view.loc.floor === n, on: mapPick === `floor:${n}` || placeById.get(mapPick)?.f === n };
  });
}
/** A light band round the floor where the story is, and round the floor that is picked. */
function towerBands(pins) {
  const M = MAPS.aincrad, n = view.loc?.map === 'aincrad' ? view.loc.floor : null, pick = pins.find((q) => q.on);
  const band = (f, c) => { const [x, y, w] = FLOORS[f]; return `<path class="${c}" d="M${x - w / 2} ${y}A${w / 2} ${w * 0.048} 0 0 0 ${x + w / 2} ${y}"/>`; };
  return `<svg class="sc-lines" viewBox="0 0 ${M.w} ${M.h}" preserveAspectRatio="none">${pick ? band(Number(pick.key.slice(6)), 'on') : ''}${n ? band(n, 'here') : ''}</svg>`;
}
function worldPins() {
  const spots = new Map();              // places that nearly share a spot are shown as one pin
  for (const p of PLACES) {
    if (p.m !== mapAt || p.any) continue;
    const near = [...spots.values()].find((s) => Math.hypot(s.at.x - p.x, s.at.y - p.y) < 26);
    if (near) near.ps.push(p); else spots.set(p.id, { at: { x: p.x, y: p.y }, ps: [p] });
  }
  const pins = [...spots.values()].map(({ at, ps }) => { const now = !view.transit && !view.loc?.rough && ps.includes(view.place); return { key: (now ? view.place : ps[0]).id, at, label: esc(ps[0].n.replace(/, .*$/, '')), now, on: ps.some((p) => p.id === mapPick) }; });
  // Names go to the right of the pin, to the left when that is taken, and wait for a closer zoom when both are.
  const taken = pins.map((q) => [q.at.x - 14, q.at.x + 14, q.at.y]), free = ([a, b, y], own) => a > 0 && b < MAPS[mapAt].w && !taken.some((t, i) => i !== own && Math.abs(t[2] - y) < 30 && a < t[1] && b > t[0]);
  pins.forEach((q, i) => {
    const w = 40 + q.label.length * 12.5, right = [q.at.x, q.at.x + w, q.at.y], left = [q.at.x - w, q.at.x, q.at.y];
    if (free(right, i)) taken.push(right); else if (free(left, i)) { q.left = true; taken.push(left); } else { q.tight = true; q.left = q.at.x > MAPS[mapAt].w * 0.72; }
  });
  return pins;
}
function drawMap() {
  const M = MAPS[mapAt], tower = mapAt === 'aincrad', r = route(mapAt), here = r || spot(view.loc, mapAt);
  const pins = tower ? towerPins() : worldPins();
  const pin = (q) => `<button class="sc-pin key ${q.left ? 'lft' : ''} ${q.now ? 'now' : ''} ${q.here ? 'here' : ''} ${q.on ? 'on' : ''} ${q.tight ? 'tight' : ''}" data-pin="${q.key}" style="${pinCss(q.at, mapAt)}"><i></i><span>${q.label}</span></button>`;
  const homeHere = homeMap() === mapAt;
  const sel = placeById.get(mapPick) || (homeHere && !mapPick ? view.place : null) || (!mapPick && PLACES.find((p) => p.m === mapAt && p.any)) || null;
  const n = mapPick?.startsWith('floor:') ? Number(mapPick.slice(6)) : tower ? sel?.f ?? (homeHere ? view.loc?.floor : null) : null;
  const same = tower ? (n ? PLACES.filter((p) => p.f === n) : []) : sel && !sel.any ? PLACES.filter((p) => p.m === sel.m && !p.any && Math.hypot(p.x - sel.x, p.y - sel.y) < 26) : [];
  const show = mapPick?.startsWith('floor:') ? same[0] || null : sel;
  const text = tower && n ? `<dl class="sc-info">${show?.d && !show.any ? `<dd>${esc(show.d)}</dd>` : ''}${floorRows(n)}</dl>` : `<p>${esc(show?.d || '')}</p>`;
  const name = tower && n ? `Floor ${n}${show && !show.any ? ` · ${show.n}` : FLOORINFO[n] ? ` · ${cap(FLOORINFO[n][0])}` : ''}` : show?.n || M.n;
  const where = view.transit ? `On the way: ${view.transit.fromText} → ${view.transit.toText}` : view.head?.place ? `You are here: ${view.head.place}` : 'No scene yet';
  mapBox.innerHTML = `<div class="sc-mapcard"><div class="sc-maphead"><div class="sc-tabs">${Object.entries(MAPS).map(([id, m]) => `<button data-map="${id}" class="${id === mapAt ? 'on' : ''} ${id === homeMap() ? 'home' : ''}">${m.n}</button>`).join('')}</div><button class="sc-x" data-act="closemap" aria-label="Close map">×</button></div>
    <div class="sc-stagebox"><div class="sc-stagein ${tower ? 'tower' : ''}" style="aspect-ratio:${M.w}/${M.h}"><img class="${homeHere ? view.light : ''}" src="${MAP_PIC(mapAt)}" alt="${esc(M.n)} map" draggable="false">${r ? routeSvg(r, mapAt) : ''}${tower ? towerBands(pins) : ''}${pins.map(pin).join('')}${here ? `<i class="sc-dot big" style="${pinCss(here, mapAt)}"><b>${esc((tower && floorText()) || 'You')}</b></i>` : ''}</div>
      <div class="sc-zoom"><button data-z="in" aria-label="Zoom in">+</button><button data-z="out" aria-label="Zoom out">−</button><button data-z="all" aria-label="Whole map" title="Whole map">▣</button><button data-z="me" aria-label="Zoom to me" title="Zoom to me">◎</button></div></div>
    <div class="sc-mapfoot"><div class="sc-gal">${picturesFor(show).map((p) => `<img src="${PLACE_PIC(p.f)}" alt="${esc(show.n)}" loading="lazy">`).join('')}</div><div class="sc-seltext"><b>${esc(name)}</b>${same.length > 1 ? `<div class="sc-same">${same.map((p) => `<button data-pin="${p.id}" class="${p === show ? 'on' : ''}">${esc(p.n)}</button>`).join('')}</div>` : ''}${text}</div><p class="sc-here">${esc(where)}</p></div></div>`;
  mapWin?.place();
  if (!zoom) {
    zoom = { k: 1, x: 0, y: 0 };
    if (tower) centre(here || { x: M.w / 2, y: FLOORS[1][1] }, 1); else zoom.k = least();
  }
  applyZoom();
}
const stage = () => { const el = mapBox?.querySelector('.sc-stagein'), b = el?.parentElement; return el && { el, W: el.offsetWidth, H: el.offsetHeight, BW: b.clientWidth, BH: b.clientHeight }; };
const least = () => { const s = stage(); return s ? Math.min(1, s.BH / s.H) : 1; };
function centre(p, k) { const s = stage(), M = MAPS[mapAt]; zoom.k = k; zoom.x = s.BW / 2 - p.x / M.w * s.W * k; zoom.y = s.BH / 2 - p.y / M.h * s.H * k; applyZoom(); }
function applyZoom() {
  const s = stage();
  if (!s || !zoom) return;
  zoom.k = Math.min(6, Math.max(least(), zoom.k));
  const w = s.W * zoom.k, h = s.H * zoom.k;
  zoom.x = w <= s.BW ? (s.BW - w) / 2 : Math.min(0, Math.max(s.BW - w, zoom.x));
  zoom.y = h <= s.BH ? (s.BH - h) / 2 : Math.min(0, Math.max(s.BH - h, zoom.y));
  s.el.style.transform = `translate(${zoom.x}px,${zoom.y}px) scale(${zoom.k})`;
  s.el.style.setProperty('--k', zoom.k);
  const wide = w / (mapAt === 'aincrad' ? 420 : 900);
  s.el.classList.toggle('near', wide > 1.25);
  s.el.classList.toggle('far', wide < 0.42 || (mapAt === 'aincrad' && wide < 1));
}
function zoomAt(k, cx, cy) { const n = Math.min(6, Math.max(least(), k)); zoom.x = cx - (cx - zoom.x) * n / zoom.k; zoom.y = cy - (cy - zoom.y) * n / zoom.k; zoom.k = n; applyZoom(); }
function onWheel(e) {
  const box = e.target.closest?.('.sc-stagebox');
  if (!box) return;
  e.preventDefault();
  const b = box.getBoundingClientRect();
  zoomAt(zoom.k * (e.deltaY < 0 ? 1.2 : 1 / 1.2), e.clientX - b.left, e.clientY - b.top);
}
const fingers = new Map();
let panned = false;
function onPan(e) {
  const box = e.target.closest('.sc-stagebox');
  if (!box || e.target.closest('.sc-zoom')) return;
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  panned = false;
  const move = (ev) => {
    const was = fingers.get(ev.pointerId);
    if (!was) return;
    if (fingers.size === 2) {
      const other = [...fingers].find(([id]) => id !== ev.pointerId)[1], b = box.getBoundingClientRect();
      const d0 = Math.hypot(was.x - other.x, was.y - other.y), d1 = Math.hypot(ev.clientX - other.x, ev.clientY - other.y);
      zoomAt(zoom.k * d1 / (d0 || 1), (ev.clientX + other.x) / 2 - b.left, (ev.clientY + other.y) / 2 - b.top);
      panned = true;
    } else {
      const dx = ev.clientX - was.x, dy = ev.clientY - was.y;
      if (!panned && Math.hypot(dx, dy) < 5) return;        // a tap, not a drag
      panned = true; zoom.x += dx; zoom.y += dy; applyZoom();
    }
    fingers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  };
  const up = (ev) => { if (ev.pointerId !== e.pointerId) return; fingers.delete(ev.pointerId); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}
function onMapClick(e) {
  if (e.target === mapBox || e.target.closest('[data-act="closemap"]')) return closeMap();
  if (panned) { panned = false; return; }
  const tab = e.target.closest('[data-map]'), p = e.target.closest('[data-pin]'), z = e.target.closest('[data-z]');
  if (tab) { mapAt = tab.dataset.map; mapPick = null; zoom = null; drawMap(); }
  else if (p) { mapPick = p.dataset.pin; drawMap(); }
  else if (z) {
    const s = stage();
    if (z.dataset.z === 'all') { zoom.k = least(); applyZoom(); }
    else if (z.dataset.z === 'me') {
      if (!spot(view.loc, mapAt) && !route(mapAt)) { mapAt = homeMap(); mapPick = null; zoom = null; drawMap(); }
      const at = route(mapAt) || spot(view.loc, mapAt);
      if (at) centre(at, mapAt === 'aincrad' ? 1.5 : 2.6);
    } else zoomAt(zoom.k * (z.dataset.z === 'in' ? 1.5 : 1 / 1.5), s.BW / 2, s.BH / 2);
  }
}

// ------------------------------------------------------------------ input
function stepLook(by) {
  const list = LOOKS[person], at = list.indexOf(lookOf(person)), id = chatId();
  S.pins[id] = { ...S.pins[id], [person]: list[(at + by + list.length) % list.length].id };
  save(); refresh(); draw();
}
const actions = {
  fold() { S.fold = !S.fold; save(); },
  close() { S.open = false; save(); },
  settings() { person = null; panel = panel === 'settings' ? 'scene' : 'settings'; },
  people() { person = null; panel = 'scene'; },
  now() { viewAt = null; },
  prev() { picAt--; }, next() { picAt++; },
  map() { openMap(); },
  'look-prev'() { stepLook(-1); }, 'look-next'() { stepLook(1); },
  unpin() { const p = S.pins[chatId()]; delete p[person]; if (!Object.keys(p).length) delete S.pins[chatId()]; save(); refresh(); },
  resetpos() { S.pos = S.map = null; save(); },
};
function onCardClick(e) {
  const act = e.target.closest('[data-act]'), who = e.target.closest('[data-person]'), go = e.target.closest('[data-goto]');
  if (act) actions[act.dataset.act]?.();
  else if (go) {
    const mes = document.querySelector(`#chat .mes[mesid="${go.dataset.goto}"]`);
    if (ctx()?.lumi?.scrollTo(Number(go.dataset.goto))) { /* Lumiverse went there */ }
    else if (mes) mes.scrollIntoView({ block: 'center' });
    else { viewAt = Number(go.dataset.goto); person = null; }                       // SillyTavern has not loaded that far back
  }
  else if (who) { person = who.dataset.person; panel = 'scene'; }
  else return;
  draw();
}
function onCardChange(e) {
  const k = e.target.dataset.set;
  if (k) { S[k] = e.target.checked; save(); }
  else if (e.target.matches('[data-act-place]')) { const line = view.head.place; if (e.target.value) S.places[line] = e.target.value; else delete S.places[line]; save(); }
  else return;
  refresh();
}
function onCardInput(e) {
  if (!e.target.matches('[data-find]')) return;
  find = e.target.value;
  card.querySelector('[data-list]').innerHTML = listOthers();
}
function toggle() { S.open = !S.open; if (S.open) S.fold = false; save(); draw(); }
function menuItem(icon, label, fn) {
  if (ctx()?.lumi) { ctx().lumi.menu(label, fn); return; }
  const menu = document.getElementById('extensionsMenu');
  if (!menu) return;
  const el = document.createElement('div');
  el.className = 'list-group-item flex-container flexGap5 interactable'; el.tabIndex = 0;
  el.innerHTML = `<div class="fa-solid ${icon} extensionsMenuExtensionButton"></div><span>${label}</span>`;
  el.addEventListener('click', fn);
  menu.append(el);
}
function start(c) {
  if (localStorage.getItem(KEY) == null && innerWidth < 700) S.fold = true;      // phones start with the small bar
  card = document.createElement('div');
  card.id = 'sao-companion';
  document.body.append(card);
  card.addEventListener('click', onCardClick);
  card.addEventListener('change', onCardChange);
  card.addEventListener('input', onCardInput);
  cardWin = makeWindow({ host: card, el: () => card, drag: '.sc-hero, [data-drag]', get: () => S.pos, set: (g, done) => { S.pos = g; if (done) save(); }, small: () => S.fold, changed: grow });
  card.addEventListener('toggle', (e) => {
    const k = e.target.dataset?.keep;
    if (!k || S[k] === e.target.open) return;
    S[k] = e.target.open; save();
    if (k === 'others' && S[k]) card.querySelector('[data-list]').innerHTML = listOthers();
    if (k === 'beasts' && S[k]) card.querySelector('[data-beasts]').innerHTML = BEASTS();
  }, true);
  document.addEventListener('click', (e) => {
    const s = e.target.closest?.('.sc-strip');
    if (!s) return;
    const at = Number(s.dataset.at);
    viewAt = readChat(ctx()?.chat || []).headAt === at ? null : at;
    person = null; panel = 'scene'; S.open = true; S.fold = false; save(); draw();
  });
  addEventListener('resize', () => { place(); mapWin?.place(); applyZoom(); });
  menuItem('fa-khanda', 'SAO Companion', toggle);
  menuItem('fa-map-location-dot', 'SAO map', () => { view = compute(); if (!mapBox) openMap(); });
  const E = c.eventTypes || c.event_types || {};
  const fresh = () => { viewAt = null; refresh(); };
  for (const n of ['CHARACTER_MESSAGE_RENDERED', 'USER_MESSAGE_RENDERED', 'MESSAGE_SWIPED', 'MESSAGE_DELETED']) if (E[n]) c.eventSource.on(E[n], fresh);
  for (const n of ['MESSAGE_EDITED', 'MESSAGE_UPDATED', 'MORE_MESSAGES_LOADED']) if (E[n]) c.eventSource.on(E[n], refresh);
  if (E.CHAT_CHANGED) c.eventSource.on(E.CHAT_CHANGED, () => { person = null; panel = 'scene'; find = ''; fresh(); });
  refresh();
}

(function boot(n = 0) {
  const c = ctx();
  if (c?.eventSource && document.body) start(c);
  else if (n < 240) setTimeout(() => boot(n + 1), 250);
})();
