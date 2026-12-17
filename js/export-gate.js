/* ツールは登録なしで使える。印刷・PDF・CSVの保存（印刷画面・ダウンロード）だけ会員登録（無料）を求める。
   使い方：<script src="/js/export-gate.js"></script> をツールのページに置く（auth.js より前でも後でもよい） */
(function () {
  function g(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }
  function member() { return g("tamj_admin") === "1" || !!g("tamj_session"); }
  function back() { return encodeURIComponent(location.pathname + location.search); }
  function modal() {
    if (document.getElementById("xg")) return;
    var d = document.createElement("div"); d.id = "xg";
    d.innerHTML = '<div class="bx" role="dialog" aria-modal="true"><h3>印刷・保存は会員登録（無料）</h3>' +
      '<p>試算はこのまま使えます。結果の印刷・PDF・CSVの保存には、会員登録（無料）とログインが必要です。入力した内容はこのブラウザに残ります。</p>' +
      '<div class="r"><a class="btn a" href="/register.html?return=' + back() + '">会員登録（無料）</a><a class="btn o" href="/login.html?return=' + back() + '">ログイン</a></div>' +
      '<button class="x" type="button">閉じて試算を続ける</button></div>';
    if (!document.querySelector('link[href*="site.css"]')) {
      var s = document.createElement("style");
      s.textContent = '#xg{position:fixed;inset:0;z-index:99999;background:rgba(17,17,17,.55);display:flex;align-items:center;justify-content:center;padding:20px;font-family:"Archivo","Zen Kaku Gothic New",sans-serif}#xg .bx{background:#fff;border:2px solid #111;border-radius:20px;max-width:440px;width:100%;padding:28px;box-shadow:10px 10px 0 #ff500b}#xg h3{margin:0 0 8px;font-size:20px}#xg p{margin:0 0 18px;font-size:14px;color:#555;line-height:1.8}#xg .r{display:flex;gap:8px;flex-wrap:wrap}#xg .btn{display:inline-flex;align-items:center;text-decoration:none;font-weight:700;font-size:14px;padding:11px 18px;border-radius:999px;border:2px solid #111}#xg .btn.a{background:#ff500b;border-color:#ff500b;color:#fff}#xg .btn.o{background:#fff;color:#111}#xg .x{margin-top:12px;background:none;border:0;color:#777;font-size:13px;cursor:pointer;text-decoration:underline}';
      document.head.appendChild(s);
    }
    d.querySelector(".x").onclick = function () { d.remove(); };
    d.addEventListener("click", function (e) { if (e.target === d) d.remove(); });
    document.body.appendChild(d);
  }
  function noop() {}
  var dummy = new Proxy(noop, { get: function () { return dummy; }, apply: function () { return dummy; }, set: function () { return true; } });

  var _print = window.print.bind(window);
  window.print = function () { if (member()) return _print(); modal(); };
  var _open = window.open;
  window.open = function (u) {
    var s = String(u == null ? "" : u);
    if (!member() && (s === "" || s === "about:blank" || s.indexOf("blob:") === 0)) { modal(); return dummy; }
    return _open.apply(window, arguments);
  };
  var _click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.hasAttribute("download") && !member()) { modal(); return; }
    return _click.apply(this, arguments);
  };
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[download]");
    if (a && !member()) { e.preventDefault(); e.stopPropagation(); modal(); }
  }, true);
  window.tamjExportGate = { member: member, show: modal };
})();
