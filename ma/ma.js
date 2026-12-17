/* M&A EXCHANGE フロント共通 */
var MA = (function () {
  var API = "https://develop-api.115en.com";
  var IND = ["訪問看護", "訪問介護", "通所介護", "有料老人ホーム", "サ高住", "グループホーム", "クリニック・医療法人", "薬局", "障害福祉", "保育", "建設・不動産", "飲食", "小売", "IT・Web", "製造", "その他"];
  var PREF = ["北海道", "青森県", "岩手県", "宮城県", "秋田県", "山形県", "福島県", "茨城県", "栃木県", "群馬県", "埼玉県", "千葉県", "東京都", "神奈川県", "新潟県", "富山県", "石川県", "福井県", "山梨県", "長野県", "岐阜県", "静岡県", "愛知県", "三重県", "滋賀県", "京都府", "大阪府", "兵庫県", "奈良県", "和歌山県", "鳥取県", "島根県", "岡山県", "広島県", "山口県", "徳島県", "香川県", "愛媛県", "高知県", "福岡県", "佐賀県", "長崎県", "熊本県", "大分県", "宮崎県", "鹿児島県", "沖縄県", "海外"];
  var SALES = ["〜5,000万円", "5,000万〜1億円", "1億〜3億円", "3億〜10億円", "10億円〜"];
  var PROFIT = ["赤字", "〜500万円", "500万〜2,000万円", "2,000万〜5,000万円", "5,000万円〜"];
  var STAFF = ["〜10人", "10〜20人", "20〜50人", "50〜100人", "100人〜"];
  var DEAL = ["株式譲渡", "事業譲渡", "資産の譲渡", "運営承継", "承継（医療法人）", "まだ決めていない"];
  var BUDGET = ["〜3,000万円", "3,000万〜1億円", "1億〜3億円", "3億〜10億円", "10億円〜"];
  var ST = { REVIEW: "審査中", NEED_FIX: "差戻し（修正して再提出）", APPROVED: "承認（掲載準備中）", PUBLISHED: "掲載中", WITHDRAWN: "取下げ", REJECTED: "掲載不可", VERIFIED: "確認済み", NEW: "受付", SELLER_ASKED: "売り手に確認中", DECLINED: "見送り" };
  function tok() { try { return localStorage.getItem("tamj_session") || ""; } catch (_) { return ""; } }
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function call(m, p, body) {
    var h = { "Content-Type": "application/json" }, t = tok();
    if (t) h.Authorization = "Bearer " + t;
    return fetch(API + p, { method: m, headers: h, body: body ? JSON.stringify(body) : undefined }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { j._status = r.status; return j; });
    });
  }
  function opts(a, sel, ph) { return (ph ? '<option value="">' + ph + "</option>" : "") + a.map(function (x) { return "<option" + (x === sel ? " selected" : "") + ">" + esc(x) + "</option>"; }).join(""); }
  function loginBox(msg) {
    var b = encodeURIComponent(location.pathname + location.search);
    return '<div class="card" style="max-width:560px"><span class="n">LOGIN</span><h3>' + (msg || "会員登録（無料）とログインが必要") + '</h3><p>develop.115en.com の会員でログインすると登録できる。</p>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><a class="btn a" href="/register.html?return=' + b + '">会員登録（無料）</a><a class="btn o" href="/login.html?return=' + b + '">ログイン</a></div></div>';
  }
  var ERR = { missing: "未入力の必須項目があります", bad_corporate_no: "法人番号が正しくありません（13桁）", consent_required: "確認事項にチェックしてください", too_many: "登録の上限に達しています", locked: "審査が進んでいるため変更できません。お問い合わせください", bad_type: "PDF・CSV・Excel・JPG・PNGのみ", too_large: "1ファイル4MBまで", login_required: "ログインが必要です", email_unverified: "メールアドレスの確認が済んでいません。届いた確認メールのリンクを開いてください", buyer_required: "先に買い手の登録が必要です", not_configured: "法人番号の照会は準備中です。手で入力してください", not_found: "該当する法人が見つかりません", nta_error: "国税庁の照会に失敗しました。時間をおいて再度お試しください", nta_unreachable: "国税庁の照会に失敗しました。時間をおいて再度お試しください" };
  function err(j) { if (j.error === "too_large" && j.max_mb) return "1ファイル" + j.max_mb + "MBまで"; return ERR[j.error] || "送信できませんでした（" + (j.error || j._status) + "）"; }
  function card(x) {
    return '<a class="card rv in" href="/ma/deal.html?id=' + encodeURIComponent(x.id) + '"><div style="display:flex;gap:6px;flex-wrap:wrap">' + (x.demo ? '<span class="demo">DEMO</span>' : "") + '<span class="tag">' + esc(x.deal) + '</span>' + (x.mode === "QUICK EXIT" ? '<span class="tag k">QUICK EXIT</span>' : "") + "</div>" +
      "<h3>" + esc(x.industry) + "｜" + esc(x.pref) + "</h3><p>" + esc(x.summary) + '</p><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"><span class="chip">売上 <b>' + esc(x.sales) + '</b></span><span class="chip">営業利益 <b>' + esc(x.profit) + '</b></span><span class="chip">希望 <b>' + esc(x.price) + "</b></span></div>" +
      '<span class="go">' + (x.deadline ? "募集期限 " + esc(x.deadline) : "詳細") + "</span></a>";
  }
  return { API: API, IND: IND, PREF: PREF, SALES: SALES, PROFIT: PROFIT, STAFF: STAFF, DEAL: DEAL, BUDGET: BUDGET, ST: ST, tok: tok, esc: esc, call: call, opts: opts, loginBox: loginBox, err: err, card: card };
})();

/* 法人番号 → 国税庁の公表データで商号・所在地を入れる（会員のみ） */
(function () {
  function wire() {
    document.querySelectorAll('input[name="corporate_no"]').forEach(function (inp) {
      if (inp.dataset.wired) return; inp.dataset.wired = "1";
      var f = inp.form, b = document.createElement("button"), msg = document.createElement("div");
      b.type = "button"; b.className = "btn o sm"; b.textContent = "国税庁から取得"; b.style.marginTop = "8px";
      msg.className = "muted"; msg.style.cssText = "font-size:12px;margin-top:6px";
      inp.parentNode.appendChild(b); inp.parentNode.appendChild(msg);
      b.onclick = function () {
        var no = inp.value.replace(/\D/g, "");
        if (no.length !== 13) { msg.textContent = "13桁の法人番号を入れてください"; return; }
        b.disabled = true; msg.textContent = "照会中…";
        MA.call("GET", "/api/ma/corp?number=" + no).then(function (j) {
          b.disabled = false;
          if (!j.ok) { msg.textContent = MA.err(j); return; }
          var nm = f.elements.company_name || f.elements.org_name; if (nm) nm.value = j.name;
          if (f.elements.address && j.address) f.elements.address.value = j.address;
          msg.textContent = (j.closed ? "【閉鎖済みの法人です】" : "") + j.name + "／" + j.address + "（出典：" + j.source + "）";
        });
      };
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire); else wire();
  setTimeout(wire, 800);
})();
