# 第二の扉: Playwright Test のスイート

> 原文は migration-playwright-test.md。
> 相違があれば原文が正。

まだ cucumber-js も Gherkin も使っていないプロジェクト向けです。
Playwright Test で直接書いたテストは `test("...", async ({ page }) => {...})` という形を取ります。
差し替えられる import や、接続先を切り替えられる glue 層はありません。
[docs/typescript/migration.ja.md](migration.ja.md) では cucumber-js からの移行を扱います。
cucumber-js を使っていなければ、このページから始めてください。
両エンジンで移行の扉を選ぶ手順は [../migrating.ja.md](../migrating.ja.md) にあります。

nukadoko のインストールと設定はどちらの移行方法でも共通で、cucumber 固有の操作はありません。
パッケージをインストールし、プロジェクトルートから `nuka init` を実行してください。
`nuka init` は `nukadoko.config.ts` を作成します。
CommonJS のプロジェクト(`package.json` に `"type": "module"` がない場合で、既存のスイートはこうなっていることもあります)では `nukadoko.config.mts` を作成します。
feature が `features/` にないときは、`featuresDir` を追加してください。

```ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  featuresDir: "features",
});
```

テスト対象のアプリは、同じファイルに `program` として記述します。
起動の仕方か、すでに動いているアプリの URL です。

```ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  featuresDir: "features",
  program: () => ({
    serve: { command: "npm start", ready: "/" }, // the command webServer runs
    env: { PORT: "{port}" },
  }),
});
```

その CommonJS の場合、step ファイルも同じ `.mts` 拡張子にする必要があります。
`"type": "commonjs"` では、Node はふつうの `.ts` ファイルを CommonJS として読み、nukadoko は ESM 専用だからです。
`"type"` がない場合、Node は `.ts` ファイルを解析し直してから読み込み、読み込むたびに `MODULE_TYPELESS_PACKAGE_JSON` の警告を出します。
`nuka init` はそれを stderr で伝えます。

`nuka run` も `nuka do` も `playwright.config.ts` を一切読まないため、その `webServer` フィールドと `use.baseURL` は nukadoko にとって意味を持ちません。
`webServer` の役目は、プログラムの `serve` が果たします。
nukadoko は専用の空きポートでアプリを起動し、`ready` が応答するまで待ってから、その URL を `page` と `request` の base URL にします。
同じコマンドを両方のファイルに記述することになります。
ここではその重複を解消しません。
現状では両設定がそのような関係になっています。

## 共有するのは runner ではなく実装

既存のスイートには差し替える import がないため、この扉は別のやり方で動きます。
操作を spec ファイルの外に移し、Playwright のオブジェクトだけを受け取る通常の非同期関数にします。
spec と型付き step の `run` は、どちらもこの関数を呼び出します。
どちらの runner も、もう一方のファイルを読み込むことは決してありません。

```
e2e/cart.spec.ts  ──▶  e2e/lib/cart.ts  ◀──  features/steps/add-item.ts
   (Playwright)          (plain functions)          (nukadoko)
```

矢印は意図的に一方向です。
Playwright のスイートは nukadoko を一切 import しないため、移動後に依存するものも移動前と同じく、Playwright とリポジトリ内の関数だけです。
そのため、この扉は compat の扉よりも確実に元に戻せます。
compat の扉を戻すときは import を元に戻しますが、この扉を戻すときは feature ファイルと step ファイルを削除します。
削除後もスイートが無傷なのは、利用しているものがどれも nukadoko の存在を知らないためです。

共有を成立させているのは約束ではなく、API の形です。
`page`、`context`、`request`、`baseURL` はどちら側でも Playwright のオブジェクトであるため(docs/spec.ja.md の「Context API」を参照)、それらに対して書かれた関数はどちらからでも呼び出せます。
何も変換されず、ラップされず、re-export もされません。

## あえて共有しないもの

その境界より上にあるものは、意図的に共有しません。
spec は `step.run(bag, args)` を直接呼んではいけません。
直接呼び出せそうに見えますが、成り立つのはその step が Playwright だけの名前を分割代入している間だけです。
その step が `call`、`section`、`resultOf`、`requireEnv` のどれかを使った瞬間に壊れますが、まさにそこからが型付き step の価値が出始める場面です。
fixture map も同じく共有できません。
その型づけ上の理由は docs/spec.ja.md の「Fixtures」がすでに挙げています。

## 契約は両側とも 1 つ

契約は、その境界より上ではなく共有ユニット側に置くべきです。
step の `args` と `returns` は通常の zod schema なので、関数のファイルからそれらを export し、step 側で宣言できます。

```ts
// e2e/lib/cart.ts
export const openCartReturns = z.object({ id: z.string() });
export async function openCart(request: APIRequestContext) { ... }

// features/steps/open-cart.ts
export default defineStep({
  patterns: ["a cart is opened"],
  description: "Open a new cart",
  args: z.object({}),
  returns: openCartReturns,
  run: ({ request }) => openCart(request),
});
```

定義は 1 つだけで、両方から import するため、spec と step で形が食い違うことはありません。
共有ファイルが依存するのはあくまで Playwright と zod だけなので、上の矢印は変わりません。

## 値の出どころを指定する: `from`

`from` は、pattern がキャプチャしなかった args キーの値がどこから来るかを宣言します(docs/spec.ja.md の「step の連鎖」を参照)。
具体的には、上流の step と、その step の `returns` のどのキーを読むかを指定します。

```ts
// e2e/lib/cart.ts (continuing the file above)
export const addItemArgs = z.object({ cartId: z.string(), sku: z.string() });
export const addItemReturns = z.object({ itemId: z.string(), cartId: z.string(), sku: z.string() });
export async function addItem(request: APIRequestContext, cartId: string, sku: string) { ... }

// features/steps/add-item.ts
import openCartStep from "./open-cart.ts";

export default defineStep({
  patterns: ["item {sku:string} is added to the cart"],
  description: "Add one item to the cart opened earlier in this scenario",
  args: addItemArgs,
  returns: addItemReturns,
  from: { cartId: [openCartStep, "id"] },
  run: ({ request }, args) => addItem(request, args.cartId, args.sku),
});
```

`from` は、上流の step を import して指定します。
値をほかのモジュールから取り込むときと同じやり方です。
上の `openCartStep` は `open-cart.ts` の default export です。
`from` の値は常に `[<step>, "<キー>"]` です。
値を生み出す step と、その step の `returns` のどのキーを読むかの組になります。
キャプチャにも名前が必要です。
`{sku:string}` であり、cucumber の裸の `{string}` ではありません。
`nuka check` は名前のない形を `unnamed-capture` として拒否します。
`from` はどのキャプチャも届かなかったキーを埋めるものです。

`use` も同じ仕組みを使います。
`nuka do --use <record-id>` は、先行する step record の結果から step の `from` キーを埋めます。
上流の step を指定する `from` エントリがない step には `use` が埋める対象がないため、黙って無視されずに拒否されます。

## 1 つのリポジトリに 2 つの木

nukadoko の 2 つの経路がどちらも同時に開くため、書き直すのではなくここから入る意味があります。
`nuka run` は feature ファイル内に経路を固定し、`nuka do` はどの step も単独で実行できます。
そのため、既存のスイートがすでに信頼している操作を、そのまま agent が探索するときの語彙として使えます(参照: docs/spec.ja.md の「単体 step」)。

両方のディレクトリツリーは 1 つのリポジトリに同居でき、どちらの配置でも動きます。
並べて置くのが分かりやすい配置です。
もう一方は、Playwright のスイートを資産としているチームにとって変更が少ない配置として挙げておきます。
`featuresDir` を、spec がすでにあるディレクトリの内側に置きます。

最初に 1 つ確かめることがあります。
nukadoko は `playwright` を、キャレット範囲の optional な peer dependency として宣言しています(`npm view nukadoko peerDependencies` で確認できます)。
nukadoko はプロジェクト自身の Playwright を使うので、コピーも、ブラウザのダウンロードも、`Page` の型も 1 つです。
プロジェクト自身の `playwright` がその範囲の外にあるあいだは、npm は nukadoko のインストールを拒否します(`ERESOLVE`)。
プロジェクトの Playwright をその範囲まで上げるか、範囲がプロジェクトの版を含む nukadoko に上げてください。

```
e2e/
  cart.spec.ts          <- Playwright finds this
  lib/cart.ts           <- shared, owned by neither runner
  nukadoko/             <- featuresDir
    cart.feature
    steps/add-item.ts   <- Playwright does not find this
```

これが成り立つのは、それぞれの runner が自分の認識するものしか読み込まないからです。
Playwright は自身の `testMatch` に一致するファイルを集めますが、step 名に合わせた step ファイルがそれに一致することはありません。
discovery は `featuresDir` 配下の `.ts`/`.mts`/`.js`/`.mjs` をすべて import しますが、その外に置かれた spec が対象に含まれることはありません。
この 2 つの規則は命名と配置についてのものであり、互いに衝突しません。

間違え方は 2 つあり、どちらも黙っては終わらず捕まります。
`featuresDir` の内側にある spec は discovery に import されますが、Playwright の `test()` は自身の runner の外からの呼び出しを拒否するため、そのファイルは import に失敗します。
`nuka check` はこれを、docs/typescript/migration.ja.md で挙げられているのと同じ `step-file-import-failed` のコードで報告し、この場合は Playwright のエラーメッセージが含まれます。
`run`/`do` も、他の壊れた glue に対してとまったく同じように、実行そのものを拒否します。
spec のような名前の step ファイルは、また別の形で衝突します。
step の名前はそのファイルの basename なので、`open-cart.spec.ts` は最初の step と同じ pattern の `open-cart.spec` という 2 つ目の step を定義してしまい、`nuka check` は両方を挙げて `ambiguous-step` を報告します。
1 つの pattern が 2 つ以上の step にマッチしていることがそのエラーであり、直すのはファイル名です。

共有ファイルは、どちらの配置でも `featuresDir` の外に置きます。
discovery がそれを import しても害はありません。
step を 1 つも定義しないモジュールは単に語彙ではないからです。
それでも配置を見ればどちらが所有しているかが分かり、所有しているのは既存のスイートです。

## 戻り道

feature ファイルと step ファイルを削除すれば、Playwright のスイートは無傷のままです。
これは「共有するのは runner ではなく実装」で述べたのと同じ約束です。
使っているものが nukadoko を一度も import していないからです。
