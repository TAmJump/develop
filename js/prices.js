/* MCIが効くモノの値段 — 2000 / 2010 / 2020 / いま / 2030（試算）
   2030年は「2020年→いまの年平均上昇率の半分」で延ばした試算（予測ではない）。住宅ローンは金利シナリオ。 */
(function () {
  var I = {
    mansion: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M10 44V8l14-4v40"/><path d="M24 14h14v30"/><path d="M6 44h36"/><path d="M15 13h4M15 20h4M15 27h4M15 34h4M29 21h4M29 28h4M29 35h4"/></svg>',
    house: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 22 24 6l19 16"/><path d="M10 18v24h28V18"/><path d="M20 42V30h8v12"/><path d="M33 11V6h4v8"/></svg>',
    gas: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8 42V8a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v34"/><path d="M5 42h26"/><path d="M12 11h12v9H12z"/><path d="M28 18h5a3 3 0 0 1 3 3v12a3 3 0 0 0 6 0V16l-5-6"/></svg>',
    copper: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M17 4v9M31 4v9"/><path d="M11 13h26v7a13 13 0 0 1-26 0z"/><path d="M24 33v5a6 6 0 0 0 6 6h12"/></svg>',
    loan: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="24" cy="24" r="19"/><path d="m16 13 8 11 8-11"/><path d="M24 24v13M17 26h14M17 32h14"/></svg>'
  };
  var Y = ["2000", "2010", "2020", "いま", "2030"];
  var ERA = ["デフレの底", "リーマン後・円高", "コロナ・超低金利", "円安・金利上昇・人手不足", "試算"];
  var D = [
    { k: "mansion", n: "新築マンション", s: "首都圏・1戸あたり平均", u: "万円", f: 0,
      v: [4034, 4716, 6083, 9182], nowY: 2025, nowL: "2025年平均",
      t: ["郊外で大量供給。価格は横ばい", "リーマン後の停滞。4,000万円台が続く", "コロナでも上昇。バブル期の水準に並ぶ", "過去最高。東京23区は1億3,613万円"],
      src: "不動産経済研究所「首都圏 新築分譲マンション市場動向」" },
    { k: "house", n: "一戸建て（注文住宅）", s: "全国平均・建物の建設費（土地は含まない）", u: "万円", f: 0,
      v: [2500, 2800, 3534, 3932], nowY: 2024, nowL: "2024年度", approx: [1, 1, 0, 0],
      t: ["延床120㎡ほどの目安", "延床120㎡ほどの目安", "7年連続の上昇", "資材・人件費の上昇で最高額"],
      src: "住宅金融支援機構「フラット35利用者調査」ほか（2000・2010年は約）" },
    { k: "gas", n: "レギュラーガソリン", s: "1リットル・全国平均", u: "円", f: 1,
      v: [100, 125.8, 150.1, 169.9], nowY: 2026, nowL: "2026年11月", approx: [1, 0, 0, 0],
      t: ["2000年春まで100円以下", "2010年1月", "2020年1月。直後にコロナで急落", "暫定税率は2025年末に廃止。補助金で170円程度"],
      src: "資源エネルギー庁「石油製品価格調査」" },
    { k: "copper", n: "銅（電線・エアコン配管）", s: "国内の銅建値・1トンあたり（年平均）", u: "万円", f: 1,
      v: [23.4, 70.4, 70.0, 223.2], nowY: 2026, nowL: "2026年1〜11月",
      t: ["電線の材料はまだ安い", "新興国の需要で3倍に", "コロナで横ばい", "AI・データセンター需要。9月に国際価格が史上最高値"],
      src: "国内電気銅建値（月平均の年平均）" },
    { k: "loan", n: "住宅ローンの毎月返済", s: "3,000万円・35年・全期間固定", u: "円", f: 0,
      v: [111310, 108377, 84406, 130147], nowY: 2026, nowL: "2026年12月",
      t: ["公庫 年2.75%", "フラット35 年2.57%", "フラット35 年0.98%", "フラット35 年3.85%。政策金利は1%に"],
      fut: 134638, futT: "年4.10%に上がった場合",
      src: "住宅金融公庫・フラット35の金利から元利均等で計算" }
  ];
  function fut(d) {
    if (d.fut) return d.fut;
    var g = Math.pow(d.v[3] / d.v[2], 1 / (d.nowY - 2020)) - 1;
    return d.v[3] * Math.pow(1 + g / 2, 2030 - d.nowY);
  }
  function fmt(x, f) {
    if (x >= 10000 && f === 0) { var m = Math.round(x); return m.toLocaleString("ja-JP"); }
    return (f ? (Math.round(x * 10) / 10).toLocaleString("ja-JP", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : Math.round(x).toLocaleString("ja-JP"));
  }
  function panel(d) {
    var all = d.v.concat([fut(d)]), mx = Math.max.apply(null, all), mult = d.v[3] / d.v[0];
    var h = '<div class="pt-head"><div class="ic">' + I[d.k] + '</div><div><h3>' + d.n + '</h3><p>' + d.s + '</p></div>' +
      '<div class="x"><b>×' + mult.toFixed(1) + '</b><span>2000年 → いま</span></div></div><div class="pt-row">';
    all.forEach(function (v, i) {
      var cls = i === 3 ? " now" : i === 4 ? " fut" : "";
      var approx = d.approx && d.approx[i] ? "約" : "";
      var tp = i < 4 ? d.t[i] : (d.futT || "上昇のペースが半分になった場合");
      var yl = i === 3 ? "いま<small>" + d.nowL + "</small>" : i === 4 ? "2030<small>試算</small>" : Y[i] + "<small>" + ERA[i] + "</small>";
      h += '<div class="yr' + cls + '"><div class="val">' + approx + fmt(v, d.f) + '<small>' + d.u + '</small></div>' +
        '<div class="bar" data-h="' + Math.max(6, v / mx * 100).toFixed(1) + '"></div><div class="y">' + yl + '</div><div class="tp">' + tp + '</div></div>';
    });
    h += '</div><div class="pt-foot">出典：' + d.src + '。2030年は' + (d.fut ? "金利が上がった場合の計算" : "2020年からいままでの年平均上昇率の半分で延ばした試算で、予測ではない") + '。</div>';
    return h;
  }
  function grow(root) {
    var mob = matchMedia("(max-width:760px)").matches;
    root.querySelectorAll(".yr .bar").forEach(function (b) { if (mob) { b.style.width = b.dataset.h + "%"; } else { b.style.height = (b.dataset.h * 1.6) + "px"; } });
  }
  window.PRICES = {
    data: D, icons: I,
    mount: function (el) {
      var tabs = document.createElement("div"); tabs.className = "pt-tabs";
      var box = document.createElement("div"); box.className = "pt";
      D.forEach(function (d, i) {
        var b = document.createElement("button"); b.type = "button"; b.className = "pt-tab" + (i ? "" : " on");
        b.innerHTML = I[d.k] + d.n.replace(/（.*）/, ""); b.onclick = function () { show(i); };
        tabs.appendChild(b);
      });
      el.appendChild(tabs); el.appendChild(box);
      var seen = false;
      function show(i) {
        tabs.querySelectorAll(".pt-tab").forEach(function (b, j) { b.classList.toggle("on", i === j); });
        box.innerHTML = panel(D[i]);
        if (seen) requestAnimationFrame(function () { requestAnimationFrame(function () { grow(box); }); });
      }
      show(0);
      var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting && !seen) { seen = true; grow(box); } }); }, { threshold: .25 });
      io.observe(box);
    }
  };
})();
