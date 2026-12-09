/**
 * 画面そのもののテスト。
 *
 * ブラウザを立ち上げずに、開いた瞬間に壊れるよくある事故だけを潰す。
 *
 *   1. 埋め込んだ JavaScript の構文
 *   2. `$("...")` で触っている id が HTML にあるか
 *   3. import している名前が、その相手から本当に export されているか
 *
 * どれも見落とすと**真っ白な画面**になり、原因が分かりにくい。
 * 中身の動きまでは見ない。それは実際に開いて確かめる。
 */

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** 画面として確かめるもの */
const PAGES = ["renraku/index.html", "shokusai/index.html", "shokusai/share.html", "mind/index.html", "remind/index.html", "remind/t.html", "remind/p.html", "gaikou/index.html"];

/** ファイルが export している名前を集める */
function exportsOf(file) {
  const src = readFileSync(file, "utf8");
  const names = new Set();
  for (const m of src.matchAll(
    /^export\s+(?:async\s+)?(?:function|const|let|class)\s+([A-Za-z0-9_$]+)/gm
  )) {
    names.add(m[1]);
  }
  for (const m of src.matchAll(/^export\s*\{([^}]*)\}/gm)) {
    for (const part of m[1].split(",")) {
      const name = part.trim().split(/\s+as\s+/).pop().trim();
      if (name) names.add(name);
    }
  }
  return names;
}

/** HTML から埋め込みスクリプトを取り出す */
function scriptOf(html) {
  const matched = /<script type="module">([\s\S]*?)<\/script>/.exec(html);
  assert.ok(matched, "module スクリプトが見つかりません");
  return matched[1];
}

for (const page of PAGES) {
  describe(page, () => {
    const file = resolve(root, page);
    const html = readFileSync(file, "utf8");
    const script = scriptOf(html);
    /** お客様連絡（renraku）の画面だけに当てはまる約束 */
    const renrakuOnly = page === "renraku/index.html" ? it : () => {};

    it("JavaScript の構文が通る", () => {
      const out = join(tmpdir(), `${page.replace(/[\\/]/g, "-")}.mjs`);
      writeFileSync(out, script, "utf8");
      // 構文だけを見る。import の解決はしない
      execFileSync(process.execPath, ["--check", out], { stdio: "pipe" });
    });

    it("ふつうの <script>（module 以外）も構文が通る", () => {
      // 組み立てでテンプレート文字列に入れた正規表現の「\」が消える事故（外構 12-09）を拾う
      const classic = [...html.matchAll(/<script(?![^>]*\b(?:type="module"|src=))[^>]*>([\s\S]*?)<\/script>/g)];
      for (const [, code] of classic) {
        assert.doesNotThrow(() => new Function(code), `構文エラーのある <script>: ${code.slice(0, 80)}`);
      }
    });

    it("触っている id がすべて HTML にある", () => {
      const declared = new Set(
        [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])
      );
      const used = [...script.matchAll(/\$\("([^"]+)"\)/g)].map((m) => m[1]);
      const missing = [...new Set(used)].filter((id) => !declared.has(id));
      assert.deepEqual(missing, [], `HTML に無い id: ${missing.join(", ")}`);
    });

    renrakuOnly("URLを作る枠が、入力の枠より前にある", () => {
      /**
       * 使う順番が「URLを作る → そのURLで入れる」なので、画面もその順に置く。
       * **逆になると、保存されないまま入力させてしまう。**
       */
      const setup = html.indexOf('id="setup"');
      const needs = html.indexOf("data-needs-room");
      assert.ok(setup >= 0, "URLを作る枠（id=setup）がありません");
      assert.ok(needs >= 0, "URLが無いと使えない枠の印（data-needs-room）がありません");
      assert.ok(setup < needs, "URLを作る枠が入力の枠より後ろにあります");
    });

    renrakuOnly("お客様名を文面に渡していない", () => {
      /**
       * お客様名は**どのトークルームのURLかを見分けるためだけ**のもの。
       * 文面に渡すと宛名が付いてしまう。渡していないことを見張る。
       */
      assert.ok(
        !/customerName\s*:/.test(script),
        "buildWeeklyMessage に customerName を渡しています"
      );
    });

    it("import している名前がすべて export されている", () => {
      for (const m of script.matchAll(
        /import\s*\{([^}]*)\}\s*from\s*"(\.[^"]+)"/g
      )) {
        const available = exportsOf(resolve(dirname(file), m[2].split("?")[0]));  // ?v=2 は版の印（キャッシュよけ）
        const wanted = m[1].split(",").map((s) => s.trim()).filter(Boolean);
        const gone = wanted.filter((name) => !available.has(name));
        assert.deepEqual(gone, [], `${m[2]} が export していない: ${gone.join(", ")}`);
      }
    });
  });
}

describe("公開リポジトリとしての約束", () => {
  /**
   * このリポジトリは公開なので、秘密を書いた時点で世界中から読める。
   * 置き忘れやすいものを機械で見張る。
   */
  const FILES = [...PAGES, "index.html", "renraku/water.html", "assets/js/domain.js", "shokusai/browser.html", "shokusai/share.html", "shokusai/pdf.js"];

  it("鍵やトークンらしきものをコードに書いていない", () => {
    for (const file of FILES) {
      const src = readFileSync(resolve(root, file), "utf8");
      for (const word of [
        "BEGIN PRIVATE KEY", "client_secret", "Bearer ", "apiKey", "AIza",
      ]) {
        assert.ok(!src.includes(word), `${file} に ${word} があります`);
      }
    }
  });

  it("Firebase の設定ファイルには接続情報しか入れない", () => {
    /**
     * `firebaseConfig` の中身は秘密ではない（ブラウザに配る前提のもの）。
     * **だからここだけは apiKey を持ってよい。** 守りは firestore.rules 側。
     * ただし本物の秘密が紛れ込むのは別の話なので、そこだけ見張る。
     */
    const src = readFileSync(resolve(root, "assets/js/firebase-config.js"), "utf8");
    for (const word of [
      "BEGIN PRIVATE KEY", "client_secret", "private_key", "Bearer ",
    ]) {
      assert.ok(!src.includes(word), `firebase-config.js に ${word} があります`);
    }
  });

  it("保管先のルールが list を許していない", () => {
    /**
     * URLの中のルームIDが唯一の鍵。**list を許すと一覧からIDを集められ、
     * 鍵が鍵として働かなくなる。** 一番やってはいけない変更なので見張る。
     */
    const rules = readFileSync(resolve(root, "firestore.rules"), "utf8");
    const allows = [...rules.matchAll(/allow\s+([^:]+):\s*if\s+([^;]+);/g)];
    /**
     * 例外は1つだけ：設計リマインド（remindTasks）の一覧は、西村さん本人（Google の uid 固定）と
     * PCの専用アカウント（uid 固定）だけに許す。どちらもログイン必須で、鍵を知らない第三者は一覧を取れない。
     */
    /*
     * 外構工程カレンダー（gk*）の一覧は、会社の Google アカウント（ドメインと確認済みメールを検める）と
     * PCの専用アカウントだけに許す。画面は予定・送る文を一覧で購読するので、一覧が要る。
     * こちらはURLの鍵で守るページではなく、ログインで守るページ。
     * 12-09 から、会社の外の人も「申請 → 西村がトークのボタンで承認」した人（gkAccess の status が「承認」）は
     * canGk() で読み書きできる。承認していない Google アカウントは一覧を取れない。
     */
    const ALLOWED_LIST = new Set(["isOwnerR() || isPcR()", "isStaffGk() || isPcGk()", "canGk() || isPcGk()"]);
    for (const [, actions, condition] of allows) {
      if (/\blist\b/.test(actions)) {
        if (ALLOWED_LIST.has(condition.trim())) continue;
        assert.match(condition.trim(), /^false$/, `list が ${condition} で許されています`);
      }
    }
    assert.ok(rules.includes("allow list, delete: if false;"), "list を禁じる行がありません");
  });

  it("お客様名らしきものを埋め込んでいない", () => {
    /**
     * 宛名は URL か入力欄から受け取る。コードに書いてはいけない。
     * 「〇〇様」の形が紛れ込むのを見張る。
     *
     * 「お客様」「皆様」などの一般語は名前ではないので除く。
     * **前に文字が続いていても除く**（「社内向けとお客様向け」のような
     * 地の文に当たって、本物の混入が埋もれるのを避けるため）。
     */
    const GENERAL = ["お客様", "皆様", "奥様", "各様"];

    for (const file of PAGES) {
      const src = readFileSync(resolve(root, file), "utf8");
      const matched = [...src.matchAll(/[一-龠ぁ-んァ-ヶ]{1,6}様/g)]
        .map((m) => m[0])
        .filter((name) => !GENERAL.some((word) => name.endsWith(word)));
      assert.deepEqual(matched, [], `${file} に ${matched.join(", ")} があります`);
    }
  });
});
