# 既存のスイートを移行する

> 原文は migrating.md。
> 相違があれば原文が正。

nukadoko は、最初に全体を書き直さなくても既存のテストスイートを取り込めます。
Cucumber のスイートは現在の step 定義を nukadoko の harness 上で動かす compat の扉から入り、Playwright Test のスイートは素のヘルパー関数を型付き step と共有します。
いったん取り込んだあとは、残りのスイートを動かし続けたまま、step を 1 つずつ昇格させられます。

この文書の地の文ではコマンド名を `nuka` と表記します。
手元で実行するときは、使用しているエンジンのランチャーで実行してください。

## 移行の扉を選ぶ

現在のスイートに合う経路を選んでください。

| 現在のスイート | エンジン | 段階ごとの手順 | 詳細リファレンス |
| --- | --- | --- | --- |
| cucumber-ruby | Ruby | [ruby/migration.ja.md](ruby/migration.ja.md) | [ruby/reference.ja.md#compat-steps移行の扉](ruby/reference.ja.md#compat-steps移行の扉) |
| cucumber-js + Playwright | TypeScript | [typescript/migration.ja.md](typescript/migration.ja.md) | [typescript/doors.ja.md#compat-steps移行の扉](typescript/doors.ja.md#compat-steps移行の扉) |
| Playwright Test (Gherkin なし) | TypeScript | [typescript/migration-playwright-test.ja.md](typescript/migration-playwright-test.ja.md) | [typescript/doors.ja.md#第二の扉-playwright-test-のスイート](typescript/doors.ja.md#第二の扉-playwright-test-のスイート) |

Ruby エンジンには Playwright Test からの扉はありません。
feature ファイルも Cucumber の glue もなく、独自の DSL ですでに型付き step の形をしているスイートは、compat の扉を飛ばして [typescript/migration.ja.md#型付き-step-の-dsl-から来る場合](typescript/migration.ja.md#型付き-step-の-dsl-から来る場合) から始めてください。

これらのガイドは、nukadoko 以外の既存スイートを取り込む手順を扱います。
すでに nukadoko を導入していてリリース間を移動する場合は、npm パッケージは [typescript/upgrading.ja.md](typescript/upgrading.ja.md)、gem は [ruby/CHANGELOG.md](https://github.com/meganemura/nukadoko/blob/main/ruby/CHANGELOG.md) を参照してください。

## compat の扉の仕組み

どちらの Cucumber エンジンでも、同じ scenario の中で既存の pattern、hook、World と型付き step を共存させられます。
そのため、一部だけを移行した状態のスイートも通り続けます。

compat の扉は入口であり、行き先ではありません。

- **最初の run**: すべての compat step に、status と所要時間が記録された step record が作られます。
- **計測されるブラウザと HTTP(任意)**: glue が独自のブラウザや HTTP クライアントを起動する代わりに harness の計測用ページとリクエストのオブジェクトを開くようになると、step record に Playwright の trace、スクリーンショット、ページの `http.jsonl` の行が加わります。
  具体的なヘルパー名は、各エンジンの移行ガイドにあります。
- **昇格するまで使えない機能**: compat step には入出力の型付き契約、バリデーション済みの `result`(step record では `result: null`)、`from` の連鎖、`nuka do` での単体実行、`Then` の位置での claim がありません。
  `nuka check` は、すべての compat の `Then` に警告 `then-compat-step` を出します。
  緑の run サマリが確認するのは step が実行されたことだけであり、宣言された契約が成り立ったことではありません。

**可逆性**は、未昇格の資産と昇格済みの資産で異なります。

- 未昇格の compat の glue は元に戻せます。
  TypeScript では import を `@cucumber/cucumber` に戻し(置き換えたブラウザ初期化処理があれば戻します)、Ruby では設定と gem を外して既存の cucumber-ruby ファイルをそのまま残します。
- 昇格済みの型付き step は nukadoko 自身の API を使うため、切り戻す import も自動の逆変換ツールもありません。
  nukadoko は背後のブラウザや HTTP API をラップしないため、schema と連鎖の宣言を外せば step の本体は手作業で元に戻せます。
  手順は [typescript/migration.ja.md#戻り道](typescript/migration.ja.md#戻り道) と [ruby/migration.ja.md#戻り道](ruby/migration.ja.md#戻り道) にあります。
- Playwright Test の扉の可逆性はさらに強くなります。
  Playwright のスイートは nukadoko を一度も import しないため、feature ファイルと step ファイルを削除してもスイートは無傷のままです。

## cucumber-js の監査でわかったこと

TypeScript の compat の扉における移行コストは、推測ではなく実測で確認しています。

- **公開スイート 8 本の静的監査**: 公開されている cucumber-js スイート 8 本の glue を、実行せずにテキストとして読みました。
  監査時点では、import の切り替えだけで通ったものはありませんでした。
  見つかった障害を修正したあと、8 本のうち 2 本は拒否される glue がなくなりましたが、残る 6 本には短い機械的な修正が必要です。
- **静かな逸脱ではなく明示的な失敗**: サポートされない compat の挙動は、意味を黙って変えるのではなく、import 時、`nuka check`、または最初の `nuka run` で明確に失敗します。
  失敗せずに値や順序が変わる計測済みの違いは、[typescript/migration.ja.md#既知の限界](typescript/migration.ja.md#既知の限界) に一覧があります。
- **nukadoko-lab での実行確認**: 8 本のうち 3 本を [nukadoko-lab](https://github.com/meganemura/nukadoko-lab) に複製し、import を書き換えて `nuka run` で実行しました(最終再実行は 2026-08-16)。
  1 本は import だけで通りました。
  もう 1 本は、0.1.0 で discovery の対象が `.ts` から `.ts`、`.mts`、`.js`、`.mjs` に広がったあと通るようになりました。
  残る 1 本はいまも失敗します。
  glue の外にあるファイルが素の `require()` を呼んでおり、discovery が feature ディレクトリ配下の全ファイルを走査するためです。
  `nuka check` はその失敗を許容してファイル名を表示しますが、`nuka run` は速く失敗して止まります。
- **CommonJS という導入可否の障害**: TypeScript エンジンは ESM 専用なので、CommonJS のスイートは compat の入口に `require()` を呼べません(監査した 8 本のうち 2 本は全体が CommonJS でした)。
  これはファイル拡張子ではなくモジュール形式の話です。
  ES module の `.js` と `.mjs` は `.ts` や `.mts` と同じく読み込まれ、`.cjs` と `.cts` は `nuka check` が `step-file-unsupported-extension` として報告します。

障害の完全な一覧と最初から最後まで動く実例は、[typescript/migration.ja.md](typescript/migration.ja.md) と [examples/migration](https://github.com/meganemura/nukadoko/tree/main/typescript/examples/migration) を参照してください。

## 自分のスイートで先に評価する

適合するかどうかを確かめるために、何かを移行する必要はありません。
下のプロンプトを自分のリポジトリで動く agent に貼り付けると、ファイルを変更する前にスイートの形、移行コスト、リスクを報告します。

<details>
<summary>評価プロンプト(自分のリポジトリで動く agent に貼り付けてください)</summary>

```
You are evaluating whether to adopt nukadoko (github.com/meganemura/nukadoko)
for this project's end-to-end / acceptance tests.

1. Read nukadoko's README and its full design spec, docs/spec.md, to
   understand what it actually does today versus what is only designed.
2. Survey this project's existing E2E / acceptance test assets: feature
   files (or equivalent scenarios), the glue/step code behind them, and how
   CI runs them.
3. Report back under exactly these five headings, in this order:

1. Current state (what test suite exists today): scope, coverage, what
   executes it.
2. Fit (how typed steps + step records would change the way an agent runs
   this suite's checks): which flows become vocabulary, and what the
   explore-execute-decide loop looks like concretely here.
3. First three migration moves: the first commands to run and the first
   slice of steps to bind (e.g. `nuka init`, binding an initial slice of
   steps, promoting the hottest existing step to a typed one).
4. Risks and costs: an estimate of vocabulary size (how many distinct
   typed steps this suite would need), how much of the existing `Then`
   usage only reads and compares (a typed `Then` declares claims, and its
   sentence states the expected value) versus acts or keeps the expected
   value in code, whether the suite is CommonJS, and where secrets currently live
   relative to where nukadoko expects them.
5. Verdict: adopt / trial / not-yet, with the reasoning.

Do not guess at nukadoko internals beyond what its README and docs/spec.md
state. If something is unclear, not yet implemented, or you don't have
access to a document you need, say so rather than assuming.
```

</details>
