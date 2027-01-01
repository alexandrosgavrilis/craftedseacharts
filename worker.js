// Reads Minecraft region files into chart layers: surface class, water depth, clearance under structures, height.
let eng = null, key = '';
async function bytes(src, max) {            // src: {blob, deflate}; max: stop early
  if (!src.deflate) return new Uint8Array(await (max ? src.blob.slice(0, max) : src.blob).arrayBuffer());
  const r = src.blob.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const parts = []; let n = 0;
  for (;;) { const { done, value } = await r.read(); if (done) break; parts.push(value); n += value.length; if (max && n >= max) { r.cancel().catch(() => {}); break; } }
  const o = new Uint8Array(n); n = 0; for (const p of parts) { o.set(p, n); n += p.length; } return o;
}
const inflate = async (u8, fmt) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream(fmt))).arrayBuffer());

// ---- NBT: arrays stay as {o,n} offsets, unwanted chunk keys are skipped
const td = new TextDecoder();
function nbt(u8, want) {
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); let p = 0;
  const str = () => { const n = v.getUint16(p); p += 2 + n; return td.decode(u8.subarray(p - n, p)); };
  const size = { 1: 1, 2: 2, 3: 4, 4: 8, 5: 4, 6: 8 };
  function skip(t) {
    if (size[t]) p += size[t]; else if (t === 8) p += 2 + v.getUint16(p);
    else if (t === 7 || t === 11 || t === 12) { const n = v.getInt32(p); p += 4 + n * (t === 7 ? 1 : t === 11 ? 4 : 8); }
    else if (t === 9) { const e = u8[p]; const n = v.getInt32(p + 1); p += 5; if (size[e]) p += n * size[e]; else for (let i = 0; i < n; i++) skip(e); }
    else if (t === 10) for (let e; (e = u8[p++]);) { p += 2 + v.getUint16(p); skip(e); }
  }
  function read(t, depth) {
    switch (t) {
      case 1: return v.getInt8(p++);
      case 2: p += 2; return v.getInt16(p - 2);
      case 3: p += 4; return v.getInt32(p - 4);
      case 4: p += 8; return v.getBigInt64(p - 8);
      case 5: p += 4; return v.getFloat32(p - 4);
      case 6: p += 8; return v.getFloat64(p - 8);
      case 8: return str();
      case 7: case 11: case 12: { const n = v.getInt32(p); const o = p + 4; p = o + n * (t === 7 ? 1 : t === 11 ? 4 : 8); return { o, n }; }
      case 9: { const e = u8[p]; const n = v.getInt32(p + 1); p += 5; const a = []; for (let i = 0; i < n; i++) a.push(read(e, depth + 1)); return a; }
      case 10: { const o = {}; for (let e; (e = u8[p++]);) { const k = str(); if (want && !want.has(k)) { skip(e); continue; } const w0 = want; if (k === 'starts') want = null; o[k] = read(e, depth + 1); want = w0; } return o; }
    }
    throw new Error('Unreadable NBT');
  }
  p = 1; str(); const root = read(10, 0); return { root, v };
}
const WANT = new Set(['structures', 'starts', 'Status', 'yPos', 'sections', 'Y', 'block_states', 'palette', 'Name', 'id', '', 'data', 'Heightmaps', 'WORLD_SURFACE', 'MOTION_BLOCKING_NO_LEAVES', 'OCEAN_FLOOR']);

// palette entry: {Name} up to 26.2, {id} or plain text from 26.3; in mixed lists plain text is wrapped as {'': text}
const entry = q => { const n = typeof q === 'string' ? q : q.id ?? q.Name ?? q['']; if (typeof n !== 'string') throw new Error('Unknown block format'); return n; };
const packed = (v, a, bits, i) => {        // long-array entry that never spans two longs
  const per = 64 / bits | 0, l = a.o + 8 * (i / per | 0), b = (i % per) * bits, m = (1 << bits) - 1;
  const lo = v.getUint32(l + 4), hi = v.getUint32(l);
  return b >= 32 ? (hi >>> (b - 32)) & m : b + bits <= 32 ? (lo >>> b) & m : ((lo >>> b) | (hi << (32 - b))) & m;
};


// ---- block name -> chart class (first match wins)
// 0 see-through, 1 land, 2 tree, 3 cherry, 4 path, 5 wood, 6 stone, 7 dark, 8 field, 10 rock, 11 snow, 12 sand, 13 rail, 14 water, 15 other building
const RULES = [
  [/air$|torch|button|lever|tripwire|^string|structure_void|barrier|^light$|short_grass|^grass$|tall_grass|fern|flower|tulip|poppy|dandelion|orchid|allium|bluet|daisy|petals|lilac|peony|rose|bush|sapling|vine|lichen|leaf_litter|roots$|mushroom$|sugar_cane|lily|dripleaf|redstone_wire|cobweb|sign$|banner|head$|skull|candle|pot$|potted/, 0],
  [/^ice$|frosted_ice/, 16], [/bubble_column/, 17], [/water|kelp|seagrass/, 14], [/rail$/, 13], [/cherry_leaves/, 3], [/leaves|azalea|bamboo$|cactus|mushroom_block|mushroom_stem/, 2],
  [/wheat|carrots|potatoes|beetroots|farmland|hay_block|melon|pumpkin|stem$|cocoa/, 8], [/dirt_path|coarse_dirt|gravel|packed_mud/, 4], [/snow|powder/, 11],
  [/(sandstone|stone|cobble|brick|tile|deepslate|blackstone|quartz|andesite|diorite|granite|tuff|prismarine|purpur|calcite|basalt).*(slab|stairs|wall|brick|tile|smooth|polished|chiseled|cut)|(smooth|polished|chiseled|cut)_|cobblestone|bricks|quartz_block|quartz_pillar|^lantern|chain|iron|anvil|cauldron|furnace|stonecutter|gr[ae]y_concrete|gr[ae]y_wool|light_gray/, 6],
  [/^sand$|red_sand$|suspicious_sand/, 12], [/dark_oak.*(slab|stairs|plank)|black_|deepslate|obsidian|blackstone|coal_block|netherite/, 7],
  [/plank|slab|stairs|fence|door|log|wood|stripped|barrel|chest|bookshelf|lectern|composter|crafting|loom|scaffold|ladder|bee|campfire|table|hyphae|crimson|warped|mosaic|shelf/, 5],
  [/glass|wool|concrete|carpet|terracotta|copper|gold|diamond|emerald|lapis|redstone|bed$|lamp|glowstone|froglight|sea_lantern|shulker|beacon/, 15],
  [/ice/, 11], [/stone|granite|diorite|andesite|tuff|calcite|basalt|ore$|netherrack|magma|lava/, 10], [/./, 1],
];
const cache = new Map();
function kind(name) { let c = cache.get(name); if (c === undefined) { const n = name.replace(/^.*:/, ''); c = RULES.find(r => r[0].test(n))[1]; cache.set(name, c); } return c; }

const wet = c => c === 14 || c === 16 || c === 17;
// seabed, as chart letters: 1 S sand, 2 G gravel, 3 Cy clay, 4 M mud, 5 R rock, 6 Co coral, 7 Wd weed
const BED = [[/coral/, 6], [/kelp|seagrass/, 7], [/sand/, 1], [/gravel/, 2], [/clay/, 3], [/mud|dirt|grass_block/, 4], [/stone|granite|diorite|andesite|tuff|magma|obsidian|basalt|ore$/, 5]], bedCache = new Map();
const bedOf = name => { let c = bedCache.get(name); if (c === undefined) { const n = name.replace(/^.*:/, ''); c = (BED.find(r => r[0].test(n)) || [0, 0])[1]; bedCache.set(name, c); } return c; };
const FEAT = [[/shipwreck/, 'wreck'], [/ocean_ruin/, 'ruin'], [/monument/, 'monument'], [/buried_treasure/, 'treasure']];
function starts(root, v, R) {                // structures the save itself records, even before their terrain exists
  const s = root.structures && root.structures.starts; if (!s) return; for (const q of Object.values(s)) { const id = q && q.id, f = typeof id === 'string' && FEAT.find(r => r[0].test(id)); if (!f || !Array.isArray(q.Children)) continue; let b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const c of q.Children) if (c.BB && c.BB.n === 6) for (let i = 0; i < 6; i++) { const n = v.getInt32(c.BB.o + i * 4); b[i] = i < 3 ? Math.min(b[i], n) : Math.max(b[i], n); } if (b[0] < 1e9) R.str.push({ t: f[1], src: 'save', b: [b[0], b[2], b[3], b[5]] }); }
}
function readChunk(u8, cx, cz, R, sea) {
  const { root, v } = nbt(u8, WANT); starts(root, v, R); if (!root.sections) return;
  if (/(^|:)(empty|structure_starts|structure_references|biomes)$/.test(root.Status || '')) return;
  const secs = new Map(); let top = -99, bot = 99;
  for (const s of root.sections) {
    const b = s.block_states; if (!b || !b.palette) continue; const nm = b.palette.map(entry), pal = nm.map(kind);
    bot = Math.min(bot, s.Y); if (pal.every(c => !c)) continue;
    secs.set(s.Y, { bed: nm.map(bedOf), pal, data: b.data, bits: Math.max(4, Math.ceil(Math.log2(pal.length))) }); top = Math.max(top, s.Y);
  }
  if (!secs.size) return; const lo = bot * 16, tal = new Uint16Array(8); let whirl = 0, wx = 0, wz = 0, seaN = 0;
  for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
    const i = z * 16 + x, at = y => { const s = secs.get(y >> 4); return s ? s.data ? s.pal[packed(v, s.data, s.bits, (y & 15) * 256 + i)] : s.pal[0] : 0; };
    let y = top * 16 + 15, c = 0; for (; y >= lo; y--) { if (!secs.has(y >> 4)) { y = (y >> 4) * 16; continue; } if ((c = at(y))) break; } if (!c) continue;
    const o = (cz * 16 + z) * 512 + cx * 16 + x; let d = 0;
    if (wet(at(sea))) { let q = sea; while (q > lo && wet(at(q))) q--; d = sea - q; seaN++; const bed = y => { const s = secs.get(y >> 4); return s ? s.bed[s.data ? packed(v, s.data, s.bits, (y & 15) * 256 + i) : 0] : 0; }; const f = bed(q); tal[f]++; if (d > 1 && bed(q + 1) === 7) tal[7]++; if (at(sea) === 17) { whirl++; wx += x; wz += z; } }
    if (c === 17) c = 14;
    if (c === 16) { c = 14; if (d) R.clr[o] = 255; }   // sea ice: water on the chart, closed to ships
    if (c === 14 && !d) c = 9;                 // pond, moat or pool that is not at sea level
    if (d && c !== 14 && c !== 2 && c !== 3) { let q = sea + 1; while (q <= y && !at(q)) q++; R.clr[o] = Math.min(254, q - sea - 1) + 1; }
    R.cls[o] = c; R.dep[o] = Math.min(255, d); R.y[o] = y;
  }
  const X = R.rx * 512 + cx * 16, Z = R.rz * 512 + cz * 16; if (seaN > 60) { let b = 0; if (tal[6] > 9) b = 6; else if (tal[7] > seaN * .3) b = 7; else for (let k = 1; k < 6; k++) if (tal[k] > (b ? tal[b] : seaN * .25)) b = k; R.bed[cz * 32 + cx] = b; }
  if (whirl) R.str.push({ t: 'whirl', src: 'seen', b: [X + wx / whirl | 0, Z + wz / whirl | 0, X + wx / whirl | 0, Z + wz / whirl | 0] });
}
async function region(m) {
  const f = await bytes(m.src), v = new DataView(f.buffer, f.byteOffset, f.byteLength), R = { rx: m.rx, rz: m.rz, str: [], bed: new Uint8Array(1024), cls: new Uint8Array(262144), dep: new Uint8Array(262144), clr: new Uint8Array(262144), y: new Int16Array(262144) }; let bad = 0;
  if (f.length >= 8192) for (let i = 0; i < 1024; i++) {
    const e = v.getUint32(i * 4), o = (e >>> 8) * 4096; if (!e) continue;
    try { const n = v.getUint32(o), t = f[o + 4], raw = f.subarray(o + 5, o + 4 + n), u = t === 2 ? await inflate(raw, 'deflate') : t === 1 ? await inflate(raw, 'gzip') : t === 3 ? raw.slice() : null; if (!u) throw 0; readChunk(u, i & 31, i >> 5, R, m.sea); } catch { bad++; }
  }
  return [{ ...R, bad, any: R.cls.some(Boolean) || R.str.length > 0 }, [R.cls.buffer, R.dep.buffer, R.clr.buffer, R.y.buffer]];
}
async function level(m) {
  let u = await bytes(m.src); if (u[0] === 31 && u[1] === 139) u = await inflate(u, 'gzip');
  const { root } = nbt(u); let seed = null, large = false, name = null, ver = null;
  (function walk(o, k) {
    if (!o || typeof o !== 'object') return;
    for (const [q, x] of Object.entries(o)) {
      if ((q === 'seed' || q === 'RandomSeed') && typeof x === 'bigint' && (seed === null || k === 'root')) seed = x;
      if (q === 'LevelName') name = x; if (q === 'Version' && x && x.Name) ver = x.Name;
      if (typeof x === 'string' && /large_biomes$/.test(x)) large = true;
      walk(x, q);
    }
  })(root, 'root');
  return [{ seed: seed === null ? null : seed.toString(), large, name, ver }];
}

async function predict(m) {                  // seabed the seed would generate, one value per 4 blocks
  if (!eng) { importScripts('engine.js'); eng = await loadEngine(); }
  if (key !== m.key) { eng.setup(m.mc, m.lo, m.hi); key = m.key; }
  eng.area(m.slot, m.rx * 128, m.rz * 128, 1, 128, 128); const h = new Float32Array(eng.mem.buffer, eng.htp(), 16384), id = new Int32Array(eng.mem.buffer, eng.outp(), 16384), dep = new Uint8Array(16384), risk = new Uint8Array(16384);
  for (let i = 0; i < 16384; i++) dep[i] = h[i] < m.sea ? Math.max(1, Math.min(255, Math.round(m.sea - h[i]))) : 0;
  for (let i = 0; i < 16384; i++) risk[i] = id[i] === 44 ? 2 : id[i] === 10 || id[i] === 50 || id[i] === 11 ? 3 : 1;   // 2 warm ocean: reefs, 3 frozen: icebergs
  const str = []; for (const [t, k, s] of [['wreck', 7, 12], ['monument', 8, 29], ['ruin', 6, 8], ['treasure', 14, 1]]) { const n = eng.structs(m.slot, k, m.rx * 512, m.rz * 512, m.rx * 512 + 512, m.rz * 512 + 512), o = new Int32Array(eng.mem.buffer, eng.outp(), n * 2); for (let i = 0; i < n; i++) { const x = o[i * 2] + 8, z = o[i * 2 + 1] + 8; str.push({ t, src: 'seed', b: [x - s, z - s, x + s, z + s] }); } }
  return [{ dep, risk, str }, [dep.buffer, risk.buffer]];
}
// ---- course plotting: A* over a grid of cells, each holding the shallowest depth and lowest clearance inside it
// kind: 0 surveyed, 1 predicted, 2 predicted with reef risk, 3 predicted with iceberg risk, 4 unknown
function plan(m, ship, quick) {
  const { D, A, K, nx, nz, g } = m, N = nx * nz, need = ship.draft + ship.ukc, dist = new Float32Array(N), big = 1e6;
  const ok = i => { const k = K[i]; return k === 0 ? D[i] >= need && A[i] >= Math.max(1, ship.air) : m.allow && (k < 3 || k === 3 && !m.ice) && D[i] >= need + ship.extra + (k === 2 ? 6 : 0); };
  for (let i = 0; i < N; i++) dist[i] = ok(i) ? big : 0;
  const q2 = Math.SQRT2; for (let z = 0, i = 0; z < nz; z++) for (let x = 0; x < nx; x++, i++) { let d = dist[i]; if (!d) continue; if (x) d = Math.min(d, dist[i - 1] + 1); if (z) { d = Math.min(d, dist[i - nx] + 1); if (x) d = Math.min(d, dist[i - nx - 1] + q2); if (x < nx - 1) d = Math.min(d, dist[i - nx + 1] + q2); } dist[i] = d; }
  for (let i = N - 1, z = nz - 1; z >= 0; z--) for (let x = nx - 1; x >= 0; x--, i--) { let d = dist[i]; if (!d) continue; if (x < nx - 1) d = Math.min(d, dist[i + 1] + 1); if (z < nz - 1) { d = Math.min(d, dist[i + nx] + 1); if (x < nx - 1) d = Math.min(d, dist[i + nx + 1] + q2); if (x) d = Math.min(d, dist[i + nx - 1] + q2); } dist[i] = d; }
  for (let i = 0; i < N; i++) dist[i] = dist[i] ? (dist[i] - .5) * g : 0;            // blocks to the nearest danger
  const side = ship.beam / 2 + ship.gap, turn = Math.max(ship.beam, ship.len) / 2 + ship.gap, free = i => dist[i] >= side;
  const snap = ([x, z]) => { const cx = Math.floor((x - m.x0) / g), cz = Math.floor((z - m.z0) / g), R = Math.ceil(120 / g); let b = -1, bd = 1e9; for (let r = 0; r <= R && bd > (r - 1) * (r - 1); r++) for (let a = -r; a <= r; a++) for (let c = -r; c <= r; c += Math.abs(a) === r ? 1 : 2 * r || 1) { const X = cx + a, Z = cz + c; if (X < 0 || Z < 0 || X >= nx || Z >= nz) continue; const i = Z * nx + X, d = a * a + c * c; if (d < bd && free(i)) { bd = d; b = i; } } return b; };
  const at = m.pts.map(snap), bad = at.indexOf(-1); if (bad >= 0) return { fail: 'point', bad };
  // turn the searched cells into legs a ship can steer. Every leg keeps the full distance off dangers; within that, a turn
  // costs as much as two ship's lengths of extra distance, and legs shorter than four lengths cost more the shorter they are
  const turnC = Math.max(40, 2 * ship.len), minLeg = Math.min(400, Math.max(40, 4 * ship.len));
  const leg = (i, j) => {
    const ax = i % nx, az = i / nx | 0, dx = j % nx - ax, dz = (j / nx | 0) - az, len = Math.hypot(dx, dz) * g, n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) * 1.5); if (!n) return Infinity; let c = 0; const near = Math.abs(dx) < 2 && Math.abs(dz) < 2;
    for (let q = 0; q <= n; q++) { const k = Math.round(az + dz * q / n) * nx + Math.round(ax + dx * q / n), d = dist[k]; if (d < side && !near) return Infinity; c += 1 + (d < turn ? 5 * (turn - d) / turn : 0) + (K[k] ? .5 : 0); }
    return c / (n + 1) * len + Math.max(0, minLeg - len);
  };
  const bend = (i, j, k) => { const a = Math.atan2((j / nx | 0) - (i / nx | 0), j % nx - i % nx), b = Math.atan2((k / nx | 0) - (j / nx | 0), k % nx - j % nx), d = Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))); return turnC * (.7 + d / 1.6 + (dist[j] < ship.len / 2 ? 1 : 0)); };
  function tidy(p) {
    if (p.length < 3) return p; const pick = [0], gap = Math.max(1, Math.ceil(p.length / 180)), add = (a, b) => { if (b - a > 1 && leg(p[a], p[b]) === Infinity) { const c = (a + b) >> 1; add(a, c); add(c, b); } else pick.push(b); };
    for (let q = 0; q < p.length - 1; q += gap) add(q, Math.min(p.length - 1, q + gap));
    const C = pick.map(q => p[q]), n = C.length, best = new Float64Array(n).fill(Infinity), prev = new Int32Array(n); best[0] = 0;
    for (let b = 1; b < n; b++) for (let a = b - 1; a >= 0; a--) { const base = best[a] + turnC; if (base >= best[b]) continue; const c = base + leg(C[a], C[b]); if (c < best[b]) { best[b] = c; prev[b] = a; } }
    let w = []; for (let i = n - 1; i > 0; i = prev[i]) w.push(C[i]); w.push(C[0]); w.reverse();
    // then nudge the turning points, and drop those that are not worth a turn
    const local = (k, j) => { const a = w[k - 1], b = w[k + 1]; return leg(a, j) + leg(j, b) + bend(a, j, b) + (k > 1 ? bend(w[k - 2], a, j) : 0) + (k < w.length - 2 ? bend(j, b, w[k + 2]) : 0); };
    for (let round = 0; round < 4; round++) { let moved = false;
      for (let st = Math.max(1, Math.round(64 / g)); st >= 1; st >>= 1) for (let k = 1; k < w.length - 1; k++) { let now = local(k, w[k]), to = w[k]; const x = to % nx, z = to / nx | 0;
        for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) { const X = x + u * st, Z = z + v * st; if (!u && !v || X < 0 || Z < 0 || X >= nx || Z >= nz) continue; const j = Z * nx + X; if (!free(j) || j === w[k - 1] || j === w[k + 1]) continue; const c = local(k, j); if (c < now - .01) { now = c; to = j; } } if (to !== w[k]) { w[k] = to; moved = true; } }
      for (let k = 1; k < w.length - 1; k++) { const a = w[k - 1], b = w[k + 1]; if (a === b) continue; const less = leg(a, b) + (k > 1 ? bend(w[k - 2], a, b) : 0) + (k < w.length - 2 ? bend(a, b, w[k + 2]) : 0); if (less <= local(k, w[k])) { w.splice(k, 1); k--; moved = true; } }
      if (!moved) break; }
    return w;
  }
  const cost = new Float32Array(N), from = new Int32Array(N), all = []; let looked = 0;
  for (let l = 1; l < at.length; l++) {
    const s = at[l - 1], t = at[l], tx = t % nx, tz = t / nx | 0, hf = [], hi = [], H = i => { const a = Math.abs(i % nx - tx), b = Math.abs((i / nx | 0) - tz); return Math.max(a, b) + (q2 - 1) * Math.min(a, b); };
    const push = (f, i) => { let k = hf.length; hf.push(f); hi.push(i); while (k) { const p = (k - 1) >> 1; if (hf[p] <= f) break; hf[k] = hf[p]; hi[k] = hi[p]; k = p; } hf[k] = f; hi[k] = i; };
    const pop = () => { const r = hi[0], f = hf.pop(), i = hi.pop(), n = hf.length; if (n) { let k = 0; for (;;) { let c = 2 * k + 1; if (c >= n) break; if (c + 1 < n && hf[c + 1] < hf[c]) c++; if (hf[c] >= f) break; hf[k] = hf[c]; hi[k] = hi[c]; k = c; } hf[k] = f; hi[k] = i; } return r; };
    cost.fill(Infinity); from.fill(-1); const done = new Uint8Array(N); cost[s] = 0; push(H(s), s); let hit = s === t;
    while (hf.length) { const i = pop(); if (done[i]) continue; done[i] = 1; looked++; if (i === t) { hit = true; break; } const x = i % nx, z = i / nx | 0;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { if (!a && !b) continue; const X = x + a, Z = z + b; if (X < 0 || Z < 0 || X >= nx || Z >= nz) continue; const n = Z * nx + X; if (done[n] || !free(n)) continue;
        const c = cost[i] + (a && b ? q2 : 1) * (1 + (dist[n] < turn ? 5 * (turn - dist[n]) / turn : 0) + (K[n] ? .5 : 0)); if (c < cost[n]) { cost[n] = c; from[n] = i; push(c + H(n), n); } } }
    if (!hit) return { fail: 'blocked', leg: l };
    const p = []; for (let i = t; i >= 0; i = from[i]) p.push(i); p.reverse();
    if (quick) { all.push([0, 0]); continue; }
    const out = tidy(p);
    all.push(...(l > 1 ? out.slice(1) : out).map((i, k, r) => [m.x0 + (i % nx) * g + (g >> 1), m.z0 + (i / nx | 0) * g + (g >> 1), dist[i] < ship.len / 2 ? 1 : 0, k === r.length - 1 ? 1 : 0]));
  }
  return { pts: all, looked, snapped: at.map((i, k) => Math.round(Math.hypot(m.x0 + (i % nx + .5) * g - m.pts[k][0], m.z0 + ((i / nx | 0) + .5) * g - m.pts[k][1]))) };
}
function route(m) {
  const r = plan(m, m.ship); if (!r.fail || !m.why) return [r];
  if (m.ship.air > 1 && !plan(m, { ...m.ship, air: 1 }, true).fail) r.low = true;          // only the mast is in the way
  let a = 1, b = m.ship.draft - 1; while (a <= b) { const c = (a + b) >> 1; if (plan(m, { ...m.ship, draft: c }, true).fail) b = c - 1; else { r.draft = c; a = c + 1; } }
  return [r];
}
const OPS = { region, level, predict, route };
onmessage = async e => { const m = e.data; try { const [r, t] = await OPS[m.op](m); postMessage({ id: m.id, r }, t || []); } catch (x) { postMessage({ id: m.id, err: String(x && x.message || x) }); } };
