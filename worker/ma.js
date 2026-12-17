/**
 * M&A EXCHANGE（P1：匿名一覧・売り手／買い手の登録・資料の手動取込・審査・架空案件デモ）
 *
 * 公開:
 *   GET  /api/ma/listings            匿名一覧（架空案件＋公開ゲートONのときだけ審査済み案件）
 *   GET  /api/ma/listing?id=          匿名詳細
 * 会員（develop.115en.com の会員ログイン。Authorization: Bearer <tamj_session>）:
 *   GET  /api/ma/me                  自分の登録・状況
 *   GET  /api/ma/my-listing?id=       自分の売り手登録（差戻し後の修正用）
 *   POST /api/ma/seller              売り手の登録（新規／差戻し後の再提出）
 *   POST /api/ma/doc                 資料のアップロード（base64・1件 4MBまで）
 *   POST /api/ma/buyer               買い手の登録
 *   POST /api/ma/request             案件の詳細を希望（非拘束の関心表明）
 * 管理（/admin のCookie）:
 *   GET  /admin/ma                   審査画面
 *   GET  /admin/api/ma/list
 *   GET  /admin/api/ma/listing?id=
 *   GET  /admin/api/ma/doc?id=
 *   POST /admin/api/ma/listing/status {id,status,note,pub}
 *   POST /admin/api/ma/buyer/status   {id,status,note}
 *   POST /admin/api/ma/request/status {id,status,note}
 *   POST /admin/api/ma/gate           {enabled}
 *
 * 法務承認前は公開ゲートOFF（既定）。OFFの間は実案件を一覧に出さない。架空案件だけを表示する。
 */

const LISTING_STATUSES = ["REVIEW", "NEED_FIX", "APPROVED", "PUBLISHED", "WITHDRAWN", "REJECTED"];
const BUYER_STATUSES = ["REVIEW", "VERIFIED", "NEED_FIX", "REJECTED"];
const REQUEST_STATUSES = ["NEW", "SELLER_ASKED", "APPROVED", "DECLINED"];
const DOC_TYPES = { "application/pdf": "pdf", "text/csv": "csv", "image/jpeg": "jpg", "image/png": "png", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx", "application/vnd.ms-excel": "xls" };
const DOC_MAX = 4 * 1024 * 1024;

const DEMO = [
  { id: "DEMO-001", demo: true, industry: "訪問看護", pref: "東京都", deal: "株式譲渡", mode: "条件を出して募集", sales: "1億〜3億円", profit: "500万〜2,000万円", staff: "20〜50人", price: "4,500万円", deadline: "2027-02-26",
    summary: "看護師18名・リハ職4名。利用者の約6割が医療保険。代表の引退に伴う譲渡。全職員の雇用継続が条件。", cond: ["雇用の継続", "経営者保証の解除", "引継ぎ3か月"] },
  { id: "DEMO-002", demo: true, industry: "グループホーム", pref: "神奈川県", deal: "事業譲渡", mode: "条件を出して募集", sales: "1億〜3億円", profit: "2,000万〜5,000万円", staff: "20〜50人", price: "1億2,000万円", deadline: "2027-03-31",
    summary: "2ユニット18名、稼働率95%以上。建物は賃借（残り12年）。医療連携体制加算あり。", cond: ["雇用の継続", "賃貸借の引継ぎ"] },
  { id: "DEMO-003", demo: true, industry: "通所介護", pref: "千葉県", deal: "株式譲渡", mode: "QUICK EXIT", sales: "5,000万〜1億円", profit: "赤字", staff: "10〜20人", price: "相談", deadline: "2027-01-29",
    summary: "定員30名・稼働率60%。送迎車4台。赤字だが立地と人員は残る。事業の撤退に伴う短期の募集。", cond: ["早期の引継ぎ", "設備の一括譲渡"] },
  { id: "DEMO-004", demo: true, industry: "クリニック・医療法人", pref: "埼玉県", deal: "承継（医療法人）", mode: "条件を出して募集", sales: "1億〜3億円", profit: "2,000万〜5,000万円", staff: "10〜20人", price: "相談", deadline: "2027-04-30",
    summary: "内科・在宅医療。駅徒歩5分のテナント。院長の引退に伴う承継。出資持分なし医療法人。", cond: ["医師の確保", "職員の雇用継続"] },
  { id: "DEMO-005", demo: true, industry: "建設・不動産", pref: "大阪府", deal: "株式譲渡", mode: "条件を出して募集", sales: "3億〜10億円", profit: "2,000万〜5,000万円", staff: "20〜50人", price: "2億円", deadline: "2027-03-31",
    summary: "内装・設備工事。医療・介護施設の改修が売上の4割。建設業許可（一般）あり。", cond: ["雇用の継続", "許認可の維持"] },
  { id: "DEMO-006", demo: true, industry: "有料老人ホーム", pref: "北海道", deal: "運営承継", mode: "条件を出して募集", sales: "1億〜3億円", profit: "〜500万円", staff: "20〜50人", price: "相談", deadline: "2027-05-31",
    summary: "住宅型40室。建物オーナーは別。運営会社の交代を募集。訪問介護を併設。", cond: ["入居者の継続", "職員の雇用継続"] },
];

function gid(p) { const a = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; let s = ""; for (const x of crypto.getRandomValues(new Uint8Array(8))) s += a[x % a.length]; return p + "-" + s; }
const now = () => new Date().toISOString();
const S = (v, n) => String(v == null ? "" : v).trim().slice(0, n || 200);
const N = (v) => { const x = Number(String(v == null ? "" : v).replace(/[,，\s]/g, "")); return isFinite(x) ? Math.round(x) : null; };

async function ensure(env) {
  if (!env.DB || ensure.done) return;
  const q = [
    "CREATE TABLE IF NOT EXISTS ma_settings (key TEXT PRIMARY KEY, value TEXT)",
    `CREATE TABLE IF NOT EXISTS ma_listings (id TEXT PRIMARY KEY, member_id TEXT, member_email TEXT, status TEXT NOT NULL, version INTEGER DEFAULT 1,
      corporate_no TEXT, company_name TEXT, address TEXT, rep_name TEXT, contact_name TEXT, contact_role TEXT, authority TEXT, phone TEXT,
      deal TEXT, mode TEXT, price_hope TEXT, price_min TEXT, deadline TEXT, cond_json TEXT,
      industry TEXT, pref TEXT, sales_band TEXT, profit_band TEXT, staff_band TEXT, summary TEXT, notes TEXT, fin_json TEXT,
      pub_json TEXT, review_note TEXT, consent_at TEXT, created_at TEXT, updated_at TEXT, published_at TEXT)`,
    "CREATE INDEX IF NOT EXISTS ma_listings_member ON ma_listings(member_id)",
    "CREATE INDEX IF NOT EXISTS ma_listings_status ON ma_listings(status)",
    `CREATE TABLE IF NOT EXISTS ma_docs (id TEXT PRIMARY KEY, listing_id TEXT NOT NULL, member_id TEXT, name TEXT, mime TEXT, size INTEGER, sha256 TEXT, data TEXT, created_at TEXT)`,
    "CREATE INDEX IF NOT EXISTS ma_docs_listing ON ma_docs(listing_id)",
    `CREATE TABLE IF NOT EXISTS ma_buyers (id TEXT PRIMARY KEY, member_id TEXT UNIQUE, member_email TEXT, status TEXT NOT NULL, kind TEXT, org_name TEXT, corporate_no TEXT,
      contact_name TEXT, phone TEXT, budget TEXT, industries TEXT, prefs TEXT, purpose TEXT, funding TEXT, notes TEXT, review_note TEXT, consent_at TEXT, created_at TEXT, updated_at TEXT)`,
    `CREATE TABLE IF NOT EXISTS ma_requests (id TEXT PRIMARY KEY, listing_id TEXT NOT NULL, member_id TEXT, buyer_id TEXT, message TEXT, status TEXT NOT NULL, review_note TEXT, created_at TEXT, updated_at TEXT, UNIQUE(listing_id, member_id))`,
    "CREATE TABLE IF NOT EXISTS ma_log (id INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT, action TEXT, target TEXT, detail TEXT, at TEXT)",
  ];
  for (const s of q) await env.DB.prepare(s).run();
  ensure.done = true;
}
async function log(env, actor, action, target, detail) {
  try { await env.DB.prepare("INSERT INTO ma_log (actor,action,target,detail,at) VALUES (?,?,?,?,?)").bind(actor, action, target, S(detail, 500), now()).run(); } catch (_) {}
}
async function gateOn(env) {
  const r = await env.DB.prepare("SELECT value FROM ma_settings WHERE key='public_enabled'").first();
  return !!(r && r.value === "1");
}

// 法人番号（13桁）のチェックデジット
function corpNoOk(s) {
  if (!/^\d{13}$/.test(s)) return false;
  const d = s.split("").map(Number), body = d.slice(1); let sum = 0;
  for (let i = 0; i < 12; i++) sum += body[11 - i] * (i % 2 === 0 ? 1 : 2);
  return d[0] === 9 - (sum % 9);
}

async function member(req, env) {
  const a = req.headers.get("Authorization") || "";
  const tok = a.startsWith("Bearer ") ? a.slice(7) : "";
  if (!tok || !env.MEMBER_DB) return null;
  try {
    return await env.MEMBER_DB.prepare(
      "SELECT u.id, u.email, u.name, u.email_verified FROM sessions s JOIN users u ON s.user_id=u.id WHERE s.id=? AND s.expires_at > datetime('now')"
    ).bind(tok).first();
  } catch (_) { return null; }
}

function pubOf(r) {
  let p = {};
  try { p = JSON.parse(r.pub_json || "{}"); } catch (_) {}
  let cond = [];
  try { cond = JSON.parse(r.cond_json || "[]"); } catch (_) {}
  return {
    id: r.id, demo: false, industry: p.industry || r.industry, pref: p.pref || r.pref, deal: p.deal || r.deal, mode: p.mode || r.mode,
    sales: p.sales || r.sales_band, profit: p.profit || r.profit_band, staff: p.staff || r.staff_band,
    price: p.price || r.price_hope || "相談", deadline: p.deadline || r.deadline || "", summary: p.summary || r.summary, cond: p.cond || cond,
    updated: (r.published_at || r.updated_at || "").slice(0, 10),
  };
}

export async function handleMa(req, env, path, m, json, sendMail) {
  if (!env.DB) return json({ error: "no_db" }, 500, req);
  await ensure(env);

  if (m === "GET" && path === "/api/ma/listings") {
    const gate = await gateOn(env);
    let items = DEMO.slice();
    if (gate) {
      const r = await env.DB.prepare("SELECT * FROM ma_listings WHERE status='PUBLISHED' ORDER BY published_at DESC LIMIT 200").all();
      items = (r.results || []).map(pubOf).concat(items);
    }
    return json({ ok: true, gate, items }, 200, req);
  }
  if (m === "GET" && path === "/api/ma/listing") {
    const id = new URL(req.url).searchParams.get("id") || "";
    const d = DEMO.find((x) => x.id === id);
    if (d) return json({ ok: true, item: d }, 200, req);
    if (!(await gateOn(env))) return json({ error: "not_found" }, 404, req);
    const r = await env.DB.prepare("SELECT * FROM ma_listings WHERE id=? AND status='PUBLISHED'").bind(id).first();
    if (!r) return json({ error: "not_found" }, 404, req);
    return json({ ok: true, item: pubOf(r) }, 200, req);
  }

  // ---- 会員 ----
  const u = await member(req, env);
  if (!u) return json({ error: "login_required" }, 401, req);
  if (!u.email_verified) return json({ error: "email_unverified" }, 403, req);

  // 法人番号 → 商号・所在地（国税庁 法人番号システム Web-API Ver.4）
  if (m === "GET" && path === "/api/ma/corp") {
    const no = (new URL(req.url).searchParams.get("number") || "").replace(/\D/g, "");
    if (!corpNoOk(no)) return json({ error: "bad_corporate_no" }, 422, req);
    if (!env.NTA_APP_ID) return json({ error: "not_configured" }, 503, req);
    try {
      const r = await fetch(`https://api.houjin-bangou.nta.go.jp/4/num?id=${encodeURIComponent(env.NTA_APP_ID)}&number=${no}&type=12&history=0`, { cf: { cacheTtl: 86400 } });
      if (!r.ok) return json({ error: "nta_error", status: r.status }, 502, req);
      const x = await r.text();
      const t = (k) => { const mm = x.match(new RegExp("<" + k + ">([^<]*)</" + k + ">")); return mm ? mm[1].trim() : ""; };
      const ent = (v) => v.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
      if (!t("corporateNumber")) return json({ error: "not_found" }, 404, req);
      return json({ ok: true, corporate_no: no, name: ent(t("name")), furigana: ent(t("furigana")),
        address: ent(t("prefectureName") + t("cityName") + t("streetNumber")), post_code: t("postCode"),
        closed: !!t("closeDate"), close_date: t("closeDate"), source: "国税庁 法人番号公表サイト" }, 200, req);
    } catch (e) { return json({ error: "nta_unreachable" }, 502, req); }
  }

  if (m === "GET" && path === "/api/ma/me") {
    const ls = await env.DB.prepare("SELECT id,status,company_name,industry,pref,deal,review_note,created_at,updated_at FROM ma_listings WHERE member_id=? ORDER BY created_at DESC").bind(u.id).all();
    const docs = await env.DB.prepare("SELECT d.id,d.listing_id,d.name,d.size,d.created_at FROM ma_docs d JOIN ma_listings l ON d.listing_id=l.id WHERE l.member_id=? ORDER BY d.created_at").bind(u.id).all();
    const b = await env.DB.prepare("SELECT id,status,kind,org_name,corporate_no,contact_name,phone,budget,industries,prefs,purpose,funding,notes,review_note,updated_at FROM ma_buyers WHERE member_id=?").bind(u.id).first();
    const rq = await env.DB.prepare("SELECT id,listing_id,status,created_at FROM ma_requests WHERE member_id=? ORDER BY created_at DESC").bind(u.id).all();
    return json({ ok: true, member: { email: u.email, name: u.name }, listings: ls.results || [], docs: docs.results || [], buyer: b || null, requests: rq.results || [] }, 200, req);
  }

  if (m === "GET" && path === "/api/ma/my-listing") {
    const id = new URL(req.url).searchParams.get("id") || "";
    const r = await env.DB.prepare("SELECT * FROM ma_listings WHERE id=? AND member_id=?").bind(id, u.id).first();
    if (!r) return json({ error: "not_found" }, 404, req);
    delete r.pub_json; delete r.member_id;
    return json({ ok: true, item: r }, 200, req);
  }

  if (m === "POST" && path === "/api/ma/seller") {
    const b = await req.json().catch(() => ({}));
    const corp = S(b.corporate_no, 13).replace(/\D/g, "");
    const need = ["company_name", "address", "contact_name", "authority", "deal", "industry", "pref", "sales_band", "profit_band", "summary"];
    for (const k of need) if (!S(b[k])) return json({ error: "missing", field: k }, 422, req);
    if (corp && !corpNoOk(corp)) return json({ error: "bad_corporate_no" }, 422, req);
    if (!b.consent_authority || !b.consent_review) return json({ error: "consent_required" }, 422, req);
    const fin = Array.isArray(b.fin) ? b.fin.slice(0, 3).map((y) => ({ term: S(y.term, 20), sales: N(y.sales), op: N(y.op), ord: N(y.ord), net_assets: N(y.net_assets), debt: N(y.debt), cash: N(y.cash) })) : [];
    const cond = Array.isArray(b.cond) ? b.cond.slice(0, 12).map((x) => S(x, 40)) : [];
    const t = now();
    let id = S(b.id, 40);
    if (id) {
      const cur = await env.DB.prepare("SELECT id,status FROM ma_listings WHERE id=? AND member_id=?").bind(id, u.id).first();
      if (!cur) return json({ error: "not_found" }, 404, req);
      if (!["REVIEW", "NEED_FIX"].includes(cur.status)) return json({ error: "locked", status: cur.status }, 409, req);
      await env.DB.prepare(`UPDATE ma_listings SET status='REVIEW',version=version+1,corporate_no=?,company_name=?,address=?,rep_name=?,contact_name=?,contact_role=?,authority=?,phone=?,
        deal=?,mode=?,price_hope=?,price_min=?,deadline=?,cond_json=?,industry=?,pref=?,sales_band=?,profit_band=?,staff_band=?,summary=?,notes=?,fin_json=?,consent_at=?,updated_at=? WHERE id=?`)
        .bind(corp, S(b.company_name, 120), S(b.address, 200), S(b.rep_name, 60), S(b.contact_name, 60), S(b.contact_role, 60), S(b.authority, 40), S(b.phone, 30),
          S(b.deal, 40), S(b.mode, 40), S(b.price_hope, 40), S(b.price_min, 40), S(b.deadline, 20), JSON.stringify(cond), S(b.industry, 40), S(b.pref, 10), S(b.sales_band, 30), S(b.profit_band, 30), S(b.staff_band, 30),
          S(b.summary, 600), S(b.notes, 2000), JSON.stringify(fin), t, t, id).run();
      await log(env, u.email, "seller_update", id, "");
    } else {
      const cnt = await env.DB.prepare("SELECT COUNT(*) c FROM ma_listings WHERE member_id=? AND status IN ('REVIEW','NEED_FIX')").bind(u.id).first();
      if (cnt && cnt.c >= 5) return json({ error: "too_many" }, 429, req);
      id = gid("MA");
      await env.DB.prepare(`INSERT INTO ma_listings (id,member_id,member_email,status,corporate_no,company_name,address,rep_name,contact_name,contact_role,authority,phone,deal,mode,price_hope,price_min,deadline,cond_json,
        industry,pref,sales_band,profit_band,staff_band,summary,notes,fin_json,consent_at,created_at,updated_at) VALUES (?,?,?,'REVIEW',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .bind(id, u.id, u.email, corp, S(b.company_name, 120), S(b.address, 200), S(b.rep_name, 60), S(b.contact_name, 60), S(b.contact_role, 60), S(b.authority, 40), S(b.phone, 30),
          S(b.deal, 40), S(b.mode, 40), S(b.price_hope, 40), S(b.price_min, 40), S(b.deadline, 20), JSON.stringify(cond), S(b.industry, 40), S(b.pref, 10), S(b.sales_band, 30), S(b.profit_band, 30), S(b.staff_band, 30),
          S(b.summary, 600), S(b.notes, 2000), JSON.stringify(fin), t, t, t).run();
      await log(env, u.email, "seller_create", id, S(b.company_name, 120));
    }
    if (env.NOTIFY_TO) await sendMail(env, { to: env.NOTIFY_TO, subject: `[M&A EXCHANGE] 売り手の登録 ${id}`, text: `売り手の登録がありました。\n${id}\n${S(b.company_name, 120)}（${S(b.industry)}・${S(b.pref)}）\n登録者：${u.email}\n\n審査：https://develop-api.115en.com/admin/ma` });
    return json({ ok: true, id }, 200, req);
  }

  if (m === "POST" && path === "/api/ma/doc") {
    const b = await req.json().catch(() => ({}));
    const lid = S(b.listing_id, 40);
    const l = await env.DB.prepare("SELECT id,status FROM ma_listings WHERE id=? AND member_id=?").bind(lid, u.id).first();
    if (!l) return json({ error: "not_found" }, 404, req);
    if (!["REVIEW", "NEED_FIX"].includes(l.status)) return json({ error: "locked" }, 409, req);
    const mime = S(b.mime, 120);
    if (!DOC_TYPES[mime]) return json({ error: "bad_type" }, 422, req);
    const data = String(b.data || "").replace(/^data:[^,]*,/, "");
    const size = Math.floor(data.length * 3 / 4);
    // D1 は1行2MBまで（base64で膨らむため実質1.4MB）。R2 があれば 4MB まで
    const max = env.MA_DOCS ? DOC_MAX : 1400 * 1024;
    if (!data || size > max) return json({ error: "too_large", max_mb: Math.round(max / 104857.6) / 10 }, 413, req);
    const c = await env.DB.prepare("SELECT COUNT(*) c FROM ma_docs WHERE listing_id=?").bind(lid).first();
    if (c && c.c >= 10) return json({ error: "too_many" }, 429, req);
    const bin = Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0));
    const h = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bin))].map((x) => x.toString(16).padStart(2, "0")).join("");
    const id = gid("DOC");
    // 専用ストレージ（R2: MA_DOCS）があればそこへ。無ければ D1 に保存
    let stored = data;
    if (env.MA_DOCS) {
      const key = `ma/${lid}/${id}`;
      await env.MA_DOCS.put(key, bin, { httpMetadata: { contentType: mime }, customMetadata: { sha256: h, listing: lid } });
      stored = "r2:" + key;
    }
    await env.DB.prepare("INSERT INTO ma_docs (id,listing_id,member_id,name,mime,size,sha256,data,created_at) VALUES (?,?,?,?,?,?,?,?,?)")
      .bind(id, lid, u.id, S(b.name, 120), mime, bin.length, h, stored, now()).run();
    await log(env, u.email, "doc_upload", lid, S(b.name, 120));
    return json({ ok: true, id, sha256: h }, 200, req);
  }

  if (m === "POST" && path === "/api/ma/buyer") {
    const b = await req.json().catch(() => ({}));
    for (const k of ["kind", "contact_name", "budget", "purpose", "funding"]) if (!S(b[k])) return json({ error: "missing", field: k }, 422, req);
    if (b.kind === "法人" && !S(b.org_name)) return json({ error: "missing", field: "org_name" }, 422, req);
    const corp = S(b.corporate_no, 13).replace(/\D/g, "");
    if (corp && !corpNoOk(corp)) return json({ error: "bad_corporate_no" }, 422, req);
    if (!b.consent) return json({ error: "consent_required" }, 422, req);
    const t = now(), cur = await env.DB.prepare("SELECT id FROM ma_buyers WHERE member_id=?").bind(u.id).first();
    const vals = [S(b.kind, 10), S(b.org_name, 120), corp, S(b.contact_name, 60), S(b.phone, 30), S(b.budget, 40), S(b.industries, 300), S(b.prefs, 300), S(b.purpose, 800), S(b.funding, 60), S(b.notes, 1500)];
    let id;
    if (cur) {
      id = cur.id;
      await env.DB.prepare("UPDATE ma_buyers SET status='REVIEW',kind=?,org_name=?,corporate_no=?,contact_name=?,phone=?,budget=?,industries=?,prefs=?,purpose=?,funding=?,notes=?,consent_at=?,updated_at=? WHERE id=?").bind(...vals, t, t, id).run();
    } else {
      id = gid("BY");
      await env.DB.prepare("INSERT INTO ma_buyers (id,member_id,member_email,status,kind,org_name,corporate_no,contact_name,phone,budget,industries,prefs,purpose,funding,notes,consent_at,created_at,updated_at) VALUES (?,?,?,'REVIEW',?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
        .bind(id, u.id, u.email, ...vals, t, t, t).run();
    }
    await log(env, u.email, "buyer_save", id, vals[1] || vals[3]);
    if (env.NOTIFY_TO) await sendMail(env, { to: env.NOTIFY_TO, subject: `[M&A EXCHANGE] 買い手の登録 ${id}`, text: `買い手の登録がありました。\n${id}\n${vals[1] || vals[3]}（予算：${vals[5]}）\n登録者：${u.email}\n\n審査：https://develop-api.115en.com/admin/ma` });
    return json({ ok: true, id }, 200, req);
  }

  if (m === "POST" && path === "/api/ma/request") {
    const b = await req.json().catch(() => ({}));
    const lid = S(b.listing_id, 40);
    const buyer = await env.DB.prepare("SELECT id,status FROM ma_buyers WHERE member_id=?").bind(u.id).first();
    if (!buyer) return json({ error: "buyer_required" }, 403, req);
    const isDemo = DEMO.some((x) => x.id === lid);
    if (!isDemo) {
      const l = await env.DB.prepare("SELECT id FROM ma_listings WHERE id=? AND status='PUBLISHED'").bind(lid).first();
      if (!l || !(await gateOn(env))) return json({ error: "not_found" }, 404, req);
    }
    const t = now(), id = gid("RQ");
    try {
      await env.DB.prepare("INSERT INTO ma_requests (id,listing_id,member_id,buyer_id,message,status,created_at,updated_at) VALUES (?,?,?,?,?,'NEW',?,?)").bind(id, lid, u.id, buyer.id, S(b.message, 1000), t, t).run();
    } catch (_) { return json({ ok: true, duplicate: true }, 200, req); }
    await log(env, u.email, "request", lid, "");
    if (env.NOTIFY_TO) await sendMail(env, { to: env.NOTIFY_TO, subject: `[M&A EXCHANGE] 詳細の希望 ${lid}`, text: `案件 ${lid} の詳細を希望する買い手がいます。\n買い手：${buyer.id}（${u.email}）\n\n${S(b.message, 1000)}\n\n管理：https://develop-api.115en.com/admin/ma` });
    return json({ ok: true, id }, 200, req);
  }
  return json({ error: "not_found" }, 404, req);
}

export async function handleMaAdmin(req, env, path, m, json) {
  await ensure(env);
  if (m === "GET" && path === "/admin/api/ma/list") {
    const ls = await env.DB.prepare("SELECT id,status,company_name,industry,pref,deal,member_email,created_at,updated_at FROM ma_listings ORDER BY updated_at DESC LIMIT 500").all();
    const bs = await env.DB.prepare("SELECT id,status,kind,org_name,contact_name,budget,member_email,created_at,updated_at FROM ma_buyers ORDER BY updated_at DESC LIMIT 500").all();
    const rq = await env.DB.prepare("SELECT r.id,r.listing_id,r.status,r.message,r.created_at,b.org_name,b.contact_name,b.member_email FROM ma_requests r LEFT JOIN ma_buyers b ON r.buyer_id=b.id ORDER BY r.created_at DESC LIMIT 500").all();
    return json({ ok: true, gate: await gateOn(env), listings: ls.results || [], buyers: bs.results || [], requests: rq.results || [] }, 200, req);
  }
  if (m === "GET" && path === "/admin/api/ma/listing") {
    const id = new URL(req.url).searchParams.get("id") || "";
    const r = await env.DB.prepare("SELECT * FROM ma_listings WHERE id=?").bind(id).first();
    if (!r) return json({ error: "not_found" }, 404, req);
    const d = await env.DB.prepare("SELECT id,name,mime,size,sha256,created_at FROM ma_docs WHERE listing_id=? ORDER BY created_at").bind(id).all();
    return json({ ok: true, item: r, pub: pubOf(r), docs: d.results || [] }, 200, req);
  }
  if (m === "GET" && path === "/admin/api/ma/buyer") {
    const id = new URL(req.url).searchParams.get("id") || "";
    const r = await env.DB.prepare("SELECT * FROM ma_buyers WHERE id=?").bind(id).first();
    return r ? json({ ok: true, item: r }, 200, req) : json({ error: "not_found" }, 404, req);
  }
  if (m === "GET" && path === "/admin/api/ma/doc") {
    const id = new URL(req.url).searchParams.get("id") || "";
    const r = await env.DB.prepare("SELECT name,mime,data FROM ma_docs WHERE id=?").bind(id).first();
    if (!r) return new Response("not found", { status: 404 });
    let bin;
    if (String(r.data).startsWith("r2:")) {
      if (!env.MA_DOCS) return new Response("storage not bound", { status: 503 });
      const o = await env.MA_DOCS.get(String(r.data).slice(3));
      if (!o) return new Response("not found", { status: 404 });
      bin = new Uint8Array(await o.arrayBuffer());
    } else bin = Uint8Array.from(atob(r.data), (ch) => ch.charCodeAt(0));
    await log(env, "admin", "doc_view", id, r.name);
    return new Response(bin, { headers: { "Content-Type": r.mime, "Content-Disposition": "attachment; filename*=UTF-8''" + encodeURIComponent(r.name || id), "Cache-Control": "no-store" } });
  }
  if (m === "POST" && path === "/admin/api/ma/listing/status") {
    const b = await req.json().catch(() => ({}));
    if (!LISTING_STATUSES.includes(b.status)) return json({ error: "bad_status" }, 400, req);
    const t = now(), pub = b.pub && typeof b.pub === "object" ? JSON.stringify(b.pub).slice(0, 5000) : null;
    await env.DB.prepare("UPDATE ma_listings SET status=?,review_note=?,pub_json=COALESCE(?,pub_json),updated_at=?,published_at=CASE WHEN ?='PUBLISHED' THEN ? ELSE published_at END WHERE id=?")
      .bind(b.status, S(b.note, 1000), pub, t, b.status, t, S(b.id, 40)).run();
    await log(env, "admin", "listing_status", S(b.id, 40), b.status + " " + S(b.note, 200));
    return json({ ok: true }, 200, req);
  }
  if (m === "POST" && path === "/admin/api/ma/buyer/status") {
    const b = await req.json().catch(() => ({}));
    if (!BUYER_STATUSES.includes(b.status)) return json({ error: "bad_status" }, 400, req);
    await env.DB.prepare("UPDATE ma_buyers SET status=?,review_note=?,updated_at=? WHERE id=?").bind(b.status, S(b.note, 1000), now(), S(b.id, 40)).run();
    await log(env, "admin", "buyer_status", S(b.id, 40), b.status);
    return json({ ok: true }, 200, req);
  }
  if (m === "POST" && path === "/admin/api/ma/request/status") {
    const b = await req.json().catch(() => ({}));
    if (!REQUEST_STATUSES.includes(b.status)) return json({ error: "bad_status" }, 400, req);
    await env.DB.prepare("UPDATE ma_requests SET status=?,review_note=?,updated_at=? WHERE id=?").bind(b.status, S(b.note, 1000), now(), S(b.id, 40)).run();
    await log(env, "admin", "request_status", S(b.id, 40), b.status);
    return json({ ok: true }, 200, req);
  }
  if (m === "POST" && path === "/admin/api/ma/gate") {
    const b = await req.json().catch(() => ({}));
    await env.DB.prepare("INSERT INTO ma_settings (key,value) VALUES ('public_enabled',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(b.enabled ? "1" : "0").run();
    await log(env, "admin", "gate", "public_enabled", b.enabled ? "1" : "0");
    return json({ ok: true, gate: !!b.enabled }, 200, req);
  }
  return null;
}

export const MA_ADMIN_HTML = (NAV) => `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>M&A EXCHANGE 審査</title>
<style>
body{margin:0;background:#f6f6f4;color:#111;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans JP",sans-serif;font-size:14px;line-height:1.6}
.wrap{max-width:1240px;margin:0 auto;padding:22px 18px 60px}.top{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;border-bottom:2px solid #111;padding-bottom:12px;margin-bottom:16px}
h1{font-size:18px;margin:0}.tabs{display:flex;gap:6px;margin:0 0 14px;flex-wrap:wrap}.tabs button{border:2px solid #111;background:#fff;border-radius:99px;padding:6px 14px;font-weight:700;cursor:pointer}.tabs button.on{background:#111;color:#fff}
.gate{border:2px solid #C8161D;background:#fff;border-radius:12px;padding:12px 14px;margin-bottom:14px;display:flex;gap:12px;align-items:center;flex-wrap:wrap}
.grid{display:grid;grid-template-columns:1.1fr 1fr;gap:18px;align-items:start}@media(max-width:900px){.grid{grid-template-columns:1fr}}
table{width:100%;border-collapse:collapse;background:#fff;border:2px solid #111}th,td{padding:9px 8px;border-bottom:1px solid #e3e3e3;text-align:left;font-size:13px;vertical-align:top}th{font-size:11.5px;color:#6b6b6b}tbody tr{cursor:pointer}tbody tr:hover{background:#fdf1f1}
.b{display:inline-block;font-size:11.5px;font-weight:700;border:1.5px solid #111;border-radius:99px;padding:0 8px;white-space:nowrap}.b.REVIEW,.b.NEW{border-color:#C8161D;color:#9e1016}.b.PUBLISHED,.b.VERIFIED,.b.APPROVED{background:#111;color:#fff}
.card{background:#fff;border:2px solid #111;border-radius:12px;padding:16px}.row{display:flex;gap:10px;border-bottom:1px solid #eee;padding:5px 0}.row .k{flex:0 0 120px;color:#6b6b6b;font-size:12.5px}.row .v{flex:1;white-space:pre-wrap;word-break:break-word}
.sec{font-size:12px;font-weight:700;color:#6b6b6b;letter-spacing:.06em;margin:16px 0 6px}select,textarea,input{font:inherit;width:100%;padding:8px 10px;border:2px solid #ddd;border-radius:8px;box-sizing:border-box}textarea{min-height:70px}
button.p{background:#111;color:#fff;border:0;border-radius:99px;padding:9px 16px;font-weight:700;cursor:pointer;margin-top:8px}.muted{color:#6b6b6b}.fin{width:100%;border-collapse:collapse;font-size:12.5px}.fin td,.fin th{border:1px solid #ddd;padding:4px 6px;text-align:right}
</style></head><body><div class="wrap">
<div class="top"><h1>M&amp;A EXCHANGE 審査</h1>${NAV}</div>
<div class="gate"><b>公開ゲート</b><span id="gs" class="muted"></span><button class="p" id="gb" style="margin:0"></button><span class="muted" style="font-size:12px">法務の確認が済むまでOFF。OFFの間、実案件は一覧に出ず、架空案件だけを表示。</span></div>
<div class="tabs"><button data-t="l" class="on">売り手</button><button data-t="b">買い手</button><button data-t="r">詳細の希望</button></div>
<div class="grid"><div id="list"></div><div id="detail" class="card"><span class="muted">左の一覧から選ぶ。</span></div></div>
</div><script>
var D={},T='l',LS=${JSON.stringify(LISTING_STATUSES)},BS=${JSON.stringify(BUYER_STATUSES)},RS=${JSON.stringify(REQUEST_STATUSES)};
var JP={REVIEW:'審査中',NEED_FIX:'差戻し',APPROVED:'承認（非公開）',PUBLISHED:'公開',WITHDRAWN:'取下げ',REJECTED:'不可',VERIFIED:'確認済み',NEW:'新規',SELLER_ASKED:'売り手に確認中',DECLINED:'見送り'};
function e(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}
function d(s){return s?String(s).slice(0,16).replace('T',' '):''}
function b(s){return '<span class="b '+s+'">'+(JP[s]||s)+'</span>'}
function row(k,v){return '<div class="row"><span class="k">'+k+'</span><span class="v">'+e(v)+'</span></div>'}
function opts(a,c){return a.map(function(s){return '<option value="'+s+'"'+(s===c?' selected':'')+'>'+(JP[s]||s)+'</option>'}).join('')}
async function api(p,o){var r=await fetch(p,o);if(r.status===401){location.replace('https://develop.115en.com/login.html');throw 0}return r.json()}
async function load(){D=await api('/admin/api/ma/list');document.getElementById('gs').textContent=D.gate?'ON（実案件を公開中）':'OFF';document.getElementById('gb').textContent=D.gate?'OFFにする':'ONにする';render()}
document.getElementById('gb').onclick=async function(){if(!D.gate&&!confirm('実案件を一般に公開します。法務の確認は済んでいますか。'))return;await api('/admin/api/ma/gate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled:!D.gate})});load()};
document.querySelectorAll('.tabs button').forEach(function(x){x.onclick=function(){document.querySelectorAll('.tabs button').forEach(function(y){y.classList.toggle('on',y===x)});T=x.dataset.t;render();document.getElementById('detail').innerHTML='<span class="muted">左の一覧から選ぶ。</span>'}});
function render(){var h='';
if(T==='l'){h='<table><thead><tr><th>ID</th><th>会社</th><th>業種・地域</th><th>形式</th><th>状況</th><th>更新</th></tr></thead><tbody>'+(D.listings||[]).map(function(x){return '<tr data-id="'+x.id+'"><td>'+x.id+'</td><td>'+e(x.company_name)+'<div class="muted">'+e(x.member_email)+'</div></td><td>'+e(x.industry)+'・'+e(x.pref)+'</td><td>'+e(x.deal)+'</td><td>'+b(x.status)+'</td><td>'+d(x.updated_at)+'</td></tr>'}).join('')+'</tbody></table>';}
if(T==='b'){h='<table><thead><tr><th>ID</th><th>買い手</th><th>予算</th><th>状況</th><th>更新</th></tr></thead><tbody>'+(D.buyers||[]).map(function(x){return '<tr data-id="'+x.id+'"><td>'+x.id+'</td><td>'+e(x.org_name||x.contact_name)+'（'+e(x.kind)+'）<div class="muted">'+e(x.member_email)+'</div></td><td>'+e(x.budget)+'</td><td>'+b(x.status)+'</td><td>'+d(x.updated_at)+'</td></tr>'}).join('')+'</tbody></table>';}
if(T==='r'){h='<table><thead><tr><th>案件</th><th>買い手</th><th>メッセージ</th><th>状況</th><th>日時</th></tr></thead><tbody>'+(D.requests||[]).map(function(x){return '<tr data-id="'+x.id+'"><td>'+x.listing_id+'</td><td>'+e(x.org_name||x.contact_name)+'<div class="muted">'+e(x.member_email)+'</div></td><td>'+e(String(x.message||'').slice(0,60))+'</td><td>'+b(x.status)+'</td><td>'+d(x.created_at)+'</td></tr>'}).join('')+'</tbody></table>';}
if(h.indexOf('<td')<0)h+='<p class="muted">まだありません。</p>';
document.getElementById('list').innerHTML=h;document.querySelectorAll('#list tr[data-id]').forEach(function(tr){tr.onclick=function(){openItem(tr.dataset.id)}})}
async function openItem(id){var el=document.getElementById('detail'),h='';
if(T==='l'){var j=await api('/admin/api/ma/listing?id='+encodeURIComponent(id)),x=j.item,p=j.pub,fin=[];try{fin=JSON.parse(x.fin_json||'[]')}catch(_){}
h+='<div class="sec">会社（非公開）</div>'+row('ID',x.id)+row('状況',JP[x.status]||x.status)+row('法人番号',x.corporate_no||'（未入力）')+row('商号',x.company_name)+row('所在地',x.address)+row('代表者',x.rep_name)+row('担当者',x.contact_name+' '+(x.contact_role||''))+row('権限',x.authority)+row('電話',x.phone)+row('登録者',x.member_email)+row('最低価格（非公開）',x.price_min)+row('メモ（非公開）',x.notes);
h+='<div class="sec">財務（万円）</div><table class="fin"><tr><th>期</th><th>売上</th><th>営業利益</th><th>経常利益</th><th>純資産</th><th>有利子負債</th><th>現預金</th></tr>'+fin.map(function(y){return '<tr><td>'+e(y.term)+'</td><td>'+[y.sales,y.op,y.ord,y.net_assets,y.debt,y.cash].map(function(v){return v==null?'':Number(v).toLocaleString()}).join('</td><td>')+'</td></tr>'}).join('')+'</table>';
h+='<div class="sec">資料</div>'+((j.docs||[]).map(function(dd){return '<div class="row"><span class="k">'+d(dd.created_at)+'</span><span class="v"><a href="/admin/api/ma/doc?id='+dd.id+'">'+e(dd.name)+'</a>（'+Math.round(dd.size/1024)+'KB）<div class="muted" style="font-size:11px">SHA-256 '+dd.sha256+'</div></span></div>'}).join('')||'<span class="muted">なし</span>');
h+='<div class="sec">掲載する匿名情報（編集してから公開）</div><textarea id="pub" style="min-height:220px;font-family:monospace;font-size:12px">'+e(JSON.stringify(p,null,1))+'</textarea>';
h+='<div class="sec">審査</div><select id="st">'+opts(LS,x.status)+'</select><textarea id="nt" placeholder="差戻しの理由・審査メモ（売り手のマイページに表示）">'+e(x.review_note||'')+'</textarea><button class="p" id="sv">保存</button>';
el.innerHTML=h;document.getElementById('sv').onclick=async function(){var pub;try{pub=JSON.parse(document.getElementById('pub').value)}catch(_){alert('匿名情報のJSONが正しくありません');return}var st=document.getElementById('st').value;if(st==='PUBLISHED'&&!D.gate&&!confirm('公開ゲートがOFFのため、公開にしても一覧には出ません。状態だけ保存しますか。'))return;
await api('/admin/api/ma/listing/status',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:x.id,status:st,note:document.getElementById('nt').value,pub:pub})});load();openItem(x.id)};}
if(T==='b'){var j=await api('/admin/api/ma/buyer?id='+encodeURIComponent(id)),x=j.item;
h+=row('ID',x.id)+row('区分',x.kind)+row('会社',x.org_name)+row('法人番号',x.corporate_no)+row('担当者',x.contact_name)+row('電話',x.phone)+row('登録者',x.member_email)+row('予算',x.budget)+row('希望業種',x.industries)+row('希望地域',x.prefs)+row('目的',x.purpose)+row('資金',x.funding)+row('備考',x.notes);
h+='<div class="sec">確認</div><select id="st">'+opts(BS,x.status)+'</select><textarea id="nt">'+e(x.review_note||'')+'</textarea><button class="p" id="sv">保存</button>';
el.innerHTML=h;document.getElementById('sv').onclick=async function(){await api('/admin/api/ma/buyer/status',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:x.id,status:document.getElementById('st').value,note:document.getElementById('nt').value})});load();openItem(x.id)};}
if(T==='r'){var x=(D.requests||[]).find(function(r){return r.id===id});
h+=row('ID',x.id)+row('案件',x.listing_id)+row('買い手',(x.org_name||x.contact_name)+' / '+x.member_email)+row('メッセージ',x.message);
h+='<div class="sec">対応</div><select id="st">'+opts(RS,x.status)+'</select><textarea id="nt"></textarea><button class="p" id="sv">保存</button>';
el.innerHTML=h;document.getElementById('sv').onclick=async function(){await api('/admin/api/ma/request/status',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:x.id,status:document.getElementById('st').value,note:document.getElementById('nt').value})});load()};}}
load();
</script></body></html>`;
