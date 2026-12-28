# nukadoko の TypeScript 版

[![npm version](https://img.shields.io/npm/v/nukadoko?logo=npm)](https://www.npmjs.com/package/nukadoko)

[nukadoko](https://github.com/meganemura/nukadoko/blob/main/README.ja.md) の TypeScript エンジンです。
Gherkin の step に対する型付きの契約を TypeScript で記述し、実行前に scenario の誤りを検出します。
Ruby 版と同じ feature ファイルを読み込み、同じ判定を返すことが求められます。
[`conformance/`](https://github.com/meganemura/nukadoko/blob/main/conformance/README.md) のテストケースで両者の一致を確認します。
feature、claim、実行、step record、断定などの共通概念は、[プロジェクトの README](https://github.com/meganemura/nukadoko/blob/main/README.ja.md) と[ドキュメントサイト](https://meganemura.github.io/nukadoko/ja/)にまとめています。
このページでは、TypeScript エンジンだけに当てはまる内容を説明します。

`conformance/engine/` のすべての scenario と、`conformance/cases/` のすべてのケースを通過します。
コマンド、finding code、開発ループの全体像は [llms.txt](https://github.com/meganemura/nukadoko/blob/main/llms.txt) にあります。

## インストール

Node 24 以降が必要です (`engines.node` は `">=24"`)。
Node 24 はフラグなしで `.ts` ファイルを実行できます。
nukadoko は config と step ファイルを Node 自身の型の除去で読み込むため、独自に TypeScript のローダーをインストールすることはありません。

```sh
npm install -D -E nukadoko
```

ブラウザはインストールされません。
Playwright は任意の peer dependency で、`page` か `request` を使う step だけが必要とします。

```sh
npm install -D -E playwright@1.63.0
npx playwright install chromium
```

peer の範囲は `^1.61.1` なので、すでに新しい Playwright 1.x を使っているプロジェクトはそのバージョンのままで使えます。
Playwright が入っていないときは、何かを実行する前に `nuka check` が該当の step とこのインストールコマンドを示します。
ほかのコマンドは `tsc` も含めてすべて動きます。
Playwright を入れるまで、`page` と `request` の型は `any` です。

`npx nuka init` を実行すると、`nukadoko.config.ts` と空の `features/steps/` が作成され、`.nukadoko/` と `.env` 用の行が `.gitignore` に追加されます。

## ステップ

`features/steps/` の下に 1 ファイル 1 step で記述します。
ファイル名が step 名です (`an-item-exists.ts` は `an-item-exists`)。

```ts
import { defineStep, z } from "nukadoko";
import assert from "node:assert/strict";

export default defineStep({
  description: "Create an item through the API so a later step can read it",
  pattern: "an item named {name:string} exists",
  args: z.object({ name: z.string().describe("The item's name") }),
  returns: z.object({
    id: z.number().describe("The id the API assigned"),
    body: z.object({ id: z.number(), name: z.string() }).describe("The item as the API answered it"),
  }),
  async run({ baseURL }, { name }) {
    const res = await fetch(`${baseURL}/items`, { method: "POST", body: JSON.stringify({ name }) });
    assert.equal(res.status, 201, `creating "${name}": status`);
    const item = (await res.json()) as { id: number; name: string };
    return { id: item.id, body: item };
  },
});
```

- `args` と `returns` は zod のオブジェクトです。
  `z` は `nukadoko` から再エクスポートされるので、プロジェクト独自に zod を入れる必要はありません。
- `run` (Then step では `observe`) の第 1 引数は分割代入し、受け取る名前がその step に必要な fixture です。
  `nuka check` は本体を呼ばずにそれを読み取ります。
- `from: { body: [createItem, "body"] }` は、前の step が返した値で args のキーを埋めます。
  step は import するので、名前を変えると型エラーになります。
- Then step は `claims` と、system を読む `observe` を宣言します。
  claim は nukadoko が判定します。
- `nukadoko.config.ts` の `defineFixtures` はプロジェクトの fixture を追加し、`use()` は後片付けの始まりを示します。

TypeScript 向けの契約と設定の詳細は [docs/typescript/reference.ja.md](https://github.com/meganemura/nukadoko/blob/main/docs/typescript/reference.ja.md) を参照してください。
cucumber-js のスイートを移行する手順は [docs/typescript/migration.ja.md](https://github.com/meganemura/nukadoko/blob/main/docs/typescript/migration.ja.md) にあります。
nukadoko のリリース間でアップグレードする手順は [docs/typescript/upgrading.ja.md](https://github.com/meganemura/nukadoko/blob/main/docs/typescript/upgrading.ja.md) にあります。

## コマンド

コマンドとフラグは Ruby 版と同じです。
ただし `nuka sig` は gem にだけあります。
両エンジンのコマンドとフラグは[プロジェクトの README の表](https://github.com/meganemura/nukadoko/blob/main/README.ja.md#install)と [docs/commands.ja.md](https://github.com/meganemura/nukadoko/blob/main/docs/commands.ja.md) に記載されています。

## 開発

このエンジンはリポジトリの `typescript/` にあります。
準備とコマンドは [CONTRIBUTING.md](https://github.com/meganemura/nukadoko/blob/main/CONTRIBUTING.md) にあります。

---

[English](README.md)
