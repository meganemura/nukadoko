# TypeScript エンジン

> 原文は reference.md。

npm パッケージでの step、fixture、config の書き方を説明します。
feature ファイル、claim、run、record の意味は両エンジンで共通です。
定義は [spec](../spec.ja.md) にまとめています。
[Ruby エンジンのページ](../ruby/reference.ja.md) も見出しと順序が同じなので、対応する項目を比較しながら読めます。

## インストールとコマンド

Node 24 以降が必要です。
`.ts` ファイルをフラグなしで実行できる版です。
nukadoko は devDependency で、プロジェクトは `npx nuka` で実行します。

```sh
npm install -D nukadoko
npx nuka init
```

`nuka init` は CLI や API のプロジェクトを前提に準備をします。

- `.gitignore` に `.nukadoko/` を追加します(`.nukadoko`、`/.nukadoko/`、`.nukadoko/**` など、そのディレクトリを無視する行が既にあれば追加しません)。
  また `.env`、`.env.*`、`!.env.example` を常に追加します(`.env` を意図してコミットするプロジェクトでは、その行を削除します)。
- `package.json` の scripts に `"test:scenarios": "nuka run"` を追加します(同じ名前の script が既にあればそのままにし、別のものを実行するときはその旨を stderr に出します)。
  `npm run test:scenarios` は `featuresDir` を実行し、対象の scenario について `nuka check` が報告する内容を報告して、error が 1 つでもあれば何も実行せずに止まります。
- `tsconfig.json` の `include` が `features/` や config ファイルを外しているときは、足りないエントリを追加し、コメントや末尾のカンマを含めてファイルの残りはそのままにします。
  `include` のない `tsconfig.json` は、もともとすべてのファイルを検査対象とします。
- `compilerOptions` に `allowImportingTsExtensions` も `rewriteRelativeImportExtensions` も無いときは、`"rewriteRelativeImportExtensions": true` を追加します(TypeScript 5.7 以降)。
  これで `nuka scaffold --from` が生成する `./run-greet.ts` の import を `tsc` が受け付けます。
  このオプションは出力するプロジェクトでもしないプロジェクトでも有効で、変わるのは `.ts` ファイルを指定する import の出力だけです。
  `tsconfig.json` が extends するファイルがこのオプションを指定していれば、`init` はそのままにします。
  オプションが `extends` 経由でしか届かず、継承先のどのファイルにも指定がないとき、または `init` が継承先のファイルを読み取れないときは、その旨を stderr に出力します。
  `tsconfig.json` がどちらのオプションも `true` にしていないプロジェクトでは、`nuka scaffold --from` は代わりに `./run-greet.js` を記述します(`tsc` がどのオプションの下でも受け付け、`nuka` は `run-greet.ts` として読み込みます)。
  そのことは stderr の 1 行の `note:` で伝えます。
- 唯一のフラグである `--allure` は `allurerc.mjs` を生成し、`nuka report` が Allure の結果を出力するディレクトリを作成します([reports.ja.md](../reports.ja.md) を参照)。

`nuka` は config があるディレクトリ(workspace ならそのパッケージ)で実行します。
config のない場所で実行したコマンドはその旨を stderr に出力し、親ディレクトリに config があればそのパスを示します。
その場合、`nuka scaffold` は書き込みを拒否します。

既存の `package.json` に `"type": "module"` が無い場合、そのプロジェクトは CommonJS を使います。
ふつうの `npm init -y` もこの形を出力します。
`nuka init` はそれでも動きます。
`nukadoko.config.ts` の代わりに `nukadoko.config.mts` を生成し、step ファイルも `.mts` にする必要があることを 1 行で伝えます。
nukadoko は ESM だけをサポートします。
このようなプロジェクトでは、Node はふつうの `.ts` ファイルをまず CommonJS として読み、読み込むたびに警告を出して ES module として解析し直します。
`"type": "commonjs"` のもとでは解析し直さず、そのファイルは import に失敗します。

<details>
<summary>まだ `package.json` がありませんか(Rails、Django など Node 以外のリポジトリ)?</summary>

先に作成してください。
`npm init -y` は避けてください。
既存の `README.md` の最初の行を `description` に、ディレクトリ名を `name` にコピーしてしまいます。
最小限の内容を手で作成するほうが確実です。

```json
{ "private": true, "type": "module" }
```

`"type": "module"` を付けると、生成されるファイルはすべて `.ts` のままになります。
省略してもサポートされます(上の CommonJS の段落を参照)。
ただし、このようなプロジェクトで手で書いた `nukadoko.config.ts` は警告付きで読み込まれ、`"type": "commonjs"` のもとでは読み込みに失敗します。
そのエラーには該当ファイルと原因が示され、`nukadoko.config.mts` へのリネームが案内されます。
`.nukadoko/`、`.env`、`.env.*`、`!.env.example` を自分で `.gitignore` に追加する必要はありません。
`nuka init` が追加します。
nukadoko が撮るスクリーンショットは、ページが表示するロードした secret を覆います。
ただし state ディレクトリの中の trace は redact されないため、state ディレクトリには機密データが含まれます。

</details>

Playwright は省略できる peer dependency で、`page` か `request` を使う step だけが必要とします。

```sh
npm install -D -E playwright@1.63.0
npx playwright install chromium
```

## 設定

`nuka init` は `nukadoko.config.ts` を生成します。
default export は `defineConfig({ ... })` で、オプションを検査し、型を付けます。
各オプションは、それが決めるものと一緒に説明しています。
`program` と `fixtures` はこのページの下に、`featuresDir` と `parameterTypes` は [spec](../spec.ja.md) の「型付き step」にあります。

## step を定義する

`features/steps/` の下に、1 ファイルに 1 つの step を kebab-case の名前で置きます。
ファイル名が step の名前です。
default export は `defineStep({ ... })` です。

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

`mutates: false` は、何も変えない step であることを宣言します。
step ファイルは、別の step を `.ts` まで含めたファイル名で import します。
Node は step ファイルの型を除去して実行するので、2 種類の TypeScript は読み込めません。

- 実行時の振る舞いを伴う構文(`enum`、`namespace`、コンストラクタのパラメータプロパティ)は拒否され、`nuka check` はその行に `step-file-import-failed` を報告し、書き換え方を示します。
- 型でしかない名前を `type` なしで import すると import として残り、Node の "does not provide an export named" エラーで失敗します。
  `IWorldOptions` のように nukadoko 自身が export する型なら、finding では `import type` と記述するよう案内します。

`compilerOptions` に `"erasableSyntaxOnly": true` と `"verbatimModuleSyntax": true` を設定すると、`nuka` を実行する前に `tsc` が両方を報告します([spec](../spec.ja.md#型付き-step) の「型付き step」)。
`.ts` ファイルの隣の `.js` ファイルを指定する import(`run-greet.ts` に対する `./run-greet.js`)は、`nuka` が一方を他方に対応付けるため引き続き読み込めます。
素の `node` は対応付けないので、scaffold は `.ts` 拡張子で出力します。

nukadoko は `dist/` と並べて TypeScript のソースも同梱しているため、stack trace は実際のコードを指します。
`node_modules` を読む agent は、型だけでなく「なぜそう動くか」も確認できます。

`nuka scaffold --command` が生成する step は、エントリポイントを `node` で直接実行します。
そのため、`.ts` ファイルどうしが `.js` の specifier で import し合うプロジェクトでは、エントリポイントはビルドした後のプログラム(たとえば `--command dist/cli.js`)で、`"pretest:scenarios": "npm run build"` があれば、クローン直後のチェックアウトでも green になります。
`.ts` のエントリポイントが import する `.js` ファイルがなく、その横に `.ts` ファイルがあるときは、scaffold が拒否します。

## フィールドとスキーマ

`args` と `returns` は zod の object です。
`z` は `nukadoko` から re-export しているので、プロジェクトが zod を入れる必要はありません。
`nuka describe` は各スキーマを `z.toJSONSchema` で JSON Schema に変換して出力します。

## キャプチャ、テーブル、doc string

pattern の `{key:type}` は、args のキー `key` を埋めます。
データテーブルは `string[][]` として、doc string は `string` として、そのキーに届きます。

```ts
args: z.object({
  todos: z
    .array(z.array(z.string()))
    .describe("The data table's rows, one todo per row, the title in the first cell"),
}),
```

## Claims

Then の step は、`run` の代わりに `claims` と、system を読む `observe` を宣言します。
各 claim は nukadoko が判定します([spec](../spec.ja.md#claims) の「Claims」)。

## 連鎖(`from`)

`from: { id: [startJob, "id"] }` は、`startJob` という step がこの scenario で先に返した値で `id` を埋めます。
step を import して書くので、名前を変えると型エラーになります。
`startJob.returns.shape.id` で、返す側のスキーマをそのキーに使い回せます。

## Parts

`parts: [createTodo, completeById]` は `run` が呼んでよい step を並べ、`await call(createTodo, { title })` はその 1 つを args と returns を検査しながら実行します([spec](../spec.ja.md#parts) の「Parts」)。

```ts
parts: [createTodo, completeById],
async run({ call }, args) {
  const created = await call(createTodo, { title: args.title });
  const completed = await call(completeById, { id: created.id });
  return { id: completed.id, done: completed.done };
},
```

## Fixtures

config の `defineFixtures` で、プロジェクトの fixture を足します。
fixture は、指定した依存 fixture と `use` 関数を受け取り、`await use(value)` よりあとの処理が後片付けになります。
組み込みと同じ名前の fixture は、すべての step でその組み込みに置き換わります。

```ts
import { defineConfig, defineFixtures } from "nukadoko";

export default defineConfig({
  fixtures: defineFixtures({
    page: async ({ page }, use) => {
      await page.addInitScript(() => {
        (window as unknown as { wrapped: string }).wrapped = "by the project";
      });
      await use(page);
    },
  }),
});
```

## Context

`run` と `observe` の第 1 引数は分割代入で受け、そこに書いた名前が step の必要とする fixture です。
名前は `page`、`context`、`pageAs`、`request`、`env`、`requireEnv`、`baseURL`、`services`、`setupResult`、`scratch`、`section`、`poll`、`evidence`、`resultOf`、`call` です。
`nuka check` は本体を呼ばずにこの分割代入を読みます([spec](../spec.ja.md#context-api) の「Context API」)。
`scratch.dir()` は新しいディレクトリを返し、scenario が終わると消えます。

## ポーリングと待ち

Then の step の `poll: { timeout_ms: 3000, settled: [...] }` は、続けて 2 回読んだ値ですべての claim が成り立つか、時間が切れるまで、`observe` を読み直します。

## プログラム

テスト対象のプログラムは config の `program` に、プログラムの起動方法を返す関数として指定します。

```ts
export default defineConfig({
  program: () => ({ serve: { command: "node src/server.ts", ready: "/items" }, env: { PORT: "{port}" } }),
});
```

フィールドは [spec](../spec.ja.md#テスト対象のプログラム) の「テスト対象のプログラム」にあります。

## Compat steps(移行の扉)

cucumber-js のスイートは、import を 1 つ `nukadoko/compat` に変えるだけで、step 定義をそのままにして取り込めます。
compat step の名前は `compat: <pattern>` で、契約はなく、それぞれ独立した step record 付きで動作します。
hook は scenario の World 上で実行され、scenario record の `hooks` に 1 項目ずつ記録されます。
扉が受け付けるものは [doors.ja.md](doors.ja.md) に、スイートを移す手順は [migration.ja.md](migration.ja.md) にあります。

## 型とツール

`tsc` が config と step を検査します。
`tsconfig.json` に `rewriteRelativeImportExtensions` も `allowImportingTsExtensions` も記載されていなければ、`nuka init` が前者を足すので、`.ts` を含む import の名前が通ります。
`"erasableSyntaxOnly": true` と `"verbatimModuleSyntax": true` にすると、Node が除去できない書き方を `tsc` が拒みます。
`playwright` などのパッケージは `npm install -D -E` で厳密に固定します([インストールとコマンド](#インストールとコマンド) を参照)。
nukadoko のバージョンを上げるときの手順は [upgrading.ja.md](upgrading.ja.md) を参照してください。

## このエンジンにないもの

`nuka sig` は Steep 用の RBS を生成するコマンドで、Ruby エンジンにだけ存在します。
