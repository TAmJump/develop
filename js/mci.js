/* MCI（Macro Construction Index）— 開発費シミュレーターと同じ計算式（v2）
   2022年4月基準・差分方式・個別±60%／全体±35%キャップ */
(function () {
  var CFG = {
    base: { nikkei: 27500, usdjpy: 131.0, brent: 95.0, copper: 4.30, jgb10y: 0.20, cnyJpy: 19.5, steel: 42.0, lumber: 450.0 },
    w: { usdjpy: 0.27, copper: 0.18, steel: 0.15, brent: 0.12, nikkei: 0.10, lumber: 0.08, cnyJpy: 0.06, jgb10y: 0.04 },
    mep: { usdjpy: 0.35, copper: 0.30, steel: 0.10, brent: 0.10, nikkei: 0.05, lumber: 0.03, cnyJpy: 0.05, jgb10y: 0.02 },
    mepRatio: 0.25, cap: 0.35, perCap: 0.60,
    st: {
      "木造": { usdjpy: .15, copper: .08, steel: .08, brent: .12, nikkei: .20, lumber: .18, cnyJpy: .04, jgb10y: .15 },
      "S造": { usdjpy: .25, copper: .20, steel: .22, brent: .12, nikkei: .10, lumber: .03, cnyJpy: .05, jgb10y: .03 },
      "RC造": { usdjpy: .27, copper: .18, steel: .15, brent: .12, nikkei: .10, lumber: .02, cnyJpy: .12, jgb10y: .04 },
      "SRC造": { usdjpy: .26, copper: .19, steel: .18, brent: .12, nikkei: .10, lumber: .02, cnyJpy: .10, jgb10y: .03 }
    }
  };
  var LABEL = {
    usdjpy: ["ドル円", "円/ドル"], copper: ["銅", "ドル/ポンド"], steel: ["鉄鋼（代替指標）", ""], brent: ["原油（ブレント）", "ドル/バレル"],
    nikkei: ["日経平均", "円"], lumber: ["木材（代替指標）", ""], cnyJpy: ["人民元／円", "円/元"], jgb10y: ["金利（米10年債）", "%"]
  };
  function ratios(v, B) {
    B = B || CFG.base; var r = {}, raw = {};
    for (var k in CFG.base) {
      var x = k === "jgb10y" ? 1 + ((v[k] != null ? v[k] : B[k]) - B[k]) * 0.05 : (v[k] || B[k]) / B[k];
      raw[k] = x; r[k] = Math.max(1 - CFG.perCap, Math.min(1 + CFG.perCap, x));
    }
    return { r: r, raw: raw };
  }
  function idx(r, w) { var s = 0; for (var k in w) s += ((r[k] || 1) - 1) * w[k]; return 1 + s; }
  function cap(x) { return Math.max(1 - CFG.cap, Math.min(1 + CFG.cap, x)); }
  function calc(v, B) {
    var q = ratios(v, B), m = idx(q.r, CFG.mep), out = { mci: cap(idx(q.r, CFG.w)), mep: cap(m), st: {}, ratio: q.raw };
    for (var s in CFG.st) { var b = idx(q.r, CFG.st[s]); out.st[s] = cap((1 - CFG.mepRatio) * b + CFG.mepRatio * m); }
    return out;
  }
  var SRCL = {
    "HRC%3DF": ["鉄鋼（熱延コイル先物）", "ドル/t"], "NUE": ["鉄鋼（米鉄鋼株・代替）", "ドル"],
    "LBR%3DF": ["木材（先物）", "ドル"], "LB%3DF": ["木材（先物）", "ドル"], "WOOD": ["木材（ETF・代替）", "ドル"],
    "MOF-JGB10Y": ["長期金利（日本10年国債）", "%"]
  };
  window.MCI = {
    CFG: CFG, LABEL: LABEL, calc: calc,
    load: function () {
      return fetch("/data/latest.json?ts=" + Math.floor(Date.now() / 36e5)).then(function (r) { return r.json(); }).then(function (d) {
        var cur = d.currentValues || {}, B = null;
        if (d.sources && d.baseValues && Object.keys(CFG.base).every(function (k) { return d.baseValues[k] != null; })) B = d.baseValues;
        var res = calc(cur, B);
        res.date = d.fetchDate; res.cur = cur; res.base = B || CFG.base;
        res.label = {}; Object.keys(LABEL).forEach(function (k) { res.label[k] = (d.sources && SRCL[d.sources[k]]) || LABEL[k]; });
        res.hist = (d.history30d || []).map(function (h) { return { date: h.date, mci: calc(h, B).mci, v: h }; });
        return res;
      });
    },
    spark: function (vals, w, h, color) {
      if (!vals.length) return "";
      var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals), rg = (mx - mn) || 1;
      var pts = vals.map(function (v, i) { return (i * w / (vals.length - 1 || 1)).toFixed(1) + "," + (h - 4 - (v - mn) / rg * (h - 8)).toFixed(1); }).join(" ");
      return '<svg viewBox="0 0 ' + w + " " + h + '" preserveAspectRatio="none"><polyline fill="none" stroke="' + (color || "#111") + '" stroke-width="2.5" stroke-linejoin="round" points="' + pts + '"/></svg>';
    }
  };
})();
