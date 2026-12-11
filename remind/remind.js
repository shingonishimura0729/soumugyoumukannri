/** 設計リマインドの画面で共通に使う小さな道具。中身（物件名など）は書かない。 */

export const BASE = "https://shingonishimura0729.github.io/soumugyoumukannri/remind/";

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** 推測できない長さの鍵（28字）。リンクに入り、これを知っている人だけが開ける */
export function newKey() {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const buf = new Uint8Array(28);
  crypto.getRandomValues(buf);
  return [...buf].map((b) => abc[b % abc.length]).join("");
}

const pad = (n) => String(n).padStart(2, "0");

/** 日本時間の今日（YYYY-MM-DD） */
export function todayStr(d = new Date()) {
  const j = new Date(d.getTime() + (9 * 60 + d.getTimezoneOffset()) * 60000);
  return `${j.getFullYear()}-${pad(j.getMonth() + 1)}-${pad(j.getDate())}`;
}

const WD = ["日", "月", "火", "水", "木", "金", "土"];

/** 2026-11-28 → 11/28（土） */
export function dueLabel(due) {
  if (!due) return "";
  const [y, m, d] = due.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${m}/${d}（${WD[wd]}）`;
}

export const isOverdue = (due, today = todayStr()) => !!due && due < today;

export const taskUrl = (key) => `${BASE}t.html?k=${key}`;

/** よく使う確認事項（押すと一度に入る）。物件名や人の名前は書かない */
export const TEMPLATE_CHECKS = ["ｶｰﾎﾟｰﾄ完了検査", "支給品確認", "植栽施工", "FF実施日", "完了立会検査"];

/** 2026-12-04 → 12/4（金） */
export const dateLabel = (d) => (d ? dueLabel(d) : "");

/** 1項目を「□ 項目　12/4（金）」の1行＋その下のひとことの段の HTML にする */
export function itemHtml(it) {
  const mark = it.done ? "■" : "□";
  // 12-11 本人指示：ひとことは日付と並べず、項目の下に左寄せで1段（携帯で細切れに折れて読めないため）
  const extra = esc(dateLabel(it.date) || (it.tbd ? "未定" : ""));
  const note = String(it.note ?? "").trim();
  // 写真があれば📷（PCが作る人ごとの一覧は枚数、カードは番号の並び・12-11）
  const n = Array.isArray(it.imgs) ? it.imgs.length : Number(it.imgs) || 0;
  return `<div class="it ${it.done ? "ok" : ""}"><span class="mk">${mark}</span><span class="q">${esc(it.q)}${n ? ` <span class="sub">📷${n}</span>` : ""}</span>${extra ? `<span class="ans">${extra}</span>` : ""}${note ? `<span class="hk">${esc(note)}</span>` : ""}</div>`;
}

/** 項目の新しい形 */
export const newItem = (q, now) => ({ q, done: false, date: "", note: "", addedAtISO: now, atISO: "" });

/** やること・確認事項がすべて■か（1つも無ければ false） */
export function allDone(t) {
  const all = [...(t.todos || []), ...(t.checks || [])];
  return all.length > 0 && all.every((x) => x.done);
}

/* ---------- 12-08 確認事項ごとの写真（案A：縮めてデータベースに直接入れる） ----------
 * 写真1枚＝ remindTasks/{鍵}/images/{写真の番号} の1件（{data: "data:image/jpeg;base64,…", atISO}）。
 * 項目には写真の番号だけを imgs: [...] で持つ。番号は推測できない乱数（get だけ許す・list は許さない）。 */
export const IMG_MAX_PER_ITEM = 10;
/** 写真の番号の形（newImgId が作るのは 0-9a-z の28字）。形の違うものは読みに行かない */
export const IMG_ID_RE = /^[0-9a-z]{16,40}$/;
const IMG_MAX_CHARS = 700000;   // 1件の上限（1MiB）に余裕を持たせる

export function newImgId() {
  const a = new Uint8Array(16);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 28);
}

/** 画像ファイルを長い辺1600pxまでのJPEGに縮めて data URL にする（大きすぎれば段階的に小さく） */
export async function compressImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, ng) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ng(new Error("画像を読めません")); i.src = url; });
    let side = 1600, q = 0.82, out = "";
    for (let n = 0; n < 8; n++) {
      const s = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.naturalWidth * s));
      c.height = Math.max(1, Math.round(img.naturalHeight * s));
      const g = c.getContext("2d");
      g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);   // 透明部分は白に
      g.drawImage(img, 0, 0, c.width, c.height);
      out = c.toDataURL("image/jpeg", q);
      if (out.length <= IMG_MAX_CHARS) return out;
      if (q > 0.6) q -= 0.1; else side = Math.round(side * 0.8);
    }
    throw new Error("写真が大きすぎて縮められません");
  } finally { URL.revokeObjectURL(url); }
}

/** 写真を大きく見る（画面全体に重ねる。押すと閉じる） */
export function showImage(src) {
  const o = document.createElement("div");
  o.className = "imgview";
  o.innerHTML = `<img alt="写真"><span class="close">× 閉じる</span>`;
  o.querySelector("img").src = src;
  o.addEventListener("click", () => o.remove());
  document.body.appendChild(o);
}

/** 失敗したときの理由を日本語で（画面に英語の記号を出さない・12-11） */
export function errText(e) {
  const c = (e && e.code) || "";
  if (c === "permission-denied") return "この操作はできない設定になっています";
  if (c === "unavailable" || c === "deadline-exceeded" || !navigator.onLine) return "電波が弱いか、つながっていません";
  if (c === "not-found") return "見つかりません";
  if (c === "resource-exhausted") return "写真などが大きすぎます";
  if (e && e.message && !c && /[ぁ-んァ-ン一-龥]/.test(e.message)) return e.message;   // 自分で作った日本語の理由
  return "原因が分かりません";
}
