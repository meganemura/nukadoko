# 既存のスイートを取り込む

> 原文は doors.md。
> 相違があれば原文が正。

既存の JavaScript テストスイートから TypeScript エンジンに移行する方法は 2 つあります。
1 つは cucumber-js の step 定義をそのまま実行する方法です。
もう 1 つは Playwright Test のスイートと型付き step でコードを共有する方法です。
両エンジンで扉を選ぶ手順や、先に自分のスイートを評価するプロンプトは [../migrating.ja.md](../migrating.ja.md) にあります。
段階的に移行する手順は、前者は [migration.ja.md](migration.ja.md)、後者は [migration-playwright-test.ja.md](migration-playwright-test.ja.md) にあります。
Ruby エンジンには、cucumber-ruby のスイート向けの compat の扉が別にあり([../ruby/migration.ja.md](../ruby/migration.ja.md) と [../ruby/reference.ja.md](../ruby/reference.ja.md))、Playwright Test からの扉はありません。

## Compat steps(移行の扉)

既存の Cucumber と Playwright のスイートは、import を 1 つ変更するだけで nukadoko を導入できます。

```ts
// before: import { Given, When, Then } from "@cucumber/cucumber";
import { Given, When, Then } from "nukadoko/compat";
```

- Compat step は既存の pattern 構文と World(`this`)を維持します。
  nukadoko の harness が `page` と `request` を提供し、管理します。
  カスタム World クラスは、`setWorldConstructor` を使って nukadoko の基底クラスを拡張します。
  その World の構築中に例外が投げられると、その scenario だけが失敗します。
  stderr には setup の 1 行が出力され、scenario record は failed になり、step record への参照は含まれません。
  同じ run の後続 scenario は実行され、messages の export は完了します。
  API は、よく使われる Given、When、Then、World、Before、After、AfterStep をサポートします。
  必要に応じて、このサブセットを拡張します。
- `Given`、`When`、`Then` は、1 つの登録操作を示す 3 つの名前です。
  キーワード自体は登録時には意味を持ちません。
  Cucumber と同様に、実行時の意味は scenario 内の位置が決めます。
  pattern は素の cucumber-expressions 文字列または RegExp です。
  named capture の規律は型付き step のものであり、ここでは要求しません。
  RegExp のサポートによって、正規表現を使うレガシー glue を受け入れます。
  cucumber-js のどちらの呼び出し形式(`Given(pattern, fn)` と `Given(pattern, { timeout }, fn)`)にも対応し、`timeout` もそのまま適用されます。
  認識できないオプションキーは、登録時に例外を投げます。
  discovery は各ファイルを import し、登録された定義をそのファイルに紐付けます。
  compat step は pattern テキストで識別します。
  `nuka steps` は kind 付きで列挙し、`nuka describe` は契約がないことを示します。
  `nuka do` は compat step を指定した単体実行を拒否します。
  `defineStep` へ昇格させると、step 単体で実行できるようになります。
- compat コードの `defineParameterType` と `config.parameterTypes` は、1 つのレジストリを使います。
  登録を config へ移しても pattern のマッチ結果は変わらないため、この移行は早い段階で行えます。
  例外は `preferForRegexpMatch` を設定する登録です(後述)。
  最終的には config にまとめます。
  transformer の `this` は、その scenario の World です。
  step と hook が動くのと同じオブジェクトです。
  transformer が返した Promise は、step が走る前に await されます。
  string の pattern でも RegExp の pattern でも同じです。
  compat の登録の `preferForRegexpMatch` は、cucumber-js と同じく、複数の型が一致する RegExp のグループに使う型を選びます。
  `config.parameterTypes` にはこのキーがないため、これを設定する登録は、RegExp の step がそれに頼っている間は compat コードに残ります。
  キーごと config へ移すと config のエラーになり、キーを外して移すと 2 つの型が一致する RegExp のグループは再び失敗します。
  2 つの型が 1 つの正規表現を優先する場合や、ある型が `{int}` のような組み込み型の正規表現を優先する場合は、`parameter-type-invalid` エラーになります。
- 実行は 2 つの形をサポートします。
  自前で Playwright を起動する glue は、trace も page のログもないまま動き続けます。
  World のサブクラスは、その page と request を `this.page = ...` と `this.request = ...` で代入します。
  `this.page` と `this.request` は、`openPage()` や `openRequest()` が保存した値より先に、その代入した値を返します。
  代入した page には trace もスクリーンショットもありません。
  代入した request context を通して step が送ったリクエストは、それでも http.jsonl の `node:http` または `node:https` の行になります(docs/spec.ja.md の「Records」を参照)。
  `await this.openPage()` と `await this.openRequest()` は、harness の計測対象である page と request を返します。
  代入がないとき、対応する `openPage()` または `openRequest()` が解決する前に `this.page` または `this.request` を読むと、例外を投げます。
  混在 scenario の typed step は、同じ context と cookie を共有します。
  table は依存ゼロの薄い `DataTable`(raw / rows / hashes / rowsHash / transpose)として届きます。
  `table.hashes()` を呼ぶ glue が import の差し替えで壊れてはならないからです。
  docstring は素の string のままです。
  Before / After hook は、cucumber-js が受け付ける 3 つの書き方をサポートします。
  `Before(fn)`、`Before({ tags }, fn)`、`Before("@tag", fn)` の 3 通りです。
  `Before` と `After` は、`tags` と `timeout` に加えて `{ name }` を受け付けます。
  その文字列は登録時に保存され、空でなければその呼び出しの `hooks` エントリにも記録されます。
  Allure の fixture 名、run サマリの行、trace chunk のタイトル、hook 失敗時のメッセージは、その文字列をタイトルに使います。
  対象の scenario、timeout、実行順は変わりません。
  `AfterStep` は `name` を受け付けません。
  cucumber-js の step hook の options にそのフィールドはないからです。
  hook には cucumber の hook 引数が渡されます。
  hook は `@tag` または `not @tag` だけで絞り込めます。
  より複雑な式は、静かな誤マッチを防ぐために明示的に失敗します。
  hook には専用の step record は作られず、scenario record の `hooks` 配列に記録されます。
  hook 内のネットワーク通信は、どの step の境界にも属しません。
  http.jsonl の行は scenario 全体で共有され続け、個々の hook 呼び出しに紐付けられることはありません。
  ただし Playwright の trace は違います。
  `this.openPage()` を利用した Before/After/AfterStep の各呼び出しには、それぞれ独立した trace chunk と `actions` リストが作られ、同じ `hooks` 配列のエントリに記録されます。
  `trace`/`actions`/`truncated` は、step 自身の record と同じ形です(docs/spec.ja.md の「Records」を参照)。
  各 chunk は、step の chunk やほかの hook の chunk から独立しています。
  hook の呼び出しには、依然として `sections`/`polls` はありません。
  hook には `section` や `poll` を呼ぶための fixture bag がないためです。
  trace chunk 自体から読み出される `actions` だけは、この制約の影響を受けません。
  `AfterStep` も、同じ 3 通りの書き方と `@tag` / `not @tag` のフィルタに対応しています。
  Before/After は scenario 全体を挟みますが、`AfterStep` は実行された pickle step ごとに 1 回動きます。
  前の step の失敗によってスキップされた step は開始すらされていないため、その step に対して `AfterStep` は実行されず、エントリも記録されません。
  タグが一致しない hook でも同様です。
  `hooks` 配列内の各 `AfterStep` エントリには `step_index` が記録されます。
  これは、その scenario record の `steps` 配列内で実行された step の 0 始まりの index であり、レポート上で各エントリを区別するために使われます。
  Allure と cucumber-messages の両方でこの index が引き継がれます。
  hook 引数の `result.status` は、`@cucumber/messages` の `TestStepResultStatus` 文字列値を使います。
  `nukadoko/compat` は、同じ enum を `Status` として re-export します。
  したがって、`result.status === Status.FAILED` と書かれた glue は正しく import され、比較できます。
  `After` と `AfterStep` は `result.duration` も受け取ります。
  これは cucumber の `Duration`(seconds と nanos)で、`result` が表す step 自身の開始から終了までを測ったものです。
  その結果が失敗のとき、`result.message` は executor がすでに記録している失敗の文言で、`error` は失敗が throw だったときの投げられた値です。
  `Before` は `result` も `error` も受け取りません。
  `error` は `After` と `AfterStep` では step が成功したときもキーとして存在し、その値は `undefined` です。
  cucumber-js が `result` を渡すときにはそのキーも代入するからです。
  `AfterStep` は加えて `pickleStep`(直前に走った pickle step)と `testStepId`(その step の step record id)を受け取ります。
  この id は `testCaseStartedId` と同じ種類の代替値です。
  executor が保持している安定した id であり、cucumber-messages のストリームが後から割り当てる id ではありません。
  `SKIPPED` が一致する場所は 1 つだけです。
  walk が中止した scenario の `After` hook で、その scenario の step は全部は走っていません(docs/spec.ja.md の「人と一緒の walk」を参照)。
  この enum の他のメンバー(`PENDING`/`UNDEFINED`/`AMBIGUOUS`)は決して一致しません。
  nukadoko には、hook の result に入りうる pending、undefined-step、ambiguous-match に相当する概念がないからです。
  移行した glue は、これらの値を比較する分岐を通らず、この挙動は compat gap ではありません。
  `BeforeAll`/`AfterAll` は、scenario ではなく run 全体を挟みます。
  `{ timeout }` と `{ name }` を受け付け、`tags` と `on` は拒否します。
  `on` は hook を動かすプロセスを選ぶオプションですが、nukadoko にはその仕組みがないからです。
  World は渡されず、scenario が 1 つも選ばれない場合は実行されません。
  空でない `name` は、失敗メッセージのタイトルになります。
  これらの hook は scenario record に属さないため、結果は終了コードで報告されます。
  `setDefaultTimeout` は、個別の timeout を指定していないすべての step や hook に既定値を設定します。
  負の値は無制限を意味し、cucumber-js と同じです。
  `setDefaultTimeout(-1)` と、step や hook の `{ timeout: -1 }` は制限を切ります。
  0 は制限時間として効きます。
  呼ばないか負の値を指定した場合は、cucumber の 5 秒という上限を適用せず、時間制限なしのままになります。
  移行しただけの理由で、遅いスイートを失敗させてしまわないためです。
- nukadoko は常に World を計測します。
  すべての compat step の step record は、その step が World のどのキーを読み書きしたかをアクセス順で記録します(`this.foo` が隠していたデータフローです)。
  計測対象はバッグ自身のデータプロパティです。
  構造上、`#private` の状態は計測に含まれません。
  `defineWorld({ key: zodSchema })` は、キー単位でバリデーションを有効にします。
  schema に失敗した書き込みは step を失敗させ、write として記録されません。
  `class MyWorld extends defineWorld({...})` は `this` に型を付けます。
  cucumber 自身の `attach` / `log` / `link` / `parameters` は予約キーです。
  計測も宣言もできず、上書きしようとすると黙って壊れる代わりにエラーになります。
  `parameters` は config の `worldParameters` で、デフォルトは `{}` です。
  `page` と `request` はバッグのフィールドではなく、harness の getter です。
  `defineWorld` は step ファイルの import 時に、どちらの名前も拒否します。
  `nuka check` はその拒否を `step-file-import-failed` として報告し、`nuka run` は同じメッセージで止まります。
  メッセージにはフィールド名が含まれます。
  サブクラスは、これまでどおりそれらを代入できます。
  `await this.openPage()` と `await this.openRequest()` は、これまでどおり harness のオブジェクトを返します。
- `this.attach` と `this.link` は cucumber-js に従います。
  `attach` は文字列、`Buffer` または `Uint8Array`、readable stream のいずれかを受け取ります。
  media type が `base64:` で始まるとき、その文字列は base64 であり、ファイルにはデコードされたバイト列が保存されます。
  第 2 引数はその media type か、`{ mediaType, fileName }` です。
  `fileName` を指定すると、それが step record 配下に保存されるファイル名になります。
  media type を省略した文字列または buffer は `text/plain` として保存されます。
  stream は promise を返すので、step はそれを await する必要があります。
  media type のない stream は例外を投げます。
  バイトは stream が終わるまで分からず、型も渡されていないからです。
  `link` は URL を 1 つ、または複数受け取ります。
  各引数は `declared` の link として 1 件ずつ記録され、表示名は付きません。
- harness はブラウザと request のオブジェクトを所有します。
  したがって、compat step はコードを変更せずに計測済みの step record を得ます。
  これらの record には status、timing、trace、screenshots、HTTP log が含まれます。
- compat step には、型付きの契約、step record 内でバリデーションされた `result`、単体 step の CLI 実行がありません。
  よく使う step を `defineStep` に昇格させると、これらの性質を 1 step ずつ追加できます。
- 監査によって、この扉の幅を計測しました。
  公開されている cucumber-js のスイート 8 本を、この扉に対して監査しました。
  glue はテキストとして読み、実行しませんでした。
  当時はどのスイートも import の差し替えだけでは通りませんでしたが、見つかった障害に対応したことで、その後 8 本のうち 2 本は、glue 内に拒否される記述がない状態になりました。
  残りが何を必要とするかは [docs/typescript/migration.ja.md](migration.ja.md) に列挙されています。
  監査から 1 つの規則を定めました。
  compat がサポートしない挙動は、import 時または最初の run で失敗する必要があります。
  移行を進めるチームは明確に失敗するエラーには対処できますが、静かに起きる不具合には気づけません。
  そのため、黙って振る舞いを変えてしまう抜け穴は、機能の欠如による工数以上に信頼を損ないます。
  import の失敗と下の所見は、この規則を満たします。
  値の水準の違いはまだいくつか残っています。
  それらは失敗しないので、計測済みのものを 1 つずつ [docs/typescript/migration.ja.md](migration.ja.md) の「既知の限界」に挙げています。
- 明示的な失敗は、静的な所見と step の実行が必要な失敗に分かれます。
  `nuka check` は、静的な所見だけを報告します。
  **`nuka check` が報告できる失敗**: import が例外を投げる step ファイルは `step-file-import-failed` エラーになります。
  原因には、`nukadoko/compat` が export しない名前の値としての使用、ESM glue 内の CommonJS `require`、深い subpath の import があります。
  単一の `@tag` / `not @tag` を超える hook のタグ式は、`unsupported-hook-tag-expression` エラーになります。
  どちらも、何かが実行される前に、そのファイルのテキストだけから分かります。
  これに加えて、単一ファイルの内容ではなく discovery が走査する範囲についての所見が 2 つあります。
  `.cjs` または `.cts` のファイルが `featuresDir` の下にあるときの `step-file-unsupported-extension`(nukadoko がそれを import しない理由は前述の docs/spec.ja.md の「型付き step」を参照)と、走査の結果として対象ファイルが 1 つも見つからなかったときの `no-step-files-found` です。
  どちらの所見も、実際に走査した対象を具体的に示します。
  誤った所見が出ていた場合に、読み手が気づけるようにするためです。
  注記 `pattern-unbound` がスキャンしたディレクトリを示すのも、同じ理由です。
  `undefined-step` の所見は、引用符の付け忘れも示せます。
  同じ位置に一致する登録済み pattern が 1 つあり、その capture がすべて `{...:string}` parameter である場合、所見は該当の step と pattern を示し、書き直した Gherkin の行を提案します。
  その行を説明できる pattern が 2 つ以上ある場合、どれを選ぶかは書き手が決めるため、このヒントは表示されません。
  **`nuka check` が報告できる失敗には done callback も入ります**。
  コードは `done-callback-arity` です。
  compat の hook が上限を超えるのは、Before、After、AfterStep が引数を 2 つ以上宣言したときと、BeforeAll、AfterAll が引数を 1 つ以上宣言したときです。
  マッチした compat step が上限を超えるのは、関数の引数の数が、その行の capture に table または docstring を足した数を超えるときです。
  その数は関数とマッチした行から決まるので、この所見の結果は 1 通りにしかなりません。
  マッチしていない step については黙ります。
  capture の数は、その step を選んだ行から決まるからです。
  **`nuka run` だけが報告できる失敗**: step や hook が `"pending"` / `"skipped"` を返す場合です。
  その値は、関数が実行中に返すものに依存します。
  import の解析では識別できません。
  **どちらでもない(gap ではない)こと**: 型注釈にしか使われていない、あるいは import はされたが一度も参照されない名前は、nukadoko がそのファイルを import するより前に esbuild によってコンパイル済み出力から取り除かれるため、実行時には import されません。
  glue は書かれたとおりに実行されます。
  `tsc` はその名前を compat が export しているものに対して解決するので、欠けている名前はコンパイルエラーであって実行時のエラーではありません。
  監査がこの分類で見つけた 2 つの名前、`IWorldOptions` と `ITestCaseHookParameter` を export する価値があったのはまさにそのためです。
  `nuka` がそれらの失敗を一度も見なかったとしても、実行時ではなく利用者の型検査で失敗していました。
- 恒久的な設計規則を、すべての移行作業に適用します。
  動いている compat 資産は、nukadoko を導入したあとや別の資産を型付き step へ移したあとも、そのまま動き続けなければなりません。
  移行途中で定義の置き場所が 2 つに分かれる状態(support コードに登録された parameter type と config に置かれた parameter type、World のバッグと型付きの result の併存)は、禁止せず許容します。
  ただし、それらは必ず 1 つの仕組みを共有し、分散している状況は `nuka check` で可視化します。
  各移行手順は意味を変えないものに限るため、早い段階で安全に進められます。
  また、import を元に戻せることも維持されます。
- [docs/typescript/migration.ja.md](migration.ja.md) は、既存の cucumber-js と Playwright のスイートに対する手順を示します。
  [docs/typescript/upgrading.ja.md](upgrading.ja.md) は、既存の nukadoko プロジェクトを新しいリリースへ移す方法を説明します。

## 第二の扉: Playwright Test のスイート

最初の扉は、cucumber-js の上に組み立てられたスイートで import を変更する方法です。
Playwright Test に対して直接書かれたスイートには、その import がありません。
テストは `test("...", async ({ page }) => {...})` を使い、リダイレクトする glue レイヤーもありません。
このスイートには、別の移行方法が必要です。

[docs/typescript/migration-playwright-test.ja.md](migration-playwright-test.ja.md) は、この扉の手順を示します。
`docs/typescript/migration.ja.md` は、最初の扉を扱います。
Playwright Test のスイートには compat step、World、Cucumber hook がないため、2 つの文書は対象とする読み手が異なります。

**実装を共有します。**
操作を spec ファイルから通常の非同期関数へ移します。
この関数は、Playwright のオブジェクトだけを受け取ります。
spec と型付き step の `run` は、どちらもこの関数を呼びます。
各 runner は、それぞれのファイルだけを読み込みます。

```
e2e/cart.spec.ts  ──▶  features/steps/lib/cart.ts  ◀──  features/steps/add-item.ts
   (Playwright)              (plain functions)               (nukadoko)
```

矢印は意図的に一方向を向いています。
Playwright のスイートは nukadoko を import しません。
移動後も、Playwright とリポジトリ内の関数だけに依存します。
compat の移行を戻すには、import を元に戻します。
この移行を戻すには、feature ファイルと step を削除します。
依存先に nukadoko が含まれないため、Playwright のスイートは変わりません。

共有 API の形によって、この構成が成り立ちます。
`page`、`context`、`request`、`baseURL` は、どちら側でも Playwright のオブジェクトです(docs/spec.ja.md の「Context API」を参照)。
どちらの呼び出し元も、これらのオブジェクトを受け取る関数を使えます。
adapter、wrapper、re-export は必要ありません。

この API 境界より上にあるものは共有しません。
spec は `step.run(bag, args)` を直接呼び出してはいけません。
この呼び出しは、step が Playwright の fixture 名だけを使う間しか動きません。
step が `call`、`section`、`resultOf`、`requireEnv` を使うと失敗します。
これらの fixture は、型付き step の価値の多くを提供します。
docs/spec.ja.md の「Fixtures」で説明した型付けの制約があるため、spec は fixture map も共有できません。

契約は、共有ユニットに置きます。
step の `args` と `returns` は通常の zod schema です。
関数のファイルから schema を export し、step 側でそれを宣言できます。

```ts
// features/steps/lib/cart.ts
export const openCartReturns = z.object({ id: z.string() });
export async function openCart(request: APIRequestContext) { ... }

// features/steps/open-cart.ts
export default defineStep({ returns: openCartReturns, run: ({ request }) => openCart(request) });
```

spec と step は 1 つの定義を import するため、両者の形は一致し続けます。
共有ファイルは Playwright と zod だけに依存するため、依存の向きは変わりません。

この移行によって、nukadoko の 2 つの経路が開きます。
`nuka run` は feature ファイルに経路を固定し、`nuka do` は各 step を単体で実行します。
既存のスイートがすでに信頼する操作は、agent が探索に使う語彙になります(docs/spec.ja.md の「単体 step」を参照)。

両方のディレクトリツリーは、1 つのリポジトリに置けます。
並べて配置することもできます。
または、spec がすでにあるディレクトリの *内側* に `featuresDir` を配置することもできます。
Playwright のスイートが主要な資産である場合は、2 つ目の配置のほうがファイルの移動が少なくて済みます。

```
e2e/
  cart.spec.ts          <- Playwright finds this
  lib/cart.ts           <- shared, owned by neither runner
  nukadoko/             <- featuresDir
    cart.feature
    steps/add-item.ts   <- Playwright does not find this
```

各 runner は、認識するファイルだけを読み込みます。
Playwright は、`testMatch` に一致するファイルを集めます。
step の名前に合わせた step ファイルは、これに一致しません。
discovery は、`featuresDir` 配下の各 `.ts`、`.mts`、`.js`、`.mjs` ファイルを import します。
そのディレクトリの外にある spec は、discovery の範囲外です。
これらの命名規則と配置規則は衝突しません。

nukadoko は、2 つの誤った配置を明示的に報告します。

discovery は、`featuresDir` の **内側** にある spec を import します。
Playwright の `test()` は Playwright runner の外では動かないため、import が失敗します。
`nuka check` は該当ファイルを特定し、Playwright のメッセージを含めて報告します。
`run` と `do` は、他の壊れた glue と同様に実行を拒否します。

**spec のような名前の** step ファイルは、別の衝突を起こします。
ファイルの basename が step 名を定義します。
そのため、`open-cart.spec.ts` は最初の step と同じ pattern の `open-cart.spec` という 2 つ目の step を定義してしまいます。
`nuka check` は両方の step を挙げて `ambiguous-step` を報告します。
1 つの pattern が複数の step にマッチすることがエラーです。
ファイル名を変更すると直ります。

どちらの配置でも、共有ファイルは `featuresDir` の外に置きます。
モジュールは step を定義しないため、discovery が import しても問題はありません。
しかし、その場所は既存のスイートが共有ファイルを所有することを示します。

