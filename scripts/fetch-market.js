#!/usr/bin/env node
/**
 * MCI Market Data Fetcher（GitHub Actions で毎日実行 → data/latest.json を更新）
 *
 * 基準値（2022年4月1日）は「いま使っている取得元と同じもの」から取る。
 * 取得元が変わったとき（代替に切り替わったとき）は、その取得元で基準値を取り直す。
 *
 *   nikkei : ^N225（日経平均）
 *   usdjpy : USDJPY=X
 *   brent  : BZ=F（ブレント原油先物）
 *   copper : HG=F（銅先物 USD/lb）
 *   cnyJpy : CNYJPY=X
 *   steel  : HRC=F（米国 熱延コイル先物 USD/t）→ 取れなければ NUE（鉄鋼株）
 *   lumber : LBR=F（木材先物。2022年8月上場のため、基準日の値は旧木材先物 LBS=F から取る）
 *   jgb10y : 財務省「国債金利情報」10年（日本国債）→ 取れなければ前日の値を維持
 */
const fs = require('fs');
const path = require('path');
const https = require('https');

const BASE_DATE = '2022-04-01';
const SRC = {
  nikkei: ['%5EN225'],
  usdjpy: ['USDJPY%3DX'],
  brent: ['BZ%3DF'],
  copper: ['HG%3DF'],
  cnyJpy: ['CNYJPY%3DX'],
  steel: ['HRC%3DF', 'NUE'],
  lumber: ['LBR%3DF'],
};
const BASE_ALT = { lumber: ['LBS%3DF', 'LB%3DF'] };
const WEIGHTS = { usdjpy: 0.27, copper: 0.18, steel: 0.15, brent: 0.12, nikkei: 0.10, lumber: 0.08, cnyJpy: 0.06, jgb10y: 0.04 };

function get(url, asText, tmo) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36', Accept: asText ? 'text/csv,*/*' : 'application/json' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) { res.resume(); return resolve(get(new URL(res.headers.location, url).toString(), asText, tmo)); }
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        if (res.statusCode !== 200) return reject(new Error('HTTP ' + res.statusCode));
        if (asText) return resolve(data);
        try { resolve(JSON.parse(data)); } catch (e) { reject(new Error('JSON parse: ' + e.message)); }
      });
    });
    req.on('error', reject);
    req.setTimeout(tmo || 20000, () => { req.destroy(); reject(new Error('timeout')); });
  });
}

async function chart(symbol, query) {
  for (const host of ['query1', 'query2']) {
    try {
      const d = await get(`https://${host}.finance.yahoo.com/v8/finance/chart/${symbol}?${query}`);
      const r = d?.chart?.result?.[0];
      if (!r) continue;
      const closes = r.indicators?.quote?.[0]?.close || [], ts = r.timestamp || [];
      const hist = [];
      for (let i = 0; i < ts.length; i++) if (closes[i] != null) hist.push({ date: new Date(ts[i] * 1000).toISOString().slice(0, 10), value: Math.round(closes[i] * 1000) / 1000 });
      return { current: r.meta?.regularMarketPrice ?? (hist.length ? hist[hist.length - 1].value : null), hist };
    } catch (_) {}
  }
  return null;
}

async function baseOf(symbol) {
  const p1 = Math.floor(new Date(BASE_DATE + 'T00:00:00Z').getTime() / 1000) - 10 * 86400;
  const p2 = p1 + 20 * 86400;
  const c = await chart(symbol, `period1=${p1}&period2=${p2}&interval=1d`);
  if (!c || !c.hist.length) return null;
  const on = c.hist.filter((h) => h.date <= BASE_DATE);
  return (on.length ? on[on.length - 1] : c.hist[0]).value;
}

// 財務省 国債金利情報（英語版CSV）: Date,1Y,...,10Y,...
function parseMof(text) {
  const out = [];
  const lines = text.split(/\r?\n/);
  let col = -1;
  for (const line of lines) {
    const c = line.split(',');
    if (col < 0) { const i = c.findIndex((x) => x.trim() === '10Y'); if (i >= 0) col = i; continue; }
    const m = (c[0] || '').trim().match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
    const v = parseFloat(c[col]);
    if (m && isFinite(v)) out.push({ date: `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`, value: v });
  }
  return out;
}
async function jgb() {
  const base = 'https://www.mof.go.jp/english/policy/jgbs/reference/interest_rate/';
  let rows = [];
  for (const u of [base + 'jgbcme.csv', base + 'historical/jgbcme_all.csv']) {
    try { rows = rows.concat(parseMof(await get(u, true))); } catch (e) { console.log('    MOF', u, e.message); }
  }
  if (!rows.length) return null;
  const by = new Map(rows.map((r) => [r.date, r.value]));
  const hist = [...by.entries()].map(([date, value]) => ({ date, value })).sort((a, b) => a.date.localeCompare(b.date));
  const on = hist.filter((h) => h.date <= BASE_DATE);
  return { current: hist[hist.length - 1].value, hist: hist.slice(-60), base: on.length ? on[on.length - 1].value : null };
}

// 木材の代わり：米国 生産者物価指数「木材・木製品」（FRED WPU081・月次）
async function fred(id) {
  for (const u of [`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}`, `https://fred.stlouisfed.org/series/${id}/downloaddata/${id}.csv`]) {
    try {
      const t = await get(u, true, 60000);
      const rows = t.split(/\r?\n/).slice(1).map((l) => l.split(',')).filter((c) => c.length >= 2 && isFinite(parseFloat(c[1]))).map((c) => ({ date: c[0], value: parseFloat(c[1]) }));
      if (!rows.length) continue;
      const on = rows.filter((r) => r.date <= BASE_DATE);
      return { current: rows[rows.length - 1].value, hist: rows.slice(-6), base: on.length ? on[on.length - 1].value : null, asOf: rows[rows.length - 1].date };
    } catch (e) { console.log('    FRED', u, e.message); }
  }
  return null;
}

function mciV2(cur, base) {
  const cap = (x, c) => Math.max(1 - c, Math.min(1 + c, x));
  let s = 0;
  for (const [k, w] of Object.entries(WEIGHTS)) {
    const raw = k === 'jgb10y' ? 1 + (cur[k] - base[k]) * 0.05 : cur[k] / base[k];
    s += (cap(raw, 0.6) - 1) * w;
  }
  return cap(1 + s, 0.35);
}

async function main() {
  const outPath = path.join(__dirname, '..', 'data', 'latest.json');
  let ex = {};
  try { ex = JSON.parse(fs.readFileSync(outPath, 'utf8')); } catch {}
  const exSym = ex.sources || {};
  const baseValues = {}, sources = {}, current = {}, hist = {}, status = {};

  for (const [k, list] of Object.entries(SRC)) {
    let got = null, sym = null;
    for (const s of list) { const c = await chart(s, 'interval=1d&range=45d'); if (c && c.current != null) { got = c; sym = s; break; } }
    if (!got) {
      current[k] = ex.currentValues?.[k]; hist[k] = []; sources[k] = exSym[k] || null; baseValues[k] = ex.baseValues?.[k]; status[k] = 'kept';
      console.log(`  ${k}: kept ${current[k]}`); continue;
    }
    let b = (exSym[k] === sym && ex.baseValues?.[k]) ? ex.baseValues[k] : await baseOf(sym);
    for (const alt of (b == null ? BASE_ALT[k] || [] : [])) { b = await baseOf(alt); if (b != null) { console.log(`  ${k}: base from ${decodeURIComponent(alt)}`); break; } }
    if (b == null) { console.log(`  ${k}: no base for ${sym}`); b = ex.baseValues?.[k]; }
    current[k] = got.current; hist[k] = got.hist; sources[k] = sym; baseValues[k] = b; status[k] = sym === list[0] ? 'live' : 'fallback';
    console.log(`  ${k}: ${got.current} (${decodeURIComponent(sym)}, base ${b})`);
  }

  if (baseValues.lumber == null) {
    const lw = await fred('WPU081');
    if (lw && lw.base != null) { current.lumber = lw.current; hist.lumber = lw.hist; sources.lumber = 'FRED-WPU081'; baseValues.lumber = lw.base; status.lumber = 'fallback'; console.log(`  lumber: ${lw.current} (WPU081 ${lw.asOf}, base ${lw.base})`); }
  }

  const j = await jgb();
  if (j) { current.jgb10y = j.current; hist.jgb10y = j.hist; sources.jgb10y = 'MOF-JGB10Y'; baseValues.jgb10y = j.base ?? (exSym.jgb10y === 'MOF-JGB10Y' ? ex.baseValues?.jgb10y : null); status.jgb10y = 'live'; }
  else { current.jgb10y = exSym.jgb10y === 'MOF-JGB10Y' ? ex.currentValues?.jgb10y : null; hist.jgb10y = []; sources.jgb10y = exSym.jgb10y === 'MOF-JGB10Y' ? 'MOF-JGB10Y' : null; baseValues.jgb10y = exSym.jgb10y === 'MOF-JGB10Y' ? ex.baseValues?.jgb10y : null; status.jgb10y = 'kept'; }
  console.log(`  jgb10y: ${current.jgb10y} (base ${baseValues.jgb10y})`);

  const keys = Object.keys(WEIGHTS);
  const missing = keys.filter((k) => current[k] == null || baseValues[k] == null);
  if (missing.length) {
    console.log('❌ 取得できない指標があるため、前回のデータを維持:', missing.join(', '));
    process.exit(0);
  }

  // 直近30営業日の統合履歴（欠けた日は直前の値で埋める）
  const dates = [...new Set(keys.flatMap((k) => (hist[k] || []).map((h) => h.date)))].sort().slice(-30);
  const last = {};
  const merged = dates.map((date) => {
    const e = { date };
    for (const k of keys) {
      const f = (hist[k] || []).filter((h) => h.date <= date);
      const v = f.length ? f[f.length - 1].value : (last[k] ?? current[k]);
      e[k] = v; last[k] = v;
    }
    return e;
  });

  const output = {
    baseDate: BASE_DATE,
    fetchDate: new Date().toISOString().slice(0, 10),
    fetchTime: new Date().toISOString(),
    baseValues, sources,
    currentValues: current,
    history30d: merged,
    mci: Math.round(mciV2(current, baseValues) * 10000) / 10000,
    weights: WEIGHTS,
    statusLog: status,
  };
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(output, null, 2), 'utf8');
  console.log(`✅ MCI = ${output.mci}`);
}
main().catch((e) => { console.error('❌ Fatal:', e); process.exit(1); });
