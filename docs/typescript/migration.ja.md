# cucumber-js + Playwright スイートの移行

> 原文は migration.md。
> 相違があれば原文が正。

このガイドは、既存の cucumber-js スイートで Playwright を使っているチーム向けです。
feature ファイルと step 定義は `features/` 配下にあることを前提とします。
これは cucumber-js の配置規約で、nukadoko の既定の配置でもあります。
まず既存のスイートをそのまま nukadoko の harness で実行し、その後、自分のペースで少しずつ型付き step に昇格させます。
既存のスイートは CommonJS の場合もあります(`package.json` に `"type": "module"` がない場合)。
この移行方法は CommonJS にも対応しています。
nukadoko の設定と step ファイルの両方で、`.ts` の代わりに `.mts` を使います(下の Stage 0)。
以下の各段階の実際に取得したコマンド出力を伴う完全な実例については、[examples/migration](https://github.com/meganemura/nukadoko/tree/main/typescript/examples/migration) を参照してください。

そもそも cucumber-js のスイートがなければ、以下はどれも当てはまりません。
両エンジンで移行の扉を選ぶ手順や、先に自分のスイートを評価するプロンプトは [../migrating.ja.md](../migrating.ja.md) にあります。
Playwright Test に対して直接書かれたプロジェクトで、feature ファイルも切り替える glue もない場合は、別の扉から始まります。
[docs/typescript/migration-playwright-test.ja.md](migration-playwright-test.ja.md) を参照してください。
独自の DSL で、すでに型付き step の形をしたスイートは、[型付き step の DSL から来る場合](#型付き-step-の-dsl-から来る場合)から始まります。
どの移行方法を選んでも、[進め方の決まり](#進め方の決まり)は共通して当てはまります。
移行を行う agent は、最初の変更の前にこの決まりを読んでください。

## Stage 0: nukadoko をインストールしてスイートに向ける

nukadoko をインストールし、プロジェクトルートから `nuka init` を実行します(または `nukadoko.config.ts` を手作業で作成します)。

```ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  featuresDir: "features", // point this at your existing features/
});
```

テスト対象のアプリは、同じファイルに `program` として記述します。
現在スイート側でアプリを起動している場合(`BeforeAll` の hook、シェルスクリプト、CI の step)は、その起動手順をここへ移します。
nukadoko は run ごとに専用のポートでアプリを起動し、終了後に停止します。

```ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  featuresDir: "features",
  program: () => ({
    serve: { command: "npm start", ready: "/" }, // how the app under test starts
    env: { PORT: "{port}" },
  }),
});
```

外部で起動済みのアプリに対して実行するスイートでは、`serve` の代わりに `url: "http://localhost:..."` を指定します。
すべてのフィールドは docs/spec.ja.md の「テスト対象のプログラム」にあります。

CommonJS のスイートでは、`nuka init` は代わりに `nukadoko.config.mts` を生成します(内容は同じで、stderr にその旨が出力されます)。
そこでは step ファイルも同じ `.mts` 拡張子にする必要があります。
`"type": "commonjs"` では、Node はふつうの `.ts` ファイルを CommonJS として読み、nukadoko は ESM 専用だからです。
そのため `nukadoko.config.ts` を手作業で作成すると、読み込みに失敗します。
エラーメッセージにはそのファイル名と原因が表示され、拡張子が `.ts` であるため `.mts` へのリネームが案内されます。
`"type"` がない場合、Node は `.ts` ファイルを解析し直してから読み込み、読み込むたびに `MODULE_TYPELESS_PACKAGE_JSON` の警告を出します。

`nuka init` は `nukadoko.config.ts` か `nukadoko.config.mts` のどちらかが既に存在する場合は実行を拒否し、`<featuresDir>/steps/` を作成し、`.nukadoko/`、`.env`、`.env.*` を `.gitignore` に追加し(`!.env.example` で example は追跡されたままにします)、(まだ空の)語彙を発見する self-check で終わります。
`featuresDir` は既定で `features`(cucumber-js と同じ規約)なので、ほとんどのスイートでは上書き不要です。
discovery はディレクトリ全体を走査するため、その配下の別の場所にある step ファイル(`features/step_definitions/`、`features/support/`)も移動する必要はありません。

`this.parameters` を読む cucumber-js スイートは、そのオブジェクトを cucumber.js プロファイルの `worldParameters` か、コマンドラインの `--world-parameters` から受け取っていました。
同じオブジェクトを `nukadoko.config.ts` の `worldParameters` に置いてください。
World のコンストラクタはそれを `parameters` として受け取ります。
既定値は `{}` です。
これを渡すコマンドラインフラグはありません。
このオブジェクトを設定できるのは、この config キーだけです。

```ts
export default defineConfig({
  worldParameters: { baseUrl: "http://localhost:..." },
});
```

## Stage 1: import を差し替える

step ファイル内の import を 1 か所差し替えます。

```ts
// before: import { Given, When, Then } from "@cucumber/cucumber";
import { Given, When, Then } from "nukadoko/compat";
```

その import より下のコードは、下の「既知の限界」に挙げた違いを除いて、変更せずにそのまま動作します。

- string と RegExp の pattern は、cucumber-js が一致させるのとまったく同じように一致します(named capture は要求されません。
  その規律は型付き step のものです)。
- `Given(pattern, fn)` と `Given(pattern, { timeout }, fn)` のどちらの登録形も受け付け、その `timeout` は尊重されます。
- `World`(`this`)、単一の `@tag` または `not @tag` でフィルタでき cucumber-js の 3 通りの書き方(`Before(fn)`、`Before({ tags }, fn)`、文字列のみの `Before("@tag", fn)`)に対応した `Before`/`After` の hook、およびカスタムの `setWorldConstructor` サブクラス。
  hook には cucumber の hook 引数が渡されるため、`Before(function ({ pickle }) {...})` はそのまま動作します。
  `After` は `result.duration` を受け取り、scenario が失敗したときは `result.message` と `error` も受け取ります。
  `AfterStep` もそれらを受け取り、加えて直前の step の `pickleStep` と `testStepId` を受け取ります。
- `this.attach` は cucumber-js の形を受けます。
  文字列(`base64:<media type>` を含む。
  ファイルにはデコードされたバイト列が保存されます)、buffer、`{ mediaType, fileName }`、readable stream です。
  stream は promise を返すので、step はそれを await します。
  `this.link` は URL を 1 つ以上受け取り、それぞれが `declared` の link 1 件になります。
  第 2 引数は名前ではなく、もう 1 つの URL です。
- カスタム World のコンストラクタが throw した場合、その scenario は失敗します。
  stderr には setup の 1 行が出力され、scenario record は failed になり、step record への参照は含まれません。
  同じ run の後続 scenario は実行され、messages の export は完了します。
- `Before`、`After`、`BeforeAll`、`AfterAll` の `{ name }` は、hook のタイトルとして保存され、表示に使われます。
  対象の scenario、timeout、実行順は変わりません。
  `AfterStep` は `name` を受け付けません。
  `BeforeAll` と `AfterAll` は `on` を拒否し続けます。
  `on` は hook を動かすプロセスを選ぶオプションだからです。
- `AfterStep` は `Before`/`After` と同じ 3 通りの書き方で登録します。
  scenario 全体につき 1 回の `Before`/`After` と違い、scenario 内で実際に実行された step ごとに 1 回走ります。
  前の step の失敗によってスキップされた step は開始すらされていないため、`AfterStep` もその step については実行されません。
  開始すらされていない step に「後」は存在しないからです。
- `Status` は cucumber-js 自身の `TestStepResultStatus` enum を同じ名前で re-export したものです。
  `Before` / `After` / `AfterStep` hook 内の `result.status === Status.FAILED` は、これで正しく import され比較できるようになります。
- `DataTable`(`raw()`/`rows()`/`hashes()`/`rowsHash()`/`transpose()`)。
  `table.hashes()` を呼ぶ step は書いたとおりにそのまま動作します(examples/migration のスイートを移行して、そのまま動くことを確認済みです)。
- glue 内の `allure.*` 呼び出し(`attach`/`log`/`link`、ラベル、パラメータ)は、消えるのではなく step record の `declared` フィールドに入ります。
- `setDefaultTimeout(ms)` は、個別の timeout を宣言していない step や hook すべてにその既定値を適用し、cucumber-js と同じく最後に呼んだものが勝ちます。
  負の値は無制限を意味します。
  `setDefaultTimeout(-1)` と、step や hook の `{ timeout: -1 }` がそれです。
  0 は制限時間として効きます。
  一度も呼ばなければ、cucumber の 5 秒という既定値を適用せず、時間制限なしのままになります。
  スイートを移行しただけで、遅い step が失敗し始めるべきではないからです。
- `BeforeAll` / `AfterAll` は、run 全体を挟み込み、`{ timeout }` を渡せばそれも効きます。
  実行されるのは scenario が 1 つ以上選ばれたときだけで、`tags` は取らず、World(`this`)も渡されません(`BeforeAll` の実行時点ではまだ何も存在しないからです)。
  `BeforeAll` は最初の失敗で止まり、それ以降どの scenario も実行されません。
  `AfterAll` はそれでも試みられ、ほかの登録が例外を投げていてもすべて実行され、teardown は登録順とは逆順に実行されます。

### 切り替えで引き継がれないもの

公開されている cucumber-js のスイート 8 本を、この扉に対して監査しました。
glue はテキストとして読むだけで、実行はしていません。
**その監査を行った時点では、import の差し替えだけで通ったものは 1 つもありませんでした。**
見つかった代表的な障害に対応したことで、その後 8 本のうち 2 本は、glue 内に拒否される記述がない状態になりました。
残る 6 本は、まだ先に短い準備作業が必要です。
これは静的な主張であり、glue 内にこの扉が拒否する記述が残っていないことを意味するだけで、実際にそれらのスイートを実行したわけではありません。
以下の項目はどれも明確に失敗しますが、失敗するタイミングは一様ではありません。
一部は実行前に `nuka check` が報告し、一部はその step に到達した最初の `nuka run` で初めて表面化します。
どちらのタイミングかは各項目に記載しているため、探し回る必要はなく順に片付けられます。
失敗せずに値だけを変える違いは、このリストにはありません。
計測済みのものは下の「既知の限界」に挙げています。

- **`setParallelCanAssign` を値として使う**: `nukadoko/compat` はこれを export していません。
  ES モジュールの named import はリンク時に解決されるため、これを import して呼び出すだけで import 文全体、ひいてはそのファイル全体が失敗します。
  import を分割するか、その呼び出しを削ってください。
  これは実行前に検出されます。
  `nuka check` はそのファイルを Node のエラーメッセージ付きの `step-file-import-failed` として報告し、`check` を省略した場合は最初の `nuka run` で同じ失敗が表面化します。
  `setParallelCanAssign` は worker に渡せる pickle を制御するため、設計上の判断として未対応のままにしています。
  nukadoko は feature ファイル全体を配るため、worker への割り当てには、このコールバックが制御する pickle 単位の判断がありません。
  feature ファイル単位の相互排他は、feature に付けた `@nukadoko:serial` タグで宣言します。
  この呼び出しを何もしない no-op として受け入れることは、拒否するより悪い結果になります。
  import が通って実行されてしまい、並列割り当てのルールが効いていると信じたまま、実際には何も強制されない状態になるからです。
  これはまさに、この扉が防ぐために拒否している静かな失敗そのものです(docs/typescript/doors.ja.md の「Compat steps(移行の扉)」)。
  import の時点で失敗させることが、その約束を守ります。
  このリストの他のすべての名前と同じやり方です。
  feature ファイル全体を worker プロセスへ渡しているのは `nuka run --concurrency <n>` です。
  なお、`AfterStep`、`Status`、`BeforeAll`、`AfterAll`、`setDefaultTimeout` は監査を行った時点ではこのリストに含まれていましたが、現在は上記のとおりサポートされています。
- **同じ種類の名前でも、型としてしか使っていない場合**は別のケースであり、上のケースの縮小版ではありません。
  結果は import の書き方で決まります。
  Node は glue を型の除去で読み込み、`import type`(またはインラインの `type` の名前)を消し、それ以外の import はすべて残します。
  `type` を付けて書けば、その名前は実行時には import されません。
  `nuka check` も `nuka run` も何も問題を見つけず、エラーを出すのは `tsc` だけで、それは `tsc` の役割です。
  `type` なしで書くと import が残り、そのファイルは Node の "does not provide an export named" エラーで失敗し、`nuka check` はそれを `step-file-import-failed` として報告します。
  `nukadoko/compat` が export する型なら、finding はそのことを伝えます。
  そのような import には `type` を付けてください。
  `"verbatimModuleSyntax": true` にすると、`tsc` がすべての該当箇所を見つけます。
  cucumber-js の glue は `IWorldOptions` を `World` と並べて `type` なしで import していることが多いので、最初の実行の前に検索しておく価値があります。
  なお、監査でこのカテゴリの例として挙げていた `IWorldOptions` と `ITestCaseHookParameter` は、現在は `WorldConstructorParams`/`HookParameter` のエイリアスとして export されており、他の compat の名前と同じように typecheck を通ります。
- **CommonJS の glue**: nukadoko は ESM 専用です。
  discovery がファイルをどう扱うかは拡張子で決まります。
  `.ts`、`.mts`、`.js`、`.mjs` はいずれも走査されて import されます(`.ts` だけでなく素の `.js` だけで書かれたスイートも、以前のように discovery から見えなくなることはありません)。
  `.cjs` と `.cts` のファイルは検出こそされますが、まったく import されないため、import 失敗そのものが起きません。
  `nuka check` は代わりにそれを `step-file-unsupported-extension` として報告します。
  discovery が実際に import するファイルの中では、`require("nukadoko/compat")` は今までどおり `ERR_PACKAGE_PATH_NOT_EXPORTED` で即座に失敗します。
  拡張子だけでは、そのファイル自身のコードが ES module の glue になるわけではないからです。
  8 本のうち 2 本は、全体が CommonJS のスイートでした。
  この扉が受け入れるのは ES module の glue だけです。
  どちらの経路でも、実行前に検出されます。
  `.cjs` または `.cts` のファイルなら `step-file-unsupported-extension`、discovery が開いたファイル内の `require()` 呼び出しなら `nuka check` の `step-file-import-failed`(または `check` を省略した場合は最初の `nuka run`)です。
- **深い subpath の import**(`import DataTable from "@cucumber/cucumber/lib/models/data_table"` など)には、ここでは対応するものがありません。
  代わりに `nukadoko/compat` から `DataTable` を import してください。
  同じ経路で検出されます。
  `nuka check` の `step-file-import-failed`、または `check` を省略した場合は最初の `nuka run` です。
- **単一の `@tag` / `not @tag` を超える hook のタグ式**(`and`、`or`、括弧)。
  `nuka check` は違反しているすべての hook を事前に報告します(`unsupported-hook-tag-expression`)。
  `nuka run` も同じ規則を強制しますが、run は一覧表示ではなく終了するため、最初に当たった 1 つで止まります。
- step や hook から **`"pending"` または `"skipped"` を返すこと**は、代わりに何を書くべきかを示すメッセージ付きで失敗します。
  これは `nuka check` からは見えません。
  関数が実際に実行されたときに返す値の性質であり、ファイルの import のされ方によるものではないため、実行前には不備を特定できません。
  その step に達した最初の `nuka run` で表に出ます。
- **done コールバックの glue**(`function (arg, done) {...}`)も、同じ種類のメッセージ付きで失敗します。
  `nuka check` はそれを先に `done-callback-arity` として報告します。
  hook が上限を超えるのは、Before、After、AfterStep が引数を 2 つ以上宣言したときと、BeforeAll、AfterAll が引数を 1 つ以上宣言したときです。
  マッチした compat step が上限を超えるのは、関数の引数の数が、その行の capture に table または docstring を足した数を超えるときです。
  マッチしていない step については黙ります。
  capture の数は、その step を選んだ行から決まるからです。
  cucumber-js は戻り値の文字列とコールバックの両方に意味を持たせていますが、nukadoko では対応していないため、step を通過させる代わりにその旨を報告します。

`nuka run features/your.feature` でスイートを実行します。
あらゆる step が step record を得るようになり、それ以外に何かを変える必要はありません。

## 計測されるアップグレード(任意)

自前で Playwright のブラウザや request クライアントを起動する glue は、trace も page のログもないまま動き続けます(nukadoko はそれに context を渡しません)。
そのような request クライアントを通して step が送ったリクエストは、それでも `node:http` または `node:https` の行として `http.jsonl` に記録されます。
そのクライアントは step 自身のプロセスから送るからです。
World のサブクラスは、その page と request を `this.page = ...` と `this.request = ...` で代入し、後から読むと、`openPage()` や `openRequest()` が保存した値より先にその代入した値が返ります。
その初期化処理を `await this.openPage()` / `await this.openRequest()` に置き換えると(混在 scenario の型付き step と同じ context に委譲され、scenario ごとに 1 つのブラウザと 1 つのセッションになります)、ほかのコードを変えなくても、その step の step record に trace と `http.jsonl` の page 自身の行が記録されます。

## Stage 1.5: 依存しているものを宣言する

互いに独立した、順不同で単独でも安全に行える 2 つの段階的な手順があります。

- **World keys**: 依存しているキーを `defineWorld({ key: someZodSchema })` でラップして拡張します(`class MyWorld extends defineWorld({ seededCount: z.number() })`)。
  そのキーへの書き込みはこれでバリデーションされるようになり(schema に失敗した書き込みは step を失敗させ、記録されません)、それ以外のすべてのキーは計測されるがバリデーションされないまま動き続けます。
  `MyWorld` の `this` も、宣言されたキーについては型が付きます。
  `page` と `request` は宣言しません。
  それらは harness の getter です。
  サブクラスは、これまでどおりそれらを代入できます。
  harness のオブジェクトには `await this.openPage()` と `await this.openRequest()` で到達します。
  `defineWorld` は import 時にどちらの名前も拒否します。
  `nuka check` は `step-file-import-failed` を報告し、`nuka run` は同じメッセージで止まります。
  メッセージにはフィールド名が含まれます。
- **Parameter types**: support 側の `defineParameterType` 呼び出しは引き続き動作し、型付き step へ移行したあとの置き場所は `config.parameterTypes` です(`preferForRegexpMatch` を設定していなければ、登録を移してもどの pattern のマッチ結果も変わりません)。
  transformer の `this` はその scenario の World であり、返した Promise は step が走る前に await されます。
  string の pattern でも RegExp の pattern でも同じです。
  `preferForRegexpMatch` は、cucumber-js と同じく、複数の型が一致する RegExp のグループに使う型を選びます。
  `config.parameterTypes` にはこのキーがないため、これを設定する登録は、RegExp の step がそれに頼っている間は support コードに残ります。
  キーごと config へ移すと config のエラーになります。
  キーを外して移すと、2 つの型が一致する RegExp のグループは、再び "matches multiple parameter types" で step を失敗させます。

## Stage 2: step を昇格させる

consumer より先に producer を昇格させます。
`this` にデータを溜め込んでいた step を、`returns` の schema を定義した `defineStep` にします。
読み手は、`this` から読んでいたキーについて `from: { key: [producerStep, "resultKey"] }` を宣言します(参照: docs/spec.ja.md の「step の連鎖」)。
既存の `this` への書き込みのほとんどは、実はこの形に当てはまります。
つまり、1 つの名前付きキーで読める 1 つの名前付きの値です。
読み方がそれに当てはまらない場合(値の変形が要る、どの producer から読むかが実行時にしか決まらない、あるいは 1 つのキーではなく result 全体が欲しい場合)は、引数を optional のままにし、`run` 自身の fixture の 1 つである `resultOf` に、`resultOf(producerModule)` としてフォールバックします。
これは `this` がかつて答えていたのと同じ読みであり、違いはいまやバリデーション済みの result に対して行われる点だけです。
昇格した step は、型付きの契約、バリデーション済みの `result`、`nuka do` による単体実行を得ます(そのどれも compat の step にはありません)。

`Then` は、`run` を定義した step ではなく claim step に昇格させます。
その `expect` の呼び出しは `claims` になります。
各 claim は値を `from` か `observe` を通して読み、期待値を文から取ります。
claim step の中では `resultOf` が throw するので、`resultOf` では読みません。
そのため `the command succeeds` のような文は、値を述べるように書き直します(`it exits with 0`)。
docs/spec.ja.md の「Claims」を参照してください。
それまでは、compat の `Then` は compat の `Then` のままです。
compat の step は claim を宣言できず、compat の扉はその動作を何も変えません。
`Then` は、その producer の後に昇格させます。
その claim が producer の `returns` を読むからです。

受け入れ基準を証明するのは claim だけです(docs/spec.ja.md の「断定」を参照)。
`Then` の位置に結び付けられた compat の step や `run` を定義した step で失敗したアサーションは、`fail` ではなく `broke` です。
そのため compat のスイートの受け入れ基準は、その `Then` が claim step になるまで、`held` か `failed` で、`proven` にはなりません。
`nuka run --base` のもとでは、新しい受け入れ基準や変えた受け入れ基準は同じ理由で `unproven`(赤)です。
ただし `@held` が付いていて基点で通るときは除きます。
その理由には、その `Then` が claim を判定しない compat の step であることが示されます。
受け入れ基準を変える前にその `Then` を昇格させるか、基点がすでにその振る舞いを満たすなら `@held` を付けます。

## ダッシュボードは `nuka check`

`nuka check` は、移行がどれだけ残っているかを示す指標です。

- `then-compat-step` は、compat の step が `Then` の位置に結び付けられていると警告します。
  compat の step は claim を宣言できないので、nukadoko にはそこで何を判定しているのかが見えません(docs/spec.ja.md の「Claims」を参照)。
  そのためこの警告が示しているのは、その位置に静的な手掛かりが何もないという事実であり、ツールが何かを捕まえたわけではありません。
  claim step(`claims` を定義した `defineStep`)に昇格させることが、検査できる claim を得る方法です。
- `step-file-import-failed` は、import が例外を投げた step ファイルにエラーを出します。
  未サポートの名前を値として使っている、CommonJS の `require`、深い subpath の import(上の「切り替えで引き継がれないもの」の最初の 3 つの gap です)のいずれかで、Node のエラーメッセージとファイルパスが含まれます。
  プロジェクトの残りはそれと並行して引き続き discovery され報告されます。
  移行中のスイートの通常の状態は一部の glue がまだ壊れていることであり、ダッシュボードを空白にする理由にはなりません。
- `step-file-unsupported-extension` は、discovery が `featuresDir` 配下を走査したものの import しなかった `.cjs` または `.cts` のファイルにエラーを出します。
  上の gap 群と違い、この所見の背後には失敗すべき import の試みそのものがないため、`step-file-import-failed` を使い回さずに独自のコードを使います。
  どちらの所見にも、ファイルパスが示されます。
- `no-step-files-found` は、`featuresDir` 配下を走査した結果として読み込めるものが 1 つも見つからなかったときにエラーを出し、実際にスキャンしたディレクトリを示します。
  この所見によって、まるごと未サポートな形のスイート(glue がすべて `.cjs` である、あるいは `featuresDir` が glue のない場所を指している)と、単にまだ報告することがないスイートを見分けられます。
- `unsupported-hook-tag-expression` は、単一の `@tag` / `not @tag` を超えるタグ式を使ったすべての hook にエラーを出します(`nuka run` が止まる最初の 1 つだけではありません)。
- `done-callback-arity` は、compat の hook が nukadoko の渡す数より多くの引数を宣言したとき、またはマッチした compat step の関数がその行の capture に table または docstring を足した数より多くの引数を宣言したときにエラーを出します。
  `"pending"` または `"skipped"` を返すことは、今までどおり実行時の失敗です。
  戻り値は関数が走るまで分からないからです。
- `undefined-step-check-suppressed` は、上の import の失敗が本来引き起こすはずの `undefined-step` エラーを抑え込んでいるときに警告します。
  1 つの壊れたファイル自身の step が語彙から消えることは、それ以外の方法だと無関係な undefined step の山にしか見えません。
  まず import の失敗を直してください。
  抑え込まれていた findings は、そのファイルが問題なく import できるようになった時点で、本物の `undefined-step` エラーとして再び現れます。
- 移行の進み具合は実行時の step record でも確認できます。
  型付き step への昇格が進み、利用側が `from`(キー名だけで指定できない場合は `resultOf`)で値を読むようになると、`world`(compat の step のみ)と `declared` の項目が減っていきます。

## 戻り道

import の切り替えは可逆であり、それは偶然ではなく一貫した設計上の規則です。
`@cucumber/cucumber` に戻せば(`openPage()`/`openRequest()` が置き換えた Playwright の初期化処理も元に戻せば)、compat の上にまだ乗っているものはすべて、再びただの cucumber-js スイートになります。

`defineStep` に昇格させた step は話が別で、ここまでの内容はそれには当てはまりません。
`defineStep` は nukadoko 自身の API です。
切り替えて戻す import がありません。
実際に失うものは何かを具体的に述べておきます。
「ロックインされる」という言葉から想像するより、影響範囲は狭いからです。

昇格させた step を外すときに手放すのは、その schema の上に組まれた機能すべてです。
具体的には、`args`/`returns` のバリデーション、step record の `result`、`from` とそれを読む束縛順序のチェック、そして `nuka check` が行う契約チェックです。

手元に残るのは body です。
`run` は Playwright 自身の `Page` と `APIRequestContext` に対して書かれており、nukadoko は意図的にそれらをラップしません(docs/spec.ja.md の「Out of scope(正直な限界)」を参照)。
実際に作業を行うコードは、分割代入で受け取っていた `page`/`request` を World が渡すものに置き換えるだけで、そのまま cucumber-js の step へと移ります。
残りは機械的な作業です。
pattern から named capture を落とし(`{name:string}` → `{string}`)、`returns` が返していたものをもう一度 `this` に書き、`from` が宣言していたものをもう一度 `this` から読みます。

nukadoko はその変換のためのツールを同梱していません。
これは昇格に反対する論拠ではなく、制約として記しています。
import の可逆性は最初の一歩を編集 1 回分のコストにするためのものであり、型付き側を選択制にするためのものではありません。
compat はスイートが到着する場所であり、このツールを使う理由(バリデーション済みの `result`、`nuka check` が feature と突き合わせられる契約、`from`、「実行された」以上のことを証言する run サマリ)はすべて、昇格の先にあります。
契約を持たせたい step を昇格させてください。
時間が経てば、それが重要な step の大半になっているはずです。

## 型付き step の DSL から来る場合

feature ファイルも cucumber の glue もないなら、上の compat の扉は当てはまりません。
`defineStep` の `pattern` は省略できます。
pattern のない step も完全な語彙であり、`nuka do` で実行でき、`nuka describe` で読めます。
そのため、同じ規則から別の 2 段階が出てきます。
まず各 step を型付きの `defineStep` に移し、feature ファイルで使う価値が出たときに Gherkin の `pattern` を与えます。

移行元の DSL が description、args、returns、書き込みのフラグ、run 関数をすでに備えているなら、そのまま移せます。
`defineStep` にはそれぞれを受け取るフィールドがあります。
移した schema を JSON Schema で表せなくても、`nuka describe` は止まりません。
その step の契約を出力し、step の名前を挙げ、終了コード 1 で終了します。

## 進め方の決まり

どの扉からスイートを取り込む場合でも、以下の規則が当てはまります。

- **2 つの段階を同時に行わないでください。**
  1 つ変えてから、次を変えます。
  2 つの変更が一緒に入ったあとで step が壊れると、どちらが壊したのかを知る手がかりがありません。
  ここではその 2 段階は「import を差し替える」と「型を付ける」です。
  ほかの扉は、同じ規則から自分の 2 段階を導きます。
- **最初の変更の前に、現在の段階を明示してください。**
  段階の名前、変更が及ぶ範囲、触らない範囲を伝えます。
  import の切り替えは可逆です([戻り道](#戻り道)を参照)。
  step を `defineStep` に昇格させることは可逆ではありません。
  そのため、10 個目のあとではなく、最初の 1 個の前に持ち主の了承を得ます。
- **移行の途中でもスイートを実行し続けてください。**
  compat の step と型付きの step は、1 つの feature ファイルを共有します。
  「すべて型付き」を「走る」の前提条件にしないでください。
  `nuka run` は、`nuka check` がエラーを報告した scenario を拒否します。
  finding を直すか、残りが追いつくまで `--no-check` を渡します。
- **compat の glue を消すのは、型付きの置き換えが通ってからにしてください。**
  新しい step を作成し、`nuka do` で実行を確認してから、古いものを削除します。
- **勘ではなく、`nuka check` と `nuka run` が報告した内容を直してください。**
  各 finding は、ファイルと `fix:` または `do:` の行を挙げます。

移行で出会う事実をまとめます。

- `envFiles` は、スイートがすでに使っている env ファイルを指します(`KEY=VALUE` 形式で、規則は docs/spec.ja.md の「Environment、secret」にあります)。
  空行でもコメントでも束縛でもない行は `env-file-skipped-line` です。
  対象ごとに 1 回走らせていたスイート(シェルのループや、プロファイルごとの CI ジョブ)は、1 回の run になります。
  各対象を `nukadoko.config.ts` の `program` 内の `environments` で定義し、`nuka run --env a --env b` を渡します。
- `"type"` のない `package.json` の下では、`.ts` ファイルは Node の警告つきで読み込まれます。
  `nuka check` はそれを注記 `package-type-missing` として報告します。
- `nuka run` はそれ自体ではレポートを出力しません。
  cucumber messages を読んでいたフォーマッタや JUnit ベースの CI は、各 run のあとに `nuka report --format messages --out <path>` で描きます。
  Allure なら `--format allure` で同じことをします。
  condition の tag を付けた scenario は、その condition が成り立たないところで対照として走ります。
  messages ストリームは対照をすべて外すので、JUnit は green の run を green と読みます。
  Allure は各対照を `<scenario> (control)` という名前で残し、失敗したものを設計どおり失敗した result として示します。
  CI は `nuka run` の終了コードでゲートしてください。
- cucumber-js が green と報告した scenario が、ここでは `unexpected-failure` で赤になることがあります。
  リクエストが 5xx を受けた、page が何も捕まえなかったエラーを投げた、またはプログラムが `handled: false` のエラーを報告したのに、その step が通ったものです。
  プログラムを直すか、その scenario がその失敗を起こすと受け入れ基準に書かれているときは、所見の `fix:` の行どおりに tag を付けてください(docs/spec.ja.md の「下で起きた失敗」)。
- `.feature` ファイルを探す走査は、どの深さでも `node_modules` と `.` で始まる名前のディレクトリを飛ばし、そのことを何も言いません。
- 待ってからやり直していた glue のループは、fixture の束の `poll` になります。
  その `timeout` は呼び出し全体の予算です(docs/spec.ja.md の「Context API」)。
- 後片付けをしていた全体の `After` hook は、fixture の teardown にできます。
  fixture の分割代入が読めないとき、または未知の fixture を挙げているとき、`nuka check` は `fixture-structural-violation` を報告します。
- capture を coerce する昇格済みの schema(`{string}` に対する `z.coerce.number()`)は `capture-type-mismatch` ではありません。
  run はそれを受け入れます。

## 既知の限界

- hook 自身のネットワーク通信はどの step の境界にも属しません(どの step の record にも載りません)。
- World の計測が見るのは World 自身の own データプロパティだけです。
  `#private` のフィールドは、構造上 `world.reads`/`world.writes` に現れません。
- 宣言された attachment のファイル内容は redact されません(trace や screenshot がすでに抱えているのと同じ制約です)。
- `BeforeAll`/`AfterAll` の失敗は、stderr と終了コードだけに報告されます。
  record は scenario ごとに書かれますが、これらの hook はどの scenario にも属しません。
  そのため、run レベルの hook 用の行き先はまだありません。

以下の違いは失敗しません。
スイートは走り、値や順序が cucumber-js の与えるものと違うだけです。
どれも、同じ glue を cucumber-js 13.2.0 と `nuka run` の両方で走らせて計測しました。
run の結果に頼る前に、それぞれを glue の中で探してください。

- `AfterStep` の hook は登録順に走ります。
  cucumber-js は登録の逆順に走らせます。
  `After` の hook については、どちらのツールも逆順です。
- hook の `result.message` は、エラーのメッセージだけです(`boom`)。
  cucumber-js は stack のテキストを与えます(`Error: boom` とその下のフレーム)。
  `result.exception` は設定されません。
- `{ timeout }` を指定していない step は、`setDefaultTimeout` を一度も呼ばないスイートでは時間制限なしになります。
  cucumber-js は 5 秒でそれを失敗させます。
- `table.raw()` はコピーを返します。
  cucumber-js では、返った配列の行を変えると、あとで `table.hashes()` が返すものも変わります。
