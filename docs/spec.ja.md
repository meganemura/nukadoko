# nukadoko 仕様

> nukadoko は Gherkin を育てる生きたぬか床です。
> 型付き step、step record、agent が使いやすいよう設計した CLI を提供します。

> 原文は spec.md。
> 相違があれば原文が正。

Status: M1(engine core)実装済み(`steps`/`describe`/`do`/`run`/`check`/`init`/`scaffold`、environment、secret)。
M2(compat、後述)も実装済み(`nukadoko/compat`、typed World の計測、移行ガイド)。
実際のプロジェクトを使った 2 つの検証も完了しました。
実際の feature ファイルをもとに型付き step の下書きを作成し、既存の cucumber-js の glue を使って compat による移行方法を検証しました（後述）。
まだ 0.x で、M3 以降のうち Allure の result と messages ストリームはどちらも実装済み(`nuka report` が描き出します)であり、M5 の両方の skill も実装済みです。
`nuka check` における compat gap 検出(migration skill 自身の前提条件)も実装済みで(docs/typescript/doors.ja.md の「Compat steps(移行の扉)」と docs/typescript/migration.ja.md の「ダッシュボードは `nuka check`」を参照)、M1-M5 を締めくくります。

## nukadoko とは

nukadoko は Gherkin を実行する agent-first のエンジンです。
人は継続して使う feature ファイルと型付き step 定義を作成し、CI が投稿する run サマリとともに pull request でレビューします。
agent はそれらの成果物を実行します。
実行系は agent の試行錯誤のループを支えます。
すべての step は型付きの契約を持ち、CLI から単独で実行できます。
実行するたびに、agent ではなくツールが書いた step record が残ります。
shell アクセスを持つ agent はどんなファイルでも書けるため、この record も偽造できます。
ここでの違いは、誰も agent に record の作成を頼む必要がなかったことです(詳しくは「Out of scope」を参照)。

Agent-first は設計上の制約であり、スローガンではありません。
agent が人の手を借りずに一連の作業を完了できることが要件です。
agent は語彙を発見し(`nuka steps --json`)、契約を読みます(`nuka describe`、スキーマは JSON Schema です)。
次に、1 つの step を実行します(`nuka do`、step record は stdout に出力され、意味のある exit code を返します)。
その後、バリデーション済みの結果を読み、次の呼び出しを決めます。
語彙に操作が欠けているときは、agent が新しい step を scaffold して実装し、人間がその PR をレビューします。
あらゆるインターフェースは機械可読な形(`--json`)を持ち、Allure が人間向けのリッチなレポートを提供します。

この制約から生じる帰結の一つが、このツールの成長する方向を決めます。
E2E 実行には、ブラウザ、実物のターゲット、分単位の時間が必要です。
unit test には、このようなコストがありません。
実際の反復速度は、シナリオのどれだけを**実行せずに**誤りだと判定できるかに左右されます。
agent の場合、これは安価なコマンドから成るループが自らの作業を正す速さを直接決めます。
この仕様が求める各宣言は、そのコストを減らします。
`pattern` と `args` により、`check` はブラウザを開く前に行を拒否できます。
`claims` により、コードで判定する Then を拒否できます。
`from` により、step の順序では失敗するしかない scenario を拒否できます。
したがって、`nuka check` が判定できる範囲を広げることは、便宜ではなく一級の目標です。
失敗した run の後には、check がその失敗を先に検出できたかを常に問います。
誠実さがその限界を決めます。
`check` が主張するのは、起こり得る結果が一つしかない場合だけです。
推測で判定する check は、信頼できる check まで無視するよう人を慣らしてしまうからです。
Examples の行が無い scenario outline は、その一つです。
`compile()` はプレースホルダを残すか、scenario 自体を実行から外します。
どちらも、境界が実行された結果ではありません。
`nuka check` はこれを `outline-does-not-run` として報告します。
行は feature ファイルに残します。
nukadoko はその行を生成せず、property test も実行しません。
判定そのものの property test は、検証対象のプロジェクトが、判定する関数に対して持ちます。
nukadoko が実行するのは、feature の Examples に書いた境界の行です。
2 つの形はエラーではなく警告です。
どちらも作者の意図どおりであることがあるからです。
どの claim も判定しない scenario は `scenario-without-then` です。
その scenario は step がエラーなく動けば必ず通るので、どの step も結果を確かめていません。
自分の step を持ち Then を持たない scenario と、どの Then の行も claim step でない step に結び付く scenario がこれに当たります。
claim step でない step には、throw するかどうかで判定する compat step も含みます。
Background の Then は、その scenario の Then に数えます。
`*` の行には位置がないので、`*` の行だけの scenario は Then を持たず、これも報告されます。
Examples の行が 2 つ以上あり、名前に `<column>` を 1 つも含まない outline は `outline-rows-share-name` です。
どの行も同じ名前で動くので、run の要約には見分けのつかない行が並びます。

ぬか床とは、きゅうりを漬物に変える米ぬかの発酵床のことです。
ぬか床は生きています。
毎日手入れをすれば熟成し、放っておけば死にます。
nukadoko は step 定義についても同じ主張をします。
step 定義は書いて終わりのテスト資産ではなく、生きた培養菌であり、agent が手入れします。

nukadoko は意図的に、所有する範囲を最小限にとどめています:

| 関心事 | 担当 |
|---|---|
| Gherkin の構文(Background、Scenario Outline、tables、docstrings、tags) | `@cucumber/gherkin`(feature を平坦な「pickle」にコンパイルする公式パーサ) |
| Step のパターンマッチング(`{string}`、`{int}`、カスタム parameter type) | `@cucumber/cucumber-expressions` |
| 見やすいレポート | Allure(nukadoko は `allure-results` を出力するのみで、HTML のレンダリングは行いません) |
| 「何が何を証明するか」の承認と、それをどこに記録するか | チーム自身のプロセス(pull request のレビュー、CODEOWNERS、変更チケット、監査ログ) |
| **型付き step の契約** | **nukadoko** |
| **実行と計測(record)** | **nukadoko** |
| **Environment、secret** | **nukadoko** |
| **キーワードの意味論(判定するのは Then だけで、Then は claim で判定する)** | **nukadoko** |
| **run サマリ: 何が走ったかの証跡と、承認された基点からどの受け入れ基準と step ファイルが変わったか(比較が届く範囲で)** | **nukadoko** |

## 課題

ここでは、独立した 2 種類の腐敗が出会います。

**BDD の腐敗。**
Cucumber では、パターンが step 定義をグルーコードとして自然文に結び付けます。
グルーコードのライブラリは、目に見える合図がないまま劣化します。
重複した step が積み重なり、undefined な step は実行時になって初めて表面化します。
step が何を受け取り、何を返すかを定める型はありません。
何が送信され、何が受信されたかを記録しないため、レポートは「passed」としか言えません。
キーワードは装飾に過ぎません。
Cucumber は Then を Given とまったく同じように実行するため、assertion の step が状態を mutate することを防げません。

**agent の腐敗。**
AI の agent が受け入れ確認のためにブラウザ操作を即興で行うと、その agent は実行者と結果の報告者を兼ねます。
その構造では、agent が何も実行せずにもっともらしい結果を報告することを防げません。
即興で行った操作は、レビュー可能な成果物も残しません。

nukadoko は両方の欠落を塞ぎます。
操作の語彙はコミットされ、型付けされ、レビューされます。
ツールが実行を所有し、人の説明を信じる代わりに実際に起きたことを計測します。

## 成果物

nukadoko が扱うものはすべて、4 つの種類のどれかに属します。
誰が書くか、リポジトリに属するか、どれだけの期間を想定するかによって種類が決まります。

| 目的 | 成果物 | 書く | コミット | 寿命 | 読む |
|---|---|---|---|---|---|
| Contract | `.feature`、step 定義、`nukadoko.config.ts` | 人 | する | 永続 | 人、エンジン |
| Measurement | `.nukadoko/runs/<run_id>/`、`nuka run` 1 回につき 1 つのディレクトリ(run の結果である `run.json`、その Markdown のサマリである `summary.md`、evidence を含む各 step record である `steps/<id>/`、scenario 自身の evidence を書いたときだけの `scenarios/<id>/`、run が parse した feature の本文である `sources.json`、`nuka report` がその run について書いた export ファイルの一覧である `exports`、`--step` のときは、各一時停止のビューと待つ間にページが送ったものである `pauses/<n>/` と、`nuka step` が書いた各答えである `answers/<n>.json`)と、`.nukadoko/do/<id>/`(`nuka do` の step record) | ツール | しない | 最新 `retention.runs` 回分の run。`nuka do` の record と終わっていない run は `retention.adHocDays` 日 | run をレビューする人(そのサマリ)、`nuka report`、`nuka do --use` |
| Walk | 最新の walk の状態である `.nukadoko/walk.json`、どの run が walk を持つかを示す `.nukadoko/walk.lock/<n>`、`nuka step` が表示した walk の終わりである `.nukadoko/walks-reported/<n>` | ツール: `nuka run --step`、`walks-reported/` は `nuka step` | しない | 次の walk が置き換えるまで。walk の番号を決めるので、`nuka clean` は残します | `nuka step`、次の `nuka run --step` |
| Export | `.nukadoko/export/allure-results/`、および `nuka report --out` が `.nukadoko/export/` の下に書くほかのファイル | ツール | しない | 描き出した run と同じ | 他のツール |

この表が名指しているのはファイルです。
列の間にある区別は、「これを消すと何が起きるか」と「誰がこれを変えてよいか」という 2 つの問いに答えます。

- **Export が使い捨てなのは、導出されたものだからです。**
  消しても、`nuka report` が run ディレクトリからもう一度描き出します。
  Allure の CLI や CI の formatter など、nukadoko の外側の読み手のために存在します。
  nukadoko 自身は決して読みません。
- **コミットされるのは Contract だけです。**
  Contract は人が書き、レビューした約束です。
  その約束が green で通ったかどうかは、CI が pull request に投稿する run サマリにあります(「レビュー」を参照)。
  それはリポジトリではなく、forge が pull request とともに保ちます。
  Measurement は決してコミットされません。
  `nuka init` は Measurement を置く state directory を gitignore します。
  1 回の run の作業記録は、次の run について何も語らないからです。
- **Measurement には寿命があり、`nuka run` がそれを守らせます。**
  単位は run ディレクトリ 1 つ丸ごとです。
  run は計測したものすべてとともに消え、保たれた run の中のものが単独で消えることはありません。
  毎回の run の終わりに、最新 `retention.runs` 回分(既定 20)の run が保たれます。
  終わった run とは、終わったときに書いた `run.json` を持つ `runs/<run_id>/` のことで(「Scenario(スクリプト化された経路)」を参照)、その `started_at` で日付を持ちます。
  `nuka report` が最新の run を名指すときの規則と同じなので、両者が「どの run か」で食い違うことはありません。
  それより古い run ディレクトリは丸ごと消え、その run 自身の `runs/<run_id>/exports` が列挙する export ファイルと messages ストリームも一緒に消えます。
  読めない `run.json` や、`started_at` を日時として解釈できない `run.json` は、どの run の日付にもなりません。
  まだ書いている可能性のある run は順位付けされません。
  実行中の run や強制終了された run には、run.json として読める `run.json` がなく、終わったと証明できないものは消しません。
  そのような run ディレクトリは、mtime で日付を持ち、下の日数の規則に任されます。
  retention を適用する run 自身は、より新しい run が先に終わっていても、自分の適用で消されることはありません。
  `nuka do` の record(`do/<id>/`)と `run.json` のない run ディレクトリは、`retention.adHocDays` 日(既定 7)より古くなった時点で消えます。
  `nuka do --use` は設計上、日をまたいで `do/` の record を読むため、run の回数ではなく日数を与えています。
  寿命を過ぎた record への `--use` は、有効な方針を添えて拒否され、何も返さないまま終わることはありません。
  どちらの数字にも「無効」の値はなく、履歴を長く持ちたいプロジェクトは数字を上げます。
  既定値は判断です。
  これまでに測った最も重いスイートは run 1 回あたり約 50 MB なので、20 回で約 1 GB です。
  それより少ないと、数分おきに走るスイートでは 1 時間前に追っていた失敗が消えてしまいます。
  export ファイルは、run 自身の一覧を通してだけ消され、古さで消されることはありません。
  results ディレクトリは他のツールの Allure 出力と共有されることがあり、nukadoko が書いていないファイルは nukadoko が消してよいものではないからです。
  manifest の行は、symlink も含めて解決して `export/` の中のファイルになるときだけたどり、manifest 自体も、symlink ではない run ディレクトリのファイルであるときだけ読みます。
  よそからコピーした run ディレクトリに、プロジェクトのファイルを消す対象として名指させないためです。
  その行は、`nuka report` が書きえたものを名指す必要もあります。
  それは、ディレクトリでも symlink でもない通常のファイルで、大文字小文字やディレクトリの別名を問わず `allure-history.jsonl` という名前ではないものです。
  retention はそれ以外の行を飛ばし、古い run を消し続けます。
  `nuka clean [--dry-run] [--json]` は、カテゴリ丸ごとを消す操作として残ります。
  3 つのカテゴリをまとめて消します。
  `--dry-run` は実際の run と同じ計画を出力しますが、何も消しません。
  `nuka report --out` が state directory の外に書いたレポートは呼び出し側のファイルであり、`clean` は読みも消しもしません。
  `export/` の下で `clean` が消すのは、run の manifest が名指すファイルと `allure-results/` の中身だけです。
  `export/allure-history.jsonl` は `allure-results/` の中ではなくその隣にあるので、retention も `clean` も消しません。
  ここにある成果物のうち、新しい run で再現できないものはこのファイルだけです。
- **step record と run.json は同じ 1 行にいます。**
  違うのは粒度だけです。
  `run.json` の中の scenario のエントリと各 step record は、異なる 2 つの問いではなく、同じ問いに 2 つの解像度で答えます。
  `nuka do` には書く対象の scenario も run もないため、step record だけを書きます。
  ファイルの分割が表すのは粒度であり、別の概念ではありません。

## 型付き step

nukadoko は Cucumber のレイアウト規約に従います。
feature ファイルとそれを支えるコードは、`features/` の下に一緒に置きます。
移行するチームは、自分たちのメンタルモデルとディレクトリ構成をそのまま保てます。
型付き step は `features/steps/` に置き、1 つのファイルに 1 つの step を定義します: `features/steps/<name>.ts`。
ファイル名には kebab-case を使い、その名前が step 名になります。

discovery は `featuresDir` を歩き、`.ts`、`.mts`、`.js`、`.mjs` の各ファイルを対象にします。
step 名は、ファイル名から拡張子を取り除いた名前です。
discovery は、どの深さでも `node_modules` と `.git`、`.nukadoko`、`.vscode` などのドットディレクトリをスキップします。
`.d.ts`、`.d.mts`、`.d.cts` は step 定義ではなく型宣言であるため、対象から除外します。

discovery も、`.feature` ファイルを歩く処理も、シンボリックリンクをたどります。
そのため monorepo は、共有の step や feature を `featuresDir` にリンクできます。
どの処理も、各ディレクトリには一度だけ入ります。
そのため、ツリーの上を指すリンクがあってもループせず、同じディレクトリを指す 2 つのリンクがあってもファイルを二重に並べません。
`featuresDir` と `additionalFeatureDirs` から複数の経路で届く feature は、一度だけ読みます。
ファイルは実パスで区別し、最初に届いた経路の名前で報告します。
リンク先が存在しないリンクも、歩く対象に残ります。
その import や読み込みが失敗し、その失敗がリンクを名指しします。

discovery は `.cjs` と `.cts` のファイルを特定しますが、インポートしません。
どちらの拡張子も定義上 CommonJS であり、nukadoko は ESM-only です。
同じ CommonJS の go/no-go については、docs/typescript/doors.ja.md の「Compat steps(移行の扉)」を参照してください。
`nuka check` は、そのファイルを `step-file-unsupported-extension` として報告します。
この報告により、そのファイルの定義が説明のつかない `undefined-step` として再び現れることを防ぎます。

config と step ファイルは、Node 自身が型の除去で読み込みます。
Node は型注釈を空白に置き換え、残りを実行します。
そのため Node の下限は、これをフラグなしで行う最初のリリースです(22 系は 22.18、それ以外は 23.6)。
ここから 4 つの規則が出てきます。

- step ファイルは、別の step ファイルを `.ts` まで含めたファイル名で import します(`import createProject from "./create-project.ts"`)。
  `nuka scaffold --from` が書くのはこの綴りで、素の `node` が解決できるのもこの綴りです。
  ただし `tsconfig.json` が `extends` の連鎖を通しても下の 2 つのオプションのどちらも true にしていないとき、`scaffold --from` は代わりに `.js` の名前を書き、そのことを stderr の 1 行の `note:` で伝えます。
  こうして書いたファイルは、プロジェクト自身の `tsc` をそのまま通ります。
  連鎖の中に読めないファイル(パースできないファイル、どのファイルも指さない `extends`)があるときも `.js` の名前になり、`note:` がそのファイルと理由を示します。
  `tsc` は `rewriteRelativeImportExtensions` か `allowImportingTsExtensions` があれば受け付けます。
  `tsconfig.json` がどちらも指定していないとき、`nuka init` は前者を追加します。
  そのとき `init` は `extends` をたどります。
  継承元のファイルがどちらかのオプションを名指していれば、それがプロジェクトの選択です。
  オプションが `extends` を通してだけ届くとき、`init` は新しい `compilerOptions` を書きません。
  代わりに、継承の連鎖のどのファイルもどちらのオプションも設定していないこと、またはそのどれかを読めなかったことを stderr に書きます。
  `"module": "nodenext"` で TypeScript が書く `.js` の綴り(`create-project.ts` に対する `./create-project.js`)も、`nuka` の下では引き続き読み込めます。
  `.js` ファイルが無いときに `nuka` が `.ts` ファイルを試すからです。
  ただし素の `node` で実行するプログラムでは読み込めません。
- 実行時の振る舞いを持つ構文は読み込めません。
  `enum`、`namespace`、コンストラクタのパラメータプロパティです。
  `nuka check` はそのファイルを、Node が示す行で `step-file-import-failed` として報告し、書き換え方を示します。
  `"erasableSyntaxOnly": true` を設定すると、`tsc` が同じ構文を報告します。
  Node 23.x のこの報告はファイルを示しません。
  step ファイル自身の型の除去が失敗するときは、行は Node が示すものです。
  Node はファイルの型を、それが import するファイルより先に除去するからです。
  そうでないとき、finding は行を持たず、エラーは step ファイルが import するモジュールの中にあると伝えます。
- `type` なしで import した名前は、型の除去の後も import として残ります。
  そのため型をこの形で import すると、Node の "does not provide an export named" エラーで失敗します。
  `import type` を使えば避けられます(`"verbatimModuleSyntax": true` にすると `tsc` がそれを求めます)。
  その名前が `nukadoko`、`nukadoko/compat`、`nukadoko/matching` が export する型(`IWorldOptions` など)のとき、finding は `import type` と書くよう伝えます。
  それ以外のモジュールについては型と書き間違いを区別できないので、何も足しません。
- `"type"` のない `package.json` のもとでは、Node は `.ts` や `.js` のファイルを 2 回解析し、読み込むたびに `MODULE_TYPELESS_PACKAGE_JSON` の警告を出します。
  ファイルは読み込めるので、`nuka check` はこれを注記 `package-type-missing` として報告し、`"type": "module"` を追加すべき `package.json` を名指します。

discovery は 1 回ごとに、それ自身のモジュールグラフでファイルを読み込みます。
そのため 2 回 discovery を行うプロセス(テスト、実行中のプロセスの下で編集された config)では、各ファイルのトップレベルのコードが再び実行され、2 回の discovery がモジュールを共有することはありません。

リポジトリのルートなどを `featuresDir` に設定すると、同じように歩く範囲が広がります。
その木の中にあるビルド成果物も、名前が上記 4 つの拡張子のいずれかで終わる場合は glue になり得ます。
`node_modules` とすべてのドットディレクトリは、`featuresDir` の設定にかかわらず除外されます。

広い設定は、`nuka check` が見つけるものだけでなく、その動作も変えます。
discovery は歩いた各ファイルをインポートします。
そのため、モジュールは本来読み取り専用のコマンド中に環境を読み、接続を開き、ファイルを書けます。
`featuresDir` がアプリケーションと glue の両方を含む場合、discovery はアプリケーションのトップレベルのコードを実行します。
scenario がプロセスとして実行するファイル(偽のサーバ、fixture のスクリプト)は、同じ理由で `featuresDir` の外に置きます。
discovery は `nuka check` のたびにそれを import し、トップレベルで子プロセスを起こしたり socket で listen したりするモジュールは、そこでそうしてしまうからです。

```ruby
class CreateProject < Nukadoko::Step
  pattern "a project {name:string} exists" # named capture, see below
  description "Create a project and return its id"
  args { string :name }
  returns do
    string :id
    string :name
  end
  mutates true # default true; see keyword semantics

  def run(request:, args:)
    request.post("/projects", data: { name: args.name }).json
  end
end
```

```ts
import { defineStep, z } from "nukadoko";

export default defineStep({
  pattern: "a project {name:string} exists",  // named capture, see below
  description: "Create a project and return its id",
  args: z.object({ name: z.string() }),
  returns: z.object({ id: z.string(), name: z.string() }),
  mutates: true,                               // default true; see keyword semantics
  async run({ request }, args) {
    const res = await request.post("/projects", { data: args });
    return res.json();
  },
});
```

- `pattern` は step を Gherkin のテキストに結び付けます。
  `patterns: [...]` はエイリアスを許可し、両方指定すると連結されて `pattern` が先に来ます。
  step は pattern を完全に省略できます。
  その場合は agent 向けの CLI 専用の語彙になり、feature ファイルからは見えませんが他の step からインポートできる、型付きの部品になります。
  `args` / `returns` のスキーマが合成の正しさをチェックし続けます。
- pattern 内のすべてのパラメータには名前が付きます。
  `{key:type}` はそのキャプチャを args のキー `key` に結び付けます。
  マッチング処理は名前を取り除き、素の `{type}` を `@cucumber/cucumber-expressions` に渡します。
  構文の所有者は変わらず、名前はその上に乗る薄い層にすぎません。
  名前は必須です(pattern 内で名前のない `{string}` は `nuka check` のエラーになります)。
  代替案(宣言順にキャプチャをスキーマのキーに結び付ける方法)では、キーの順序が入れ替わったときに同じ型の値 2 つが黙って入れ替わってしまい、静的チェックではそれを検出できないからです。
  この結び付きは、pattern 自体の中で見えることによってレビューに耐えなければなりません。
  エイリアスはすべて同じキー集合に結び付かなければなりません。
  1 つの pattern の中で同じキーが 2 回キャプチャされるのはエラーです。
  args の 1 つのフィールドが持てる値は 1 つであり、最後のキャプチャだけを残すと、それより前の値が黙って落ちるからです。
  `nuka check` はその pattern を報告し、`nuka run` は step 本体を呼ぶ前にその結び付きを拒否します。
  どちらもそのキーを名指しします。
- pattern のリテラル部分も自由な散文ではなく、それ自体が cucumber-expressions の構文です。
  裸の `(` `)` は optional text、裸の `/` は alternation を意味するため、リテラルとして書きたい場合はエスケープしなければなりません。
  `pattern` の文字列リテラルの中では `\\(` `\\)` `\\/` と書きます(パースされた式の中の 1 つのバックスラッシュは、TS のソースでは 2 つになります)。
  スキーマの不一致と違い、エスケープを忘れてもビルドは成功し、step も登録されます。
  そして pattern は、それが書かれた対象の pickle のテキストに一切マッチしなくなります(検証で 2 つの独立した corpus がこれを踏みました)。
  `nuka check` は黙っていません。
  pattern をエスケープすればマッチする feature の行は `undefined-step` として報告され、step の名前とエスケープを示すヒントが付きます。
  中身のない裸の `()` は、それ自体が `pattern-syntax-error` です。
  どの feature の行も使わない pattern は報告されません。
- optional group の中にパラメータを入れることはできません。
  これは cucumber-expressions から継承した制約です。
  ただしこの制約が縛るのは group の構文であって、パラメータ自身ではありません。
  自分の regexp が optional なカスタム parameter type(`( from '…')?` か空にマッチする `{dir:from-dir}` など)は合法で、「末尾の場所句だけが違う同じ step」を 1 つの定義に畳む正規の方法です(args 側のキーは `.optional()` にします)。
  カスタム型を使わない場合は、変種ごとに別の step 定義が必要になります。
- エイリアスは、args のレベルで真に交換可能な文(キー集合も `run()` の挙動も、どちらの言い回しにマッチしても同じ)のためのものです。
  `run()` がどちらの変種にマッチしたかを知る必要がある場合(挙動が言い回しそのもので分岐する場合)は、キー集合が偶然一致していても、変種ごとに別の step にします。
  1 つのエイリアスにまとめてしまうと、その分岐がレビュアーから見えなくなります。
- 複数形: 純粋な接尾辞の複数形(`message(s)`)には cucumber-expressions 純正の optional text `(s)` を使い、エイリアスは不要です。
  名詞自体の形が変わる場合(末尾に `s` が付くだけではない場合)は、代わりに `patterns` エイリアスを使います。
- 上記のキャプチャ除去とマッチングの仕組みは、`nukadoko/matching` の `resolveStaticPattern` として単体でも export されています。
  pattern を 1 つ渡すと(`kind: "typed"` または `"compat"`、string または RegExp)、テキストに一致するかどうかを返す関数か、追跡可能な理由付きの `ok: false` のどちらかを返し、黙って `false` を返すことはありません。
  これは `nuka run` がすでに構築しているのと同じマッチングの仕組みを呼び出すのであって、2 つ目の実装ではありません。
  そのため、このパッケージの外にある呼び出し元(たとえば、Gherkin の行がどの step に結び付くかを解決するエディタ)と `nuka run` 自身とが、pattern が何に一致するかについて食い違うことは決してありません。
  解決に使う parameter type はビルトインだけです。
  ワークスペース自身の `config.parameterTypes` や compat の `defineParameterType` 呼び出しを解決するにはそのワークスペースのコードを実行する必要があり、純粋に静的な呼び出し元の範囲外です。
- `args` / `returns` は zod のスキーマで、実行境界でバリデーションされます(args は実行前、returns は実行後)。
  バリデーションの失敗は失敗した実行として扱われ、result は保存されません。
  キャプチャは parameter type によって型強制され(`{int}` → number、カスタム型はそれぞれの transformer による)、そのあとスキーマが契約になります。
  この対応関係は双方向に静的にチェックできます(`nuka check`)。
  組み込みキャプチャの JS 型と、number・string・boolean・bigint のスキーマとの食い違いは、スキーマがキャプチャした値を型強制しないときだけ報告されます。
  組み込みキャプチャの JS 型は、`{int}` `{float}` `{double}` `{byte}` `{short}` `{long}` が number、`{word}` `{string}` 無名の `{key:}` `{bigdecimal}` が string、`{biginteger}` が bigint です。
  pipe と transform は入力側で判定します。
  union、`z.any()`、preprocess、カスタム parameter type は報告しません。
  `z.coerce.number()` は `{string}` を受け入れ、`z.coerce.string()` は `{int}` を受け入れます。
  その値がパースできるかどうかは実行が決めることなので、静的チェックはそこでは沈黙します。
  スキーマのキーを持たないキャプチャはエラーです。
  ある行の何によっても埋まりようのない **required** なスキーマキーも同様にエラーです(キャプチャも table/docstring も `from` もない)。
  その行は args のバリデーションに失敗する以外にありえないからです。
  この逆方向は、キーが何かツールに見えない方法で埋まっているかもしれないという理屈のもと、しばらく未チェックのままでした。
  `from` が残る方法を可視化することでその隙間を埋めたため、残っているのは単に説明されていないだけでなく、正真正銘埋まりようのないものです。
  table は `string[][]`、docstring は `string` としてキーに届くため、素の string キーに付けた table、または array、number、boolean、object のキーに付けた docstring は `table-docstring-key-mismatch` として報告されます。
  table を付けた array キー、coerce するスキーマ、pipe、transform、union は沈黙します。
- pattern、table/docstring、`from` のどれも埋めず、しかもスキーマが宣言していない args キーは、`nuka describe` がそのスキーマについて公開する契約に従います。
  `nuka describe` は各オブジェクトの `args` スキーマを `z.toJSONSchema` で公開します。
  素の `z.object(...)` は `additionalProperties: false` になり、step の `args` をバリデーション済みの値に変える経路はすべて、同じ閉じた形に対してパースします。
  対象は `nuka do`、`nuka run`、part が呼ばれる `call` fixture です(「Parts」を参照)。
  宣言していないキーは、黙って捨てられるのではなく拒否されます。
  `nuka describe` はその閉じた args スキーマを、呼び出し側が渡さなければならない入力として描きます。
  そのため `required` に載るのは、呼び出し側が省略できないキーだけです。
  `.default(...)` を持つキーは `required` に入りません。
  `returns` は出力のスキーマのままです。
  default 付きのキーは `returns` では required のままです。
  step が返した値には、そのキーが必ず含まれるからです。
  余分なキーをどう扱うかをすでに述べているスキーマ(`z.looseObject`、`.passthrough()`、`.catchall(...)`)は、その catchall つきで公開されます。
  `additionalProperties` は `{}` か、catchall 自身のスキーマです。
  同じ経路はその catchall をそのまま残します。
  閉じた形に強制すると、公開済みの契約が許しているキーを拒否することになります。
  `from`/`--use` が埋めるキーは決して指摘されません。
  どちらも、その step 自身が宣言したキーしか名指せないからです。
  成功した record の `args` は検証済みの値そのものなので、スキーマ自身の `.default(...)` が埋めたキーは、その行で誰も書いていなくても現れます。
  失敗した record は与えられたものをそのまま保持します。
  読み手が生の値をもっとも必要とするのがそこだからです。
  part 自身の `CallEntry.args`(「Records」を参照)は、どちらの結果でも生のままです。
  ここで変わったのは何を受け入れるかであり、何を書き残すかではありません。
- step に付いた data table や docstring は、名前付きキャプチャも `from` の宣言も引き受けていない唯一の必須 args キーに結び付きます(table は `string[][]` として、docstring は `string` として)。
  だから 1 つの step が、同じ行で 1 つのキーを前の step から、もう 1 つを添付から受け取れます。
  他のものと同様にスキーマでバリデーションされます。
  Gherkin の table が初めて型を持つことになります。
  attachment が存在するのに未消費の必須キーが 0 個または複数ある場合は `check`/`run` のエラーになります。
  予約されたキー名はありません。
- `from` は、pattern がキャプチャしなかった args キーの値がどこから来るかを宣言します。
  `from: { projectId: [createProject, "id"] }` は「`projectId` は、この scenario 内で以前 `createProject` が返した結果の `id` である」という意味になります。
  executor は args のバリデーションより前にこのキーを埋めるので、キーは required のままにでき、スキーマはその step が実際に何を求めているかを言い続けられます。
  値になれるのはキー名だけで、決して変換ではなく、1 つのキーは互いに排他的な複数の生産者を列挙できます。
  なぜその制限こそが要点なのか、候補がどう解決されるのか、そしてキー名だけでは足りないときにどうすればよいかは「step の連鎖」を参照してください。
- `returns` に何を入れるかが、失敗したときに何を手がかりに診断できるかを決めるので、「後続の step が参照するものを返す」を設計の指針にするのは誤りです。
  その指針は、この step 自身の正しさが依存しているのに下流の何にも読まれない値(計算した日付、選んだ id、送信前に解決した名前)をすべて落としてしまいますが、それらこそまさに run が失敗したあとに step record が問いただされる値です。
  返せば step record 上にバリデーション済みの事実として載り、「実際には何を送ったのか」という問いに答えがあります。
  返さなければ、その答えは他人のシステムが書いたエラーメッセージから再構築するしかありません。
  これは `observed` と `sections` 自身の「計測して残す」という理屈を、step 自身が埋める唯一のフィールドに適用したものです。
- `visible: false`、`count: 0`、空文字列のように不在を主張する観測は、存在を主張する側には無い曖昧さを、まさにその形で抱えます。
  対象が本当にそこに無いのか、ページがまだ描画を終えていないだけなのかのどちらかであり、step が別途言わない限り、この 2 つの状況は step record 上で同じ値を生みます。
  `returns` が不在を運びうる step は、その隣に、読み取り自体が妥当だったことを証明する何かを運ぶべきです。
  つまり、不在が早すぎる問い合わせの症状ではなく本物の答えである状態に、ページが達していたことです。
  それが無ければ、レビュアーが step record から立てられるどの仮説も等しくそれと整合してしまい、それが反証不可能ということの実際の意味です。
  存在の主張にはそうした連れ添う証拠は要りません。
  `visible: true` は、その読み取りが描画済みのページに着地したことをそれ自体で証明します。
  隠れた要素も未描画の要素も `true` を生み出せないからです。
  肯定の主張はそれ自身を保証し、否定の主張はそうしないという、この非対称性こそが、両者に同じ規約を当てはめるのではなく別々に扱う理由です。
  これが最も効いてくるのは、一見無関係に見える場面です。
  「条件が満たされない限り非表示」と書かれた受け入れ基準は、未描画のページが生み出すのと同じ `false` によって満たされてしまうため、それを主張する scenario は、ページが一度も読み込みを終えないまま green になり得ます。
  間違った理由で green になったのか正しい理由で green になったのかは、step record に readiness の証拠が無い限り見分けが付きません。
  受け入れ基準を、起きたか起きなかったかのどちらかである実行に結び付けることが目的のツールは、それを些細な隙間として扱うわけにはいきません。
  それこそがその隙間です。
- `mutates`(デフォルトは `true`)は、その step が触れる範囲のどこかで状態を変更するかどうかを表します。
  読み取り専用の step は `mutates: false` を宣言します。
- step は、実行するか claim を宣言するかのどちらかです。
  上の例は実行する step で、`run` が操作して結果を返します。
  Then は `run` の代わりに `claims` を宣言し、system を読む省略可能な `observe` と、省略可能な `poll` を添えます。
  各 claim は nukadoko が判定します(「Claims」を参照)。
  claim step には `returns`、`mutates`、`parts` がなく、claim step に結び付くのは Then の行だけです。
- `parts`(デフォルトは `[]`)は、この step 自身の `run` が `call` fixture を通じて呼び出すことがある step を列挙します(「Parts」を参照)。
  どれも呼ばない step はこれを省略でき、`from` と同じ慣習です。
- `requires`、`gives`、`ends`(デフォルトは `[]`)は、値が運ばないときに step が依存し変える state を宣言します。
  サインインしている人がその例です(「States」を参照)。
- `returns` は省略できます。
  省略すると空のオブジェクトの schema がデフォルトになり、何も返さない `run` は `{}` として記録されます。
  これは、後の step が引用するものも、失敗の診断に使うものも持たない step に向いています。
  たとえば、フラグを立てるだけの Given です。
  何かを観測する step は、それを返すことに変わりありません(前述)。
  キーを持つオブジェクトを返す `run` は、そのキーを挙げる `result_invalid` で step を失敗させます。
  そうしなければ record には `{}` が残り、step が通る一方で値が失われるからです。
  `returns` を宣言した step の意味は変わりません: `run` はその schema が検証する値を返し、何も返さなければ step は失敗します。
  そのときのメッセージは、`run` が何も返さなかったと述べます。
  値が Promise であるキーには、`run` の中の呼び出しに `await` が要ることが添えられます。
- `run` の本体は、自分が分割代入した fixture の上で自由に書ける TypeScript です。
  合成とは、別の step モジュールをインポートし、同じ fixture bag でその `run` を呼び出すことです。
  共有ヘルパーは通常のモジュール(例: `features/steps/lib/`)に置きます。
- 意味的な正しさ(実装が description と pattern の主張どおりに動くかどうか)は、ツールではなく PR レビューによって保証されます。
  `steps/` は CODEOWNERS で保護してください。

### Context API

step の `run` は、素の分割代入パターンで **fixture bag** を受け取ります: `run({ page, section }, args)`。
名前はアルファベット順に並べます。
executor は、step が分割代入した fixture だけを構築します。
step が `page`、`context`、`pageAs` のどれも名指さなければ、その step のためにブラウザを起動しません。

ブラウザの動作は、中心となる設計目標から生じる帰結です。
`run({ page }, args)` は「page を渡してほしい」という意味ではありません。
このオブジェクトパターンは、`check` が `run` を呼ばずにパースする静的な宣言です。
`check` はすでに `pattern`、`args`、`returns`、`from` も実行せずにパースします。

したがって、step の作成者はファイルを書くときに `page` を宣言します。
step が実行時の動作で `page` を要求するわけではありません。
`check` は `run` のソーステキストをパースし、executor は同じ宣言から fixture を構築します。
静的チェックと実行は、一つの情報源を使います。

`from` は、step の出力についてこの設計を確立しました(「step の連鎖」を参照)。
静的な宣言は、実行を後から説明せずに制御します。
fixture bag は、同じ設計を資源に適用します。

Playwright の fixture も同じ分割代入構文を使いますが、この類似が設計を決めたわけではありません。
Playwright では、このパターンが runner に構築対象を指示します。
nukadoko では、このパターンがまず `check` に宣言を渡します。
その結果として、パターンは構築指示にもなります。

fixture の名前:

- `page: Page`: `config.browserContext` から作った新しい browser context の Playwright の Page です。
  system の base URL(「テスト対象のプログラム」を参照)は browser context に渡されるため、`page.goto("/path")` はそれを基準に解決されます。
  標準の URL 規則が適用されます: 先頭のスラッシュは、baseURL 自身のパスに追加されず、そのパスを置き換えます。
  この動作は、Playwright 1.61.1 と `baseURL: "https://demo.playwright.dev/todomvc/"` を使って計測しました。
  `goto("/")` はホスト自身の根である `https://demo.playwright.dev/` に着地します。
  `/todomvc/` 配下のアプリには着地しません。
  `goto("./")` と絶対パスの `goto("/todomvc/")` は、どちらも `https://demo.playwright.dev/todomvc/#/` に着地します。
  アプリがパスの下にあるスイートは、最初のナビゲーションでこの 2 つの書き方のどちらかを使います。
  そこでは、先頭が裸のスラッシュを使いません。
  ブラウザは、step 自身の bag が構築されるときに起動します。
  ブラウザが起動するのは、`page` または後述の `context` が step の分割代入した名前に含まれるときだけです。
  ブラウザがそれより早く起動することも、どちらの fixture も名指さない step のために起動することもありません。
- `context: BrowserContext`: `page` がすでに属している `BrowserContext` です(`page.context()`)。
  2 つ目の context ではありません。
  step は `context.newPage()` で 2 枚目のタブを開けます。
  step は、executor が公開していない後述の `browser` を必要としません。
- `await pageAs(name, options?)`: `page` と同じブラウザの中にある、`name` という名前の専用の browser context の `Page` です。
  cookie と storage はその context だけのものなので、cookie で人を覚えるアプリに対して、1 つの scenario の 2 人は 2 人のままです。
  `options` はその 1 つの context のための Playwright 自身の `BrowserContextOptions` で、たとえば `{ javaScriptEnabled: false }` です。
  `config.browserContext` の上に適用されます。
  `baseURL` は `page` と同じように渡されます。
  `config.browserContext` の `storageState` は渡されません。
  その context は別の人だからです。
  context は scenario の中でその `name` が最初に呼ばれたときに開き、後の呼び出しは同じページを返します。
  後の呼び出しが別の `options` を渡すと `ContextOptionsConflictError` を投げます。
  Playwright は context を作るときにオプションを固定するので、2 つ目のオプションは無視するしかないからです。
  比較には最初の呼び出しのときのオプションを使い、値が `undefined` のキーは無いものとして扱います。
  `name` は小文字、数字、ハイフンの 1 文字から 64 文字で、先頭は文字か数字です。
  名前がファイル名の一部になるからです。
  それ以外の名前は `InvalidContextNameError` を投げます。
  context は、返されたページの `page.context()` です。
  `pageAs` を分割代入しても何も起動しません。
  起動するのは最初の呼び出しです。
  後述の「1 つの scenario の複数の人」を参照してください。
- `request: APIRequestContext`: `config.requestContext` から作り、system の base URL を持つ Playwright の APIRequestContext です。
  上の `page` と同様に、base URL は任意です。
  複数のホストに絶対 URL だけでアクセスするスイートには、指定する単一の base URL がありません。
  nukadoko は、この fixture を満たすためだけにプログラムを強制しません。
  base URL が無い状態で step が相対パスを渡すと、Playwright がエラーを発生させます。
  nukadoko は、そのエラーを先に防ぐために Playwright の URL 解決を再実装しません。
- `env`: 設定された envFiles から得た読み取り専用の環境変数に、config の `program` の system の `env` を重ねたものです(「テスト対象のプログラム」を参照)。
  ファイルの形式は「Environment、secret」にあります。
  この fixture は決定論を強制します: プロセス環境は決してマージされません。
  secrets の redaction も強制します: redact できるのは、nukadoko がロードした値、step が登録した値、`redactFields` のフィールドが運んだ値だけです(「Environment、secret」を参照)。
  これは便利機能ではありません。
  step が受け取るオブジェクトは、そのマージ済みマップをコピーして書き換え不能にしたものです。
  プロパティへの代入は失敗します。
  step モジュールは strict なので、その代入は TypeError を投げます。
  そのため、ある step での書き込みは、後の step からも後の scenario からも見えません。
  設定済みのキーを読むと、ロードされた値が返ります。
- `requireEnv(name)`: `env[name]` と同じ値を返します。
  必須の変数を読む各 step が自分で書くことになる存在チェックを提供します。
  値が欠けていると投げるため、`undefined` ではなく `string` を返します。
  空文字列も欠落として扱います。
  envFile の `KEY=` という行は「キーが省略された」ではなく `""` にパースされます。
  変数を必須と宣言した step は、どちらの場合も同じように壊れています。
  エラーはキーだけを名指しし、値を決して含みません。
  欠落した値には示す値がありません。
  値を決して運ばない形は、後から redaction の抜け穴にはなりません。
  エラーは、修正する envFile を特定できません。
  この fixture が見るのはマージ済みの結果だけであり、`config.envFiles` のリストは決して見ません。
  すべてのキーを一度に必要とする稀な step のために、`env` は残ります。
  `requireEnv` に渡したすべての名前は、step record の `required_env` に記録されます(「Records」を参照)。
  呼び出しが値を見つけた場合も投げた場合も、この記録が行われます。
  名前は読み取り順に並び、重複が除かれます。
  同じ値を `env` から直接読むと、記録は残りません。
  その経路はプレーンなオブジェクトなので、ライブラリは読み取りを認識しません。
- `baseURL`: `fetch` の呼び出しのように、手作業で URL を組み立てる稀な場合に使う、system の base URL です。
  一般的な経路には、上記のとおり base URL が渡されます。
  tree にプログラムが無いとき、またはその system に `serve` も `url` も無いときは `undefined` です。
  絶対 URL だけを使うスイートでは、これは正当な状態です。
  エラー状態ではありません。
- `services`: system のプログラムの各サービスを名前で引けるもので、それぞれ `url`、`port`、`root`、`dir`、`env` を持ちます(「テスト対象のプログラム」の「サービス」を参照)。
  primary のサービス以外に届く step のためのもので、`services.billing.url` のように使います。
  URL の無いサービスは `url` と `port` が undefined です。
  プログラムが書いていない名前は `UnknownServiceError` を投げ、プログラムが書いているサービスを名指します。
  `undefined` として読まれ、host の無い request で後から失敗することはありません。
  値は system のどの scenario でも同じです。
- `setupResult`: system の `setup` が返したもの(「テスト対象のプログラム」の「Steps reach(step が届く範囲)」を参照)で、テストのテナントやアカウント、その system が用意したものを読む step のためのものです。
  `setupResult.tenant` のように使います。
  system ごとに 1 つの値で、その system のどの scenario でも同じであり、JSON の値です。
  `--concurrency` の worker も system が作ったものを読めます。
  プログラムが `setup` を書いていない system、または `setup` が何も返さなかった system でこれを読むと `SetupResultMissingError` を投げ、`nuka check` は何も実行する前に `setup-result-missing` を報告します。
- `resultOf(stepModule)`: 現在の scenario で、その step が直近に成功した実行のバリデーション済み result を返します。
  `nuka do` の下、またはその step がまだ成功していない場合は `undefined` を返します。
  これは scenario 経路のデータチャネルです。
  意図的に World にはしていません。
  ここには何も書き込めません。
  読めるのは、`returns` スキーマを通過した result だけです。
  依存関係は、他の step モジュールへの目に見える `import` です。
  その step 自身のスキーマが依存関係を型付けし、diff は依存関係をレビュー可能にします。
  「その listing は閉じている」のような feature の一文は、参照先がバリデーション済み result を生成したときだけ実装できます。
  `from` は同じ読み取りの宣言的な形です(「step の連鎖」を参照)。
  まず `from` を使います。
  `resultOf` は、キー名で表せない読み取りのために残ります。
  discovery が登録しなかった `Step` を渡すと、`undefined` を返さずに投げます。
  この規則が捕まえる間違いについては、「step の連鎖」を参照してください。
  claim step の中では throw します。
  claim step が前の step の値を受け取るのは `from` を通してだけなので、値がどこから来たかを record が名指しします(「Claims」を参照)。
- `await call(stepModule, args)`: この step が `parts` で宣言した step のひとつを実行し、バリデーション済み result を返します(「Parts」を参照)。
  part 自身の `args` スキーマが args をバリデーションします。
  part の `returns` スキーマが result をバリデーションします。
  呼び出しは、この step 自身の step record の `calls` 配下に記録されます。
  `parts` が宣言していない step は、実行せずに投げます。
  discovery が登録しなかった step も、実行せずに投げます。
- `section(label: string): void`: 実行が名前の付いた段階に到達したことを記録します。
  同期的であり、返り値はありません。
  対になる「終了」呼び出しはありません。
  すべての呼び出しは、呼び出し順に step record の `sections` へ追加されます(「Records」を参照)。
  一度も呼ばない step には `sections` キーがありません。
  これは `used` と同じ規則です。
  意図的に、ブロックを囲む関数(`section(label, fn)`)ではなく、裸のマーカーにしています。
  ブロックを囲む形では、入れ子、早期 `return`、境界をまたぐ `await` の意味を定義する必要があります。
  この fixture が答える問いには、これらの定義は必要ありません。
  この fixture は、止まったブロックの形ではなく、実行が止まった場所を記録します。
- `await poll(fn, { description, timeout, interval })`: 要求されたがまだ存在しない状態のための submit-poll-fetch ループです。
  `fn` は、その状態が存在するまで `undefined` を返します。
  `poll` は、最初の定義済みの値を返します。
  `timeout` の予算が先に尽きると、`poll` は `PollTimeoutError` を投げます。
  この予算は、実行中の試行を含みます。
  予算が尽きた時点でまだ完了していない試行はそこで終わり、その後に届いた値は返り値になりません。
  `timeout` と `interval` は、どちらも 0 より大きい有限のミリ秒でなければなりません。
  省略したときは既定値を使います。
  `timeout` の既定値は 30000、`interval` の既定値は 500 です。
  `NaN`、`Infinity`、0、負の数は、最初の試行の前に `InvalidPollOptionsError` を投げます。
  完了したすべての呼び出しは、step record の `polls` に保存されます(「Records」を参照)。
  record は、試行回数、待機時間、結果を示します。
  `fn` が poll する値は、実装の詳細ではなく契約上の選択です。
  その値を観測対象自身の存在にすることはできません。
  その場合、正しい合格状態が不在である対象は、まだ描画されていない対象と見分けられません。
  存在を poll すると、`fn` は step が答えるべき結果を返せません。
  代わりに、対象について断定できるようにする条件を poll します。
  たとえば、loading フラグが false になる、count が定義済みになる、データの到着後に page が必ず何かを描画する、という条件です。
  その条件が解決した後だけ、対象を読みます。
  `page.waitForSelector` または `waitForLoadState` を使うブラウザ上の直接の待機も同じように待ちますが、record は残しません。
  `poll` を使うと、`at`、`attempts`、`waited_ms`、`outcome` が step record に追加されます。
  これらのフィールドだけが、事後に「最初の試行で解決し、待機は何もしなかった」と「4 秒後に解決した」を区別できます。
  これは、Allure の result が `declared:` 接頭辞で示す、自己申告と計測の間の同じ境界です(「Allure results」を参照)。
  ここでは、その境界が、ツールが計測した待機と Playwright 内で見えずに発生した待機を分けます。
- `evidence.attach(name, body)` / `evidence.path(name)`: 他の fixture が扱わない唯一の不足を埋めます。
  上の他の fixture はすべて、harness が自分で収集するものを返します。
  以前は、step だけが生成できるアプリ固有の証跡を受け取る fixture がありませんでした。
  たとえば、DB のスナップショット、子プロセスが scratch のディレクトリの外に書いたファイル、http.jsonl が残す 16 KiB を超えたレスポンス本文の全体です。
  `attach` は `body`(`string | Uint8Array`)を、この実行自身の evidence directory に書き込みます。
  このファイルを step record の `evidence.attachments` に記録します(「Records」を参照)。
  同じ `name` で 2 回呼ぶと、最初のファイルを上書きせず、両方のファイルを残します。
  大文字小文字だけが違う `name` も、この目的では同じ名前です。
  2 回目の呼び出しには同じ接尾辞が付き、大文字小文字を区別しないボリューム上で 1 つのファイルに重なりません。
  `path` は Playwright 自身の `testInfo.outputPath()` です。
  何も書き込まずに、同じ directory の下へ衝突しない絶対パスを割り当てます。
  step record に載るのは、実行が終わる前に step が書き込んだパスだけです。
  `path()` の呼び出し後に書き込まなければ、何も追加されません。
  両方のメソッドが 1 つのオブジェクトにあるのは、executor から同じ情報を必要とするからです: この step 自身の evidence directory です。
  step が一方のメソッドを必要とする頻度は、もう一方を必要とする頻度とほぼ同じです。
  パス区切りを含む `name` は拒否されます。
  `.`、`..`、空文字列のいずれかと等しい `name` も拒否されます。
  `record.json`、`final.png`、`trace.zip`、`http.jsonl`、`program-log.<service>.txt`、`program-log-late.<service>.txt`、`events.<service>.jsonl`、`events-late.<service>.jsonl`、`events-read.jsonl`、`mcp.jsonl` と等しい `name` も拒否されます。
  claim step の `judged_view` が入るディレクトリの名前 `judged` も拒否されます。
  `nuka do` では、record の隣にある system の directory の名前 `system` も拒否されます。
  `process-<n>.stdout.txt`、`process-<n>.stderr.txt`、`process-<n>.stdin.txt`、`process-<n>.json` という形の `name` も拒否されます。
  大文字小文字だけが違う綴りも同じです。
  それらは harness がその directory に自分で書くファイルであり、step の名前がそこに重なるとそのファイルを置き換えるからです。
  拒否は `ReservedEvidenceNameError` です。
  nukadoko は、これらの名前を黙って書き換えません。
  step が要求していない名前を信頼するよりも、その呼び出しで明確なエラーを出す方が適切です。
- `scratch.dir(prefix?)` / `scratch.copy(source)`: step が自由に書き込める一時ディレクトリです。
  `dir` は OS の一時ディレクトリの下に空のディレクトリを作り、その絶対パスを返します。
  名前は `prefix`(既定は `nukadoko-scratch`)で始まります。
  パス区切りを含む prefix は `InvalidScratchPrefixError` を投げます。
  `copy` は `source` を新しいディレクトリにコピーし、そのディレクトリを返します。
  ディレクトリの中身はその直下に置かれ、ファイルはそのファイル自身の名前で置かれます。
  相対パスの `source` はプロジェクトのルートを基準に解決されます。
  どのディレクトリも、scenario が終わるときに、成功でも失敗でも削除されます(`nuka do` では実行が終わるときです)。
  step record は、それぞれを `evidence.scratch` に記録します(「Records」を参照)。
  片付けが executor の役目なのは、scenario が終わったことを知っているのが executor だけだからです。
  step が自分でディレクトリを削除すると片付けが scenario に入り込み、削除を忘れると漏れます。

待ちがどこに属するかは契約の問題であり、便利さの問題ではありません。
効果が非同期に別の場所へ現れるシステムに書き込む step は、書き込みが受理された時点では終わらず、次の step が見る対象に効果が現れた時点で終わるため、待ちはその step の内側に属します。
これは「契約はその step が何を要求するかを言う」という規則を、後ろ向きではなく前向きに読んだものです。
代わりに待ちを後続の step に置くと、その step が待って scenario が通るため、うまく動くように見えますが、待ちは必要とした操作ではなく経路に付き、同じ状態へその step を通らずに到達する別の scenario は何も待たずに失敗します。
その結果、一つの scenario だけが red になり、兄弟の scenario は green のままなので、その scenario 固有の性質に見えますが、実際は違います。
green な scenario は待ちが正しく置かれている証拠にはならず、必要な待ちが偶然さらに下流から供給された可能性があるため、それらを通らない経路だけが待ちの本来の所属先を示せます。

`page` と `request` は、nukadoko 自身の型ではなく Playwright 自身の `Page` と `APIRequestContext` をそのまま返します。
これは代償を伴う選択であり、その代償ごと「Out of scope」に明記してあります。

`expect` は fixture ではなく、Then は `expect` を呼びません。
Then は claim を宣言します(「Claims」を参照)。
実行する step は、操作の前にある状態を待つために、`import { expect } from "playwright/test"` で直接インポートすることはできます。
matcher が Playwright のテストと同じようにアサーションするかどうかは呼び出し対象だけでは決まらず、`toMatchAriaSnapshot`(locator)、`toHaveScreenshot`(`page`)、`toMatchSnapshot`(値そのもの)は、`toBeVisible`、`toBe`、`expect.poll` と同じ 3 種類の対象を取りますが、runner の外ではいずれも `"<name>() must be called during the test"` を投げます(Playwright 1.61.1 で計測)。
違いを決めるのは matcher が runner の現在のテストに紐づく snapshot ファイルを読み書きするかであり、step には現在のテストがありません。
Then がロケーターのツリーに問うことは、nukadoko が ARIA スナップショットを取る `fits-aria-snapshot` の claim で述べます(「Claims」を参照)。
これは他の fixture と同じ規則から生じます: fixture は executor が注入する必要のあるものだけを運び、`expect` は executor が所有するものを必要とせず、アサーションの証跡はすでに trace の `actions` を通じて step record に届くため(「Records」を参照)、fixture にすると Playwright が公開済みの export の裏に何もないメンバーを追加するだけです。

`browser` も fixture ではなく、これは省略ではなく拒否です。
`context` は fixture なので、2 枚目のタブが要る step は、何も新しく起動せず、`page` がすでに属している context の `context.newPage()` を使います。
`browser` そのものを渡すと、step は `browser.newContext()` を呼び、executor が認識しない、計測も trace もされず、その run が書くすべての step record の外にある context を作れます。
この名前を bag から外すことで、その経路を常に到達不能にし、step が破らないよう覚えておく慣習にはしません。

#### 1 つの scenario の複数の人

受け入れ条件には、2 人以上の人が出てくるものがあります。
主催者と参加者、買い手と売り手などです。
それぞれが自分の端末から操作し、アプリは cookie でその人たちを区別します。
`context.newPage()` は同じ cookie の入れ物の中に 2 枚目のタブを開くので、2 人目の人を演じられません。
`pageAs(name)` は、2 つ目の context に至る計測された経路です。
executor はそれを自分が起動したブラウザの中で開き、デフォルトの context が持つ購読をすべて付けるので、同じ step record に記録されます:

- `"as": "<name>"` を持つ http.jsonl の行
- `as` を持つ `page_events` のエントリ
- `pageAs(name)` を呼んだ step または hook ごとに 1 つの trace チャンク
  `trace.zip` の隣に `trace.<name>.zip` として書かれ、`evidence.named_traces` に載ります。
  その `actions` はデフォルトの context の `actions` と 1 つのタイムラインに並び、それぞれが `as` を持ちます。
- scenario の `evidence.screenshots` に `as` 付きで載る最終スクリーンショット `final.<name>.png`

context は scenario の終わりに、スクリーンショットを撮った後で閉じ、ブラウザはその後で閉じます。
チャンクは、step がその名前を最初に呼んだときに開きます。
これは `page` と同じ遅延の規則です。
`pageAs("aki")` を呼ばない step には、aki のページが前の step から開いたままでも `trace.aki.zip` はありません。

ほかに 4 つの形を検討し、拒否しました。
`ctx.page({ as: "aki" })` は `page` を値から関数に変えるので、それを分割代入するすべての step が壊れます。
また、typed step には `ctx` がありません。
`browser` fixture は上で拒否しています。
人ごとの context を `nukadoko.config.ts` で宣言すると、scenario の人がプロジェクトの設定に入り、新しい人が feature ファイルの 1 行ではなく設定の変更になります。
1 つの context の中で人ごとにホスト名(`aki.localhost`)を与えるプロジェクトの fixture は、cookie をホストごとに分けるアプリでしか働かず、スクリプトを止めるにはタブごとに DevTools Protocol の呼び出しが要り、どの step も名指す前にアプリを操作する fixture でもあります。
`pageAs` が名前を実行時に受け取るのは、人が scenario のデータであり、分割代入パターンに列挙できるものではないからです。
それでも `pageAs` を分割代入することが、`check` が読む静的な宣言です(`needs_browser`、`playwright-missing`)。

`check` は `pageAs` そのものについての finding を追加しません。
名前は step の本体の中の引数で、`check` はそこを読まないので、間違った名前を実行前に知ることはできません。
run がその呼び出しで拒否します。

2 つの形、デフォルト値を持つ分割代入された fixture(`{ page = ... }`)と rest プロパティで集める fixture(`{ ...rest }`)は、誤って部分的に解析されず、そのまま拒否されます。
どちらもこの節の冒頭で述べた静的な読み取りを損ないます: デフォルト値は `check` が明確に読める名前を壊し、rest プロパティが束縛する名前は分割代入を実行しなければ分からず、`check` は実行してはいけません。
どちらを拒否しても、fixture が正当に必要とするものは失われません: fixture は名指された時点で必ず存在するため、デフォルト値が使われることはなく、step が必要とする fixture はすべて明示的に名指せます。
`check` と `nuka run`/`nuka do` はこの判定を共有するため(「step の連鎖」で `from` に使う「一つの判定を 2 つの呼び出し元が共有する」形と同じです)、step が `check` を通過して実行時に拒否されることも、その逆もありません。
未知の fixture 名、デフォルト値、rest プロパティは、いずれも実行前に実行そのものを拒否し、未定義の step と同じ「開始しなかった」という結果になり、step の失敗にはなりません。

未知の名前がその step 自身の args のキーであれば、同じメッセージが直し方を示します: args は `run` の第 2 引数なので、fixture を必要としない step は `run({}, { sum })` と書きます。
args だけを受け取る引数 1 つの `run` はありません。
引数 1 つの `run({ page })` はすでに「`page` を必要とし、args を取らない step」を意味しており、TypeScript は 1 つの引数位置を fixture bag と args のどちらとしても型付けできません。

この読み取りは `check` の外にも公開されます: `nuka steps --json` は、各 typed step が分割代入した名前を `needs` として報告し、名前をアルファベット順に並べ、何も必要としないときは `[]` を返し、`page`、`context`、`pageAs` のどれかを含むかを `needs_browser` で示します。
そのため agent は scenario を選ぶとき、実行前にブラウザを開かない step を識別できますが、ブラウザを使う scenario には API だけの scenario にはない分単位の時間と実物のターゲットが必要です。
同じ静的な読み取りが解析できない `run()`、つまりデフォルト値、rest プロパティ、または分割代入パターンの位置に裸の識別子がある場合、`needs` は `[]` ではなく `null` になり、そのエントリの `needs_error` が理由を示し、導けないブラウザ要否を主張しないため `needs_browser` もありません。
その step 自身の name、patterns、description は引き続き報告されるため、一つの読めない `run()` が残りの一覧を失わせることはありません。
呼び出しのトップレベルは step のベタな配列ではなく、すべての `--json` が出力する envelope で、`steps` は `findings` の隣にあります。
`step-file-import-failed` の所見(`file` と `message` を持ちます)は import に失敗したすべての step ファイルを名指しし、失敗がなければ `findings` は `[]` です(下の「報告は寛容に、実行は速く失敗する」を参照)。

このうち移行前の形である `run(ctx, args)` の裸の分割代入されていない第一引数については、同じ呼び出しが `needs_inferred` も報告します: これは step の fixture 要求についての字句上の推測であり、`run` 自身のソーステキストをその引数のメンバアクセス(`ctx.page`)について走査し、既知の fixture 名だけに絞ります。
これは独立したフィールドであり、`needs` には混ぜません: `needs` は分割代入パターンから読み取った、executor が step の実行前に実際に構築する対象ですが、`needs_inferred` はまだ実行できない step についての推測なので、両者をまとめると、この読み取りが裏付けられないものまで確実だと述べることになります。
上の `needs: null` と同じく、`needs_browser` も一緒に推測されません。
この走査は意図的に網羅的ではなく、エイリアス(`const c = ctx; c.page()`)を追わないため、読み手は完成した一覧ではなく、出発点となる一覧として扱う必要があります。
throw が走査に使う識別子を運ぶ場合だけ、このフィールドが存在します: デフォルト値または rest プロパティによる throw は走査の手掛かりを残さないため、エラーがなく推測対象もない step と同様に、`needs_inferred` を省略します。

fixture と同じ名前のローカル変数は fixture を覆い、`run` の関数直下で宣言して分割代入されたパラメータ自体と衝突する形だけが実行前に検出され、esbuild がファイルの transform を拒否します(`The symbol "page" has already been declared`)。
代わりに `if`、ループ、コールバックなどのネストしたブロックで宣言すると、衝突があっても読み込まれます: `tsc` には独立して型が整合する通常のローカル束縛に見え、`check` は `run` の第一引数の分割代入パターンだけを解析して本体を読まないため、どちらも指摘できません。
問題が表に出るのは実行が覆われた名前へ到達したときだけであり、その時点でも必ず失敗するとは限りません: Playwright は `click`、`fill`、`hover`、`screenshot` などのメソッド名を `Page` と `Locator` の間で意図的に共通化しているため、`Locator` に覆われた `page` は本物の `page` と同じ呼び出しに応答し、例外を投げずに別の要素を操作する可能性があります。
fixture を分割代入パターンのエイリアス構文で受け取ると衝突を避けられます: `run({ page: pwPage, section }, args)` では衝突対象が残らず、ネストしたスコープ内で `page` を別の対象へ自由に束縛できます。
この方法は契約を変えません: `fixtureParameterNames` はコロンの左側の名前を読むため、`{ page: pwPage, section }` と `{ page, section }` はどちらも `["page", "section"]` になり、`needs`、`needs_browser`、fixture の解決は同じ一覧から導かれます。
nukadoko は現在この shadowing 自体を検出しないため、上の説明は検出するという主張ではありません。

### Fixtures

「Context API」の fixture bag は閉じています。
含まれるのは、`page`、`context`、`pageAs`、`request`、`env`、`requireEnv`、`baseURL`、`services`、`resultOf`、`call`、`section`、`poll`、`evidence`、`scratch`だけです。
`page`、`context`、`request` は Playwright 自身のオブジェクトで、`pageAs` はそれを返し、`playwright` はこのパッケージの optional な peer dependency です。
プロジェクトがそれをインストールするのは、step か fixture がこの 4 つのどれかを使うときだけです。
パッケージが読み込まれるのはそのどれかが初めて構築されるときで、コマンドの開始時ではないので、`nuka init`、`nuka check`、そうした step の無い run はそれ無しで動きます。
それが無いときは、fixture の構築が step を失敗させ、その step とコマンド `npm install -D -E playwright@<version>` を名指す 1 行を出します。
`nuka check` は同じ行を先に error `playwright-missing` として報告します。
対象は、check する feature の行が束縛する step のうち、fixture が直接か `config.fixtures` を通して `page`、`context`、`pageAs`、`request` を構築するもので、step ごとに 1 回です。
テキスト出力では、そうした step のすべてを 1 つの finding として出し、場所の列に `(<n> steps)` を書き、その下に各 step の行と構築するものを並べ、インストール行は 1 回だけ出します。
`--json` では step ごとに 1 つの finding のままです。
check は run が読み込むのと同じ方法で `playwright` を解決し、何も構築しないので、`nuka run` はどの step も実行する前に止まります。
step ファイルに定義されていても、check する行のどれも束縛しない step は報告しません。
`playwright`、`playwright-core`、`@playwright/test` を自分で import する step ファイルは、そのパッケージが無いと import そのものに失敗します。
`nuka check` はそのファイルも `step-file-import-failed` ではなく `playwright-missing` として報告します。
インストール行はそのファイルが import するパッケージのもので、メッセージはどのファイルでも同じなので、テキスト出力ではそれらを 1 つのグループと 1 つのインストール行にまとめて出します。
プロジェクトの別のファイル(ヘルパーや別の step ファイル)を通してそのパッケージに届く step ファイルも、同じインストール行で同じように報告します。
そのメッセージは、パッケージを import しているファイルを名指します。
`node_modules` の中からの import は Node 自身のメッセージのままです。
インストール済みのパッケージが自分の依存を見つけられないのはインストールが壊れているためで、このインストール行で直るとは限らないからです。
check を実行せずに step ファイルを import するコマンド(`nuka run --no-check`、`nuka do`、`nuka steps`、`nuka describe`)も、そのファイルを同じメッセージで報告します。
`nuka run --no-check` と `nuka do` は、インストール行を `do:` 行に出します。
これはシェルがそのまま実行できるコマンドです。
型宣言も同じ規則に従います。
この 3 つの型は、`playwright` がインストールされていれば Playwright 自身の型で、無ければ `any` です。
そのため、プロジェクト自身の `tsc` は、`skipLibCheck: false` でもそれ無しで通ります。
step は、テナント、シード済みデータベース、アップロード済み fixture ファイルなど、プロジェクトの資源も必要とする場合があります。
以前は、その片付けコードを置く適切な場所が step にありませんでした。
step 内の片付けは、受け入れ条件ではないものを feature ファイルに加えます。
片付けを省くと資源が漏れます。
`nukadoko.config.ts` が必要な場所を提供します。

```ruby
Nukadoko.fixture(:tenant) do |use, request:|
  t = create_tenant(request)
  use.(t)
  destroy_tenant(request, t)
end

Nukadoko.fixture(:seededDb, scope: :process) { |use| use.(seed_db) }
```

```ts
export default defineConfig({
  fixtures: {
    tenant: async ({ request }, use) => {
      const t = await createTenant(request);
      await use(t);
      await destroyTenant(request, t);
    },
    seededDb: [async ({}, use) => { await use(await seedDb()); }, { scope: "process" }],
  },
});
```

fixture は素の関数か、`[function, options]` のタプルです。
Playwright の fixture 定義もこの 2 つの形を使います。
したがって、すべての依存が `page`、`context`、`request`、`baseURL` なら、`base.extend()` は変更のない fixture を受け取れます。
この共有部分は定義の形だけを表します。
それより広い互換性の約束ではありません。
`env`、`section`、`poll`、`resultOf`、`call`、`evidence`、`scratch`、その他の nukadoko 固有名を分割代入する fixture を Playwright の runner は理解しません。
nukadoko は `auto: true` も拒否し、メッセージで理由を説明します。
このオプションを使うと、利用側が要求していない fixture を Playwright が構築できます。
feature ファイルは実行されたものをすべて名指す必要があるため、nukadoko は要求されていない fixture を構築できません。
このパッケージが約束するのは、同じ定義の形を受け取ることだけです。
それより広い Playwright fixture 互換性は約束しません。

両方の runner の背後に 1 つの共有 `fixtures.ts` を置かないでください。
TypeScript は、インラインのオブジェクトリテラルだけに文脈型付けを適用します。
fixture map を素の `export const` にするとその型付けを失い、`strict` で失敗します。
nukadoko では、同じオブジェクトリテラルを `nukadoko` パッケージの `defineFixtures` に渡してください。
TypeScript はそのオブジェクトリテラルをインラインとして扱います。
`request` と `use` の両方に、手書きの注釈なしで完全な型が付きます。
別のユーザー定義 fixture への依存は、引き続き `unknown` 型になります。
その宣言型には自己参照的な型推論が必要です。
実測時にはドキュメント化されていないコンパイラ挙動でしか動かなかったため、このパッケージはその推論を実装しません。

プロジェクトの fixture を分割代入する step には、その fixture の型も必要です。
step の `run` は `FixtureBag` を受け取ります。
プロジェクトは `nukadoko.config.ts` で `StepFixtures` を拡張して、fixture をそこに加えます:

<!-- engine: typescript -->
```ts
declare module "nukadoko" {
  interface StepFixtures {
    tenant: Tenant;
  }
}
```

`tsc` にはこの拡張が必要です。
これがないと、`tenant` を分割代入する step は `Property 'tenant' does not exist on type 'FixtureBag'` で失敗します。
`nuka check` は fixture の名前をソーステキストから読むので、この拡張を必要としません。

fixture は step と同じ方法で第一引数を分割代入します。
`check` は fixture を呼ばずに、ソーステキストから fixture の依存名を読みます。
step の依存も同じ方法で読みます。
fixture は builtin の依存として `page`、`context`、`pageAs`、`request`、`env`、`requireEnv`、`baseURL`、`services` を名指せます。
scenario fixture は、加えて `resultOf`、`section`、`poll`、`evidence`、`scratch` を名指せます。
これらは、その fixture を構築させた step の記録に載り、step の境界が開いている必要はありません。
`call` はこれらに含まれません。
fixture は依存の構築中に実行され、その時点では step の境界はまだ開いていません。
`call` はその境界を読むため、fixture が `call` を名指すと例外を投げるしかありません。
`check` はこれを `fixture-structural-violation` として報告します。
`nuka run` と `nuka do` は、未知の fixture 名と同じく、どの step も始まる前にこれを拒否します。
fixture は別の `config.fixtures` エントリも名指せます。
解決は Playwright の `extend()` モデルに従うため、後の層は前の層に依存できます。
したがって、fixture は別の fixture に依存でき、その fixture は builtin に依存できます。

fixture は builtin を上書きできます。
たとえば、`page` fixture は executor が起動するページを包めます。
(`page: async ({ page }, use) => { page.setDefaultTimeout(10_000); await
use(page); }`)。
この場合、依存の `page` は下層の builtin を指します。
上書きする fixture 自身は指さないため、この依存は循環ではありません。
`page`、`context`、`pageAs` のどれも分割代入しない上書きは、executor が引き続き所有して計測するページを返せません。
したがって、`check` は `page-override-unowned` で拒否します。

上書きは依存を足すこともできます。
builtin の `request` とプロジェクトの fixture を分割代入する `request` の上書きは、request を送るすべての step の前にその fixture を作り、builtin をそのまま返します。
テスト対象のプログラムはそうした fixture ではありません。
config の `program` が system ごとに 1 回それを起動するので、run はどのプログラムが答えたかを名指せます(「テスト対象のプログラム」を参照)。

自分の `scratch` fixture をすでに宣言しているプロジェクトは、それをそのまま使えます。
その `config.fixtures` エントリは、他の上書きと同じく、実行時に builtin を置き換えます。
型もプロジェクトのものが優先されます。
プロジェクトは `StepFixtures` を拡張して(`declare module "nukadoko"`)自分の fixture に型を付けますが、`scratch` はそのインターフェースのメンバーではありません。
そのため、形の違う宣言もそのままコンパイルできます。
step の `run` が受け取るのは `FixtureBag` です。
これは `StepFixtures` に、プロジェクトが同じ名前で宣言していない置き換え可能な builtin(`ReplaceableFixtures`、現在は `scratch` だけ)を加えたものです。

スコープは 2 つあります。
既定の `scenario` スコープは、scenario ごと、または `nuka do` の実行ごとに fixture を再構築します。
その scenario または実行の終わりに fixture を teardown します。
`process` スコープは、`nuka run` の実行中に step が最初に名指した時点で fixture を構築します。
step は直接、または別の fixture を通じて名指せます。
nukadoko は、そのプロセス内のすべての scenario が終わったあとに fixture を teardown します。
既定の並行度 1 では、そのプロセスが invocation 全体を受け持ちます。

worker はプロセスであるため、`worker` スコープは存在しません。
`nuka run --concurrency <n>` は scenario を `n` 個の worker プロセスで実行するため、`process` はすでに 1 つの worker を指します。
`nuka do` では、1 回の実行に両方の完全な寿命が含まれます。
したがって、このコマンドでは `process` fixture は `scenario` fixture と同じように動きます。

`process` fixture が依存できるのは、別の `process` fixture と、`env`、`requireEnv`、`baseURL`、`services` の 4 つの builtin だけです。
これらの builtin の値は scenario context に依存しません。
`fixture-scope-violation` は、`page`、`context`、`pageAs`、`request`、`resultOf`、`call`、`section`、`poll`、`evidence`、`scratch`、`scenario` fixture への依存を拒否します。
`call` への依存は `process` fixture に限らず、すべての fixture で拒否されます。
`call` は step の境界を必要とするためです。
`process` fixture は、これらの値を供給する scenario より長く生きる場合があります。

`process` は 1 つのアドレス空間を指します。
1 回の `nuka run` 実行を指すものではありません。
fixture の値は素の JavaScript オブジェクトであり、別のプロセスへ渡せません。
したがって、このスコープは常に「プロセスごとに 1 回」を意味します。
`nuka run --concurrency <n>` の実行は `n` 個のプロセスを使うため、fixture を `n` 回構築します。
2 つの寿命が一致するのは、既定の並行度 1 のときだけです。
system で正確に 1 回だけ実行する必要がある処理に `process` fixture を使わないでください。
例には、データベースのシード、マイグレーション、ポートを所有するモックサーバがあります。
プロセスを追加するたびに、その処理が再び実行されます。

step の成否にかかわらず、teardown は構築の逆順を使います。
step の失敗によって fixture の片付けが省略可能になることはありません。
`nuka run` または `nuka do` の途中で SIGINT、SIGTERM、SIGHUP のどれかを受けても、fixture の片付けは省略できません。
fixture を構築したプロセスは、scenario スコープを teardown し、context を dispose し、process スコープを teardown して、128 にシグナル番号を足したコードで終了します。
その実行は完了していないので、`use()` は `"failed"` を受け取ります。
2 回目のシグナルでは、すぐに終了します。
step がまだ走らせている `runCommand` のプロセスは、片付けが始まる前に、各シグナルをすぐに受け取ります。
POSIX ではそのプロセスは自分のプロセスグループで動き、端末のシグナルはそこへ届かないからです(「Records」を参照)。
`nuka run --concurrency <n>` では、親プロセスが各シグナルをすべての worker に転送します。
1 回目では、各 worker が fixture を片付けて終了し、新しい worker は起動せず、親プロセスは書き込んだ分の summary を出力して 128 にシグナル番号を足した値で終了します。
2 回目では、各 worker と親プロセスがすぐに終了します。
各 worker は自分のプロセスグループで動くので、端末のグループへのシグナルは親プロセスを通してだけ届きます。
親プロセスが転送せずに終了したとき (SIGKILL や、プロセスグループごとの kill) は、各 worker がそれを 1 回目のシグナルとして扱い、fixture を片付けます。
親プロセスがシグナルを転送したあとに終了したときは、各 worker はそのシグナルで始めた片付けを最後まで続けます。
worker は IPC チャネルが閉じたことで親プロセスの終了を知ります。
worker 内のプロジェクトのコードが `process.disconnect()` を呼んでもこのチャネルは閉じるので、worker はそのことを stderr に書き、シグナルを受けたときと同じく停止します。
worker の stdin は空なので、stdin を読む step はすぐに終端を受け取ります。
Windows では、コンソール上のすべてのプロセスがすでに Ctrl-C を受け取るので、親プロセスは転送しません。
nukadoko は 1 つのプロセス内で fixture の構築と teardown を**直列に**行うため、この逆順は正しく機能します。
逆順によって、各依存はその依存先より長く生きます。
`nuka run --concurrency <n>` も、この規則を保ちます。
各 worker はプロセスであり、自分の scenario を順番どおりに実行し、他の worker の fixture を決して見ません。
したがって、ある scenario が別の scenario がまだ使っている依存を teardown することはありません。
nukadoko が scenario を 1 つのプロセス内で並行に実行するのではなく worker プロセスで実行するのは、この規則が理由の 1 つです。
1 つのプロセス内での並行実行は、fixture グラフの形ではなくタイミングによってこの規則を破り、`check` はタイミングを見ることができません。

setup は、その fixture を名指した step の成否を知ることができません。
`process` スコープでは、setup は run の成否を知ることができません。
したがって、fixture 関数は成否を第二引数として受け取りません。
代わりに、`use()` が成否を返します。

```ruby
Nukadoko.fixture(:tenant) do |use, request:|
  t = create_tenant(request)
  outcome = use.(t)                      # "passed" | "failed"
  destroy_tenant(request, t) if outcome == "passed"
end
```

```ts
tenant: async ({ request }, use) => {
  const t = await createTenant(request);
  const outcome = await use(t);          // "passed" | "failed"
  if (outcome === "passed") await destroyTenant(request, t);
},
```

QA では通常、失敗したテナントを調査用に残し、成功したテナントを破棄します。
Playwright の `afterEach` も同じ理由で `testInfo.status` を読みます。
teardown の失敗は step または scenario の成否を変えません。
片付けのエラーは、受け入れ条件の外にある理由で、本来成功する run を失敗にできません。
ただし、nukadoko は teardown の失敗を必ず報告します。
`scenario` fixture の失敗は、scenario record の `teardown_errors` に入ります。
`process` fixture の失敗は、すべての scenario が終わったあとに stderr へ出ます。
そのプロセス単位の失敗を格納できる単一の scenario record はありません。
`nuka run` と `nuka do` はどちらの失敗も通知しますが、exit code は変わりません。

fixture は `use(value)` を正確に 1 回呼ぶ必要があります。
この呼び出しの前に関数が完了すると、nukadoko は fixture 名を含むエラーを投げます。
関数が 2 回呼ぶと、nukadoko は 2 回目の呼び出しで fixture 名を含むエラーを投げます。
これらのチェックは、`page` のような組み込みの fixture には存在しなかった状態を扱います。
fixture は、nukadoko が `use()` で中断し、teardown 中に再開するコルーチンです。
最初のチェックがないと、`use()` に到達しない fixture が run を永遠に止める場合があります。

setup と teardown は、それぞれ別のタイムアウト予算を受け取ります。
`config.fixtureTimeout` は既定の予算を 60 秒に設定します。

typed step 自身の `run` には締め切りがあります。
`nukadoko.config.ts` の `stepTimeout` がプロジェクトの既定を決め、既定値は 20 分です。
`defineStep({ timeout })` は 1 つの step についてそれを上書きします。
これがあることで、返らない step は `error.kind: "timeout"` の失敗した step になり、run は次の scenario へ進んで summary に到達します。
`--concurrency` でも同じです。
worker は、時間切れになった step が答えの無いリクエストやタイマーを開いたまま残しても、scenario と AfterAll hook を終えたところで終わります。
「制限なし」を意味する値はありません。
返らない step は run 全体を道連れにし、終わらない run は何も報告しないからです。
それを止めるためにあります。
`nuka steps` と `nuka describe` は、step が自分の `timeout` を宣言していればそれを示します。

`defineStep` は、有限でない、0 以下、または 2147483647 より大きい `timeout` を拒否します。
Node のタイマーは、その範囲の外にある遅延を 1ms に切り詰めるため、書いた締め切りとは別の事実として step がタイムアウトしたことになってしまうからです。
同じ呼び出しは、この節が述べる形になっていない定義も拒否します。
`args` と `returns` は zod のスキーマ、`run` は関数、`pattern` は文字列、`patterns` は文字列の配列、`parts` の各要素は step でなければなりません。
`.js` の step ファイルは型チェックされません。
例外は discovery がファイルを import するときに投げられ、`nuka check` はそれを `step-file-import-failed` として報告します。

プロジェクトが書くほかの時間制限も、同じ理由で同じ数を上限とし、書かれた場所で拒否されます。
`nukadoko.config.ts` の `stepTimeout`、`fixtureTimeout`、fixture の `options.timeout` は `config-invalid` になります。
`poll` 呼び出しの `timeout` と `interval` は `InvalidPollOptionsError` になります。
`runCommand` の `timeout` は、プログラムを始める前の `RangeError` になります。
compat の step や hook の `{ timeout }` と `setDefaultTimeout` は、glue が登録する時点で throw します(`-1` は引き続き制限なしを意味します)。
config の `program` の各 `timeout_ms` は「テスト対象のプログラム」の「持ち時間」を参照してください。

以前のリリースが読んでいた `rationale` のように、これらのどのオプションでもないキーは拒否されません。
実行時には何も変えないからです。
`defineStep` はそのキーの名前を残し、`nuka check` は step ファイルを添えて `step-option-ignored` を警告します。
`tsc` も同じキーを余分なプロパティとして報告しますが、それは `tsconfig.json` が step ファイルを含むプロジェクトだけです。

既定値は「step はこれくらいで終わるはずだ」という見積もりではありません。
返ってこない step を止まったとみなす地平です。
実際の step の所要時間からは遠く離れています。
実物のブラウザのスイートから 800 件の step record を無作為抽出したところ、中央値 66 ms、最大 14 秒で、30 秒を超えたものはありませんでした。

compat step は意図して対象外です。
glue 自身が 0 以上の `{ timeout }` を宣言するか、`setDefaultTimeout` を 0 以上の値で呼ばない限り、無制限で走ります。
負の値は無制限を意味し、cucumber-js と同じです。
cucumber-js は数値が 0 以上のときだけタイマーを仕掛けます。
`setDefaultTimeout(-1)` と、step や hook の `{ timeout: -1 }` は、制限を切るための書き方です。
0 は制限時間として効きます。
cucumber-js 自身の 5 秒の既定を持ち込むと、切り替えただけで既存のスイートの遅い step が落ち始めるからです(docs/typescript/doors.ja.md の「Compat steps(移行の扉)」を参照)。
typed step は移行してくる資産ではないので、その理由は届きません。

fixture は `options.timeout` で上書きできます。
タイムアウトの報告は fixture と局面の両方を名指します。

setup のタイムアウトは、scenario を失敗させます。
fixture 関数はそのあとにも走り続けます。
そのあとで `use()` を呼ぶと、呼び出しは `"failed"` で解決し、`use()` のあとに書いた teardown は teardown の予算のもとで走ります。
その遅い teardown は、`use()` に到達したときに走ります。
タイムアウトした setup はインスタンスを作っていないので、逆順の teardown に含める対象がありません。
その遅い teardown の失敗は stderr に書きます。
scenario record はすでに閉じている場合があり、stderr がその失敗を届ける報告です。
きれいに終わった teardown は何も書きません。

`check` は fixture を実行せずに、fixture に関する 4 つの所見を報告します。
`fixture-cycle` は、`config.fixtures` エントリ間の依存循環を特定します。
`fixture-scope-violation` は、`scenario` fixture に依存する `process` fixture を特定します。
`page-override-unowned` は、上で説明した無効な `page` の上書きを特定します。
`fixture-structural-violation` は、分割代入を読めない `config.fixtures` の関数、nukadoko が知らない fixture を名指す関数、または `call` を名指す関数を特定します。
所見はその fixture を名指し、fixture についての文言で述べます。
既定値の変換後のソースは引用しません。

`nuka check` は 1 つの事実を注記として追加で報告します。
`fixture-unused` は、直接にも別の fixture 経由でも、どの typed step も要求しない `config.fixtures` エントリを特定します。
そのエントリには `nuka do` から引き続き到達できます。
`--json` では、この所見は fixture の名前を `fixture` フィールドに入れ、`step` は設定しません。
同じ名前の fixture と step を区別するためです。
この注記は fixture を特定するだけであり、その fixture がそこに属するかは読み手が判断します。

リストが空でない場合だけ、step record は `fixtures` を含みます。
このリストには、その実行で fixture の解決が触れたすべての `config.fixtures` エントリが入ります。
各エントリは `{ "name", "scope", "setup_ms"?, "at"?, "reused" }` を持ちます。
`setup_ms` と `at` は、この呼び出しが fixture のインスタンスを構築した場合だけ存在します。
`reused: true` のエントリでこれらがないことは、そのインスタンスがすでに存在したことを意味します。
この区別により、再利用と、計測された setup 時間が 0 ミリ秒だった場合を区別できます。

「Context API」の説明どおり、`nuka steps --json` の `needs` と `needs_browser` は推移的な fixture 依存を含みます。
たとえば、step が `page` に到達する fixture だけを分割代入する場合があります。
その `needs` 配列はその fixture だけを名指しますが、`needs_browser: true` も持ちます。
`needs: null` の step には、展開する依存リストがありません。
したがって、そのエントリには `needs_browser` もありません。
「Context API」の説明どおり、`needs_inferred` は引き続き含まれる場合があります。
そのフィールドは契約ではなく、字句上の推測です。
nukadoko は `needs_inferred` を fixture グラフ全体へ展開しません。

### step の連鎖

CLI 専用の step は `pattern` を持たず、単独で実行されます。
`pattern` を追加すると scenario に束ねられ、新しい問いが生じます。
その step には、以前の step から値を受け取る方法が必要です。

すべての値を `resultOf` で読むと、コマンドライン引数がなくなります。
その場合、step は `nuka do` による単独実行を失う可能性があります。
その実行により、語彙が agent にとって有用になります。
複合 step は既存の step を保ちますが、1 つの Given の行の背後に作業を隠します。
feature ファイルは、その作業を読み手に示さなくなります。

`from` はキーの供給元をデータとして宣言し、両方の性質を保ちます。

```ruby
class ProjectIsArchived < Nukadoko::Step
  pattern "the project is archived"
  description "Archive the project created earlier in this scenario"
  args { string :projectId }
  returns { boolean :archived }
  from projectId: [CreateProject, :id]

  def run(request:, args:)
    # args.projectId is present or this line was never reached.
    request.post("/projects/#{args.projectId}/archive").json
  end
end
```

```ts
import { defineStep, z } from "nukadoko";
import createProject from "./create-project.ts";

export default defineStep({
  pattern: "the project is archived",
  description: "Archive the project created earlier in this scenario",
  args: z.object({ projectId: z.string() }),
  returns: z.object({ archived: z.boolean() }),
  from: { projectId: [createProject, "id"] },
  async run({ request }, args) {
    // args.projectId is present or this line was never reached.
    const res = await request.post(`/projects/${args.projectId}/archive`);
    return res.json();
  },
});
```

pattern の capture は `from` より優先されます。
`from` は、この step の出現がキャプチャしなかったキーだけを供給します。
したがって、ある scenario は Gherkin の行で値を供給できます。
別の scenario は、以前の step から同じ値を供給できます。
`from` は、現在の scenario でその step が直近に成功した結果を使います。
両方が同じ連鎖を使うため、この結果の寿命は `resultOf` と同じです。
nukadoko は `args` をバリデーションする前に値を注入します。
したがって、キーは **required** のままであり、`args` は step の要求を引き続き表します。
呼び出し側が値を供給する方法は表しません。

キーは複数の生産者候補を名指せます。
たとえば、scenario はプロジェクトを作成するか import できます。
消費側は、これらの供給元を支えるために 2 つの step を必要としません。

```ruby
from projectId: [[CreateProject, :id], [ImportProject, :projectId]]
```

```ts
from: { projectId: [[createProject, "id"], [importProject, "projectId"]] }
```

生産者候補に優先順位はありません。
最初の一致、宣言順、step 間の新しさに関する規則はありません。
代わりに、チェックは scenario 内の先行する生産者候補を **正確に 1 つ** 要求します。
生産者が 0 個なら、既存の生産者不足エラーが起きます。
生産者が 2 個以上でもエラーが起きます。
nukadoko は、読み手から見えない規則に依存する scenario を拒否します。
feature ファイルが、出現ごとに生産者を特定します。
step は既定の生産者を指定しません。

同じ生産者が繰り返される場合は、別の規則に従います。
`Given a project is created` が消費側の前に 2 回現れると、消費側は最新の結果を使います。
両方の出現は同じ契約を持つため、異なるのは結果の鮮度だけです。
2 つの異なる生産者は異なる契約を持ち、provenance の選択を生じさせます。
鮮度には直近という既定値が適しますが、provenance には適しません。

生産者候補は相互排他的であり、正確に 1 つを実行する必要があります。
代わりに、scenario は両方の生産者を実行し、1 つの record への 2 経路を比較できます。
その場合は、生産者ごとに別のキーを割り当てます。

```ruby
from createdId: [CreateProject, :id],
     importedId: [ImportProject, :id]
```

```ts
from: {
  createdId:  [createProject, "id"],
  importedId: [importProject, "id"],
}
```

両方のキーが束ねられ、両方の値が競合せずに読まれます。
1 つの scenario で 2 つの生産者が走る場合、1 つの消費側キーでは両方の値を表せません。
消費側は、2 つの値に 2 つのキーを宣言する必要があります。

`from` が selector 関数ではなくキー名を使うのは、名前がデータだからです。
`nuka steps --json` と `nuka describe` は、どちらもそれを `{ "projectId": { "step": "create-project", "key": "id" } }` として示します。
agent はそのデータを使い、教えられていない順序を組み立てられます。
`nuka check` も、そのデータを使って実行前に scenario を評価します。
関数はより多くの動作を表せますが、ツールは供給元の step だけしか報告できません。
結果から選んだ部分は報告できません。
この設計では、キーで参照できる `returns` の形が必要です。
この小さなコストにより、step も読みやすくなります。

`from` の宣言により、確実な静的チェックが可能になります。
各 step の出現について、`nuka check` は最初に Gherkin の行が各宣言済みキーをキャプチャするか調べます。
行がキーをキャプチャしない場合は、同じ pickle 内の先行する生産者を調べます。
pickle は Background の step を含みます。
`nuka run` は scenario を実行する前に同じチェックを行います。
したがって、`nuka check` を省いてもブラウザセッションを無駄にしません。

先行する生産者がない **required** なキーはエラーです。
run は必ず `args` のバリデーションに失敗するため、このチェックは偽陽性を作りません。
先行する行がどの step にも一致しない場合、その判定は条件付きになります。
その行は、タイプミスを含んだ生産者かもしれないからです。
そのとき `nuka check` は、そうした所見をその行の `undefined-step` の所見の後ろに保留します。
scenario ごとに 1 つの `from-order-check-suppressed` 警告が、保留したすべての消費側、キー、生産者を挙げます。
その行が step に一致した後もまだ当てはまる所見は、次のチェックで報告されます。
`nuka run --no-check` も同じ所見を保留するため、scenario はその未定義の行そのもので失敗し、その後の step はスキップされます。
生産者がない **optional** なキーは、schema が欠落を許すため所見を出しません。
その場合の警告は、有効な契約を問題として報告します。
先行する生産者が 2 つ以上なら、required と optional のどちらのキーでもエラーになります。
optional な schema は欠落を許しますが、複数の生産者から 1 つを選びません。
`from` より前は、生産者より先にある消費側も、ブラウザ実行でエラーが出るまで有効に見えました。

`from` と `resultOf` は、名前ではなく `Step` オブジェクトで上流の step を識別します。
`await import()` で読み込んだ step は、discovery が登録したインスタンスとは別のインスタンスです。
したがって、そのオブジェクトは登録済み step に一致しません。
以前は、この誤りに対して `resultOf` が `undefined` を返し続けました。
現在は、未登録の `Step` が見つかった場所でエラーになります。
`from` はオブジェクトを静的に宣言するため、`nuka check` が報告します。
`nuka run` と `nuka do` も、その step の実行を拒否します。
`resultOf` は実行時にオブジェクトを選ぶため、呼び出し時に throw します。
まだ実行されていない登録済み step は、現在の状態を表す `undefined` を引き続き返します。

`from` で必要な読み取りを表せない場合は、`resultOf` を使います。
該当するのは、値の変形、実行時に決まる読み取り、結果全体の利用です。
step を単独でも実行する必要がある場合は、引数を optional にし、`run` 内にフォールバックを追加します。
この古い形は現在では例外です。

`nuka do` には scenario がないため、連鎖もありません。
`from` のキーは、他の引数と同様に `--args` から受け取れます。
「単体 step」で説明するとおり、`--use` を通じて以前の実行の step record から受け取ることもできます。
両方の経路は同じ step 契約を使い、値の供給元だけが異なります。

`from` は上流の step を実行しません。
scenario に生産者がなければ feature ファイルを直します。
feature は実行されたすべてを名指す必要があるため、nukadoko は生産者を挿入できません。
挿入すると、feature は必要な実行記録を提供しなくなります。

この規則により、識別子を渡すだけの scenario 行が生じる場合があります。
たとえば、`And the project's billing page is fetched` は feature の読み手に価値を持たない場合があります。
読み手に価値がない操作を step にしないでください。
契約がない場合は、`features/steps/lib/` の普通の関数にします。
次の節の説明どおり、契約がある場合は part にします。
step の書き手は、場合ごとに record の詳細度と feature の読みやすさを調整します。

step の連鎖は、`mutates` とは異なる方法で宣言と計測を結び付けます(「キーワードの意味論」を参照)。
`mutates` では、HTTP メソッドは書き込みの意味論を表すプロキシにすぎません。
したがって、ツールは宣言と計測を突き合わせずに記録します。
step の連鎖では、nukadoko は値を供給した正確な step record を知ります。
`from` は実行を制御するため、その宣言が実行された供給元 step と異なることはありません。
したがって、この場合は突き合わせが不要です。
step record の `used` フィールドは宣言をチェックしません(「Records」を参照)。
宣言は、書き手がファイルを書く時点で供給元 step を特定します。
`used` は、実行時に供給元の具体的な実行を特定します。

`from` は値を運びます。
人をサインインさせるように、前の line が何かをしたことだけが step に必要なときは、代わりに `requires` で state を宣言し、それをする step が `gives` を宣言します(「States」を参照)。

### Parts

step は、読み手が scenario を理解する粒度で書きます。
他のコードが再利用に同じ粒度を必要とすることは、ほとんどありません。
この不一致は通常、2 つ目の scenario が現れたときに 2 つの形のどちらかで現れます。
正しい step が具体的すぎる場合があります。
それを一般化する変更では、pattern が捉える `args` キーを追加し、既存の契約チェックがこの変更を扱います。
別の形では、step が 2 つの操作を実行しますが、新しい scenario は片方だけを必要とします。
必要な操作には、名前、契約、呼び出し可能なインターフェースがありません。

step を分割して最初の scenario を書き換えると、合意済みの record が変わります。
ソフトウェアの目的を決める人たちはその feature に合意しており、レビュアーがすでに承認しているかもしれません。
実装のリファクタは、合意済みの文を維持する必要があります。

代わりに、step は別の step を呼び出せます。
`parts` は呼び出す step を宣言し、`call` fixture がその 1 つを実行します。

```ruby
class ProjectWithMember < Nukadoko::Step
  pattern "a project named {name:string} has {email:string} as a member"
  description "Create a project and invite one member into it"
  args do
    string :name
    string :email
  end
  returns do
    string :projectId
    string :memberId
  end
  parts [CreateProject, InviteMember]

  def run(call:, args:)
    project = call.(CreateProject, name: args.name)
    member = call.(InviteMember, projectId: project.id, email: args.email)
    { projectId: project.id, memberId: member.id }
  end
end
```

```ts
import { defineStep, z } from "nukadoko";
import createProject from "./parts/create-project.ts";
import inviteMember from "./parts/invite-member.ts";

export default defineStep({
  pattern: "a project named {name:string} has {email:string} as a member",
  description: "Create a project and invite one member into it",
  args: z.object({ name: z.string(), email: z.string() }),
  returns: z.object({ projectId: z.string(), memberId: z.string() }),
  parts: [createProject, inviteMember],
  async run({ call }, args) {
    const project = await call(createProject, { name: args.name });
    const member = await call(inviteMember, {
      projectId: project.id,
      email: args.email,
    });
    return { projectId: project.id, memberId: member.id };
  },
});
```

part は 2 つ目の種類の単位ではありません。
part は同じ `defineStep` を使う `Step` であり、別の step が宣言することで part になります。
呼び出し専用の part は `pattern` を省略します。
その part は、既存の CLI 専用の語彙に残ります。
`nuka do create-project` は part を単体で実行し、`nuka steps` は part を一覧します。
したがって、part は scenario が名指す前から到達可能であり、読み取れます。
あとから `pattern` を追加すると、既存の呼び出しを維持したまま part を scenario の行に束ねられます。
2 つ目の scenario は、最初の feature ファイルを変えずに細かい粒度を使えます。
2 つの粒度は共存します。

executor は `run()` を呼ぶ前に fixture bag を構築するため、`parts` を宣言する必要があります。
executor は第一引数が分割代入する名前を静的に読みます。
part は同じ bag から自分の名前を分割代入します。
したがって、いずれかの part が `page` を使う場合、呼び出し元の bag に `page` が必要です。
executor は、どちらの関数も動く前にこの決定を下します。
`call` の呼び出し箇所を調べるパーサは、制御フローを推測する必要があります。
そのパーサは、分岐内の呼び出しを見落とす可能性があります。
宣言は、答えをデータにします。
step は、自分の fixture 名と、推移的に宣言されたすべての part の fixture 名を必要とします。
ユーザー定義 fixture も、同じ方法ですでに必要なものを閉じています(「Fixtures」を参照)。
この規則には、目に見えるコストがあります。
いずれかの part が `page` を使う場合、複合 step は、その part を呼ぶ分岐を run が通らなくてもブラウザを開きます。
この規則は、実行前には分からない決定によって step の途中でブラウザが開くことを防ぎます。

`from` と同様に、名前はデータです。
`nuka steps --json` と `nuka describe` は `parts` を保持します。
agent はファイルを開かずに、1 つの step が他の 2 つの step を含むことを確認できます。
`nuka check` は、実行前に同じ宣言を調べられます。
`call` は、`parts` が宣言していない step を拒否します。
また、discovery が登録しなかった step も拒否します。
`resultOf` は後者のエラーをすでに拒否します。
2 回目の `await import()` は、登録済みの語彙と一致しないオブジェクトを作ります。
これらのチェックが宣言の正確さを保ちます。

呼び出し元の step は、各呼び出しを自分の step record の `calls` に記録します。
呼び出しは、別の step record を作りません。
scenario record は、feature の各行に対して 1 つの `steps[]` エントリを維持します。
feature は実行されたすべてを名指し続け、part はその行の下に詳細を加えます。
各 call エントリは、part 名、args、result、開始時刻、終了時刻を含みます。
失敗したエントリは、step record の `error` と同じ分類の error も含みます。
executor は、他の step と同じ方法で part の `args` と `returns` をチェックします。
part から別の part への呼び出しは、同じ入れ子構造を使います。

step は複数の呼び出しを同時に開始できます。
たとえば `await Promise.all([call(a, {}), call(b, {})])` です。
各呼び出しは、それを行った step の `parts` に対してチェックされます。
そのため、別の part と並んで走る part が、その part の呼び出し元と誤解されることはありません。
1 つの step が同時に行った呼び出しは、その step の下に兄弟として現れます。
順序は終了順ではなく、開始順です。
part が開始した呼び出しは、その part の下に入れ子になります。

step の境界にある計測は分割されません。
`observed`、`sections`、`used`、`required_env`、evidence directory、trace chunk は、呼び出し元の step に属します。
それらの合計には、すべての part の作業が含まれます。
part は、呼び出し元の `ctx` も共有します。
record は、1 回の実行を詳しく記述します。
1 つの合計によって重複した計測を防ぎ、part 内で実行された作業も計測に含めます。

`call` は `from` を参照しません。
呼び出し元は、`nuka do` と同様にすべてのキーを渡します。
連鎖は scenario に属しますが、呼び出しは scenario に属しません。
part が scenario の行としても実行される場合、その出現は part の `from` を使います。
1 つの呼び出し元の入力は、他の呼び出し元に影響しません。

`nuka check` は、確定できる 2 つのエラーを報告します。
1 つ目は、step が自分自身に到達する `parts` の循環です。
この循環からは、閉じた fixture bag も終了する run も作れません。
2 つ目は、宣言した part が `mutates: true` なのに、step が `mutates: false` を宣言することです。
`mutates` は、part を含めて step が到達できるすべての場所での状態変更を扱います。
このチェックによってフラグは局所的なままです。
読み取り専用 environment の拒否は、1 つの step にある 1 つのフラグを引き続き読みます。
そのフラグは、すでにすべての part を考慮しています。
claim step は part を宣言しません。
part を呼ぶための `run` がないからです。
`defineStep` は step とともに `parts` も凍結します。
そのため、呼び出しのあとで循環を閉じようとする step ファイルは import の時点で throw し、`nuka check` はそのファイルを `step-file-import-failed` として報告します。
循環のチェックは、2 つ目の守りとして残ります。

本体が一度も呼ばない宣言済みの part を報告するチェックはありません。
呼び出しは `run` にありますが、宣言は `Step` オブジェクトを名指します。
宣言は、本体がそのオブジェクトに束縛した識別子を名指しません。
したがって、チェックは名前が対応するかを推測する必要があります。
また、本体は 1 つの分岐だけで part を呼ぶことがあります。
使われていない `from` キーは、feature ファイルに判定可能な情報があるため別です。
`nuka check` はその場合を注記として報告します。
利用できる静的データからは、part が使われていないかを判定できません。

矛盾チェックは、読み取り専用ポリシーを強制しません。
読み取り専用 environment では、`call` が `mutates: true` の part を実行前に拒否します。
呼び出し元の宣言は、この拒否を変えません。
静的チェックは、より早く低いコストで矛盾を見つけます。
静的チェックが実行されなかった場合は、実行時の拒否が実行を保護します。
どちらの制御も、part の宣言を信頼します。

「step の連鎖」の軸を広げて、ヘルパー、part、step から選びます。
操作が scenario の読み手にとって意味を持つ場合は、step にします。
scenario record は、その step record を引用します。
それ以外の場合は、失敗の record が示すべき内容を検討します。
操作に有用な契約、入力、result がある場合は、part を使います。
いずれもない場合は、`features/steps/lib/` の下にある通常の関数を使います。
ヘルパーには、独立した record エントリがありません。
その HTTP 呼び出しは呼び出し元の step の http.jsonl に引き続き載り、`section` は実行の進行を示せます。
コマンドラインのプログラムを実行するヘルパーは `runCommand` を使います(「Records」を参照してください)。
そうすると、ヘルパーが起動した各プロセスは、呼び出し元の step の `observed.processes` に並びます。
たとえば、payload を整形する関数や fixture ファイルを選ぶ関数には、通常、保存する価値がある契約や result がありません。
この関数を part にすると、維持する schema だけが増えます。

1 つの代替案を却下しました。
step ファイルは、named export を使って複数の step を export できます。
この設計では、分割した操作を複合 step の隣に置けます。
しかし、型付き step の名前は、そのファイルの basename です。
CLI は、named export があるファイルを import しなければ、その export を認識できません。
part ごとにファイルを分けると、step の名前とファイル名が一致したままになり、ファイルが 1 つ増えます。

### States

step の中には、前の line が返した値ではなく、前の line がしたことに依存するものがあります。
設定ページを開く前に、その人はサインインしている必要があります。
読み方を選ぶ前に、本が開いている必要があります。
`from` は値を運ぶため、これを言えません。
state には値がなく、後の line が終わらせることができ、複数の step が与えることができ、ある人には成り立ち別の人には成り立たないことがあります。
宣言がなければ、サインインを忘れた scenario は、ブラウザが違うページを見せるまで正しく見えます。

step は、依存する state と変える state を宣言します。

```ruby
class SignOut < Nukadoko::Step
  description "Sign out from the account menu"
  pattern "{person:word} signs out"
  args { string :person, "Who signs out" }
  requires ["signed-in", :person]
  ends ["signed-in", :person]

  def run(page_as:, args:)
    page_as.(args.person).get_by_role("button", name: "Sign out").click
    nil
  end
end
```

```ts
import { defineStep, z } from "nukadoko";

export default defineStep({
  pattern: "{person:word} signs out",
  description: "Sign out from the account menu",
  args: z.object({ person: z.string() }),
  requires: [["signed-in", "person"]],
  ends: [["signed-in", "person"]],
  async run({ pageAs }, { person }) {
    const page = await pageAs(person);
    await page.getByRole("button", { name: "Sign out" }).click();
  },
});
```

- `requires` は、step が実行される前に成り立っている必要がある state を列挙します。
  claim step も宣言できます。
- `gives` は、step が通ったあとに成り立つ state を列挙します。
  step が part を通じてすることと、step が組み立てる fixture も数えます。
  `mutates` と同じ範囲です。
- `ends` は、step が通ったあとにもう成り立たない state を列挙します。

エントリは `"book-open"` のような state の名前か、`["signed-in", "person"]` のような名前と、持ち主を区別する値を持つ `args` のキーの組です。
組は `from` のエントリと同じ形なので、`tsc` がキーを `args` と照合します。
Ruby ではキーをシンボルで書き、`args` にないキーなら step を読み込むときに断ります。
state の名前はただのテキストで、同じテキストを書く step は同じ state を名指します。
`defineStep` は、どちらの形でもないエントリ、空の名前や両端に空白のある名前、`args` が宣言しないキー、2 回書かれたエントリ、`gives` と `ends` の両方にある 1 つの state を拒否します。
claim step の `gives` と `ends` も拒否します。
claim step には何かを変える action がないからです。
`nuka check` は、他の不正な定義と同じく、それぞれの拒否を `step-file-import-failed` として報告します。

何を宣言するかは、次の 3 つの規則で決まります。

- `requires` は、プログラムが何をしても、それがなければ step 自身の `run` や `observe` が仕事をできない state を名指します。
  クリックする要素がない、タブが存在しない、という場合です。
  scenario がプログラムの拒否を見るためにわざと破る業務規則は、決して `requires` にしません。
  その scenario は、"aki tries to open the settings page" のように、その state を必要としない step を使います。
- `from` か `requires` か。
  `run` が前の step の返した値を読むなら `from` を使います。
  前の line が何かをしたことだけが必要なら `requires` を使います。
- シードされたアカウントや、サインイン済みの storage state を読み込む context fixture のように、すべての scenario が最初から持っている state は、step が必要とするものではありません。
  どの line もそれを与えないからです。

`nuka check` は各 scenario を Background から順に辿り、各 state について持ち主ごとに、成り立つ、成り立たない、わからない、のどれかを覚えます。
line の `requires` は、その line 自身の `ends` と `gives` が効く前に判定されます。
持ち主は、キーの schema がそのテキストを変えずに step に渡すとき、line がそのキーに取るテキストです。
`z.coerce`、transform、その他の書き換えが変えるキーは、run だけが知る持ち主を名指します。
どのリストでも state を名指さない型付き step は、その state をそのままにします。
走査は、line がそもそも実行される唯一の経路を辿ります。
その前の line がすべて通った経路です。
失敗した line は、scenario の残りをスキップするからです。

`state-missing` は、前の line をどう通っても state なしで到達する、state を必要とする line でのエラーです。

- どの step もその state を与えないので、どの line も与えられない。
- line が名指す持ち主に、前のどの line も与えていない。
- 前の line が終わらせ、その間のどの line も再び与えていない。
- line が持ち主を名指さず、前の line が宣言することによれば、どの持ち主も持っていない。

```text
error	state-missing	features/settings.feature:11	Step "open-settings" requires "signed-in" for person "aki", and line 10 "aki signs out" (step "sign-out") ends it, with no line between them giving it again; line 12 requires it too. nuka run refuses this scenario before any of its steps runs
  fix: Put a line that runs step "sign-in" ("aki signs in") between line 10 and line 11, or move line 10 below line 12. If the scenario means to show what happens without "signed-in", the line needs a step that does not require it.
```

同じ持ち主に同じ state を必要とし、同じ事実がその後ろにある後の line は、"line 12 requires it too" として最初の finding にまとめられます。
1 つの fix がどちらも片づけるからです。
すべての scenario が同じように到達する Background の line は、すべての scenario のまとめられた line を持つ 1 つの finding になります。
fix は、state を与える各 step を、持ち主を埋めた貼り付けられる line として名指します。
前の line が、どこでもその state を名指さない型付き step を実行するとき、fix はその step の `gives` に state を足すことも勧めます。
その step は言わずに state を与えているかもしれず、finding が scenario ではなく宣言の穴である唯一の場合だからです。
どの step も与えない必要な名前はよく typo なので、その fix は step が与える名前を列挙します。

わからないことは決して報告されません。
nukadoko が読める宣言のないところで、state はわからなくなります。

- compat step のあと、およびどの step にも一致しない line や複数の step に一致する line のあと。
  後の 2 つには独自のエラーがあります。
- compat の Before hook のタグが当てはまるとき、または step ファイルが `setWorldConstructor` を呼んだとき、scenario の始めから。
- compat の AfterStep hook のタグが当てはまるとき、各 line のあと。
- part が与えるか終わらせる state を、step 自身が名指さない複合 step のあと。

check は state が成り立つとは決して言わず、成り立ち得ないことだけを言います。
state について run の時点で計測するものはないので、誤った `gives` は、そのあとに失敗する line を通じてだけ見えます。

`state-shape-mismatch` は、ある step が state をキー付きで書き、別の step がキーなしで書くときのエラーです。
その state を必要とする line はどれも判定されないので、check は黙らずにそう言います。

`nuka run` は、`state-missing` の finding がある scenario を、その step のどれかが実行される前に拒否します。
デフォルトでは `check-errors` を通じて拒否し、`--no-check` では `from` の順序違反を拒否するのと同じ実行前のガードを通じて拒否します。
state を必要とする line は上のメッセージで失敗し、他の line はすべてスキップされ、どの line も step record を持ちません。
`nuka do` は scenario を持たないので、state を判定しません。

`nuka steps`、`nuka steps --json`、`nuka describe` は 3 つのリストを示します。
必要な state にはそれぞれ `given_by` が付きます。
pattern を持ち、その `gives` が state を名指す step で、scenario を組み立てるエージェントは最初に置く line がわかります。
step が宣言しないリストは、`from` や `parts` と同じく現れません。

```json
{
  "name": "sign-out",
  "requires": [{ "state": "signed-in", "key": "person", "given_by": ["sign-in"] }],
  "ends": [{ "state": "signed-in", "key": "person" }]
}
```

### Claims

Then は scenario が判定する場所であり、型付きの Then はコードで判定しません。
Then は自分の claim を宣言します。
claim は、どの値を読むか、その値をどう比較するか、比較の相手の値がどこから来るかを述べます。
比較するのは nukadoko であり、nukadoko は claim を一つずつ記録するので、何を確かめたかを record が述べます。

0.21.0 までは、Then は何かを読んで `expect` を呼ぶコードでした。
feature と record だけを読む人には、次の 3 つの失敗が見えないままでした。

1. 期待値が文ではなく step のコードにありました。
   nukadoko を使う小さなプロジェクト 10 個では、35 個の Then のうち 32 個が期待値をコードに置いていました。
   たとえば `Then the command succeeds` の下に `expect(code).toBe(0)` がありました。
   feature の読み手には受け入れ基準が見えませんでした。
2. step は何も計測せずに通ることができました。
   値をそれ自身と比べる、定数と比べる、前の読み取りで残った変数と比べる、のどれでも通ります。
   record だけを読むレビュアーは、そのように仕込んだ 10 件をすべて見逃しました。
3. Given や When も、終了コードが悪いときに throw することで判定できました。
   そのため、失敗した受け入れ基準と壊れた準備が同じに見えました。

以下の規則は、最初の 2 つに答えます。
3 つ目はいまも起こり得ます。
Given や When は、終了コードが悪いときにいまも throw できます。
変わったのは記録のされ方です。
Given や When の throw はその step のエラーであり、成り立たなかった claim には決してなりません。
そのため、record を読むものが、それを受け入れ基準の失敗と数えることはありません。

どの規則も、成り立った claim を、振る舞いが起きたことの証明にはしません。
規則が約束することはもっと狭く、以下の各規則はその約束に従います。

- record は偽のことを述べません。
  各ラベルはその値の本当の出所を名指しし、record が示す各値は比較された値そのものです。
- 振る舞いなしに claim を成り立たせる方法のうち、record の読み手に見えないものは塞ぎます。
  実行の前にわかるものは import の時点か `nuka check` で拒否し、それ以外は実行で成り立たないものにします。
- record の読み手に見える方法は残しますが、record がそれを示します。
  run サマリは各 claim を文の隣に、比較、各値の出所、計測したチャネルとともに出力するので、claim が文の述べることを計測しているかを読み手が判断します。

振る舞いがあってもなくても成り立つ claim は、見える方法の 1 つです。
定数を返す `observe` や、step 自身が決めたものを読む `observe` がこれに当たります。
コードを一致させようと決めた step の作者を、静的な規則で止めることはできません。
それを見つけるのに読み手が要るものは record にあります。
値の隣の `measured: none`、前の step が返した期待値の隣の `expected measured: none`、poll の読み取り、どの claim にも判定されなかった scenario です。
最も確かな確かめ方は、振る舞いがない場所で受け入れ基準を動かし、そこで Then が失敗するのを見ることです。

これらの約束が成り立つのは、nukadoko の API と普通のライブラリを使う step のコードに対してです。
nukadoko 自身のモジュールや、どのモジュールも共有する JavaScript の組み込み(どの呼び出しを記録から外すかをチャネルに伝える store、`defineStep` が返した step の集合、`Array.prototype`、`JSON` など)を差し替えるコードに対しては成り立ちません。
その集合は `globalThis[Symbol.for("nukadoko.step.defined")]` にあり、discovery は検証した step だけを実行するためにそれを読みます。
store と集合は、どちらも step ファイルが触れてはならない内部の状態です。
そのようなコードは、それを記録するプロセスの中で動き、そのプロセスの中の記録係にはそれを止められないからです。
その store と集合のキーは、1 つのプロセスにある 2 つの nukadoko のコピーがそれらを共有するように、意図して `Symbol.for` のキーにしてあり、nukadoko はそれを隠しません。
run サマリは承認された基点から変わったすべての step ファイルを並べ、nukadoko が頼るものを差し替えるコードは、変更の読み手がそこで見つけます。

#### 形

型付き step は、実行する(`run`)か、claim を宣言する(`claims`)かのどちらかであり、両方はしません。
`defineStep` の 2 つのオーバーロードが、この 2 つを排他にします。
`defineStep` は、`run`、`returns`、`mutates`、`parts` のどれかも宣言する claim step と、`observe` や `poll` を宣言する実行する step を拒否します。

```ruby
class ExitsWith < Nukadoko::Step
  description "The process exit code is exactly this"
  pattern "it exits with {code:int}"
  args do
    number :code, "The expected exit code"
    field :exitCode, RunTally.returns[:exitCode]
  end
  from exitCode: [RunTally, :exitCode]
  claims [{ actual: "exitCode", compare: "equal", expected: "code" }]
end
```

```ts
import { defineStep, z } from "nukadoko";
import runTally from "./run-tally.ts";

export default defineStep({
  pattern: "it exits with {code:int}",
  description: "The process exit code is exactly this",
  args: z.object({
    code: z.number().describe("The expected exit code"),
    exitCode: runTally.returns.shape.exitCode,
  }),
  from: { exitCode: [runTally, "exitCode"] },
  claims: [{ actual: "exitCode", compare: "equal", expected: "code" }],
});
```

claim は `{ actual, view?, at?, count?, compare, expected, expected_view? }` か、`{ actual, view?, at?, each }`(後述)です。
`claims: []` は import の時点で拒否されます。
claim を持たない claim step は、何も判定せずに通るからです。
claim step では `description` は省略できます。
`nuka steps` と `nuka describe` が claim を表示し、claim はその step が何を確かめるかを正確に述べるからです。
claim、`each`、1 つの項目への claim が、それの持たないキーを持つときは、import の時点でそのキーを名指しして拒否されます。
そうしないと、綴りを誤った `at` は無視され、claim は書いた人の意図と別の場所を読むからです。

`defineStep` は定義を一度だけ読みます。
`pattern`、`patterns`、claim、`from`、`parts`、`poll` を、すべての階層で凍結した新しいオブジェクトにコピーし、そのコピーを検証して、コピーだけを持つ凍結した step を返します。
したがって、step ファイルは実行されるデータへの参照を持ちません。
これらのフィールドのどこかにある getter や setter、Proxy、クラスのオブジェクトは、呼び出しの時点でパスを名指しして拒否されます(`defineStep claims[0].compare is a getter or a setter`)。
検証と実行に別々の答えを返せるからです。
配列の穴も拒否されます(`defineStep claims[0] is a hole`)。
検証はそれを飛ばし、実行はそれを `undefined` の claim として読むからです。
関数は、そのまま保持されます。
定義が別の step を名指す場所、つまり `from` のタプルと `parts` にある、`defineStep` が返した step も、そのまま保持されます。
それ以外のオブジェクトは、どこにあってもコピーされます。
step の印を持つだけのオブジェクトもコピーされます。
印はどのファイルでも書ける `Symbol.for` のキーであり、そのまま保持したオブジェクトは、step ファイルがあとから変えられるオブジェクトだからです。
step ファイル自身のオブジェクトも、step ファイルが自分で凍結したオブジェクトの下まで凍結されます。
したがって、呼び出しのあとで claim やパターンを変える step ファイルは、何も読まないオブジェクトを変えるのではなく、import の時点で throw します。
discovery は、`defineStep` が返したオブジェクトそのものである default export だけを実行するので、コピー(`{ ...step, claims }`)を export するファイルも拒否されます。
`nuka check` はどれも `step-file-import-failed` として報告します。
そうしないと、実行される claim が、何も検証していない claim になってしまうからです。

#### 期待値の出所

`expected` は次の 4 つの出所のどれかであり、record は `expected_from` でそれを名指しします。

- **文が埋めるキー**: キャプチャ、docstring、table のどれかで、キーそのものを書きます(`expected: "code"`)。
  record は `sentence:code` と述べます。
  このキーは `args` で required でなければなりません。
  デフォルト値や省略可能なキーだと、行が値を述べないときに step のコードにあるスキーマが値を補えてしまうからです。
  そのスキーマは値を書き換えてもいけません。
  そのキーのスキーマのどこかにある `z.coerce`、transform、preprocess、その他の pipe、上書きするチェック(`trim`、`toLowerCase` など)、`catch`、デフォルト値か prefault、オブジェクトか配列に付いた refine、superRefine、check は import の時点で拒否されます。
  claim が比較する値を step のコードが決めることになるからです。
  zod は refine にパースした値そのものを渡すので、オブジェクトに付いた refine はその値に書き込んだうえで通ることができます。
  args のオブジェクトそのものに付いた refine、superRefine、check、上書き、デフォルト値も、同じ理由で拒否されます。
  どのキーもそこを通るからです。
  実行はもう一度確かめます(「claim が判定する値」を参照)。
  transformer を持つ parameter type も同じことをします(`config.parameterTypes` にあるものか、compat の `defineParameterType`)。
  transformer は、claim が読む前に行のテキストを書き換えます。
  期待値のキーをそのような型で埋める pattern は `nuka check` が報告し(`claim-expected-transformed`、エラー)、それが報告されている間は `nuka run` が始まりません。
  `--no-check` の run は、各行が一致した pattern に同じ規則を当てはめます。
  そのようなキーと比べる claim は、check と同じ言葉の理由とともに `unjudged` になり、step のほかの claim は判定されます。
  行のテキストを JSON や行として読む必要がある claim は、素の `z.string()` のキーに `expected_view`(`text`、`lines`、`json`、`comma-list` で、`view` と同じように適用します)を名指しし、record は `sentence:<key> as <view>` と述べます。
- **前の step の結果**: `{ from: "<key>.<path>" }` で、最初の要素はこの step の `from` のキーです(「凍結した件数が変わらない」など)。
  record は `from:<step>@<line>.<path>` と述べます。
  `<line>` は値を返した step の feature 行で、`nuka do` ではその step record の id です。
  `from` のキーを指す素の文字列は拒否されます。
  そのため record が、前の step の値を文の値と呼ぶことはありません。
- **リテラル**: `{ literal: v }` で、文そのものがその値を述べているときに限ります。
  そのテキストが、pattern の固定の語の並びを 1 つの空白でつないだものとちょうど等しいか(pattern `the command exits 0` は `0` を claim できます)、短い表にある語の固定の値であることが条件です。
  0 から 12 までの整数は、それを綴る固定の語でも述べられ、数字で書いたときと同じくどの比較でも使えます。
  `at least three routed points` は `3` を `at-least` で、`one relation line` は `1` を claim できます。
  固定の語 `once` と `twice` も同じように `1` と `2` を述べるので、"the score row was inserted once" は `1` を claim できます。
  数えるのは固定の語だけです。
  capture のテキストは parameter type を通って claim に届き、`{int}` は数字だけを読むので、行の中の数を表す語は固定の語として述べるしかありません。
  端の句読点を取るのは pattern の語の側だけなので、空白や句読点の違うリテラルは、文が述べていないテキストです。
  表では、`no`、`none`、`nothing`、`neither` が `0`、`""`、`[]` を、`never` が `0` を、`empty` が `""` と `[]` を固定します。
  表の値と比べられるのは `equal` だけです。
  "no item is unpaid" を `at-least 0` と読むことや、"the cart is empty" を `not-equal []` と読むことは、ほとんど何に対しても成り立ち、語はそれを示しません。
  ただ 1 つの例外は、表の語のすぐ前にある固定の語 `not` です。
  "the list is not empty" は `not-equal []` を claim し、そのとき比べられるのは `not-equal` だけです。
  `equal []` は行と逆のことを claim するからです。
  表の語のすぐ前にある固定の語 `neither` と `nor` も、同じように否定します。
  "the reply is neither empty nor blank" は `not-equal ""` を claim します。
  `neither` 自身が空の値を述べるのは、pattern の中でそのあとに固定の `nor` が続かないときだけです。
  そのため "the reply is neither blank nor whitespace" は何も述べず、そこへのリテラルは拒否されます。
  `not` と表の語のあいだにキャプチャがあるときや、`not` が省略可能なグループの中にあるときは、数えません。
  キャプチャ、省略可能なグループ、選択肢の中にある語は固定ではありません。
  行がその語を言わないことがあるからです。
  pattern を複数持つ step では、すべての pattern がそのリテラルを述べている必要があります。
  それ以外は import の時点で拒否され、その pattern が名指しされます。
  したがって `Then the command succeeds` は `0` を claim できず、文に `exits 0` と書く必要があります。
  こうして値は、誰も step ファイルを読まなくても、機械的に受け入れ基準の中に入ります。
  record は `literal:<その語>` と述べます。
  この規則が値を結び付けるのは文の語であり、その意味ではありません。
  "fewer than 3 items" は `3` を述べられますが、`at-most 3` がそれを言っていないことがわかるのは読み手だけです。
  そのため run サマリは各 claim の比較とラベルを文の下に出力し、両者が同じことを言っているかを読み手が判断します。
- **2 つ目の読み取り**: `{ observe: "<path>" }` で、`observe` が実際の値と並べて返した値です(「A は B の左にある」など)。
  record は `observe:<path>` と述べます。
  system の 2 つの読み取りを比べる claim は自分の値を述べないので、許可したうえでラベルを付けます。

`observe` のない claim step は、その行が述べるすべての値を判定します。
どの claim も読まない(期待値としても、`where` の claim の中でも読まない)pattern のキャプチャは、行が step の判定より多くを述べることになるので、import の時点でそのキーを名指しして拒否されます。
docstring や表がキーを埋めるかどうかは行ごとにしかわからないので、どの claim も読まないそのようなキーは `nuka check` が報告し(`claim-sentence-unread`、エラー)、実行は同じ理由で step のすべての claim を成り立たないものにします(`the docstring of the line fills args.note, which no claim reads, and the step has no observe to receive it, so nothing checks the value the line states`)。
そのとき step は何も読みません(`observation: unobserved`、`attempts: 0`)。
`observe` のある step は、そのような値を入力として受け取れます。

実際の値が `observe` から来るとき、真偽値のリテラルは拒否されます。
また、`{ observe }` が読む期待値が真偽値なら、実行時に claim は成り立ちません。
`observe` が計算した真偽値は、コードで下した判定だからです。
`observe` は計測したもの(テキスト、数、リスト)を返し、claim がそれを判定します。
リストの要素の数は、`count: true` の claim が数えます。

どの claim の record も `expected_text` を残します。
これは行が期待値を述べたテキスト(キャプチャのテキスト、docstring、table)か、リテラルを述べる pattern の語で、前の step や `observe` から来た値では `null` です。
record の読み手は、値を行が使った言葉と見比べられます。

#### 実際の値

`actual` はパスです。
最初の要素は `from` のキーであるか、そうでなければ `observe` が返すオブジェクトのキーです。
step の `events` のキーそのものは、代わりに前の step の実行イベントの数を読みます。
その数は、プログラムが書いた行から nukadoko が作ります(「実行イベントの数についての claim」を参照)。
step の `files` のキーそのものは、前の step のコマンドが変えたパスを読みます。
nukadoko はそれを、その step の record から読みます(「前の step が変えたファイル」を参照)。
最初の要素が文の埋めるキーであるパスは拒否されます。
claim が計測する値は、行から来ることはありません。
`observe` が `from` のキーと同じ名前で返したキーは、`from` のキーが勝つので claim に届きません。
そのため、どちらも黙って起こることはありません。
`observe` を持ち、その返すものをどの claim も読まない step(すべての actual が `from` のキーで、どの期待値も `{ observe }` でない)は、import の時点で拒否されます。
claim の actual が `from` から読むキーを `observe` が返したときは、その claim は成り立たず、キーを名指しします(`observe returned "sections", and from has a key of the same name, so actual "sections" reads the from value and never what observe returned`)。
そのあと、次の順に適用されます。

- `view` が値を正規化します。
  `text` は末尾を切り詰め、`lines` は末尾を切り詰めて行に分け(空のテキストには行がありません)、`json` はパースします。
  `comma-list` は切り詰めてからコンマごとに分け、各要素を切り詰めます(空のテキストには要素がありません)。
  そのため文が述べるテキスト `CFP, Schedule, Registration` は 3 つの名前として読めます。
  view は文字列にだけ適用され、それ以外の値では claim は成り立たず、その旨を述べます。
  実際の側で 1 つの型だけを読む比較があります。
  `contains-text`、`starts-with-text`、`ends-with-text`、`matches`、`fits-text` は文字列を、`has-item` と `has-same-items` は配列を、`has-fields` と `lacks-field` はオブジェクトを、4 つの大小の比較は数を読みます。
  `text` は必ず文字列を作り、`lines` と `comma-list` は配列を作ります。
  そのため、そのあとに `at` のないまま、必ず別の型を作る view を通すそのような比較は、import の時点で拒否されます。
  拒否は view と 2 つの型と、値を代わりに読む方法を名指しします。
  どの行でも成り立たないからです。
  `equal` と `not-equal` はどの型でも読み、`is-a` には独自の規則があります(「比較」を参照)。
- `at` は view を通した値の中のパスを取ります(`actual: "result.stdout", view: "json", at: "sections.git.0.dirty_count"`)。
  そのためパースは、コードではなく宣言されたデータです。
  配列に対するパスの要素は 10 進のインデックスです。
- `count: true` は、`view` と `at` が残した配列を、その要素の数に置き換えます。
  そのため数を述べる文(「一覧に注文が 3 件ある」、「少なくとも 1 行返った」、「要素がひとつも残っていない」)は、step のコードが求めた長さではなく、リストそのものについて判定されます(`{ actual: "orders", count: true, compare: "at-least", expected: { literal: 1 } }`)。
  配列でない値では claim は成り立たず、その型を名指しします(`count reads an array, and the value is an object`)。
  `length` キーを持つオブジェクトも、テキストも、数えません。
  `nuka check` は、`view` なしで読む `from` の値を数える claim について値を返す step の `returns` を読み、そのスキーマがそこの値を決して配列にならないもの(文字列、数、真偽値、オブジェクト、またはそれらだけからなる union、literal、enum)としてパースするときに報告します(`claim-not-an-array`)。
  報告は `Step "the-output-has-items"'s claims[0] counts the items of out, and step "a-user-signs-up" on line 12 returns a string there, never an array, so the claim never holds, whatever the behaviour is` のようになります。
  見通すのは `optional`、`nullable`、`readonly` だけです。
  配列にパースしうるスキーマ(`z.unknown`、transform、`default` や `catch`)は配列になりうるものとして扱います。
  数は `equal`、`not-equal`、`greater-than`、`at-least`、`less-than`、`at-most` で比べ、期待値は文が述べる数です。
  つまり `{n:int}` のようなキャプチャか、「期待値の出所」の規則に従うリテラルです。
  それ以外の比較は import の時点で拒否されます。
  `at` のない `view: "text"` で読んだ値(常に文字列です)を数える claim、数でないリテラル、文字列か配列を作る `expected_view` も拒否されます。
  どれも、どの行でも成り立たないか、どの行でも成り立つからです。

パスがたどるのは、自分のデータプロパティだけです。
`constructor` のような継承したメンバーを名指しする要素や、getter は何も見つけません。
claim が計測する `from` のキーの args スキーマも、期待値のキーと同じ理由で、値を書き換えてはいけません。
record のラベルは、`view`、`at`、`count` を含めて、場所全体を名指しします(`from:run-tally@16.stdout as json at sections.git.0.dirty_count`、数える claim では `count of from:list-orders@3.orders`)。

`fits-aria-snapshot` の claim は、パスにある値を読みません。
実際の値は、`observe` がそこに返すページかロケーターについて nukadoko が取る ARIA スナップショットなので、`view`、`at`、`count` を取らず、ラベルがそれを名指しします(`ARIA snapshot of observe:page`、「比較」を参照)。

`undefined` に解決される実際の値では、claim は必ず成り立たず、record はその場所を名指しします。
パスの最後の要素より上で何も見つからなかったときは、理由がその場所を名指しするので、親がないこととフィールドがないことを読み分けられます。
`from:a@3.body.profile.name is undefined, since from:a@3.body has nothing at profile` のようになり、`from` の値そのものがないときは `, since from:a@3.body is undefined` で終わります。
期待値の側と要素の claim も同じことを述べます。
`nuka check` は、各 `from` のパスを値を返す step の `returns` スキーマと照らし合わせ、スキーマが宣言していないパスを報告します(`claim-path-unknown`)。
そのような claim は必ず失敗するためです。
この検査では `at` で指定したパスをたどり、配列の要素や `each` で取り出した各項目の中まで調べます。
`view` で値を変換した後のパスは実行時に検査します。
`from` の項目のキーは、値を返す step の結果を一段だけ読みます。
そのため `nested.list` のようにドットを含むキーは、パスではなく一つのキーを名指しします。
`from` には `nested` を書き、その下の `list` は claim のパスで読みます。

#### 前の step が変えたファイル

Then は、前の step のコマンドがディスクに何をしたかを claim にできます。
"the build writes nothing"、"wrote the migration file migrations/0002_add_note.sql"、"wrote exactly these files"、"changed no file under src/" のような文です。
claim step はその一覧を `files` で名指し、claim はそのキーを実際の値として読みます:

```ruby
# features/steps/build_writes_nothing.rb
class BuildWritesNothing < Nukadoko::Step
  pattern "the build writes nothing"
  files written: { of: RunBuild }
  claims [{ actual: "written", compare: "equal", expected: { literal: [] } }]
end
```

```ts
// features/steps/build-writes-nothing.ts
import { defineStep, z } from "nukadoko";
import runBuild from "./run-build.ts";

export default defineStep({
  pattern: "the build writes nothing",
  args: z.object({}),
  files: { written: { of: runBuild } },
  claims: [{ actual: "written", compare: "equal", expected: { literal: [] } }],
});
```

nukadoko はその一覧を前の step の record から作ります。
その step の `runCommand`(Ruby では `Nukadoko.run_command`)のプロセスが、作業ディレクトリの下で加えた、変えた、消したパスです(`observed.processes[].files`、「Records」を参照)。
step のコードが返した値から作ることはありません。
そのため、コマンドを走らせる step はコマンドが言うことを返し、claim は nukadoko が計測したものを読みます。

- `of` は、一覧が読むコマンドを走らせた step か、候補の step のリストです。
  選び方は events のキーと同じです(「実行イベントの数についての claim」を参照)。
  scenario の前の行でちょうど 1 つが走り、それを走らせた最後の行が読まれます。
  1 つも走っていないときも、2 つが走ったときも、claim は `unjudged` です。
  `nuka check` は system が起動する前に、そのどちらもエラー `files-producer-missing` と `files-producer-ambiguous` として報告します。
  `nuka do` の下では、読む record を `--use` が名指します。
- `change` は `added`、`changed`、`removed` か、そのリストを選びます。
  書かないときは、すべての変化を選びます。
- `under` は、1 つのディレクトリの中のパスだけを残します。
  コマンドの作業ディレクトリからの相対パスで、区切りは `/` です(`"src"` または `"src/"`)。
  絶対パス、バックスラッシュや `.` や `..` の要素を持つパス、たどらない `node_modules` や `.git` の中のパスは、import の時点で拒否されます。

一覧は並べ替えられ、各パスを 1 度だけ持ちます。
パスは作業ディレクトリからの相対パスで、区切りは `/`、ディレクトリは末尾に `/` を持ちます。
そのため、新しいディレクトリに `migrations/0002_add_note.sql` を作るコマンドは、`migrations/` も加えます。

そのキーについての claim は、一覧の全体を比べるか、その要素の数を数えます。
比較は `equal`、`not-equal`、`has-item`、`has-same-items` か、2 つの数を比べる比較と `count: true` です。
`view`、`at`、`each`、一覧の中へのパスは持ちません。
期待値は文のものです。
つまり `has-item` での `{path:string}` のようなキャプチャ、`expected_view: "lines"` で読む docstring、パターンの語が述べるリテラル(`equal` での `nothing` や `no` は `[]` を決めます)です。
`{ from }` と `{ observe }` は拒否されます。
計測した一覧と比べる一覧を、step のコードが選ぶことになるからです。
files のキーは `from` のキー、args のキー、events のキーと同じ名前を持たず、どのキーもいずれかの claim が読みます。
どれも import の時点で拒否されます。

一覧は、step のどのプロセスもまるごとたどれたときにだけ作られます。
そのため、claim が読む不在は nukadoko が見た不在です。
そうでないとき、claim は `unjudged` で、その reason が理由を述べます:

- step が `runCommand` のプロセスを 1 つも走らせず、何も計測しなかった。
  nukadoko が計測しなかった一覧は、空の一覧ではありません。
- プロセスの作業ディレクトリをたどらなかった(`{ "unmeasured": "<理由>" }`: エントリが 20000 を超えた、またはディレクトリを読めなかった)。
- プロセスが閉じたときに、そのグループのプロセスがまだ動いていた(`"group": "running"`)。
  たどったあとにそのプロセスが書いたファイルは一覧にありません。
- プロセスが 2 つ以上の作業ディレクトリで走った。
  それぞれのパスは 1 つの一覧になりません。
- `under` が、たどらなかったディレクトリの中を名指す。

```text
claim unjudged: files:build-in-process@4 added, changed, or removed equal [] (literal:nothing): build-in-process@4 ran no runCommand process, so nukadoko measured no file for it, and a list it never measured is not an empty list
```

record の `actual_from` は、変化とディレクトリを添えた `files:<step>@<line>` です(`files:run-build@9 added or changed` など)。
`measured` は producer の record と `observed.processes[0].files` を名指します(いくつかのプロセスを走らせた step では `observed.processes`)。
producer の record を作ったときにまだ動いていたプロセスは `observed.processes` にないので、一覧もそれを見られません。

#### claim が判定する値

claim の各辺は、1 つのスナップショットとして判定されます。
スナップショットとは、値が来る場所で nukadoko が取る素のコピーです。
そこから先、claim はそのコピーだけを読み、record はそのコピーをそのまま示します。
step のコードがまだ持っている値は、読んだあとで変わることも、ある読み方には一方で答え、次の読み方には別の答えを返すこともあるので、それを 2 回読んでも 1 つの値にはなりません。

- `observe` が返す値は、`observe` が返った瞬間か、その promise が落ち着いた瞬間にコピーします。
  タイマーやコールバックの中、または次の呼び出しで `observe` があとから変える値は、判定される値ではありません。
- `from` の値は、値を返す step が返った瞬間に、その結果のキーごとにコピーします。
  それを受け取るあとの step は、どれもそのコピーの新しいコピーを受け取ります。
  値を返す step があとから変える値も、間の step が自分の args の中で変える値も、判定される値ではありません。
  素の JSON でない結果のキーは、返されたままの形で run する step に届き、その一部でも読む claim は、その場所を名指しして `unjudged` になります。
- 文の値は、その parameter type が行を読んだあと、args スキーマが動く前にコピーします。
  `expected_view` はそのあとでコピーを読みます。
- poll の各読み取りは、読んだときに取る、それぞれのコピーです。
- `fits-aria-snapshot` の claim は、実際の側でコピーを読みません。
  そこにある値はページかロケーターで、コピーには収まらないからです。
  nukadoko は同じ読み取りのコピーを取った直後にその ARIA スナップショットを取り、判定され、record が示すのはそのテキストです(「比較」を参照)。

コピーは、claim が読む場所だけのもので、その隣のものは含みません。
その場所とは、`view` が間に立たないときは `at` をつないだ `actual` のパス、期待値のパス、`each` では配列です。
`actual: "users.0.name"` と `actual: "users", at: "0.name"` は 1 つの場所を読んで 1 つの値を記録し、同じユーザーの別のキーにある `Date` は、どちらの claim も止めません。
値が `undefined` であるオブジェクトのキーは、JSON が record から落とすのと同じく、コピーから落とします。
そのため、任意のフィールドが設定されていない行は、record が示す行と同じです。
`undefined` である配列の要素は拒否します。
JSON はそれを `null` という別の値として書くからです。

`observe` は入力を、呼び出しごとに作り直す structured clone として受け取ります。
そのため `observe` が入力にすることは、claim が読むもの、前の step の結果、次の読み取りのどれにも届きません。
structured clone がコピーできない入力(`Proxy`、関数、関数を持つクラスのインスタンス)があると、どの claim も `unjudged` になり、`observe` は動きません(`observe would receive args.client, which holds a function at send, and observe receives only copies of its inputs, so observe did not run and no claim was judged`)。
エラーの種類は `claim_unjudged` です。

args スキーマはいまも動き、`observe` が受け取るのはその出力のコピーです。
スキーマが動いたあと、nukadoko は、claim が読む場所でだけ、その出力をコピーと比べます。
その場所とは、各辺の場所と、`each` では要素の数と、各要素の中で `where` と要素の claim が読む場所です。
どの claim も読まないキーをスキーマが落としても、何も変わりません。
そのため、claim が読むフィールドだけを名指しする args スキーマは、データのとおりに判定されます。
2 つが違う場所では、判定基準について何もわからないので、claim は `unjudged` になり、理由がその場所を名指しします(`the args schema changed args.cart at count from the value nukadoko read before it ran, so the claim was not judged`)。
import の時点の拒否は、よくある書き換えを先に名指しします。
record を正しく保つのはこの比較であり、`defineStep` が返ったあとで step ファイルが変えたスキーマもこの比較が見つけます。

そのため、step 自身の args スキーマが取り除く `from` のパスを読む claim は、決して成り立ちません。
値を返す step がそのキーを返したときは `unjudged` になり、返さなかったときは成り立ちません。
`nuka check` は、args スキーマがそのパスの上に、次のキーを宣言せず、宣言していないキーを残さないオブジェクトを宣言し(`z.object` はそのキーを落とし、`z.strictObject` は拒否します)、値を返す step の `returns` がそのキーを持ちうるときに、そのパスを報告します(`claim-args-dropped`)。
そのような args のオブジェクトが落とすフィールドについての `lacks-field` の claim と、それで選ぶ `where` も報告します。
その claim が成り立たないことはなく、その `where` は要素を決して外しません。
キーを残しうる args スキーマ(`z.looseObject`、catchall、union、transform、パスの上の `default` や `catch`)は、キーを残すものとして扱います。
値を返す step 自身のスキーマで値を読めば(`user: signUp.returns.shape.user`)、その step が返すキーはすべて残ります。

`from` の値は、値を返す step の `returns` がパースしたあとでコピーします。
そこにある `z.object` は、宣言していないキーをそれぞれ落とします。
値を返す step の record は、落としたキーを名指しし(`returns_dropped`、「Records」を参照)、run はそれを読みます。
コピーで成り立った claim のうち、step がそこで返したキーがあれば結果が変わりうるものは、`unjudged` になります。
それらのキーが何を持っていても成り立つ claim は、前と同じく判定します。
理由は、step、場所、キーを名指しします(`step "a-user-signs-up" returned password at from:a-user-signs-up@3.user, and its returns dropped it, so the password field was there, and the claim was not judged`)。
エラーの種類は `claim_unjudged` です。
落としたキーは、テキスト、数値、種類、配列の長さを変えないので、それで結果が変わりうるのは次の比較だけです。

- オブジェクトが落としたフィールドについての `lacks-field`。
- 落としたキーのせいで、返されたときの 2 つの値が違っていたかもしれない `equal` と、2 つの値が、ある辺が落としたキーか、落としたかもしれないキーでしか違わない `not-equal`。
- 期待値と等しく、どちらもキーを落としていない要素がない `has-item` と、どちらかの配列が、キーを落としたオブジェクトを持つ `has-same-items`。
- 期待値がキーを落とした `has-fields`。
  実際の値はそのキーを持たないかもしれないからです。

コピーで成り立たない claim は、成り立たないままです。
コピーは、値を返す step が次に渡す結果だからです。
`where` の claim は、`each` がどの要素を判定するかを決めます。
そのため、落としたキーでどちら向きにも結果が変わりうる `where` の claim は、その要素で `each` を止め、`each` はその要素を名指しして `unjudged` になります(`where could not judge item 0: ...`)。
この規則が `unjudged` にした要素の claim は、別の要素が成り立たない場合を除いて、`each` を `unjudged` にします。
`view` や `count` は自分の値を作り、その値はどの `returns` もパースしていないので、この規則はその先で落としたキーを読みません。
record が `unmeasured` と名指す場所では、どのキーも落としたかもしれません。
`returns_dropped` を持たない record(以前の nukadoko が書き、`nuka do --use` が読むもの)は、どのキーを落としたかを示しません。
そのため run は、値を返す step の `returns` を `claim-field-stripped` と同じく読み(「比較」を参照)、そこにある `z.object` が宣言していないキーを、落としたかもしれないキーとします(`the record of step "a-user-signs-up" does not say which keys its returns dropped, and its returns parses from:a-user-signs-up@3.user with an object schema that declares name and drops any key it does not declare, so a password field may have been there, and the claim was not judged`)。
`z.strictObject` は宣言していないキーを持つ結果を拒否するので、何も落としません。
オブジェクト全体を比べるには、すべてのキーを残す `z.looseObject` で宣言するか、`returns` にフィールドを任意のものとして宣言します(`password: z.unknown().optional()`)。

値が素の JSON でないとき(「比較」を参照)、どの深さであれ `Proxy` であるとき、配列とオブジェクトが 256 段より深く入れ子になっているときは、コピーを取らず、claim はその場所を名指しする理由とともに `unjudged` になります。
`Proxy` は、そのトラップがどれも動く前に拒否します。
トラップは、比較にはある答えを、record には別の答えを返せるからです。
record を書く関数は、1 回の呼び出しで値を 1 段ずつたどります。
Node 22 では、1650 段の深さの値で、step record を書く途中にスタックがあふれました。
256 は 6 倍の余裕を残し、理由はその上限を名指しします(`observe:v nests deeper than 256 levels`)。

#### 比較

`equal`、`not-equal`、`contains-text`(期待するテキストが部分文字列である)、`starts-with-text` と `ends-with-text`(テキストが期待するテキストで始まる、または終わる)、`has-item`(配列に期待値と等しい要素がある)、`has-same-items`(2 つの配列が順序を問わず同じ要素を持つ)、`has-fields`(実際のオブジェクトが期待するオブジェクトのすべてのフィールドを持つ)、`lacks-field`(実際のオブジェクトに期待する名前のフィールドがない)、`fits-text`(実際のテキストが、変わる部分を代わりの記号で表した期待するテキストに行ごとに合う)、`is-a`(実際の値が、期待するテキストが名指す種類である)、`fits-aria-snapshot`(nukadoko がページかロケーターから取る ARIA スナップショットが、docstring が述べるその一部を含む)、`judged-as`(何も比較せず、値が文の言うとおりに読めるかを run のあとで判断する人が決める、「判断」を参照)、`matches`(期待するテキストを正規表現として一致する)、`greater-than`、`at-least`、`less-than`、`at-most` です。
等しさは JSON の値の構造で判断します。
オブジェクトのキーの順序は数えず、`0` と `-0` は等しくなります。
そのため、2 つのオブジェクトへの `equal` は、それぞれのフィールドちょうどを述べ、ほかのフィールドを許しません。
一方の側だけが持つフィールドがあると成り立たず、`null` を設定したフィールドもそれに含まれます。
成り立たない行はそのフィールドを名指しします(`; first difference at password: actual null, expected nothing`)。
レスポンス全体を述べる文は、docstring を JSON として読み(`expected_view: "json"`)、`equal` で claim します。
そのうちいくつかのフィールドを述べる文は `has-fields` を使います。
`has-same-items` は各要素を、もう一方の側の等しい要素 1 つと組にします。
そのため重複も数え、`["a", "a"]` と `["a"]` では成り立ちません。
大小の比較は、2 つの number を読みます。

`has-fields` は 2 つのオブジェクトを比べ、大きな値のうち文が述べる少数のフィールドだけを述べられるようにします。
「the order reads」の docstring が状態と合計を名指しし、レスポンスはどの文も知りえない id と時刻も持つ、という場合です。
期待するオブジェクトは、そのフィールドそれぞれを合う値で持つオブジェクトに合います。
ほかにどんなフィールドを持っていてもよく、これはどの深さでも同じです。
期待する配列は、同じ長さで、要素が 1 つずつ合う配列に合います。
余分な要素は、省いた細部ではなく別のリストになるからです。
それ以外の期待値は、等しい値にだけ合います。
docstring は `expected_view` を通して JSON として claim に届きます。

```ruby
claims [{ actual: "body", compare: "has-fields", expected: "fields", expected_view: "json" }]
```

```ts
claims: [{ actual: "body", compare: "has-fields", expected: "fields", expected_view: "json" }],
```

期待値が literal である `has-fields` の claim と、`expected_view: "json"` なしで文のキーを読む `has-fields` の claim は、`defineStep` が拒否します。
literal は語か数値で、行がキーを埋めるのは capture の値、docstring のテキスト、表のセルです。
どちらもオブジェクトにはならないので、claim はどの行でも成り立たなくなるからです。

`lacks-field` は、フィールドがないことを文が述べられるようにします(「the response has no password field」)。
期待値はフィールドの名前なので、pattern 自身の語を literal にでき(`expected: { literal: "password" }`)、`{field:word}` のような capture で埋めることもできます。
実際のオブジェクトがその名前の自身のキーを持たないとき、claim は成り立ちます。
`null` を入れたフィールドはあるので、`{ "password": null }` では claim は成り立たず、成り立たない行はそのフィールドと値を名指しします。
行に収まるように切った値には、それが見えないことがあるからです。
値が `undefined` のキーは、JSON が書かないのと同じくスナップショットに入らないので、ないものとします(「claim が判定する値」を参照)。
オブジェクトでない実際の値では、claim は成り立たず、その型を名指しします。
実際の値がないときは、`undefined` の実際の値と同じく成り立ちません。
そのため user のない body に対する `actual: "body.user"` は、何も探していないフィールドについて成り立つことはありません。
文字列でない期待値と、ほとんどどのオブジェクトにもない空白の名前でも、claim は成り立ちません。

```ruby
claims [{ actual: "body", compare: "lacks-field", expected: { literal: "password" } }]
```

```ts
claims: [{ actual: "body", compare: "lacks-field", expected: { literal: "password" } }],
```

literal が文字列でない `lacks-field` の claim、リストを作る `expected_view: "lines"` か `"comma-list"` で期待値を読む claim、オブジェクトを作らない `view: "text"`、`"lines"`、`"comma-list"` で `at` なしに実際の値を読む claim は、`defineStep` が拒否します。
どれも、どの行でも成り立たなくなるからです。
`where` の claim は、あるフィールドのない要素を選び、その要素の別のフィールドについての claim をデータに任せられます(「each」を参照)。

前の step が返した値は、その step の `returns` を通っています。
`z.object` は宣言していないキーを落とし(`z.strictObject` は代わりに結果を拒否します)、そのスキーマが宣言していないフィールドは、step が何を返してもありません。
そのため、そのフィールドについての `lacks-field` の claim は、振る舞いがどうであっても、成り立たなくなることはありません。
`nuka check` はそのような claim と、そのようなフィールドのない要素を選ぶ `where` の claim を報告します(`claim-field-stripped`)。
そのような `where` は、どの要素も外さないからです。
読むのは、claim が literal で名指すフィールドか、行の `{word}`、`{string}`、無名の capture が埋めるテキストです。
キーを残しうるスキーマ(`z.looseObject`、catchall、union、transform、パスのどこかにあり、自身の値をその下のどの深さでもパースせずに返す `default` や `catch`)は、キーを残すものとします。
`--no-check` のもとでは、run はそのような claim を、step が返したもので判定します。
step がそのフィールドを返したときは `unjudged` になり、返さなかったときは成り立ちます(「claim が判定する値」を参照)。
`returns` にフィールドを任意のものとして宣言すれば(`password: z.unknown().optional()`)、step が返したときにフィールドが残ります。

`fits-text` は 2 つのテキストを比べ、実行のたびに時刻、大きさ、パスが変わるプログラムの出力を、変わる部分ごとに claim を分けずに docstring で述べられるようにします。
両方のテキストを `\n` か `\r\n` ごとに行に分け、それぞれの側で最後の空行を 1 つだけ除きます。
そのため、プログラムが最後に出力する改行は数えません。
また、行を `\r\n` で終える Windows のプログラムの出力も、どこで書いた docstring にも合います。
それ以外の場所の `\r` は、ふつうの 1 つの文字です。
ちょうど `...` である期待する行は、いつでも 0 行を含む任意の数の実際の行を表します。
3 つの点だけの行をそのまま表すエスケープはありません。
それ以外の期待する行の中では、`[..]` がその 1 行の中の任意の文字の並びを表し、ほかの文字はそれ自身に一致します。
期待する行が実際のテキスト全体を使い切るとき、claim は成り立ちます。

```gherkin
Then the build prints
  """
  built [..] files in [..]ms
  ...
  done
  """
```

期待するテキストはひな形なので、文から来ます(docstring、capture、literal)。
期待値が `{ from }` か `{ observe }` である `fits-text` の claim は、`defineStep` が拒否します。
プログラムが書いた値の中の代わりの記号も読まれるからです。
最初の実行が `step 1`、`...`、`step 3` と出力すると、2 回目の実行はそのあいだにどんな行を出力しても合ってしまいます。

判定は期待する行を 1 度だけたどり、各行を、その行が始まりうる実際の行にだけ試します。
`...` の行はそれより後のすべての行を開き、それ以外の行は合った場所をそれぞれ 1 行先へ進めます。
そのため、`...` のない期待するテキストの手間は行の数に比例し、`...` が多くても期待する行の数と実際の行の数の積までで、`...` ごとに増える数の試行にはなりません。

名前付きの代わりの記号 `[..:name]` は、変わる 2 つの部分が 1 つの値であることを、値を書かずに述べます。
たとえば、ある行が作った run が、後の行が終えた run であることです。
名前は 1 文字以上の英字、数字、`_`、`-` です。
名前付きの代わりの記号は `[..]` と同じように合います。
そのうえで、同じ名前のものはテキストのどこにあっても同じテキストを読み、異なる名前のものは異なるテキストを読まなければなりません。

```gherkin
Then the runner prints
  """
  created run [..:run] at [..]
  ...
  finished run [..:run]
  cleaned run [..:old]
  """
```

名前は行の位置を動かしません。
nukadoko は、名前付きの代わりの記号をすべて `[..]` とみなしてテキストを合わせ、最初に合う合わせ方をとり、そこで名前を読みます。
残りがまだ合うかぎり、各 `...` は上から、できるだけ少ない実際の行をとり、各代わりの記号は左から、できるだけ少ない文字をとります。
そのため、`created run` で始まる実際の行が 2 つあるときは、上の行が読むのはその最初の行です。
また、`x-y-x-y` の中で `[..:a]-[..:a]` は `x` を読み、次に `y-x-y` を読みます。
1 度だけ使う名前も、そのテキストがほかのどの名前のテキストとも異なることを述べます。
変わるだけの部分には `[..]` を書きます。
`...` の行がテキストを分けうるすべての合わせ方の中から名前が一致するものを探すと、2 つの名前が読みうる行の組ごとに状態が残りました。
各名前が 200 行を読みうる 20,400 行の出力では 5 秒かかりました。
そのため、名前の判定は期待する行を終わりからもう 1 度たどるだけで、探索はしません。
`]`、または名前と `]` が続かない `[..` はふつうのテキストで、`[..:name]` をそのまま表すエスケープはありません。
コロンは、コンパイラがソースの行から引用する範囲(Rust の `&buf[..n]` など)と区別するためにあり、そうした範囲はふつうのテキストのままです。

`is-a` は、システムが生成した id や時刻のように、文が値そのものを述べられない値の種類を名指せるようにします(「the order id is a UUID」)。
期待値は種類を名指す文字列で、前後の空白を除き、大文字と小文字を区別せずに読みます。
そのため pattern 自身の語を literal にでき(`expected: { literal: "UUID" }`)、`{kind:word}` のような capture で埋めることもできます。
種類は次のとおりです。
`string` と `text`(JSON の文字列)、`number`、`integer`(小数部のない数値)、`boolean`、`list` と `array`、`object`(配列でも `null` でもないオブジェクト)、`null` です。
`uuid` は、8、4、4、4、12 桁の 16 進数をハイフンでつないだもので、大文字と小文字を問いません。
`date` は、暦の上にある日を名指す `YYYY-MM-DD` です。
`timestamp` は、秒と省略できる小数部を持つ日付と時刻を `T`、`t`、空白のどれかでつなぎ、`Z`、`z`、またはオフセットを続けたもので、実在する日と時刻を名指すものです。
オフセットは `+` か `-` に `hh:mm`、`hhmm`、`hh` のどれかを続けたものです。
小文字と空白は RFC 3339 が、3 つのオフセットは ISO 8601 が認めています。
うるう秒は拒否します。
`url` は、WHATWG の URL パーサーが受け入れる、`http` か `https` の絶対 URL で、スキームのあとに `//` があるものです。
空白も、C0 と C1 の制御文字も、ゼロ幅スペースのような書式文字も含みません。
読む人には見えないからです。
文字列でない期待値や、どの種類でもない名前では、claim は成り立たず、理由が種類を並べます。
`is-a` と `lacks-field` は、2 つの辺の JSON の型が意図して違う 2 つの比較なので、そのことでは成り立たなくなりません。

literal が種類を名指す文字列でない `is-a` の claim は、どの行でも成り立たないので、`defineStep` が拒否します。
`at` がなく、`view` がいつも作る種類を literal が名指す claim も拒否します。
`view: "text"` での `string` と `text`、`view: "lines"` か `view: "comma-list"` での `list` と `array` です。
そのような claim は view が当てはまるたびに成り立つので、何も述べていません。
capture の値は行でしかわからないので、`{word}`、`{string}`、無名の capture が、`is-a` の claim が読むただの文字列のキーを種類でない名前で埋める行は、`nuka check` が報告します(`claim-kind-unknown`)。

`fits-aria-snapshot` は、ページが見せるものを役割と名前で文が述べられるようにし、文が名指さないものは問いません(「the room page shows the heading Room 7, and a Score button inside the form」)。
期待値は行が埋める文のキー(docstring か、1 行のツリーなら capture)で、ARIA スナップショット、つまり Playwright の `ariaSnapshot()` がページのアクセシビリティツリーについて出力する YAML として書きます。
実際の値は、claim のパスにある値ではありません。
`observe` はそのキーにページかロケーターを返し、nukadoko は `observe` が返した直後に、その値のクラスの `ariaSnapshot()` を通して ARIA スナップショットを取ります。

```ruby
args { string :tree }
poll timeout_ms: 5000
claims [{ actual: "page", compare: "fits-aria-snapshot", expected: "tree" }]

def observe(page:) = { page: page }
```

```ts
args: z.object({ tree: z.string() }),
observe: ({ page }) => ({ page }),
poll: { timeout_ms: 5000 },
claims: [{ actual: "page", compare: "fits-aria-snapshot", expected: "tree" }],
```

```gherkin
Then the page shows
  """
  - heading "Room 7" [level=1]
  - form "Scores":
    - button "Score"
  """
```

期待する ARIA スナップショットは、名指したものだけを問います。
その各ノードは、同じ役割で同じ名前の実際のノードに、どの深さにあっても合います。
名前のないノード(`- button`)は、どの名前にも合います。
ノードの子は、実際のノードの直接の子の中から、その順に、あいだにほかの子があってもかまわずに探します。
ただし `/children: equal` の行はちょうどその子だけを求め、`/children: deep-equal` の行はノードの下のすべてがちょうどそのとおりであることを求めます。
テキストは、空白の並びをそれぞれ 1 つの空白にしたうえで等しいテキストに合います。
角括弧の状態(`[disabled]`、`[checked=mixed]`、`[expanded]`、`[invalid]`、`[level=2]`、`[pressed]`、`[selected]`)は、実際の行が出力する状態と同じでなければなりません。
`false` にした状態は、その状態を出力しない行で成り立ちます。
プロパティの行(`- /url: /help`)は、実際のプロパティと等しくなければなりません。
最上位にある 2 つ以上の行は、その子がそれらをその順に持つ、どれか 1 つのノードに合います。
期待する ARIA スナップショットが合えば、claim は成り立ちます。
合わなければ、成り立たなかった claim の行は、何にも合わない最初の期待する行、それを探した実際のノード、もっとも近い実際のノードを、違う状態かプロパティとともに名指しします。

```text
... broken; expected line 2 (button "Submit") fits no child of form "Scores" (actual line 3); nearest: button "Skip" [disabled] (actual line 7)
```

期待する行の役割を持つノードがそこに無いときは、その行は、期待する行が入るはずの位置にある実際の子を名指しします。
それは、前の兄弟が合った子と、次の兄弟が合った子(無ければ親の終わり)のあいだにある子で、直すべき行はそのどれかだからです。
そのような子が 1 つならその行で名指しし(`; the child at that place is slider "Points": "50" (actual line 7)`)、いくつかあればその行の範囲で名指しします。

```text
... broken; expected line 2 (spinbutton) fits no child of main (actual line 5), and no node there is a spinbutton; the 3 children at that place are actual lines 7 to 9
```

その行は、実際の側を、ページの先頭ではなく、合わなかったところが指すスナップショットの行として、行番号とともに示します。
それは、前の兄弟が合った子(最初の子なら、期待する行を探したノード)から、もっとも近いノードまで、またはその位置にある子の終わりまでの、最大 12 行です(`"  - heading \"Alpha\" [level=2]\n ..." (lines 6 to 9 of ARIA snapshot of observe:page)`)。
record は ARIA スナップショット全体を `actual` として持つので、読み手はページがほかに何を見せていたかを見られます。
それは nukadoko が取ったテキストで、step のコードが書いたものではありません。
文字列や、その名前の関数を持つただのオブジェクトのように、クラスに `ariaSnapshot()` のない値では claim は成り立たず、それが何かを名指しします(`observe:page is a string, and fits-aria-snapshot takes the ARIA snapshot of a locator or page that observe returns`)。
ブラウザが ARIA スナップショットを取れなかったときは、claim は判定できなかったものになり、ブラウザのメッセージの最初の行を示します。
ページ自身のタイムアウト(step が別の値を設定しなければ 30 秒)までにどの要素にも一致しなかったロケーターや、2 つ以上の要素に一致したロケーターです。
step の締め切りは、`observe` と同じように ARIA スナップショットも区切ります。
poll の終わりに合わせたタイムアウトは採りませんでした。
終わり近くでは読み取りに数ミリ秒しか残らず、Playwright 1.61.1 では、そこにある要素の ARIA スナップショットが 5 ms のタイムアウトで失敗したからです。

形式が述べられても nukadoko が正確に判定できないものは、その行と書き方を示して拒否します。
スラッシュで囲んだ名前やテキスト(pattern)、nukadoko が取る ARIA スナップショットが出力しない `[active]` の状態、最上位で 1 つのノードの隣にあってどのノードも表さないプロパティ、YAML が別の値として読むただのテキスト(`3.50` を 3.5、`null`、`true`)です。
最後のものは、書いたとおりに述べるには引用符で囲みます。
何も名指さない期待する ARIA スナップショット(コメントだけ、`- text: ""`、`/children` の行)はどのページにも合うので、claim は成り立ちません。
判定は両方の ARIA スナップショットを 1 度ずつ読みます。
3 つのページから切り出した 420 の期待する ARIA スナップショットの判定に、およそ 100 ms かかりました。

実際の値が前の step の返した値(素の JSON で、ページではありえません)である `fits-aria-snapshot` の claim、`each` の中の claim、`view`、`at`、`count` を持つ claim は、`defineStep` が拒否します。
literal、`{ from }`、`{ observe }` の期待値、`expected_view` を通して読む期待値、ただの `z.string()` でない args のキーも拒否します。
期待する ARIA スナップショットは行が述べるテキストであり、プログラムが書いたものは実際のものを写したものでありうるからです。
docstring と capture は行でしかわからないので、期待する ARIA スナップショットが読めない行(`claim-aria-snapshot-unreadable`)と何も名指さない行(`claim-aria-snapshot-names-nothing`)は `nuka check` が報告し、`--no-check` の run も同じ理由でそれらの claim を成り立たないものにします。

どの比較の前でも、両辺は素の JSON です。
つまり `null`、真偽値、文字列、有限の数値(整数なら `Number.MAX_SAFE_INTEGER` 以下)、穴も他のキーもない配列、プロトタイプが `Object.prototype` か `null` で自分のプロパティがすべて文字列キーの列挙可能なデータプロパティであるオブジェクトです。
それ以外(`Date`、`Map`、bigint、`NaN`、`undefined` の要素、getter、クラスのインスタンス、`Proxy`)では claim は `unjudged` になり、理由がそれが何でどこにあるかを名指しします(`observe:when is a Date, which is not plain JSON, so the claim was not judged`)。
そのような値は、record ではある形に見え、比較では別の形で扱われる(2 つの `Date` は構造の上ではいつも等しい)ので、record は何を比較したかを示せず、受け入れ基準については何もわからないからです。

JSON の型が違う 2 つの値の比較では、claim は成り立たず、両方の型を名指しします。
文字列が数値と等しくなることは、claim が述べる理由ではありえないからです。
期待する側が種類を名指す `is-a` と、フィールドを名指す `lacks-field` は例外です。
ほとんどどの文字列も満たす期待するテキストでは、それがどこから来たかにかかわらず claim は成り立ちません。
`contains-text`、`starts-with-text`、`ends-with-text` では空白だけか空のテキスト、`matches` では空文字列に一致する pattern です。
`has-fields` では、フィールドを持たない期待するオブジェクトも、最上位でもどの深さでも、どのオブジェクトも持つので同じように成り立ちません。
理由はそれがある場所を名指しします(`has-fields has an expected object with no field at items.0, which every object holds`)。
`fits-text` では、`...` の行、`[..]`、名前付きの代わりの記号の外に空白しかない期待するテキストも成り立ちません。

`matches` は正規表現を worker スレッドで試します。
nukadoko はこのスレッドを step の記録される操作の外で起動します。
正規表現は、それを実行しているスレッドの上では中断できないので、worker がなければ、短いテキストに対して何分もバックトラックする pattern は、締め切りも SIGTERM も越えて実行を止めていました。

判定は、claim ごとではなく全体として、step の締め切りで区切られます(締め切りのない step では、判定 1 回ごとに 10 秒)。
各 claim、`each` の各要素、各 pattern は、残った時間から自分の時間を使います。
pattern には残り時間を与え、残りが無いときに与えることはありません。
時間が尽きてもまだ走っている pattern は止められ、その claim か要素は、その理由とともに `unjudged` になります。
そのあと nukadoko は判定を止め、たどり着かなかった各 claim と各要素も `unjudged` になります。
理由は、締め切りが過ぎたことと、判定しなかった数を述べます(`the step's deadline passed, so nukadoko stopped judging: 400 of 400 items were not judged`)。
判定した要素の中にすでに成り立たないものがある `each` は、同じ理由とともに `broken` になります。
締め切りが過ぎたあとに worker を起動することはないので、400 個の要素を持つ `each` の下の遅い pattern で止める worker は、400 個ではなく 1 個です。

#### each

`{ actual, each: { where?, claims } }` は、配列のすべての要素に要素の claim を適用します。
中のパスは要素からの相対パスであり、`actual` を持たない要素の claim は要素そのものを読みます。
`where` は claim を適用する要素を選びます。
配列が空のとき、または `where` が何も選ばないとき、claim は成り立ちません。
何もない集合についての「すべての要素」は計測ではないからです。
配列でない値でも成り立ちません(`each reads an array, and the value is a string`)。
`nuka check` は、`view` なしで読む `from` の値についての `each` を、数える claim と同じく、値を返す step の `returns` がそれを決して配列にならないものとしてパースするときに報告します(`claim-not-an-array`)。

`where` の claim と要素の claim は、一方が読むパスが、もう一方が読むパスの始まりであるときに重なります。
読むパスは `actual` に `at` を続けたものです。
したがって、`{ actual: "a.b" }`、`{ actual: "a", at: "b" }`、`{ at: "a.b" }` は同じパスを読みます。
どちらかの側の `view` や `count` は、同じ値を別の形で読むだけなので、2 つを分けません。
フィールドが literal である `lacks-field` の claim は、そのパスの下のそのフィールドを読みます。
そのため `deleted_at` フィールドのない要素を選ぶ `where` の claim(`{ compare: "lacks-field", expected: { literal: "deleted_at" } }`)は、`deleted_at` や要素そのものについての claim とは重なり、`status` についての claim とは重なりません。
行が埋めるフィールドは、行が結び付くまでわからないので、そのような claim の場所はそのパスだけです。
要素の claim と重なり、`equal`、`has-same-items`、`has-fields`、`lacks-field`、`fits-text`、`is-a`、`contains-text`、`starts-with-text`、`ends-with-text`、`matches`、`has-item` で比べる `where` の claim は、import の時点で拒否されます。
要素の claim がこれから判定する値、またはその claim が見分けられないその一部で要素を選ぶので、「すべての要素」が「成り立つすべての要素」と読まれてしまうからです。

重なる `where` の claim が `greater-than`、`at-least`、`less-than`、`at-most`、`not-equal` で比べるときは、手元の期待値から実行時に判定します。
2 つが 1 つの値(1 つのパスと 1 つの view で、両方が数えるか、どちらも数えず、view のあとでは `at` も 1 つ)を読み、`where` の claim が要素の claim を含意するときは、claim は成り立たず、その 2 つを名指しします。
含意するとは、同じ大小の向きで、境界が同じかより厳しいとき、または同じ値に対する `not-equal` のときです。
大小の比較は数でだけ成り立ち、`not-equal` はその期待値の JSON の型の値でだけ成り立ち、要素を比較できない `where` は claim を成り立たなくします。
そのため、その型だけを表す種類(`number`、`string` または `text`、`boolean`、`list` または `array`、`object`、`null`)についての `is-a` の要素の claim も含意されます。
「10 を超える要素はどれも数の価格を持つ」は、価格が何であっても成り立ちます。
`defineStep` は、種類が literal のとき、`not-equal` ではその期待値も literal のときに、そのような組を拒否し、残りは実行時に成り立たなくします。
「10 を超える要素はどれも 5 より高い」は、`each.where[0] selects the items whose price is greater-than 10, and every such item holds each.claims[0], greater-than 5, whatever the data, so the claim measures nothing` で成り立ちません。
それ以外の組はデータのとおりに判定します。
「10 を超える要素はどれも 100 以下である」は、要素が持つ価格のとおりに成り立つか成り立たないかが決まります。
ある要素をまったく比較できない `where` の claim(undefined の値、2 つの JSON の型)では、claim 全体が成り立たず、その要素を名指しします。
その要素を外すと、「すべての要素」が黙って狭まるからです。

record は、宣言された `where` の claim と要素の claim を期待値とともに残し、要素の数、選ばれた数、最大 20 件の要素の結果を残します。
結果は成り立たなかった要素を先に並べます。
各要素の結果は、`where` がその要素を選んだかどうか(`selected`)を、それを決めた `where` の claim の record とともに述べ、選ばれた要素は要素の claim の record を持ちます。
成り立たなかった要素がオブジェクトなら、`identity` も持ちます。
これは `id`、`name`、`key` のフィールドのうち、文字列か数値を持つ最初のもので、形は `{ "field", "value" }` です。
run サマリの行は、`where` の claim と要素の claim を、比較と期待値とともに名指しします。
成り立たなかった `each` では、行の最後に最初に成り立たなかった要素とその値が続きます(`; item 1 (name "caller"): "#2" (observe:calls.1.counter) equal "#1" (sentence:counter)`)。
nukadoko が判定できなかった `each` では、行の最後に、選ばれた要素のうち最初に判定できなかったものと、その値と、その理由が続きます。

#### observe

`observe(fixtures, args)` は省略できます。
前の step が値を返していないときに system を読み、claim が読むキーを持つオブジェクトを返します。
その fixture の袋は step の袋と同じなので(「Context API」を参照)、`request`、`page`、プロジェクトの fixture を使えます。
また、claim が期待値として名指しするキー(文から来るものと `from` から来るもの)と、期待値を `observe` から取る claim の actual が始まる `from` のキーを除く、すべての args キーのコピーを受け取ります。
後者の例は "the strict gate exits 4 when a section did not answer" で、前の step が返した終了コードを、`observe` がレポートから導いた値と比べます。
前の step が返したパスのように `observe` に届くキーは入力です。
`observe` に届かないキーは比較の相手です。
届かないキーを読むと throw し、型が届かない JavaScript の step ファイルにも同じ規則が働きます。
キーを渡さないことで、もう一方の辺が読む値は `observe` の手に届きません。
それでも `observe` が定数や自分で導いた値を返すことは止められず、record はそのような値を `measured: none` として示します(「record」を参照)。

`resultOf` は claim step の中では throw し、claim step の実行中にそれを呼ぶプロジェクトの fixture も throw します。
`observe` は system を読みます。
前の step の値が claim step に届くのは `from` を通るときだけで、そのとき record は値が来た行を名指しします。
同じ値を `resultOf` で読むと、`observe:` というラベルが付いてしまいます。
claim step が始まる前に前の step の値を保持していたプロジェクトの fixture は、nukadoko からは見えず、そのときもラベルは `observe:` です。

`observe` が受け取る `from` の値を、同じ step の期待値の `{ from }` も読んでいる claim step は、`nuka check` が拒否します(`claim-compares-itself`)。
その値を含む値や、その値の中にある値を受け取る場合も同じです。
`observe` が入力をそのまま返せば、claim は値をそれ自身と比べることになるからです。
逆向きの形も同じように拒否されます。
実際の値が `from` の値で期待値が `{ observe }` の claim で、`observe` がその値を含む値か、その中にある値を持つ別のキーを受け取る場合です。
実際の値のキー自身は `observe` に届かないので、それを運べるのは 2 つ目の `from` のキーだけで、指摘の直し方はそのキーを `from` から外すことです。
実行も同じ規則を当てはめるので、`--no-check` の run と `nuka do --use` も check と食い違いません。
`observe` が受け取った args のキーが、もう一方の辺の読む値、それを含む値、その中にある値のどれかを読むとき、claim は成り立たず、理由がそのキーを名指しします。
項目の claim が `observe` と比べ、`observe` が配列の場所を受け取った `each` は、どの項目よりも前に成り立たなくなります。

throw した `observe` は、その step をエラーとともに `unobserved` として記録し、claim を一つも判定しません。
これは成り立たない claim とは別の結果です。
`observe` の中で throw するガードは、計測しなかったこととして見え、成り立った claim や成り立たなかった claim としては見えません。
`unobserved` は、`observe` が throw したことだけを意味します。
`observe` の実行中、または poll の読み取りの途中で step の締め切りが過ぎた場合は `timeout` で、各 claim は理由とともに `unjudged` です。
締め切りは nukadoko の上限であって system の読み取りではないので、受け入れ基準については何もわからないからです。
poll の record は締め切りまでに読んだ読み取りを残し、そのどれかが値を読んでいれば `observation` は `observed` です。
fixture を用意できなかった場合はどの step とも同じく step 自身のエラーであり、`observe` のない step が `unobserved` になることはありません。
`observe` が返ったあとで nukadoko が claim を判定できないとき、その claim の `outcome` は理由とともに `unjudged` で、step は `claim_broken` でも claim を持たない step のエラーでもなく、`claim_unjudged` で失敗します。
受け入れ基準については何もわからないからです。
これには、`matches` を試す worker が止まったときや起動できないとき(`--allow-worker` のない `node --permission` の下など)、スナップショットを取れない値、判定の途中で step の締め切りが過ぎたとき、claim の判定中のその他の失敗が含まれます。

#### poll

`poll: { timeout_ms }` は、すべての claim が連続する 2 回の読み取りで成り立つか、タイムアウトが過ぎるまで、100 ミリ秒の間を空けて `observe` を実行し直します。
そのあと最後の読み取りを一度だけ判定し、読み取りの回数とともに記録します。
成り立つ読み取りが 1 回だけでは足りません。
2 回の描画の間のページは、1 フレームだけ期待どおりの状態を見せることがあるからです。
`poll: false`、または `poll` がないときは、一度だけ読みます。
前の step の値は読み取りの間に変わらないので、`poll` には `observe` が必要です。
タイムアウトは step の締め切りの上限を超えられません。
step の締め切りは step が読み始めたときに始まり、タイムアウトがそれを越える poll は、代わりに締め切りの 100 ミリ秒前に止まります。
そうすれば最後の読み取りが間に合って始まり、判定されます。
締め切りにぶつかった poll は、どの読み取りも判定されないまま終わります。
poll は自分のタイムアウトを越えても読みません。
最後の読み取りは、タイムアウトの 100 ミリ秒後ではなく、タイムアウトのときに来ます。
そのため、poll が締め切りの手前で止めた 100 ミリ秒は、その読み取りを判定するために残ります。

成り立つ claim の poll は 2 回の読み取りで止まりますが、成り立たない claim の poll はタイムアウトまで読みます。
そのため、成り立たない Then はタイムアウトをまるごと費やします。
多くの Then は、一度たどり着くと変わらない状態を読みます。
読み込みを終えた画面はスライダーかスピンボタンを見せ、そのあとも見せ続けます。
`timeout_ms` の隣の `settled` はその状態を名指し、その状態で成り立たなかった claim を待つのを poll にやめさせます。

```ruby
args { string :tree }
poll timeout_ms: 5000, settled: [{ actual: "busy", count: true, compare: "equal", expected: { literal: 0 } }]
claims [{ actual: "page", compare: "fits-aria-snapshot", expected: "tree" }]

def observe(page:) = { page: page, busy: page.locator("[aria-busy=true]").all_text_contents }
```

```ts
args: z.object({ tree: z.string() }),
observe: async ({ page }) => ({ page, busy: await page.locator("[aria-busy=true]").allTextContents() }),
poll: { timeout_ms: 5000, settled: [{ actual: "busy", count: true, compare: "equal", expected: { literal: 0 } }] },
claims: [{ actual: "page", compare: "fits-aria-snapshot", expected: "tree" }],
```

落ち着きの条件は、`observe` が返す値とリテラルの比較です。
持つのは `actual`、`view`、`at`、`count`、`compare`、`expected: { literal }` です。
`actual` は `observe` が返すキーで、`from`、`events`、`files`、args のキーにはなれません。
読み取りの間に変わりうるのは、読み直す値だけだからです。
`compare` は `equal`、`not-equal`、`contains-text`、`starts-with-text`、`ends-with-text`、`has-item`、`fits-aria-snapshot`、`is-a`、`greater-than`、`at-least`、`less-than`、`at-most` のどれかです。
リテラルは step 自身の宣言で、文が述べる必要はありません。
落ち着きの条件は受け入れ基準ではなく、読み取りが最終のものになったときを述べるからです。
すべての落ち着きの条件がその読み取りで成り立つとき、読み取りは落ち着いています。
poll は、一致する連続した 2 回の読み取りで止まります。
一致するとは、これまでどおり両方ですべての claim が成り立ったか、両方が落ち着いていて claim が成り立たなかったかです。
落ち着いた読み取りが 1 回だけでは足りません。
成り立つ読み取りが 1 回では足りないのと同じく、2 回の描画の間のページは 1 フレームだけある状態を見せることがあるからです。
そのあと最後の読み取りをいつもどおり一度だけ判定するので、claim は成り立ちません。
落ち着いた読み取りが claim を成り立たせることはありません。
すべての claim が成り立つ読み取りは、落ち着いていてもいなくても、これまでどおり確かめられます。
一度も成り立たない落ち着きの条件や、claim が成り立つ読み取りでだけ成り立つ落ち着きの条件は、poll を変えません。
すべての claim が成り立つかタイムアウトが過ぎるまで読みます。
`settled` を宣言しない step は、これまでとまったく同じに poll します。

失敗メッセージは、poll が止まった理由を、最初の行、つまり `nuka run` が表示する行の終わりで述べます。
そのため、落ち着いた読み取りをタイムアウトが過ぎたことと読み違えることはありません。

```text
claim broken: "spinbutton" (observe:control) equal "slider" (literal:slider); the poll stopped on reading 4, before its 5000 ms timeout, since readings 3 and 4 settled (screen equal "scoring")
claim broken: "spinbutton" (observe:control) equal "slider" (literal:slider); the poll read until its 5000 ms timeout, and no two consecutive readings settled (screen equal "scoring")
```

record は `settled` を残します。
各条件を `nuka steps` が表示する形で持ち(`conditions`)、読み取りが落ち着いたので poll が止まったときだけ `stop` を持ちます。
`stop` は、止まった読み取りと、そこで各条件が読んだもの(`actuals`、読み取りと同じ形で残します)です。
各読み取りは `settled` を持ち、すべての落ち着きの条件がその読み取りで成り立ったかどうかを述べます。
`nuka steps` は、各条件を claim の下に `settled: <condition>` として表示します。

`defineStep` は、どの読み取りでも同じ判定になる落ち着きの条件を拒否します。
真偽値のリテラル(claim と同じく、コードの中で下した判断です)、数ではないリテラルとの count や大小の比較、中身のあるテキストではないリテラルとのテキストの比較、種類を名指さない `is-a` のリテラルや view がいつも作る種類、読めないか何のノードも名指さない `fits-aria-snapshot` のリテラル、`view`、`at`、`count` を持つ `fits-aria-snapshot` です。
そのような条件は一度も成り立たないので、poll を止めることがなく、そのことを何も言いません。
step のすべての claim を、同じ actual、compare、リテラルで名指す `settled` の並びも拒否します。
そのとき読み取りはすべての claim が成り立つときだけ落ち着くので、その並びは poll を止めないからです。

`poll` は、直前の読み取りが成り立ったかどうかを `observe` に伝えます。
claim が成り立たない間だけ、もう一度呼ぶからです。
成り立つまで読む仕組みはどれもこの性質を持ち、呼ばれた回数を数える `observe` はそれを使って、期待値へ近づいていく値を返せます。
そのため step record は読み取りを残します(`readings`)。
各読み取りについて、試行の番号、時刻、すべての claim が成り立ったかどうか、各 claim の実際の値(`actuals`)か、`observe` が throw した内容の最初の行を残します。
`settled` を宣言する step では、読み取りが落ち着いたかどうかも残します。
ページを読む step では、各ページが受け取っていたもの(`pages`、「ページが受け取っていたもの」を参照)も残します。
期待値も `observe` から来るときは、各読み取りに各 claim の期待値も残します(`expecteds`)。
`each` の claim では、宣言の期待値をラベルごとに残します。
動いていく値が期待値の側のこともあるからです。
各読み取りの値は、読んだときに取ったそれぞれのスナップショットです。
40 回までの poll は、読み取りをすべて残します。
それより長い poll は、最初の読み取り、最後の読み取り、そして内容(成り立ったかどうかと、長い値を切り詰める前の完全な形で各 claim が読んだものか、`observe` が throw したもの、そして `settled` と `pages`)が直前の読み取りと違う読み取りを、変化点として 38 個まで残します。
残す変化点は、最も早い 19 個と最も遅い 19 個です。
そのとき record は、残さなかった読み取りの数と、そのうち変化点だった数を述べ(`readings_left_out: { readings, change_points }`)、試行の番号が抜けの位置を示します。
最初と最後の数回ではなく変化点を残すのは、候補ごとに同じ読み取りを繰り返して水増しする `observe` が、決まった幅の窓から候補を押し出せてしまうからです。
40 という数で、record が残す値は claim ごとに 40 個までに収まります。
JSON にして 1024 バイトより長い値は、その先頭とバイト数で残します。
読み手は、期待値へ近づいていく値を、step ファイルを開かずに見られます。

`observe` が `page`、`context`、`pageAs` の fixture に、直接またはプロジェクトの fixture を通して届く claim step には、`nuka check` が `poll` を述べることを求めます(`claim-poll-unstated`)。
述べ方は `poll: { timeout_ms }` か `poll: false` です。
そのような step が一度だけ読むのか、ページが落ち着くまで読むのかは、step ファイルが見える形で選ぶべきことだからです。

#### ページが受け取っていたもの

ページを読む Then は自分ではリクエストを送らないので、自分のリクエストからは、ページが system のどの状態を表示していたかが分かりません。
ページは system が返したものを描き、自分からもう一度取りに行くこともよくあります。
状態が変わったという知らせが来て、ページが `GET` のレスポンスを差し込むような場合です。
そのため、system のある run で、`observe` が `page`、`context`、`pageAs` に届く claim step の record は、step が読んだときに開いていた各ページが system から何を受け取っていたかを名指しします。

```json
"pages": [{ "as": null, "page": 1, "url": "http://localhost:43223/room", "last_response": 0, "in_flight": [1] }],
"page_requests": [
  { "method": "GET", "url": "http://localhost:43223/state", "trace_id": "a899bf5d1c04fb3ac3b325e7e865ec35",
    "span_id": "05f6d495231cc78b", "sent_at": "2026-10-30T07:33:32.355Z", "finished_at": "2026-10-30T07:33:32.367Z",
    "sent_during": "earlier-step", "step": { "step_record_id": "step-20261030-073332-rqe9", "step": "aki-opens-the-room", "line": 8 } },
  { "method": "GET", "url": "http://localhost:43223/state?hold=1500", "sent_at": "2026-10-30T07:33:32.450Z", "finished_at": null,
    "sent_during": "earlier-step", "step": { "step_record_id": "step-20261030-073332-vk55", "step": "the-room-starts-a-refresh", "line": 9 } }
]
```

- `pages` は、読み取りが終わったときにブラウザーコンテキストが開いていたページごとに 1 つの要素を持ちます。
  既定のコンテキストが先で、そのあとに各 `pageAs` のコンテキストが開いた順に並びます。
  要素は `as`(既定のコンテキストでは `null`)、`page`(そのコンテキストの開いているページの中の位置で、1 から)、`url` を持ちます。
  開いているページをすべて載せるのは、step のコードがどのページを読んだかを Playwright が何も伝えず、ページのオブジェクトを包むと step が読むオブジェクトそのものが変わってしまうからです。
  読み手は `as` と `url` でページを突き合わせます。
- `last_response` は、読み取りが始まる前にページがレスポンスを受け取り終えていた、そのページの最も遅いリクエストです。
  1 つもないときは `null` です。
- `in_flight` は、読み取りのあいだのどこかでレスポンス待ちだった、そのページのすべてのリクエストです。
  読み取りが始まったときにレスポンスを受け取り終えていなかったものと、読み取りのあいだにページが送ったものです。
  読み取りとは、`observe` の呼び出しと、そのあとに nukadoko が取る ARIA スナップショットのことです。
- どちらも `page_requests` の添字で、`page_requests` は名指されたリクエストを持ちます。
  各リクエストは、`method`、`url`、`trace_id` と `span_id`(リクエストに付いて出た `traceparent` を 1 回読んで得る 2 つの id で、付かずに出たときはどちらも `null`、record を書いたときにまだ終わっていなかったときや、Playwright が 500 ms 以内にヘッダを返さなかったときはどちらも無し)、`sent_at`、`finished_at`(ページがレスポンスを受け取り終えていなかったとき、またはリクエストが失敗したときは `null`)、レスポンスなしで終わったときの `failed_at`、`sent_during`、`step` を持ちます。
- `sent_during` は、ページがリクエストを送ったときの境界で、リクエストの行をその step の http.jsonl に入れるのと同じ決まりです。
  値は `this-step`、`earlier-step`(その step の `step_record_id`、`step`、`line` を `step` に持ちます)、`hook`、`pause`(`nuka run --step` の一時停止)です。
  ページは step のためと同じくらい自分からもリクエストを送るので、`sent_during` が述べるのはページがいつ送ったかで、何がページに送らせたかではありません。
- `span_id` は、1 つの step の trace id を共有するページのリクエストを見分けるものです。
  3 つのページが 1 つの step で同じ `GET` を送ると、プログラムの 3 つのリクエストの行は 1 つの trace id と 3 つの span id を持ちます。
  ページの http.jsonl の行は同じ `traceparent` を名指し(「Records」を参照)、それを書くプログラムの行も、たとえば実行イベントの `trace` フィールドも、同じ値を持ちます。
- step の `pages` は、claim を判定した読み取りのものです。
  一度だけ読む step ではその読み取りで、poll では最後の読み取りです。
  `poll` のときは各読み取りも `pages` を持ち、`pages` が直前の読み取りと違う読み取りは変化点です(「poll」を参照)。

これは順序の計測で、ページが何を描いたかの計測ではありません。
「読み取りが始まる前」とは、読み取りが始まったときに、nukadoko がそのリクエストについて Playwright の `requestfinished` のイベントを受け取っていたことです。
読み取りがレスポンスの受け取りより後だったことは、ページがそれを描いたことを示しません。
レスポンス待ちのリクエストがあったことも、ページが古かったことを示しません。
Chromium 153.0.8010.12 と Playwright 1.61.1 で測ったところ、ページがレスポンスから差し込んだテキストを読んだ 300 回の読み取りのうち、そのレスポンスの `requestfinished` のイベントより前に来たものは 1 つもありませんでした。
これに依る結果はなく、各 claim は前と同じように判定します。
レスポンス待ちのリクエストがある読み取りで成り立った claim は、変わる直前のページで成り立ったのかもしれません。
そのため run サマリは、その Then の項目に、そのようなリクエストをすべて名指しします。

```text
- `features/room.feature:10` the room shows "ready", read with a request in flight (GET http://localhost:43223/state?hold=1500 on page 1, sent during the step at line 9)
```

数えるリクエストは、system のオリジン(`localhost` の system では、同じポートの `localhost` の下の名前も)へのページの document、`fetch` の呼び出し、XMLHttpRequest で、nukadoko が `traceparent` を付ける種類です。
EventSource は数えません。
そのレスポンスは開いたままのストリームなので、どの読み取りでもレスポンス待ちになってしまうからです。
WebSocket は数えるリクエストを送らず、service worker のリクエストはどのページのものでもありません。
順序は Playwright の `request`、`requestfinished`、`requestfailed` のイベントから取り、これはどのエンジンも送るので、Firefox や WebKit のページにも `pages` があります。
そのリクエストは `traceparent` が付かずに出るので、`trace_id` と `span_id` は `null` です。
`traceparent` を付ける DevTools のセッションでも Chromium では同じ順序が取れます。
ですが、2 つ目のセッションで Chromium に Network のイベントを求めると、200 枚の画像を読み 50 回 fetch するページが、414 ms ではなく 457 ms かかりました(それぞれ 6 回の中央値)。
2 つの id は、リクエストが終わってから読みます。
レスポンス待ちのリクエスト 10 個のうち 4 個で、Playwright は 1 秒以内に答えませんでした。
system のない run には `pages` はありません。

`nuka check` はこれについて何も報告しません。
step が読むときにリクエストがレスポンス待ちかどうかは、その run でのプログラムのタイミングで決まるので、step ファイルについてのどの事実も 1 通りには終わらないからです。

#### ページが見せていたもの

claim は `observe` が返した値で成り立つか成り立たないかが決まり、record はその値を残します。
断定をレビューする人は、その値の周りのページも見たくなります。
画面の残りの部分、バナー、スピナー、数えた項目の隣の項目です。
これまで scenario にあったスクリーンショットは、scenario が終わるときに撮る `final.png` だけでした。
自分から変わるページは、そのときには別の状態を見せていることがあります。
測った run では、ある Then はバッジが "Saving..." と読めることで成り立ちましたが、`final.png` には 400 ms 後に "Saved" に変わった同じバッジが写っていました。
画像が、隣に並ぶ断定と食い違ったのです。

そのため、`observe` が `page`、`context`、`pageAs` に届く claim step は、claim を判定した読み取り(`poll` では最後の読み取り)の直後、claim を判定する前に、開いている各ページのビューを取り、`judged_view` として残します。

```json
"judged_view": {
  "pages": [
    { "as": null, "page": 1, "url": "http://localhost:44935/", "title": "Cart",
      "screenshot": { "file": "judged/page.png", "after_reading_ms": 39 },
      "aria": { "file": "judged/page.aria.yml", "after_reading_ms": 44 } }
  ]
}
```

- `pages` は、ブラウザーコンテキストが開いているすべてのページを、`pages` と同じ順に並べます(「ページが受け取っていたもの」を参照)。
  各要素は `as`、`page`、`url`、`title`(ページが時間内に返さなかったときは `null`)を持ちます。
  URL、title、ARIA スナップショットは redact し、スクリーンショットは secret を表示している部分を覆います。
  walk の一時停止のビューと同じです(「人と一緒の walk」を参照)。
- `screenshot` はビューポートのスクリーンショット、`aria` はページの ARIA スナップショットです。
  どちらも step record のディレクトリの `judged/` にあるファイルで、名前は `page.png`、`page.aria.yml`、`page-2.png`、`pageAs` のコンテキストでは `page.<name>.png` です。
  取得が失敗したとき、または 5 秒以内に終わらなかったときは `null` です。
  secret を表示している部分が時間内に見つからなかったときも、スクリーンショットは `null` です。
- `after_reading_ms` は、読み取りが終わってから、ブラウザーがそのファイルを返すまでのミリ秒です。
  ビューは読み取りのあとに取り、読み取りの最中には取りません。
  そのため、変わり続けるページはもっとあとの状態を見せることがあり、各ファイルはそれがどれだけあとかを述べます。
  どのページの ARIA スナップショットよりも先に、すべてのページのスクリーンショットを取ります。
  人が最初に開くのはスクリーンショットで、取得を 1 つ重ねるごとに次の取得は読み取りから遠くなるからです。
  測った run では、スクリーンショットは読み取りの 39 から 59 ms あと、ARIA スナップショットはその 4 から 9 ms あとでした。
- `aria_in_claims: true` は、step の claim が ARIA スナップショットを比べた(`fits-aria-snapshot`)ことを述べます。
  その claim は、読み取りの中で取った、判定した ARIA スナップショットをすでに持っています。
  そのためビューは 2 つ目を取らず、各ページの `aria` は `null` です。

ビューは claim の隣に並ぶ証拠で、claim が判定したものではありません。
claim はこれまでどおり読み取りで判定し、ビューが取れなかったときは `judged_view` が無くなるだけで、結果は変わりません。
ビューの呼び出しは step の trace のチャンクの中で、`nukadoko: view of the judged reading` という名前の trace のグループの中で走ります。
そのため trace viewer はそれを分けて見せ、step record の `actions` はそのグループを除きます。
それは nukadoko の呼び出しで、step の呼び出しではないからです。
ページを読まない Then と、読み取りが終わらなかった Then にはビューはありません。
ページを読まない Then には、`observe` が読んだレスポンスを持つ、その step の `http.jsonl` があり、run サマリは代わりにそれにリンクします。
`nuka do` も同じようにビューを残します。

ビューには時間と容量がかかります。
ページを読む Then 1 つにつき 50 から 100 ms、単純なページの 1280x720 のスクリーンショットで約 10 KB です。
config の `judgedView: false` でビューを取らなくなります(「Environment、secret」を参照)。

`final.png`(「Records」を参照)は scenario の終わりで、ブラウザーコンテキストを閉じるときに撮ります。
Then が判定した瞬間ではありません。
レビューする人は、断定を `judged_view` と突き合わせます。

#### 自分自身との比較

`nuka check` は、結び付いた claim の両辺がどこから来るか(文のキー、値を返した行とパス、`observe` のパス)を解決します。
場所とは、その出所と完全なパスで、`view`、`at`、`count` もパスの一部として数え、配列のインデックスも他のキーと同じパスの要素とします。
そのため `actual: "r", at: "count"` と `expected: { from: "r.count" }` は 1 つの場所を読みます。
`each` の下の要素の claim は、配列のどの要素の中の場所も読みます。
両辺が確かに同じ場所である claim は報告されます(`claim-compares-itself`)。
そのような claim は、振る舞いがどうであっても成り立つからです。
どの要素かと 1 つの決まったインデックスのように、確かとは言えないときは何も言いません。
実行は、値を手にしたうえで、要素ごとに 2 つの場所をもう一度比べ、両辺が 1 つの場所を読む claim を理由付きで成り立たないものにします。

check が見るのは場所であり、値ではありません。
いつも同じ値を持つ 2 つの別の場所(1 つのものを 2 回読む `observe`、定数)は check を通り、record がそれを示して読み手が判断します。

#### mutates

claim step は、構造上 `mutates: false` です。
操作を持たないので、`defineStep` は claim step の `mutates` キーを拒否し、record は `false` と述べます。
これは、置き換えられた `then-mutates` 警告の理由を覆すものではありません。
その警告は、状態を変える文が Then の位置にあると、その位置と緊張関係にあり、どちらが誤りかを人が決める必要がある、と述べていました。
その緊張関係は今もあり、答えも同じです。
操作する文は、When の位置にある実行する step に属します。
変わったのは、その問いが step ファイルの述べる事実(step が `run` を持つか `claims` を持つか)になったことです。
そのため `nuka check` は、Then の位置にある実行する step を、信頼するしかない宣言についての警告ではなく、確定したエラーとして報告します(`then-without-claims`)。
書き込む `observe` も隠れません。
step record は、他の step の書き込みと同じようにそれを計測します(「Records」を参照)。
そのため read-only の environment(`policy: "read-only"`)が claim step を拒否することはありません。
その `observe` は、`mutates: false` を宣言する step と同じくその policy の下で動き、届いたすべての request、プロセス、ファイルが step record に残ります。
`observe` を、していそうに見えることで拒否するには、HTTP メソッドを書き込みの代わりとして使う必要があり、このツールはそれで宣言を覆すことを認めません。

#### claim を置ける位置

- `then-without-claims`(エラー): Then の位置(`Then`、および Then のあとの `And` と `But`)にある feature 行が、実行する型付き step に結び付いています。
  値を読むか記録するだけの step は、Given か When に属します。
- `claims-outside-then`(エラー): claim step が Given か When の位置、または Gherkin が位置を与えない `*` の行に結び付いています。
  判定するのは Then だけなので、そこで成り立たない claim は、失敗した受け入れ基準ではなく壊れた準備として読まれてしまいます。
- `scenario-without-then`(警告): scenario がどの claim も判定しません。
  Then を持たないか(`*` の行だけの scenario を含みます)、どの Then の行も claim step に結び付きません。
  流れを動かすだけの scenario が作者の意図どおりのこともあるので警告のままですが、実行はそれを記録します。
  `run.json` のその scenario の要素が何で判定したか(`judged_by`)を述べ、run サマリが「What this run does not show」の `no-claim` の要素として並べます。
  run はそれを、行が何に結び付くかではなく、何を判定したかから決めます。
  Then の claim step が動かなかった、何も観測できなかった、ほかの理由でどの claim も判定しなかった scenario も並べます。

compat step は、この 2 つのコードの対象外です。
compat step は移行の扉であり(docs/typescript/doors.ja.md の「Compat steps(移行の扉)」を参照)、claim を宣言できません。
そのため compat の Then は compat の Then のままで、これまでどおり `then-compat-step` 警告が報告します。
それを型付き step に移すことは、その claim を書くことを意味します。

#### record

claim step の record には、次の固有のフィールドがあります(「Records」を参照)。

- `claims`: step が宣言した順の、各 claim です。
  比較は、`actual`(`view`、`at`、`count` を適用したあとの値で、その場所に何もなかったときやスナップショットを取れなかった値のときは無し、実行イベントの数では 1 つの数のときのその数で、範囲のときは代わりに `actual_range` で、どちらにも数えた行の `counted` が付きます)、`actual_from`、claim が名指しするときの `view`、`at`、`count`、`compare`、`expected`(同じ条件で無し)、`expected_from`、claim が名指しするときの `expected_view`、`expected_text`、`outcome`(`held`、`broken`、`unobserved`、`unjudged`、または値を読んだ `judged-as` の claim の `for-judgment` で、run.json では `value_digest` が付く、「判断」を参照)、`reason`、`measured`、そして期待値が `from` か `observe` から来たときは `expected_measured` を持ちます。
  `reason` は、比較そのもの以外の理由(undefined の値、2 つの JSON の型、どの文字列も満たす期待するテキスト、適用できなかった view、自分自身と比べる辺、どの claim も読まない行が述べる値)で成り立たなかったときか、nukadoko が判定できなかったとき(素の JSON でない値、`Proxy`、深すぎる入れ子、`observe` がコピーとして受け取れなかった入力、args スキーマが変えた値、parameter type の transformer が書き換えた値、読み取りの途中で過ぎた step の締め切り)にあります。
  `each` の claim は、`actual_from`、`each` の宣言(それぞれ同じ条件で `expected_measured` を持ちます)と数(配列を読んだときは、何が claim を終わらせても、`items` は配列の長さです)と要素の結果、同じ `outcome`、`reason`、`measured` を持ちます。
- `observation`: step が値を読めたときは `observed`、読めなかったときは `unobserved` です。
  そのとき step の `error` が理由を述べます。
- `attempts`: step が値を読んだ回数です。
  `observe` の呼び出しを 1 回ずつ数え、`observe` のない step は `from` の値を一度だけ読み、何も読まなかった step(`observe` が一度も動かなかったか、nukadoko が先に判定を断った step)は `0` を記録します。
- `readings`: poll するときだけあり、step が残した読み取りです(「poll」を参照)。
  すべては残さなかったときは `readings_left_out` もあります。
- `settled`: `settled` を宣言する `poll` のときだけあり、その `conditions` と、読み取りが落ち着いたので poll が止まったときの `stop` です(「poll」を参照)。
- `pages` と `page_requests`: system のある run で、`observe` が `page`、`context`、`pageAs` に届く step にあり、claim を判定した読み取りで、開いていた各ページが system から受け取っていたものです(「ページが受け取っていたもの」を参照)。
- `judged_view`: `observe` が `page`、`context`、`pageAs` に届く step にあり、その読み取りの直後に開いていた各ページが見せていたもの(スクリーンショットと ARIA スナップショット)と、各ファイルを読み取りのどれだけあとに取ったかです(「ページが見せていたもの」を参照)。
- `events_read`: `events` を持つ step にだけあり、各キーの、前の step の実行イベントの読みです(「実行イベントの数についての claim」を参照)。

`measured` は、生の実際の値と内容が等しい、記録されたチャネルを名指しします。
生の実際の値とは、`actual` が読む場所の値で、`view` とそのあとの `at` を通す前、そして `count` の前のものです(`view` のない `at` は場所の一部です)。
そのため数える claim は、リストを持っていたチャネルを名指しします。
形は `{ "step_record_id", "channel" }` で、チャネルはその step record の中のパスです。
プロセスの `observed.processes[0].stdout`、`.stderr`、`.exit_code`、レスポンスの `http.jsonl[1].response_body`、`.status`、変わったファイルの `observed.files[0].content` があります。
終了コードとステータスは数値とだけ一致し、ステータス 0(レスポンスのない request)はチャネルになりません。
同じ record の別のチャネルも持つ数値は、どのチャネルも名指ししません。
別のチャネルとは、同じ値の 2 つ目の終了コードやステータス、またはテキストの中にそれだけで書かれた数値(終了コード 1 の隣の JSON レポートにある `"line":1` など)です。
中身からはどれが値の出所かを見分けられず、誤っているかもしれない出所より `null` のほうが偽りが少ないからです。
同じ record のテキストのチャネルが切り詰められているか、テキストでないか、読まれていないあいだは、どの値もチャネルを名指ししません。
そのチャネルが持っていたものは分からず、それが出所かもしれないからです。
`from` の値を読む claim は値を返した step の record だけを探し、`observe` を読む claim は claim step 自身の record だけを探します。
その値を持つチャネルがないときは `null` です。
これは値がどこから来たかについての情報であり、claim の条件になることはありません。
一致は内容で決まります。
`measured` が述べるのは、あるチャネルが同じ値を持つことであり、`observe` がそこから読んだことではありません。
`observe` が自分のプロセスに出力させた定数や、そのようなプロセスの出力と等しい定数も、同じようにそのチャネルを名指しします。
どちらだったかは、step record のコマンドラインが示します。
`files` のキーについての claim は、一致の例外です。
nukadoko は一覧を producer のプロセスから作ったので、`measured` はそれを読んだ場所で名指し(「前の step が変えたファイル」を参照)、一覧を作らなかったときは `null` です。

`measured: null` は、定数がとる姿です。
step のコードが書いた値や導いた値は、どのチャネルにもありません。
チャネルは丸ごとでしか一致しないので、チャネルの一部も同じ姿になります。
JSON のレスポンス本文から取り出したタイトルや、プログラムの出力の 1 行も `null` です。
そのため `null` は、claim が空であることを意味しません。
どこを見ればよいかを読み手に伝えるもので、run サマリはそれを各 claim の行に `measured: none`、または `measured: <channel>`(別の step のチャネルなら `of <step record id>` 付き)として出力します。
`fits-aria-snapshot` の claim の実際の値は nukadoko が取った ARIA スナップショットで、記録されたどのチャネルも持たないので、その `measured` も `null` です。
nukadoko が取ったことを示すのは、そのラベル `ARIA snapshot of observe:<path>` です。

`expected_measured` は、`from`(値を返した step の record)か `observe`(claim step 自身の record)から来た期待値について、同じ探索をしたものです。
文が述べる値やリテラルは feature が持っているので、`expected_measured` はありません。
探索は `measured` が名指しするチャネルを飛ばします。
2 つの辺が 1 つのチャネルである claim は、そのチャネルを自分自身と比べるからです。
`expected_measured: null` は、期待値の側の定数がとる姿です。
計測した終了コードの隣に `wanted: 0` を返す When の step は、プログラムが実際に 0 で終了したときでも、どのチャネルにもない期待値を Then に与えます。
run サマリはそれを `measured` のあとに `expected measured: none` または `expected measured: <channel>` として出力し、`each` では宣言を名指しします(`expected measured: claims[0] none`)。

成り立たない claim は、`error.kind` が `claim_broken` の失敗として step を落とし、メッセージがその claim を名指しします。

```text
claim broken: "food: 5.5\nrent: 100" (from:run-tally@16.stdout as text) equal "food: 5.5\nrent: 101" (sentence:expected); first difference at line 2: actual "rent: 100", expected "rent: 101"
```

複数行のテキストか長すぎて全体を示せないテキスト、または 2 つの配列か 2 つのオブジェクトに対する `equal` が成り立たないとき、行は 2 つの値が最初に異なる場所で終わります。
その場所は、テキストなら行か文字、配列やオブジェクトの中ならキーと番号のパスで、それぞれの側がそこに持つものも続きます。
成り立たない `has-fields` の行も同じように、合わない最初の期待するフィールドで終わります。
そのパスと、それぞれの側がそこに持つものが続き、実際のオブジェクトにないフィールドは `nothing`、長さの違う配列は両方の長さです(`; first field that does not fit at tags: actual 2 items, expected 1 item`)。
成り立たない `lacks-field` の行は、オブジェクトが持つフィールドとその値で終わります(`; field "password" is present and holds null`)。
成り立たない `has-same-items` の行は、2 つの配列が共有しない要素で終わり、要素はこの比較と同じように組にされます。
どの実際の要素とも組にならない期待する要素は missing、どの期待する要素とも組にならない実際の要素は extra です。
それぞれ数を示し、最初の 3 つの要素を値とその側での番号とともに示し、残りの数を続けます(`; 1 actual item is extra: ["4","chair","2"] (item 3)`)。
要素が挿入されたか取り除かれた 2 つの配列に対する、成り立たない `equal` の行は、最初に異なる場所の代わりに、2 つが順序どおりには共有しない要素を名指しします。
挿入された要素のあとの要素は、どれも位置では違うからです。
行は、等しい要素を順序どおりにできるだけ長く残すので、挿入された要素は 1 つの extra になります。
残した 2 つの要素の間で、両側に同じ数の要素がある区間には、その位置で変わった要素があります。
行はその数と、最初の 1 つを名指しし、その番号、それと違うときは期待する側の番号、最初に異なる場所を続けます。
それ以外の区間には missing と extra の要素があり、`has-same-items` と同じように名指しされます(`; 1 actual item is extra: ["4","chair","2"] (item 1); item 4 (expected item 3) changed at 2: actual "2", expected "1"`)。
その位置で変わった要素だけが違う 2 つの配列は、フィールドを名指しする、最初に異なる場所をそのまま示します。
同じ要素を別の順序で持つ 2 つの配列は、最初に異なる場所の前にそう述べます(`; the same items in another order, first difference at 0: actual "b", expected "a"`)。
始まりと終わりで同じ位置どうし等しい要素を除いた部分が、25 万を超える要素の組になる 2 つの配列では、行はこれらを名指しせず、前と同じものを示します。
`equal` では最初に異なる場所で、`has-same-items` では何も続きません。
成り立たない `fits-text` の行は、期待するテキストがどこまで合ったかと、そのあとで何にも合わない最初の期待する行で終わり、止まった場所の実際の行が続きます。
実際のテキストの終わりを越えたときは `nothing` です。
期待する行がすべて合ったときは、余った最初の実際の行を名指しします(`; expected lines 1 to 2 fit, and expected line 3 fits nothing from actual line 2: actual "wrote dist/a.js", expected "wrote dist/c.js"`)。
または、テキストを成り立たなくする最初の 2 つの名前付きの代わりの記号を、それぞれが読んだテキストと、それを読んだ実際の行とともに名指しします(`; every expected line fits, but [..:run] reads "r1" and then "r2" in actual lines 1 and 4: actual "created run r1 at 12:00", then "finished run r2"`、または `[..:old] and [..:new] both read "r1"`)。
成り立たない claim ごとに 1 行で、`each` では最初に成り立たなかった要素がその下に続きます。
nukadoko が判定できなかった `each` では、最初に判定できなかった要素が続きます。
その要素は、番号と、あれば `identity` で名指しされます。
nukadoko が判定できなかった claim は、代わりに `claim_unjudged` で step を落とし、その行は `claim unjudged:` で始まります。
run サマリは、すべての Then のすべての claim を「Claims」の下に 1 行ずつ、同じ言葉に成否を続けて並べます。

Allure results は、各 claim をその step の子 step として示します。
名前は同じ行で、成り立ったときは passed、成り立たなかったときは failed、step が何も観測しなかったときや nukadoko が判定できなかったときは broken です。
値とその出所はパラメータになります(「Allure results」を参照)。
cucumber-messages のストリームは、claim を `claims.json`(メディアタイプ `application/vnd.nukadoko.claims+json`)として step に添付します。
成り立たない claim を持つ step の結果は、同じメッセージを持つ、型が `nukadoko.ClaimBroken` の `exception` を運びます(「Messages stream」を参照)。

`nuka do` も claim step を同じように実行します。
値を読み、すべての claim を判定し、同じ record を書きます。

### キーワードの意味論

Gherkin のキーワードが事実を運ぶのは、nukadoko が **`mutates` の宣言**を信頼するためです。
ツールは、実行からこの事実を再度導いたり、矛盾する宣言を上書きしたりしません。
実際のスイートには、次の層が必要です。
同じ文が、Action と Outcome の両方の位置に正しく現れることがあります。
スイートは、`Then` のあとに `And` で操作を連ねることがよくあります。
任意のコマンドをラップする step は、すべての出現に対して 1 つの正確な `mutates` 値を持てません。
したがって、step ごとの boolean は出現ごとの事実を記述できません:

- `mutates` は step の**宣言された意図**を示します。
  デフォルトは `true` であり、読み取り専用の step は `false` を宣言します。
  claim step は構造上 `false` です(「Claims」を参照)。
- **静的解析では**、位置は `mutates` ではなく step が何であるかで確かめます。
  Then は claim step に結び付き、claim step は Then の位置にだけ立ちます(`then-without-claims` と `claims-outside-then`、どちらもエラー)。
  step が実行するか claim を宣言するかは、そのファイルが述べる事実なので、このチェックは信頼すべき宣言を必要としません。
  Then の位置で `mutates` を読んでいた `then-mutates` 警告はなくなりました。
  そこにある実行する step はすべてエラーとして報告されるからです。
  その理由が今も成り立つわけは「Claims」が述べます。
- **読み取り専用の environment は、宣言上 mutate する step を実行前に拒否します。**
  この規則には、`call` を経由して到達した part も含まれます(「Parts」を参照)。
  宣言が実行をゲートする場所は、ここだけです。
- **実行時には**、step record が実行内容を、ツールが正確に計測できる範囲で保存します(「Records」を参照)。
  書き込みについての断定は保存しません。
  保存したものは、読み取り専用 environment のポリシーを決めません。
  nukadoko は、step record が何を持っていても `mutates: false` を信頼します。
- Gherkin は、`And` または `But` の step を、直前の主要キーワード(Given、When、Then)の pickle step type で分類します。
  Gherkin の pickle コンパイラが、この挙動を定義します。
  したがって、`Then` のあとに `And` で書いた操作は Then の位置にあり、そこで実行する step は `then-without-claims` です。
  claim のあとに続く操作は、新しい `When` の下に書きます。
  `*` の行には位置がまったくないので、そこにある claim step は `claims-outside-then` です。
- 計測では、この事実を決められません。
  HTTP メソッドは、書き込みの意味論そのものではなく、そのプロキシです。
  GraphQL、RPC-over-POST、多くのベンダー query API は、意味的に純粋な読み取りに POST を使い、サーバは GET で状態を変えることもあります。
  呼び出しがサーバの状態を変えるかは、外部システムが定義します。
  nukadoko が観測するのは、その下にある HTTP レイヤーだけです。
  各プロトコルは、読み取りと書き込みを区別するために異なるデータを使います。
  たとえば、GraphQL body の `query` または `mutation`、RPC のメソッド名、ベンダーの path 規約です。
  汎用の機械的な規則では、この区別を判断できません。
  そのため規則は、正確に計測できるものを計測し、計測できないものはそうと印を付け、メソッドから書き込みを推測しない、です。
  step record は、step が送ったものと受け取ったものを残します。
  サーバの状態が変わったかどうかは述べません。
- 読み手は実行後に step record を使って誤った宣言を反証できます。
  この境界は、mutation の意味論に対するツールの権限が終わる場所を示します。
- nukadoko は、リクエストについて計測したものでは、この比較を実行しません。
  `nuka run`、`nuka check`、run サマリは、リクエストのメソッドと宣言が矛盾すると主張しません。
  その主張は、HTTP メソッドのプロキシを確定した事実として扱います。
  GraphQL の読み取り、RPC-over-POST の読み取り、ベンダー API の POST による読み取りを、すべて偽陽性として報告します。
  同じ理由で、nukadoko は実行時に mutation の意味論を強制しません。
  pull request をレビューする人が、宣言と step record を並べて読みます。
- nukadoko がする唯一の比較は、プログラム自身が何をしたと言うかとの比較です。
  状態を持つテーブル(「一覧」を参照)での、変更が永続した `db` の実行イベントは、プログラム自身による書き込みの説明であり、そのプロキシではありません。
  そのため `nuka run` は、それを `mutates: false` を宣言する step と並べ、注記 `undeclared-write` にします。
  注記は何も決めません。
  step はそのまま走り、そのセルは成否を保ち、読み取り専用の environment は宣言を信頼し続けます。
  宣言とプログラムのどちらが誤っているかは、人が決めます。
- Compat(型のない)step には、`mutates` の宣言がなく(docs/typescript/doors.ja.md の「Compat steps(移行の扉)」を参照)、claim も宣言できません。
  `nuka check` の `then-compat-step` 警告は、compat step が Then の位置に結び付けられたときに、このカバレッジの欠落を示します。
  nukadoko には、そのような step が何を判定するのかが見えません。
  実行時の観測は他の step と同じ計測を記録しますが、それは何もゲートしません。

## テスト対象のプログラム

criteria は `nukadoko.config.ts` にあります。
feature、step、fixture、parameter type、secret です。
テスト対象のプログラムは、同じファイルに `program` としてあります。
`program` はプログラムを返す関数です。
nukadoko がそれをどう build し、状態をどう用意し、どう起動するかまたはどこに届くか、そしてそのプロセスが受け取る環境変数を書きます。

```ruby
# nukadoko.config.rb
Nukadoko.config(
  program: -> {
    {
      build: ["bundle install"],
      prepare: ["bin/rails db:prepare"],
      serve: { command: "bin/rails server -p {port}", ready: "/up" },
      env: { RAILS_ENV: "test", DATABASE_URL: "sqlite3:{dir}/test.sqlite3" },
    }
  },
)
```

```ts
// nukadoko.config.ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  program: () => ({
    build: ["npm run build"],
    prepare: ["node dist/migrate.js"],
    serve: { command: "node dist/server.js", ready: "/health" },
    env: { PORT: "{port}", DATABASE_PATH: "{dir}/app.sqlite3" },
  }),
});
```

同じファイルにあっても、プログラムは受け入れ基準と分けて扱います。
run は commit をまたいで受け入れ基準を比べ(`nuka run --base`、「断定」を参照)、プログラムはコードと一緒に動くからです。
run が比べる対応づけは、`program` を除いた config です。
プログラムの build の仕方を変えても、どの criterion も変わりません。
nukadoko はプログラムを、build する tree から読みます。
run を始めた tree と、`--base` のもとでは base の tree もそうで、base の tree は基点のコードを基点の config のプログラムで build します。

`program` の無い config には、起動するプログラムがありません。
run は system を起動せず、`run.json` は `systems: []` を持ち、各 step record の `system_name` は `null` です。
step が `runCommand` でコマンドを実行するコマンドラインツールには、それが正しい形です。
そうしたプロジェクトに新しく必要なものはありません。
ただし、step が git の追跡するファイルだけを実行する場合に限ります。
`--base` のもとでは、base と old の tree は git が無視するものを持たないので、`dist/cli.js` のような build の出力や、`<root>/node_modules` へ組み立てたパスを実行する step は、そこに何も見つけられず、その system で止まります。
そのセルは製品の結果のように見えます。
そうしたプロジェクトには、各 tree でその出力を作る `build` を持つプログラムが要ります(`build: ["npm run build"]`、`serve` なし)。
step ファイルがその出力を import するときは、`nuka run` の前に head でも build してください。
run の前の検査は、どの build よりも先に head の step ファイルを読み込むからです。
パッケージのコマンドを実行する step は、両方の tree を中に持つ head のルートからそれを解決します。

### フィールド

| フィールド | 中身 |
| --- | --- |
| `build` | run ごと、tree ごとに 1 回、どの system よりも前に、tree のルートで実行するコマンド(`npm run build`、`bundle install`、`go build ./...`) |
| `prepare` | system ごとに 1 回、tree のルートで、system の env を付けて実行するコマンド(`bin/rails db:prepare`) |
| `serve` | `{ command, port, ready, timeout_ms }`: nukadoko が起動し、待ち、止めるサーバ(下記) |
| `url` | nukadoko が起動しないプログラムの `http:` か `https:` の URL、またはそれを返す system の関数(下記) |
| `env` | system のプロセスと step のプロセスが受け取る変数。プレースホルダーを使える(下記) |
| `lists` | `{ routes, flags }`。プログラムが持つ箇所の種類ごとに 1 つのコマンドで、それぞれ箇所ごとに 1 つの JSON オブジェクトを出力する。nukadoko が起動し、イベントのファイルを持つ system で読む(「一覧」を参照) |
| `setup` | `(system) => unknown`。`serve` が答えたあと、最初の scenario の前に system ごとに 1 回実行し、その system のテストのテナントを作ったり、データを用意したり、フラグを切り替えたりする。`system` は `{ name, root, dir, signal, url, port, env, services, conditions }` で、返したものは `setupResult` fixture としてすべての step に届く(「Steps reach(step が届く範囲)」を参照)。専用の持ち時間を与えるには `{ run, timeout_ms }`(下記) |
| `environments` | 上のどのフィールドも上書きする名前付きの設定。加えて `policy`、`envFiles`、`version`、`conditions`(下記) |
| `defaultEnvironments` | `--env` の無い run が起動する environment をこの順に並べたもの。`environments` の名前か `default`(下記) |
| `services` | プログラムのサービスを名前で並べたもの。それぞれが自分の `build`、`prepare`、`serve` か `url`、`env`、`lists` と、`root`、`external` を持つ(「サービス」を参照) |
| `primary` | step が届くサービス。`services` が 2 つ以上を名指すときは必須(「サービス」を参照) |
| `stepsReach` | `"url"` か `"any"`。既定は `"any"`。scenario と一緒に走るコードがプログラムのどこまでに届いてよいか(「Steps reach(step が届く範囲)」を参照) |

`serve` と `url` はプログラムに届く 2 つの方法なので、両方を書くと拒否されます。
どちらも無いプログラムも有効です。
その system は `build` と `prepare` を実行し、URL を持ちません。
`build` が作ったものを step が実行するツールのための形です。

コマンドは argv の配列か、空白で分割する文字列です。
どちらも shell を通らず、文字列には引用の規則がありません。
空白を含む語は配列で書きます。
shell を通すと、実行されるものがホストの shell に左右されます。
引用の規則には shell の語を分ける parser が必要で、それは依存になります。
パイプや `&&` が必要なプロジェクトは `["sh", "-c", "..."]` と書きます。
どのコマンドも tree のルートで実行します。
Windows では、`npm` のような裸のプログラム名は `PATH` と `PATHEXT` から探され、`.cmd` や `.bat` のファイルは `cmd.exe` を通して動きます。
`runCommand` がプログラムを起動するのと同じ方法です。
`build` か `prepare` のコマンドが 0 以外のコードで終わると、system はそれより後を何も実行せずに止まります。
`build` と `prepare` の各要素はコマンドか、既定と違う持ち時間が必要なコマンドのための `{ command, timeout_ms }` です(「持ち時間」を参照)。

`program` は、config を読み込むときに 1 回呼ぶ関数で、プログラムを返します。
関数にしているのは、プログラムの値を config の対応づけに入れないためです(「断定」を参照)。
関数でない `program`、例外を投げる `program`、Promise を返す `program` は拒否され、形に無いキーも拒否されます。
本物のキーと大文字小文字だけが違うキーには、本物のキーを示します。
どの拒否も `config-invalid` で、config を名指し、それを読むすべてのコマンドを止めます。
`nuka check` も含みます。
以前のリリースのプログラムのファイル(`nukadoko.program.ts`、`nukadoko.program.mts`、`nukadoko.program.rb`)がプロジェクトのルートにあると、`program-file-moved` で拒否します。
そのファイルが書くプログラムを、何も言わずに起動しないままにしないためです。

### サービス

2 つ以上のサービスを動かすプログラムは、それぞれを `services` の下に名前で書き、`primary` で step が届くサービスを名指します。
サービスは、1 つのプログラムが自分のコードのために持つフィールド(`build`、`prepare`、`serve` か `url`、`env`、`lists`)と、コードのあるディレクトリ `root` を持ちます。
`root` はプロジェクトのルートからの相対パスか、絶対パスです。
`setup`、`environments`、`defaultEnvironments` は上の段にとどまり、上の段の `env` はどのサービスにも、サービス自身の `env` の下で届きます。
`services` を書かないプログラムは、`main` という名前のサービス 1 つです。
1 つのプログラムは、これまでどおりに読まれます。

```ruby
# nukadoko.config.rb
Nukadoko.config(
  program: lambda {
    {
      primary: "shop",
      services: {
        shop: {
          root: "../shop",
          build: ["npm ci"],
          serve: { command: "npm start", ready: "/health" },
          env: { PORT: "{port}", BILLING_URL: "{service.billing.url}" }
        },
        billing: {
          serve: { command: "bin/rails server -p {port}", ready: "/up" },
          env: { RAILS_ENV: "test", SHOP_URL: "{service.shop.url}" }
        },
        crm: { external: true, url: "https://sandbox.crm.example" }
      },
      environments: {
        local: {},
        staging: {
          services: {
            shop: { url: "https://shop.staging.acme.example" },
            billing: { url: "https://billing.staging.acme.example" }
          }
        }
      },
      defaultEnvironments: ["local"]
    }
  },
)
```

```ts
// nukadoko.config.ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  program: () => ({
    primary: "shop",
    services: {
      shop: {
        root: "../shop",
        build: ["npm ci"],
        serve: { command: "npm start", ready: "/health" },
        env: { PORT: "{port}", BILLING_URL: "{service.billing.url}" },
      },
      billing: {
        serve: { command: "bin/rails server -p {port}", ready: "/up" },
        env: { RAILS_ENV: "test", SHOP_URL: "{service.shop.url}" },
      },
      crm: { external: true, url: "https://sandbox.crm.example" },
    },
    environments: {
      local: {},
      staging: {
        services: {
          shop: { url: "https://shop.staging.acme.example" },
          billing: { url: "https://billing.staging.acme.example" },
        },
      },
    },
    defaultEnvironments: ["local"],
  }),
});
```

この例では、`nuka run` はリポジトリの隣にあるクローンで shop を build し、互いに届く shop と billing を起動して、shop に対して scenario を走らせます。
`nuka run --env staging` は同じ scenario と同じ step を、デプロイ済みの 2 つのサービスに対して走らせ、何も起動しません。

- `primary` は、`services` が 2 つ以上を名指すときに必須で、そのどれかを名指します。
  step の `page`、`context`、`pageAs`、`request`、`baseURL` はその URL を使い、`setup` もそのサービスに対して実行します。
  step はほかのサービスに、`services` fixture から名前で届きます(「Context API」を参照)。
- サービスの名前は、英小文字、数字、`_`、`-` です。
- どのサービスもコマンドを実行する前に、全サービスのポートと URL が決まります。
  そのため `{service.<名前>.url}` と `{service.<名前>.port}` で、`env` と `prepare`、`serve`、`lists` のコマンドの中からほかのサービスのものを名指せます(「プレースホルダー」を参照)。
- サービスの `build` と `prepare` のコマンドは、`services` に並べた順に、サービスを 1 つずつ実行します。
  そのあと、すべての `serve` を同時に起動し、それぞれが自分の `ready` を待ちます。
  最初に失敗したものが system を止め、残りも一緒に止まります。
- 各サービスは、自分の状態とログを自分のディレクトリ `systems/<environment>/<サービス>/` に置きます。
  これがそのサービスの `{dir}` で、`program.log` もそこにあります。
- 起動しなかった system は、どのサービスが起動を止めたかを言います。
  `program-start-failed` のメッセージは `service <名前>:` で始まり、そのサービスのログの最後の行で終わります。
  `run.json` の system のエントリと、そのサービスのエントリは、同じ理由を `error` に持ちます。
- environment は、サービスのフィールドを自分の `services` の下に名前で書き、上の段のものの上に重ねます(「Environment」を参照)。
  1 つのプログラムは、これまでどおりフィールドを上の段に書きます。

`nuka run --base` がサービスをどう build するかは、サービスのコードがどこにあるかで決まり、それを `root` が言います:

| `code` | いつ | `--base` では |
| --- | --- | --- |
| `tree` | `root` がリポジトリの中にあるか、書いていない(プロジェクトのルート) | base の tree の同じ場所から build し直す |
| `checkout` | `root` がリポジトリの外にある。たとえば隣に置いた別サービスのクローン | head の system でも base の system でも同じディレクトリで、build は 1 run に 1 回 |
| `external` | `external: true` | nukadoko はそのコードを知らないので、同じ `url` に届く |

サービスの `root` は、どの tree でも head のプロジェクトから読みます。
そのため `../shop` は、head の system でも base の system でも同じクローンを指します。
`external: true` のサービスは `url` を書き、nukadoko が実行するものは書きません。
`root`、`build`、`prepare`、`serve`、`env`、`lists` は `config-invalid` で拒否します。
外部のサービスへの request には `traceparent` を付けません(「trace context とプログラムのログ」を参照)。

ディレクトリを指さない `root` は、`nuka check` のエラー `program-service-root-missing` です。
`nuka run` と `nuka do` は、`--no-check` でも、何かを build する前に同じコードで拒否します。
そのため、別サービスのクローンを用意し忘れた CI の run は、存在しないディレクトリで失敗した build ではなく、この名前で止まります。
サービスに `url` で届く environment には、クローンは要りません。

### serve

nukadoko は `serve.command` を起動し、`ready` が答えるまで待ち、system の request をそこへ送り、system の pass が終わったらプログラムを止めます。

- `port` は `"auto"`(既定)か数値です。
  `"auto"` は system ごとに空いているポートを取ります。
  nukadoko はポート 0 で待ち受け、OS が与えたポートを読み、プログラムを起動する前に閉じます。
  数値はまず確かめられます。
  そこですでに何かが答えていれば、system は失敗します。
  すべての request が nukadoko の起動していないサーバに届き、scenario はそのサーバの都合で通ったり失敗したりするからです。
- プログラムがポートを知る手段はプレースホルダーだけです。
  コマンドの中の `{port}`(`bin/rails server -p {port}`)か、`env` の中(`PORT: "{port}"`)です。
  nukadoko は、プログラムが求めていない変数を設定しません。
  `PORT` は慣習にすぎず、すべてのプログラムが読むわけではないからです。
- system の URL は `http://localhost:<port>` です。
- `ready` は system のサーバ上のパスで、既定は `/` です。
  先頭の `/` は 1 つだけです。
  `//example.com/up` は別のホストを名指します。
  最初の `/` の後ろの `\` も、URL の parser が 2 つ目の `/` として読むので、同じく別のホストを名指します。
  そのためどちらもファイルを読んだ時点で拒否されます。
  nukadoko はそこへ 100 ms ごとに `GET` を送り、それぞれの request には答えるまで 2 秒を与え、どれかが 2xx で答えるまで続けます。
  準備ができたとみなすのは 2xx の答えだけです。
  リダイレクトはたどらず、準備ができたともみなしません。
  訪問者をログインのページや別のホストへ送る `ready` のパスが、まだ request を受けられないプログラムの代わりに答えてしまうからです。
  ほかのステータスや答えが無いときは、次のポーリングでまた尋ねます。
  `ready` が時間内に答えないとき、メッセージは最後の答えを示し、リダイレクトならその行き先も示します。
  接続を受け付けるポートだけでは足りません。
  Rails をはじめ多くのサーバは、答えられるようになる前に待ち受けを始めます。
  そのときに始まった scenario は、criteria が名指さない理由で失敗します。
- `timeout_ms` は、プログラムが `ready` に答えるまでの持ち時間で、既定は 60,000 です。

POSIX では、system のどのコマンドとも同じく、プログラムは専用のプロセスグループで動きます。
止めるときはグループに SIGTERM を送り、グループのプロセスが 1 つも残らなくなるまで、グループ全体に最大 5 秒を与え、それから残ったものに SIGKILL を送ります。
そのため、プログラムが起動した子(`npm start` はサーバをそうして起動します)は、nukadoko が起動したプロセスが終了したあとにも最後の行を書け、ポートを持ち続けることはありません。
終了したものの親がまだ回収していないグループのプロセス(多くのコンテナのように、孤児を回収しない PID 1 のもとでのゾンビ)は、Linux ではいなくなったものとして数え、それ以外ではまだいるものとして数えます。
Linux では、終了を始めたプロセスもいなくなったものとして数えます。
そのプロセスはゾンビになる前にファイルを閉じ、その後は自分のコードを実行しません。
その場合、グループは 5 秒を待ち切ります。
`build` か `prepare` のコマンドのグループには、コマンドが終わった時点で SIGKILL を送ります。
そのため、コマンドが動かしたまま残した子は、コマンドより長く生き残らず、その出力を開いたままにもしません。
出力が開いたままだと、その段階が終わらなくなります。
データベースのサーバのように `prepare` のコマンドより長く動く必要があるサービスは、daemon がするように専用のセッション(`setsid`)で起動します。
nukadoko はそのようなサービスを止めません。
Windows ではシグナルが名指したプロセスしか終わらせないので、ツリー全体を `taskkill /t /f` で終わらせます。
`taskkill /t` は nukadoko が起動したプロセスを通してツリーを見つけ、Windows にはほかに見つける手段となるプロセスグループがありません。
そのため、そのプロセスが終わったあとは、それが動かしたまま残したプロセスに手が届きません。
したがって Windows では、`serve.command` はサーバそのものか、`npm start` のようにサーバが動いている間ずっと動き続けるランチャーです。
サーバを起動して自分は終わるランチャーであってはいけません。
そうしたランチャーが残したサーバを、nukadoko は見つけることも止めることもできません。
ランチャーが終わることは、プログラムが終わることです。
`ready` が答える前なら system を失敗させ、そのあとなら system を止める時点で `program-exited` を報告します。
Windows で `build` か `prepare` のコマンドが動かしたまま残した子にも、同じく手が届きません。
どのプラットフォームでも、`serve.command` はフォアグラウンドで動き続けます。
`rails server -d` のように daemon になるコマンドは `ready` が答える前に終わるので、system は失敗します。
そのコマンドが起動した daemon は専用のセッションで動き、止める処理の手が届かないので、nukadoko が終わったあとも動き続けてポートを持ち続けます。
サーバは daemon にするフラグを付けずに動かします。
nukadoko が起動したプログラムは nukadoko より長く生き残りません。
シグナルやクラッシュを含め、プロセスが扱える経路で終わるなら、まだ動いている system のプロセスグループはすべて kill されます。
例外は SIGKILL です。
どのプロセスもそれを扱えず、各 system のプロセスグループはそれ自身のグループなので、nukadoko への SIGKILL のあとも残ります。
`kill -- -<pgid>` でそれを止められます。
step、hook、fixture、`setup`、`url` の関数が起動したプロセスは、どの system のグループにも入らず、nukadoko が終了してもそれを止めません。

`build` か `prepare` のコマンドが失敗したとき、`ready` が答える前にプログラムが終わったとき、`ready` が時間内に答えないとき、`setup` が throw したとき、段階が持ち時間を過ぎたとき、system は失敗します。
nukadoko は起動したものを止め、メッセージはコマンド、その終わり方、system の `program.log` の最後の 20 行を示します。
このメッセージ、警告 `program-exited`、準備のできた system が出す行は、config やプログラムファイルの拒否も含めて nukadoko が出すプロジェクト内のすべてのパスと同じく、ログをプロジェクトのルートからのパスで名指します。
`run.json` は run ディレクトリからのパスで名指します。
pass の途中でプログラムが終わったときは、system を止める時点で警告 `program-exited` を報告します。
それ以降の request は待ち受ける相手を見つけられず、失敗した step だけではその理由が分からないからです。

### 持ち時間

system のどの段階にも持ち時間があります。
そのため、終わらない段階は system を失敗させて自分を名指します。
持ち時間が無いと、run は何を待っているのかを端末に何も出さないまま待ち続けます。

| 段階 | 既定の持ち時間 | 別の持ち時間を与えるには |
| --- | --- | --- |
| `build` と `prepare` の各コマンド | 600,000 ms | コマンドの代わりに `{ command, timeout_ms }` |
| `serve`、`ready` が答えるまで | 60,000 ms | `serve.timeout_ms` |
| `setup` | 60,000 ms | `setup: { run, timeout_ms }` |
| `url` の関数 | 60,000 ms | `url: { resolve, timeout_ms }` |
| `lists` の各コマンド | 60,000 ms | コマンドの代わりに `{ command, timeout_ms }` |

```ruby
Nukadoko.config(
  program: -> {
    {
      build: [{ command: "bundle install", timeout_ms: 1_200_000 }],
      prepare: ["bin/rails db:prepare"],
      serve: { command: "bin/rails server -p {port}", ready: "/up" },
      setup: { run: ->(system) { seed_admin(system.url) }, timeout_ms: 120_000 },
    }
  },
)
```

```ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  program: () => ({
    build: [{ command: "bundle install", timeout_ms: 1_200_000 }],
    prepare: ["bin/rails db:prepare"],
    serve: { command: "bin/rails server -p {port}", ready: "/up" },
    setup: { run: (system) => seedAdmin(system.url), timeout_ms: 120_000 },
  }),
});
```

各 `timeout_ms` は 1 から 2,147,483,647 までの整数のミリ秒です。
これは Node.js のタイマーが保てる最長の遅延です。
それより長い値は 1 ms 後に発火して段階をすぐに失敗させるため、config の読み込みは `config-invalid` でそれを拒否し、フィールドと上限を示します。

持ち時間を過ぎた段階は `program-start-failed` で system を失敗させます。
メッセージは、起動のほかの失敗と同じく、段階、そのコマンド、持ち時間、system の `program.log` の最後を示します。
持ち時間を過ぎたコマンドは `serve` と同じ方法で止めます。
プロセスグループに SIGTERM を送り、グループ全体が終わるまで最大 5 秒待ち、残ったものに SIGKILL を送ります。
`setup` と `url` の関数は nukadoko 自身のプロセスで動き、そこでは関数を外から止める手段がありません。
持ち時間を過ぎた関数は見捨てられます。
system はそれを待たずに失敗し、`program.log` は、関数が持ち時間で見捨てられたことを述べる行で終わります。
関数の引数にある `signal`(`AbortSignal`)は、そのときと、関数の実行中に nukadoko へのシグナルが起動を止めたときに中断されます。
それに従う関数は止まります。
従わない関数は、終わるか nukadoko が終了するまで続きます。
それが起動したプロセスは、そのときも nukadoko が止めません(「serve」を参照)。

### プレースホルダー

`env` の値と、`prepare`、`serve`、`lists` のコマンドの語は、プレースホルダーを名指せます:

| プレースホルダー | 値 |
| --- | --- |
| `{port}` | サービスのポート。nukadoko が `serve` に与えたポート、または `url` のポート(書かれたもの、無ければスキームのもの。`https:` は 443、`http:` は 80) |
| `{url}` | サービスの URL。`http://localhost:{port}`、またはファイルが名指す `url` |
| `{service.<name>.url}`、`{service.<name>.port}` | 同じ system のサービス `<name>` の URL とポート(「サービス」を参照) |
| `{dir}` | サービスのディレクトリ `.nukadoko/runs/<run_id>/systems/<environment>/<service>/` の絶対パス |
| `{root}` | サービスのコマンドを実行するディレクトリの絶対パス。プログラムを build する tree の中の、そのサービスの `root`。書いていなければ tree のルート |
| `{system}` | system の名前。それが実行する environment |
| `{token}` | その system のために作った 32 文字のランダムな 16 進数 |
| `{events}` | nukadoko が serve する system が、そのプログラムの実行イベントのために受け取る空のファイルの絶対パス。run ディレクトリの外にあります(「実行イベント」を参照) |
| `{condition.<name>}` | system の environment が `conditions` でその condition に宣言する値のテキスト。`true`、`false`、または文字列 |

各サービスは自分のフィールドを自分の値で埋めます。
そのため billing の `env` の `{port}` は billing のポートで、billing が shop の URL を名指すには `{service.shop.url}` と書きます。
`build` は tree ごとに 1 回、どの system よりも前に実行するので、`build` のコマンドが名指せるのは `{root}` だけです。
`lists` のコマンドは nukadoko が起動する system でだけ実行します。
その system は、environment が宣言しない `{condition.<name>}` のほかは、すべての値を持ちます。
URL を持つ system はどれもポートを持つので、`serve` を `url` に替える environment も、トップレベルの `PORT: "{port}"` をそのまま使えます。
プログラムが書いていないサービスや、URL の無いサービスを名指す `{service.<name>.url}` と `.port` も同じように拒否され、サービスが値を持たないプレースホルダーも拒否されます。
外部のサービスは何も埋めないので、確かめません。
system が値を持たないプレースホルダーは、何かを実行する前に名前を挙げて拒否されます。
`serve` も `url` も無い system の `{port}` や `{url}`、nukadoko が serve しない system の `{events}`、そして environment がその condition を宣言しない system の `{condition.<name>}` です。
default の system は condition を 1 つも宣言しないので、これに含まれます。
fix は system に欠けているものだけを挙げます。
`build` のコマンドには `{root}` だけにするか `prepare` に移すことを、どちらも無い system には `serve` か `url` を、`{events}` には `serve` を(`url` を持つ system ではその `url` の代わりに)、`{condition.<name>}` にはその condition を environment の `conditions` に宣言することを挙げます。
ファイルの environment ではない system(`environments` に `default` の項目が無いときの default の system)には condition を宣言する `conditions` が無いので、その fix は代わりにその condition を宣言する environment を挙げます。
`nuka do` はそのとき `do:` 行も出力します。
それは同じ呼び出しに `--env` とそのうち最初の environment を付けたものです。
system がどのプレースホルダーを持つかはレシピだけで決まるので、この拒否は system を待ちません。
`nuka check` は、同じ `--env` フラグの `nuka run` が起動する各 system のそれぞれの欠けについて、error `program-placeholder-unfilled` を報告します。
その system とは、`--env` があるときは `--env` が名指す各 environment、無いときは `--env` の無い run が選ぶ environment(`conditions` を宣言する各 environment、どれも宣言しないときは default の system)です。
その呼び出しで何も起動しない system は確かめないので、別の用途のために書いた environment が、ほかの environment の run を拒否することはありません。
`nuka run` と `nuka do` は、起動する system について、どの `build`、`prepare`、version の probe よりも前に、同じコードで拒否します。
そのため、あとの system と共有する `build` も実行されません。
波括弧で囲まれたそれ以外のテキストは書いたまま残るので、コマンドの中の JSON の値や shell の波括弧はエスケープ不要です。
例外は `{world}` だけです。
これは `{system}` の以前の名前なので、これを書いたフィールドは専用のコード `program-placeholder-renamed` で名前を挙げて拒否され、その fix はそのフィールドと `{system}` を挙げます。
`nuka check` はこれを報告し、`nuka run` と `nuka do` はこのコードで、どの欠けよりも前に拒否します。
名前が変わったプレースホルダーはそもそも欠けではなく、何も埋めないので、プログラムはその文字をそのまま受け取ってしまうからです。

`{condition.<name>}` は、environment が宣言するスイッチをプログラムが読む手段です。
そのため、プログラムが動くスイッチと、セルがどちら側として数えられるかは 1 つの値になります。
`env: { BANNER: "{condition.banner}" }` は、`banner: false` を宣言する environment ではプログラムに `false` を渡します。
`build` はどの system よりも前に実行するので、condition を持ちません。

`{token}` は、プログラムと step が共有し、ほかの誰にも読ませない値のためのものです。
用意した管理者のパスワードや署名の鍵がその例です。
record がそれを見せうる場所ではどこでも `{{secret.SYSTEM_TOKEN}}` として redact されます。
`program.log`、すべての step record、`run.json` です。

`{dir}` は system が状態を置く場所です。
SQLite のファイル、pid ファイル、アップロードのディレクトリなどです。
2 つの system がそれを共有することはないので、同時に動く 2 つの run も、1 つの run の 2 つの environment も、同じデータベースに書くことはありません。
retention はそれを run とともに消します。

### env

`env` は変数名から値への map で、プレースホルダーは埋められます。
system のプロセス(system より前に動く `build` を除く)は、`nuka` 自身が動いている環境の上に `env` を重ねたものを受け取ります。
config の env file は受け取りません。
env file が持つのは step の secret で、プログラムのものではないからです。

step も `env` を受け取ります。
そのため step、`runCommand` の子、サーバが、`DATABASE_PATH` を同じように読みます。
値が `{events}` を名指す変数だけは例外で、プログラムだけがそれを受け取ります(「実行イベント」を参照)。
system の pass のあいだ、`process.env` は `env` を持ち、pass のあとに元の値に戻ります。
`env` fixture は、env file の上に `env` を重ねたものです。
`--concurrency` では、各 worker が同じ値を適用します。
step ファイルは、`--concurrency 1` の run でも各 worker でも、どの system の `env` も設定される前に import されます。
そのため、読み込み中に `process.env` を読むモジュールは、どちらでも同じ値を見ます。
step が system の `env` を読むのは、ファイルの読み込み時ではなく、実行されるときです。
`process.env` からでも `env` fixture からでも読めます。

### System

system は、1 つのプログラムに対する run の 1 回の pass です。
run は選んだ environment ごとに 1 つの system を、run を始めた tree から起動します。
`--base` のもとでは、base の tree か old の tree に走らせるセルがある environment、または base の system に `paths` のために走らせる行がある environment ごとに、もう 1 つの system を起動します(「断定」を参照)。
pass のすべての scenario は同じプログラムに届くので、ある scenario が書いた状態は、そのあとの scenario にも残ります。
状態を読む scenario は、まずその状態を自分で作り、自分が作ったものだけを claim で確かめます。

- `nuka run` は environment の BeforeAll の hook より前に system を起動します。
  hook がすでにプログラムと話すかもしれないからです。
  system を止めるのは、AfterAll の hook のあと、`"process"` スコープの fixture の teardown のあとです。
  fixture の teardown もプログラムと話すかもしれないからです。
- `--concurrency` では、親プロセスが system を起動し、すべての worker がそこへ request を送ります。
- `nuka do` は 1 回の実行のために system を起動し、終わったら止めます。
  system のディレクトリは、step record のディレクトリの中の `system/` です。
- system が起動しなかったとき、run は上のメッセージとともに `program-start-failed` を報告し、その environment ではどの scenario も、BeforeAll と AfterAll のどの hook も実行せず、1 で終わります。
  `nuka do` は同じ所見を報告し、1 で終わり、`record.json` を書きません。
  record のディレクトリには、各サービスの `program.log` が `system/<サービス>/` の下に残ります。
- system の起動中にシグナル(SIGINT、SIGTERM、SIGHUP)が来ると、起動はすぐに止まります。
  `nuka run` と `nuka do` はシグナルの処理を通って終了し、その処理がまだ動いているプログラムをすべて kill します。
  そのため、まだ答えていないサーバが残されることはありません。
  `--concurrency` では、system を起動する親が、起動中に動いているものを kill し、worker を 1 つも起動せず、`program-start-failed` ではなく `run-incomplete` を報告します。
  プログラムが失敗したわけではないからです。
- system は、`build`、`prepare`、`serve`、`setup`、`lists` の各段階が始まるときに stderr に 1 行を出します。
  そのため、長い待ちは何を待っているのかを示します。
  コマンドか `setup` を実行した system は、準備ができた時点でもう 1 行を出し、各段階にかかった時間、URL、ログを示します。
  コマンドの `{dir}` や `{root}` のようにプロジェクトの下にあるパスは、nukadoko が出力するほかのパスと同じく、プロジェクトのルートからの相対パスで出力されます:

```text
system default: build started: npm run build
system default: prepare started: node dist/migrate.js
system default: serve started: node dist/server.js, waiting for http://localhost:41873/
system default: build 2.1s, prepare 0.4s, serve 1.9s, http://localhost:41873  (log .nukadoko/runs/run-20261024-101500-a1b2/systems/default/main/program.log)
```

サービスが 2 つ以上の system では、各段階の行がサービスを名指し、最後の行が各サービスの URL と system のディレクトリを名指します:

```text
system default: shop: build started: npm ci
system default: shop: serve started: npm start, waiting for http://localhost:41874/health
system default: billing: serve started: bin/rails server -p 41875, waiting for http://localhost:41875/up
system default: shop http://localhost:41874, billing http://localhost:41875  (.nukadoko/runs/run-20261024-101500-a1b2/systems/default)
```

`setup` と `url` の関数が `console` を通して、または stdout や stderr へ直接出力したものは、stderr と `program.log` に行きます。
`setup` の出力は primary のサービスの `program.log` に、`url` の関数の出力はそのサービス自身の `program.log` に行きます。
`setup` の出力は `# setup` の行のあとに続きます。
これらの関数は nukadoko 自身のプロセスで動き、何もしなければ出力が redact されないまま端末に書かれるので、これらの行はどれも先に redact されます。
`{token}` も含みます。
取り込むのは、関数自身の処理が出力したものだけで、関数が仕掛けたタイマーや送ったリクエストの出力も含みます。
step、同時に起動している別の system、nukadoko 自身は、いつもの場所に出力します。
関数が終わるか見捨てられたあとに、その処理がまだ出力するものは、書かれた先へ同じように redact されて行き、`program.log` には決して行きません。

system の URL は primary のサービスの URL です。
それが `page`、`context`、`pageAs`、`request` の base URL であり、`baseURL` fixture です。
`run.json` の `environments[].base_url` がそれを名指します。

各サービスの `program.log` は、そのサービスのすべてのコマンドが出力したもの(stdout と stderr)を持ち、各行は書かれるときに redact されます。
各コマンドの前には `$ <command>` の行があります。
同じディレクトリで run のより前の system がすでに実行した `build` は、その system を名指す 1 行を書きます。

`run.json` は、run が起動した順に、すべての system を `systems` で名指します:

```json
"systems": [
  {
    "name": "default",
    "tree": "head",
    "primary": "main",
    "url": "http://localhost:41873",
    "error": null,
    "timings": { "setup_ms": 120, "stop_ms": 37 },
    "services": [
      {
        "name": "main",
        "code": "tree",
        "root": ".",
        "url": "http://localhost:41873",
        "commands": [
          { "phase": "build", "argv": ["npm", "run", "build"] },
          { "phase": "prepare", "argv": ["node", "dist/migrate.js"] },
          { "phase": "serve", "argv": ["node", "dist/server.js"] }
        ],
        "timings": { "build_ms": 2104, "prepare_ms": 412, "serve_ms": 1893 },
        "log": "systems/default/main/program.log",
        "error": null,
        "program_log": { "stamped": 12, "lines": 31, "late": 2, "tagged": 33 },
        "events": { "file": "systems/default/main/events.jsonl", "lines": 140, "owned": 131, "late": 1, "unowned": 9, "unreadable": 0, "undefined_kinds": {} }
      }
    ]
  }
]
```

- `tree` はプログラムを build した tree で、run を始めた tree を表す `head`、または `--base` のもとでは `base` か `old` です(「断定」を参照)。
  基点にプログラムが無く、head のものから build して起動した base の system は `program_from_head: true` を持ちます。
- `primary` は step が届いたサービスを名指し、`url` はその URL です。
- `error` はプログラムが起動しなかった理由で、起動したときは `null` です。
  サービスが 2 つ以上の system では `service <name>:` で始まります。
- `timings` は、system 全体の段階のうち実行したものごとにキーを持ちます。
  `setup_ms` と `stop_ms` です。
- `services` は、プログラムが書いた順に各サービスを並べます。
  サービスが 1 つのプログラムでは `main` だけです(「サービス」を参照):
  - `code` はコードのある場所で、`tree`、`checkout`、`external` のどれかです。
    `root` はそのコマンドが動くディレクトリです。
    `tree` では tree のルートからの相対パス(ルートなら `.`)、`checkout` ではプログラムが名指したとおりで、`external` には現れません。
  - `checkout` は、system が起動したときにそのディレクトリがチェックアウトしていたコミット `commit` と、そのときリポジトリに未コミットの変更(追跡されていないファイルも含む)があったかどうか `dirty` も持ちます。
    ディレクトリがどの git リポジトリにも無いか、まだコミットが無いときは、どちらも `null` です。
    変更のあるチェックアウトは何も失敗させません。
    run のサマリーは各チェックアウトを 1 行ずつ、短いコミットとともに名指し、変更があったときは `with uncommitted changes` を添えます。
  - `url` はサービスが答えた場所で、URL の無いサービスでは `null` です。
  - `commands` はサービスが実行したものを、プレースホルダーを埋め、redact して並べます。
    `build` は、それを実行した最初の system に現れます。
  - `timings` は、サービスの段階のうち実行したものごとにキーを持ちます。
    `build_ms`、`prepare_ms`、`serve_ms`、`lists_ms` です。
  - `log` は run ディレクトリからの相対パスで、サービスが何のコマンドも実行しなかったときは `null` です。
  - `error` は、このサービスのせいで system が起動しなかった理由で、そうでないときは `null` です。
  - `program_log` は、system が止まるときに数えます(「trace context とプログラムのログ」を参照)。
    `stamped` は step たちが `traceparent` を付けてサービスへ送ったリクエストの数です。
    `lines` は step の切り出しに入った行の数です。
    `late` は、step の trace id を持ち、その record を書いたあとに届いた行の数です。
    `tagged` は、hook の分も含めて、system の trace id を持つログの行すべての数です。
    `url` のサービスでは `null` で、URL の無いサービスと起動しなかった system には現れません。
  - `events` は、system が止まるときに `{events}` が名指すファイルを数えます(「実行イベント」を参照)。
    すべての行、step の trace id を持つ行、そのうち step の record のあとに届いた行、それを持たない行、読めなかった行、そして形式が定めない種類の行を数えます。
    `url` のサービスでは `null` で、`{events}` を名指さないサービスと起動しなかった system には現れません。
    `{events}` を名指すサービスはそれぞれ自分のファイルを持ち、ここで数えます。
    step の `observed.events`、実行イベントについての claim、`path` は、step の trace id のもとで、そうしたすべてのサービスの行を読みます。
  - `lists` は、サービスが読んだ各一覧を種類ごとに持ちます。
    それぞれ、持つ項目の数か、読まなかった理由です(「一覧」を参照)。

各 step record は、自分の system を `system_name` で名指します。
`systems` のエントリの `name` か、system が動かなかったときは `null` です。
compat の step が読み書きする compat の World は `world` で、別のフィールドです。

### Environment

`environments` は、配備先とプログラムの変種に名前を付けます。
staging のサーバ、pull request ごとのプレビュー、機能を有効にした同じアプリなどです。
エントリは上のどのフィールドも持てるほか、environment だけが持つ 4 つのフィールドを持てます:

- `policy: "read-only"` は、mutate すると宣言した step を拒否します。
- `envFiles` は config の `envFiles` のあとに続き、あとのファイルが勝ちます。
- `version` は probe(`() => string | Promise<string>`)で、run ごとに 10 秒の持ち時間で 1 回呼ばれます。
  各 step record は、その答えを `target_version` として保存します。
- `conditions` は、この environment が動かすプログラムのスイッチに名前を付けます。
  値はそれぞれ `true`、`false`、または空白も `@` も含まない文字列で、たとえば `{ banner: true, locale: "ja" }` です。
  文字列の `"true"` と `"false"` は拒否されます。
  文字列は何と書いてあっても `@with:<condition>` を満たすので、`"false"` は入っていると読まれてしまい、書き手が意図したのは真偽値だからです。
  scenario の `@with:` と `@without:` の tag はこれに照らして読まれ、どの run が scenario を証明するかを決めます(「断定」を参照)。
  プログラムには何も設定しません。
  それをするのは environment の `env` と env file です。
  `{condition.<name>}`(「プレースホルダー」を参照)は condition の値をそこへ渡すので、プログラムと宣言は食い違いません。

はじめの 3 つの規則は「Environment、secret」にあります。
environment が書いたフィールドはトップレベルのものを置き換えます。
例外は `env` で、キーごとに合わさり、environment のものが勝ちます。
そのため、変数を 1 つ変える environment が残りを繰り返す必要はありません。
`serve` と `url` は 1 つの選択です。
どちらかを書いた environment は、トップレベルのものを置き換えます。
`url` を書いた environment は、トップレベルの `build`、`prepare`、`root` をどれも引き継ぎません。
それらはトップレベルが起動するコードのためのもので、`url` は nukadoko が起動しないコードに届くからです。
そのため、配備されたサーバに対する run は何も build せず、そのコードの clone も要りません。
そこでコマンドを実行したい environment は、自分の `build` か `prepare` を書きます。
environment は、サービスのフィールドを自分の `services` の下に名前で書き、同じ規則がサービスごとに当てはまります。
`staging: { services: { shop: { url: "https://shop.staging.acme.example" } } }` は、そこでは shop にその URL で届き、ほかのサービスはトップレベルが書いたとおりのままにします。
`--env <name>` が environment を選びます。
プログラムがトップレベルに `defaultEnvironments` を書いていれば、`--env` の無い run はそれが名指す environment をその順に走らせます。
それぞれはファイルの environment か `default` で、定義していない名前、繰り返した名前、空のリストは、ファイルを読むときに拒否されます。
それが無ければ、`--env` の無い run は、`conditions` を宣言するすべての environment をプログラムが並べる順に走らせ、1 つも宣言していなければトップレベルを `default` という名前で走らせます。
`defaultEnvironments` は、配備先が自分の動くスイッチを宣言しながら、ローカルのすべての run からは外れたままでいるための手段です。
`--env` は繰り返せ、environment ごとに自分の system を持ちます(「実行」を参照)。

```ruby
Nukadoko.config(
  program: -> {
    {
      serve: { command: "bin/rails server -p {port}", ready: "/up" },
      env: { PORT: "{port}", CHECKOUT_V2: "{condition.checkout_v2}" },
      defaultEnvironments: ["checkout-v1", "checkout-v2"],
      environments: {
        "checkout-v1": { conditions: { checkout_v2: false } },
        "checkout-v2": { conditions: { checkout_v2: true } },
        staging: { url: "https://staging.acme.example", policy: "read-only", conditions: { checkout_v2: true } },
      },
    }
  },
)
```

```ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  program: () => ({
    serve: { command: "npm start", ready: "/health" },
    env: { PORT: "{port}", CHECKOUT_V2: "{condition.checkout_v2}" },
    defaultEnvironments: ["checkout-v1", "checkout-v2"],
    environments: {
      "checkout-v1": { conditions: { checkout_v2: false } },
      "checkout-v2": { conditions: { checkout_v2: true } },
      staging: { url: "https://staging.acme.example", policy: "read-only", conditions: { checkout_v2: true } },
    },
  }),
});
```

ここで `nuka run` は `checkout-v1` と `checkout-v2` を走らせ、`nuka run --env staging` は配備先を走らせます。
配備先は自分の動くスイッチを宣言しますが、`defaultEnvironments` には入っていません。

### nukadoko が起動しないプログラム

`url` は、nukadoko が動かさない場所で動いているプログラムを名指します。
配備されたサーバや、pull request ごとのプレビューです。
関数は、何かに届く前に system の `{ name, root, dir, signal, tree }` を受け取るので、1 つのエントリですべてのプレビューを賄えます(`signal` は関数が見捨てられたときに中断されます。「持ち時間」を参照):

```ruby
environments: {
  "pr-1234": { url: ->(system) { "https://#{system.name}.preview.acme.example" } },
},
```

```ts
environments: {
  "pr-1234": { url: ({ name }) => `https://${name}.preview.acme.example` },
},
```

gem は `signal` を除く同じ項目を渡し、持ち時間を過ぎた関数をその場で止めます。

`tree` は、基点のコードを走らせる `nuka run --base` の base の system では `"base"` で、それ以外のどの system でも `"head"` です。
基点がどこに配備されているかを知っている関数は、base の system にその URL を返します。
知らない関数は何も返しません(`undefined`、`null`、`""`)。
そのとき base の system は何も起動せず、そのセルは届く URL が無いと述べます。
固定の `url` は head のコードが動いている場所なので、base の system はそこへ届きません。
そのセルも同じことを述べ、何も build しません。
同じ environment の head の system が届いた URL を base にも返す関数は `tree` で分岐していないので、base の system はそのときも何も起動しません。
そのセルは `` the url function returned head's URL for the base tree; branch on `tree` `` と述べます。
これらは、コードが tree の中にあるサービスに当てはまります。
チェックアウトのコードと外部のサービスのコードは head と基点で同じなので、その固定の `url` や head が届いた URL は base の system にも使えます(「サービス」を参照)。
head では、何も返さない関数は system を `program-start-failed` で失敗させます。

`url` は、ユーザーもパスワードも含まない `http:` か `https:` の URL です。
文字列で書いたそれ以外のものは、ファイルを読んだ時点で `config-invalid` で拒否されます。
別のスキームへの request は system に届かないので、どの request も `traceparent` を運ばず、なぜなのかをどの step も示さないからです。
また `fetch` はパスワードを含む URL を拒否し、system の URL を名指すすべての record がそのパスワードを示してしまうからです。
関数が返したものも、system を起動するときに同じ規則で確かめられ、`program-start-failed` で system を失敗させます。
どちらの拒否も URL を引用しません。

そうした system は何も起動しないので、その `program.log` が持つのは、`url` の関数、`setup`、`prepare` のコマンドが出力したものだけで、プログラム自身のログは決して持ちません。
nukadoko は自分が動かしていないプログラムのログを読めないからです。
そのどれも何も出力しなかったとき、system の `log` は `null` です。
そのリクエストはそれでも `traceparent` を運び、各 step の `observed.program_log.services` の中のそのエントリは `null` です(「trace context とプログラムのログ」を参照)。
実行イベントのファイルもありません。
`{events}` は名前を挙げて拒否され、各 step の `observed.events` は `null` です(「実行イベント」を参照)。
`env` はそれでも step に届き、`{token}` もそれでも作られます。
サーバがほかの誰かに必要なデータを持つなら、そうした environment には read-only の `policy` を付けます。

### Steps reach(step が届く範囲)

nukadoko が起動する system では、プログラム自身のコマンドラインが手元にあるので、step は `bin/rails runner` や `bundle exec rake` でデータを用意できます。
URL だけの system にはそれがありません。
scenario を走らせるマシンの上には、プログラムは何もないからです。
前者に向けて書いたスイートは後者では動かず、その間違いは step ごとに 1 つずつ、昨日は通っていた scenario の中に現れます。

`stepsReach` は、その system がどちらなのかを言います。
既定の `"any"` は、どのヘルパーもそのままにします。
`"url"` は、サービスの URL が唯一の入口だと言います。
scenario と一緒に走るコードは、`baseURL` と `services.<name>.url` を通してプログラムに届き、それ以外では届きません。

```ruby
stepsReach: "url",
environments: {
  scratch: { serve: { command: "bin/rails server -p {port}" }, stepsReach: "any" },
  staging: { url: "https://staging.acme.example" }
}
```

```ts
stepsReach: "url",
environments: {
  scratch: { serve: { command: "bin/rails server -p {port}" }, stepsReach: "any" },
  staging: { url: "https://staging.acme.example" },
},
```

トップレベルの値はすべての system に効き、environment 自身の値がそれを置き換えます。
プロジェクトは `"url"` を 1 回だけ書いて、チームが自分で起動する system にはコマンドラインを残せます。

`"url"` を宣言した system では、`runCommand`(gem では `Nukadoko.run_command`)はプロセスを起動せず、代わりに `CommandRefusedError` を投げます。
step の中、プロジェクトの fixture の中、hook の中、system 自身の `setup` の中、どこで呼んでも同じです。
拒否は、どのヘルパーか、どこで呼ばれたか、どの environment がその規則を宣言したか、代わりに送る request を名指します。
何も起動されず、step record は起動しようとしたコマンドを `refused: "steps-reach-url"` 付きで、終了コードなしで保ちます。
走らなかったプロセスの計測は嘘になるからです。
そうした実行のセルは、実行がどうなったかに関わらず `broke` です。
拒否を捕まえて先に進む step は何も証明しないからです。
そして run は、scenario と environment の組ごとに 1 回 `command-refused` を報告し、拒否されたその箇所をすべて名指します。

`nuka check` は、同じ間違いに何も実行する前に届きます。
run が起動する system が `"url"` を宣言しているときに、body、またはプロジェクトの fixture の body が `runCommand` を呼ぶ step は `steps-reach-command` の注記になります。
そのテキストが言うのは、その呼び出しが書かれていることだけで、scenario がそこに届くことは言いません。
system で分岐する body が、壊れていると報告されることはありません。
そうした呼び出しを出荷してはならないジョブは `nuka check --fail-on steps-reach-command` を実行します。

拒否されるのは、プロセスを起動するヘルパーだけです。
Playwright が起動するブラウザは step が URL に届く方法そのものであり、`measureMcp` は step が既に組んだ transport を包むので、どちらも拒否されません。
自分の言語のライブラリでプロセスを起動する step は、意図して見えないところにあります。
nukadoko はそれを見ていないので、拒否も記録もできず、そうした step は既に `observed.unmeasured` として報告されています。

step がコマンドラインからできなくなったことは、プログラムが自分のインタフェースを通して、自分の URL で step のために行います。
テナントを作り、そのデータを用意し、そのフラグを切り替えるテスト API で、test と staging のビルドだけに載せ、ほかのどこにも載せません([web-app.ja.md](web-app.ja.md#テスト-api) の「テスト API」を参照)。
run がそれを使うのは system の `setup` です。
`setup` は最初の scenario の前に 1 回実行され、返したものは `setupResult` fixture としてすべての step に届きます(「Context API」を参照)。
こうして 1 つの system が 1 つのテナントになるので、1 つの共有環境に対する 2 つの run が互いのデータを読むことはありません。

```ruby
setup: ->(system) {
  answer = Net::HTTP.post(URI("#{system.url}/test/tenants"),
                          JSON.generate({ flags: system.conditions }),
                          "content-type" => "application/json")
  { tenant: JSON.parse(answer.body)["tenant"] }
},
```

```ts
setup: async ({ url, conditions }) => {
  const created = await fetch(`${url}/test/tenants`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ flags: conditions }),
  });
  return { tenant: ((await created.json()) as { tenant: string }).tenant };
},
```

`system.conditions` は environment が `conditions` に宣言したものです(「Environment」を参照)。
scenario の `@with:` と `@without:` の tag が読むフラグは、`setup` がこの system 自身のテナントのために切り替えたフラグです。

`setup` はこれまでどおり何も返さなくてよく、返す値は JSON の値でなければなりません。
その値は `--concurrency` の worker へ、そして `run.json` へ、JSON として渡るからです。
JSON ではない値、たとえば `Date` やクラスのインスタンスは、渡せない部分のパスを名指して(`setup returned a value that is not JSON at .customer.created`)、system を `program-start-failed` で失敗させます。
gem では symbol のキーを持つ hash も受け取り、`setup_result` はそれを文字列のキーで読み返します。
プロジェクトがエンジンに渡すほかのすべての値と同じです。
npm のパッケージでは、その形はプロジェクト自身が 1 か所で宣言するので、それを読むすべての step が同じ形に対して check されます。

<!-- engine: typescript -->
```ts
declare module "nukadoko" {
  interface SetupResult {
    tenant: string;
  }
}
```

system が何に対して走ったかは、`run.json` の system の隣に `systems[].setup_result` としてあり、記録されるほかのすべての値と同じように redact されます。
共有環境で失敗した run が何を見ていたかを言える、唯一の事実です。

そうした system の 2 つ目のサービスに届く step も、そのサービスの URL で届きます。
`services.<name>.url` は request の base です。
ページには `pageAs` 自身の `options` がそれを運びます。
Playwright は context を作るときにその `baseURL` を決めるからです。

```ruby
def run(page_as:, services:)
  page = page_as.("accountant", { baseURL: services[:billing].url })
  page.goto("/invoices")
  { invoices: page.locator("#invoices li").all_text_contents }
end
```

```ts
async run({ pageAs, services }) {
  const page = await pageAs("accountant", { baseURL: services.billing.url });
  await page.goto("/invoices");
  return { invoices: await page.locator("#invoices li").allTextContents() };
}
```

### trace context とプログラムのログ

step が system へ送るすべての HTTP リクエストは W3C の `traceparent` ヘッダを運ぶので、プログラム自身のログが、どの step がそれを送ったかを言えます。
値は `00-<trace id>-<span id>-01` です。
trace id は step 1 つにつき 1 つで、span id はリクエスト 1 つにつき 1 つです。
1 つの system の trace id はどれも、その system のために作った同じ 16 進数 8 文字で始まります。
hook は専用の trace id を持つので、その行はどの step のものにもなりません。
Before、AfterStep、After の hook のリクエストは、step のものと同じく、下に挙げるどのクライアントでもその trace id を運びます。
BeforeAll と AfterAll はどの scenario の外でも、どの step や hook の境界の中でもないところで実行されるので、そのリクエストは `traceparent` を運びません。

- ヘッダは、`fetch`、`node:http`、`node:https`、`request` fixture、`page.request`、`context.request` を通るリクエストと、Chromium の page のドキュメント、`fetch` の呼び出し、XMLHttpRequest、EventSource に付きます。
- `runCommand` が始めるプロセスは、step の trace context を環境変数 `TRACEPARENT` として受け取ります。
  これは trace context を環境変数で運ぶ OpenTelemetry の慣例で、値は `00-<step の trace id>-<プロセスのために作った span id>-01` です。
  それを system へのリクエストの `traceparent` ヘッダに写すコマンドラインツールは、そのリクエストについてのプログラムの行を step のものにします(「実行イベント」を参照)。
  これを設定するのは run に system があるときで、step が渡す `env` が `TRACEPARENT` を持たないか、nukadoko 自身のプロセスが持つものを持つときだけです。
  `process.env` を `env` に展開する step は、それを選ばずに渡します。
  それ自体がトレースされる CI のランナーは、1 つ設定します。
  step が自分で設定した `TRACEPARENT` は保ちます。
  `observed.processes` のプロセスのエントリは、nukadoko が設定した値を `traceparent` として名指します。
- `measureMcp` が包んだ transport を通して step が送る MCP の呼び出しは、その呼び出しのために作った span id で、step の trace context を `params._meta.traceparent` に入れて運びます。
  system への HTTP では、同じ値をヘッダとしても運びます(「MCP の呼び出し」を参照)。
- 付くのは、system のサービスのどれかのオリジン、つまりその URL のスキーム、ホスト、ポートへのリクエストだけです。
  外部のサービスを除く system のどのサービスも数に入ります。
  step が届くすべてのサービスを 1 つの trace が通るので、shop がヘッダごと billing へ渡したリクエストは、billing のログでもその step のものです。
  ほかのオリジンへのリクエストは CDN や決済事業者のような第三者のもので、予期しないヘッダはその振る舞いを変えうるからです。
  外部のサービスにも付けないのは、そのためです(「サービス」を参照)。
  `localhost` の system では、同じポートの `localhost` の下の名前も system のものです。
  そうした名前はループバックアドレスに解決される(RFC 6761)ので、nukadoko がプログラムに与えたポートに届きます。
  プロジェクトは、scenario の人ごとの cookie を分けるために、そこで人ごとにホスト名を与えます。
- 自分で `traceparent` を設定したリクエストは、それを保ちます。
  `extraHTTPHeaders` で設定した request context(`config.requestContext`、`config.browserContext`)も同じです。
  `node:http` のリクエストには、ヘッダが送られる時点(最初の `write`、`end`、`flushHeaders`)でヘッダを付けます。
  そのため、リクエストを作ったあとに step が設定した `traceparent` が、送られるものになります。
  ヘッダを配列で渡した `node:http` のリクエストは呼び出しが戻るときに送られるので、ヘッダなしで送られます。
  step の `stamped` の数は、nukadoko の値を持って出ていったリクエストだけを数えます。
- ほかのオリジンへのリダイレクトは、ヘッダをそこへ持っていきません。
  例外が 1 つあります。
  `fetch` はリダイレクトを自分でたどるので、nukadoko は undici の `undici:request:create` diagnostics channel を通して、undici が送る各ホップにヘッダを足し、足すのは system へのホップだけです。
  step 自身の引数はそのまま `fetch` に渡るので、Request を渡した `fetch` も、プレーンなオブジェクトではない `init` を渡した `fetch` も、同じようにヘッダが付きます(「Records」を参照)。
  `node:http` と `node:https` はリダイレクトをたどりません。
  Chromium の page のほかのオリジンへのリダイレクトはヘッダなしで送られます。
  DevTools Protocol の接続は system のオリジンにだけ合うからです。
  例外は Playwright の request context(`request` fixture、`page.request`、`context.request`)です。
  Playwright はリダイレクトを自分のプロセスの中でたどり、呼び出しのヘッダをそのまま送るので、nukadoko はホップを変えられません。
  そのとき呼び出しの http.jsonl の行は、両方のオリジンを `"traceparent_sent_to": ["http://localhost:41873", "https://sso.example"]` として名指すので、id がどこへ行ったかを record が示します。
  最初のホップと最後のホップの間のオリジンはわかりません。
- http.jsonl の行は、リクエストが持って出ていった値を、誰が設定したものでも `traceparent` として名指します。
  nukadoko の値は system の 8 文字で始まり、step 自身の値は送られたとおりに書きます。
  `traceparent` を持つ行はどれも、それを受け取ったオリジンを `traceparent_sent_to` として持ちます。
  `fetch` ではそれを運んだ各ホップのオリジン、`node:http` と `node:https` ではリクエスト自身のオリジン、Playwright の request context では最初のホップのオリジンとレスポンスのオリジンです。
  リダイレクトされたリクエストの `url` はレスポンスが来た場所で、それだけでは id がどこへ行ったかを示しません。
  page の行も両方を持ちます。
  値はレスポンスが届いたあとでリクエストから読むので、ブラウザが送った値で、nukadoko のものかページ自身のものです。
  page のリダイレクトの各ホップはそれぞれ 1 つのリクエストで 1 つの行なので、`traceparent_sent_to` はその `url` のオリジンです。
  Playwright が 500 ms 以内にヘッダを返さなかった page の行は、どちらも持ちません。
- page のリクエストには Chrome DevTools Protocol を通してヘッダを付けるので、付くのは Chromium だけです。
  Firefox と WebKit には Playwright を通したそうしたプロトコルが無く、その page のリクエストはヘッダなしで送られます。
  ポップアップの最初のリクエストもヘッダなしで送られます。
  context がポップアップを知らせるとき、ポップアップはすでに読み込みを始めているからです。
  step が `context.newPage()` で開く page には、最初のリクエストから付きます。
  DevTools のセッションが一時停止を求めるのは、ドキュメント、`fetch`、XMLHttpRequest です。
  Chromium は EventSource を XMLHttpRequest として一時停止するので、フィルタは EventSource の種類を名指しません。
  Chromium 141 はそれを名指すフィルタを拒み、拒まれると、その page のどのリクエストにもヘッダが付かなくなります。
  page のセッションを開けないとき、またはフィルタを拒まれたときは、その page がそうしたリクエストを system へ送った step ごとに、理由を名指す `page_request` のエントリが `observed.unmeasured` に 1 つ入ります(「Records」を参照)。

Playwright には page のリクエストにヘッダを足す方法が 2 つあり、どちらも計測したうえで退けました。
計測には Chromium 149.0.7827.55 と Playwright 1.61.1 を使いました。
`cache-control: max-age=3600` の画像を読み込む page に 2 回移動し、続いて system から fetch する 2 つ目のオリジンの page を開きました。
system は単純な CORS リクエストにだけ答えます。
`context.setExtraHTTPHeaders` は 2 つ目のオリジンにもヘッダを送り、クロスオリジンの fetch をプリフライトの `OPTIONS` リクエストに変えました。
そのプリフライトは失敗し、page の fetch も失敗しました。
`context.route` はブラウザの HTTP キャッシュを切ったので、2 回目の移動で画像をもう一度読み込みました。
これでは scenario が、人が受け取るのとは違う page を計測することになります。
代わりに nukadoko が使う DevTools Protocol の接続は、画像を 1 回だけ読み込み、クロスオリジンの fetch をプリフライトなしで送り、page の cookie を保ち、step 自身が足した route を動かしたままにしました。
ヘッダを付けるリクエスト 1 つにつき 2 から 3 ms かかるので、画像、スクリプト、スタイルシートには付けません。

nukadoko がプログラムを serve するとき、各 step record は、各サービスの `program.log` のうち step の trace id を持つ行を受け取ります。
行は、ログのどこにいつ現れても、その行が持つ trace id の step のものです。
行が持つ trace id は、system の 8 文字が 16 進数 32 文字を始める、行の中で最初の場所です(大文字と小文字は区別しません)。
そのため、行は多くとも 1 つの step のものです。
行をいつ書いたか、いつ読んだかは何も決めません。
そのため、OpenTelemetry のログブリッジのように trace id を自分の span id と一緒にログに書くサーバも、`traceparent` を丸ごと書くサーバと同じように読めます。
前の step のリクエストの行が、あとの step に入ることもありません。
redact は、system の trace id と、それを持つ `traceparent` の値を、`program.log`、切り出し、http.jsonl、record のどこでもそのまま残します。
nukadoko がそれらの id をランダムに作ったので secret を含まず、短い secret がたまたまその中に現れると、行が持つ id が変わってしまうからです。
id に重なる secret の綴りも、id の外の部分は redact されます。
そのため、行はプログラムが出力したときと同じ trace id で読まれます。
各サービスの行は redact されて step record の隣の `program-log.<service>.txt` に入ります。
サービスが 1 つのプログラムでは `program-log.main.txt` です。
`observed.program_log` がそれらを数えます:

```json
"program_log": {
  "trace_id": "4bf92f3577b34da6a3ce929d0e0e4736",
  "stamped": 3,
  "services": {
    "shop": { "lines": 33, "file": "program-log.shop.txt", "stamped": 3 },
    "billing": { "lines": 4, "file": "program-log.billing.txt", "stamped": 0 },
    "crm": null
  }
}
```

- `trace_id` は step の trace id です。
  step が system へ送ったリクエストはどれもこれを運びます。
- `stamped` は、step が `traceparent` を付けて system へ送ったリクエストの、全サービスを合わせた数です。
- `services` は、URL を持つすべてのサービスを名前で持ちます。
  nukadoko が起動しないサービスはそのログを読めないので `null` で、それ以外はそのサービスの切り出しです:
  - `lines` は、step の record を書いたときに trace id を持っていた行の数で、無ければ 0 です。
    shop が渡したリクエストについて billing が書いた行は同じ trace id を持つので、billing の切り出しに入ります。
  - `file` は、`lines` が 0 のとき `null` です。
  - `stamped` は、step が `traceparent` を付けてこのサービスへ送ったリクエストの数です。
  - `truncated: true` は、そのサービスの行が 16 MiB を超えたときに現れます。
    そのときファイルはその大きさまでの行を持ち、`lines` はすべてを数えます。

行は、step がレスポンスを読んだあとにログに届くことがあります。
プログラムはその行を答えるころに書き、行はパイプを通って来るからです。
そのため、リクエストに `traceparent` を付けた step は、待ちながらログを読みます。
step が終わった時点と、自分の trace id を持つ最後の行のうち遅いほうから、自分の trace id を持つ行が 30 ms 届かなくなるまで待ちます。
静かな時間を step の終わりから数えるので、答えるのに 30 ms より長くかかったリクエストでも、プログラムが答えるときに書いた行を待つ時間が残ります。
リクエストに `traceparent` を付けた step は、どれも少なくともその 30 ms をかけます。
待つのは全部で 300 ms までで、そのあと、それまでに step の trace id を持つ行から切り出しを書きます。
各サービスのログはこのように同時に読むので、サービスが 2 つ以上の system が step を待たせる時間は、サービスが 1 つの system と変わりません。
数えるのは step 自身の行だけなので、ほかの処理(hook やほかの worker のリクエスト、バックグラウンドのジョブ)が忙しくしているログでも、step が 300 ms すべてを待たされることはありません。
`runCommand` のプロセスに、上で述べた trace context を渡した step も、同じように待ちます。
クライアントが去ったリクエストの行は、プログラムがそれに気づいたときに書くので、プロセスが終わったあとになることがあるからです。
どちらもしなかった step は待ちません。
`--concurrency` のもとでは親がログを書き、各 worker が自分の step のためにそれを読みます。

step の trace id を持ち、step の切り出しを書いたあとに届いた行も、その step のものです。
ボディをストリームしたあとにリクエストの最後の行を書くサーバや、リクエストが動かしたままにした仕事の行です。
step の record は確定していて書き直しません。
step が終わったあとに始まったリクエストと同じ規則です(「Records」を参照)。
system が止まるとき、プログラムが止まったあとに、各サービスの `program.log` 全体を 1 回ずつ読んでそうした行を見つけ、redact して step record の隣の `program-log-late.<service>.txt` に書きます。
`run.json` の step は、サービスごとの `program_log_late` を `"program_log_late": { "billing": { "lines", "file" } }` の形で持ち、16 MiB を超えたときは `"truncated": true` も持ちます。
run サマリは、「What this run does not show」のその step の `after-record` の要素で、その行たちを一度名指します(「Records」を参照)。
`nuka do` は同じファイルを書き、stderr の `program-log-late` の注記でそれを名指します。

system が止まるときには、`run.json` の `limits` と run サマリの「What this run does not show」にある system の `unrecorded-log` の要素も、ログ全体から決めます。
system の trace id を持つ行が 1 つも無いログは、行に何も付けていません。
その要素は一度そう言うので、読み手はどの切り出しも空である理由がわかります:

```text
- **The program's log** (`unrecorded-log`, 1): what of it no step's record holds
  - system default: carries no trace ids, so each step's slice of it is empty
```

step が終わったあとに届いた行は、その step 自身の要素が名指します。
そのため、いくつかの行が間に合ったあいだは、system は自分で数えません。
nukadoko は行が遅れた理由を知らないので、原因を書きません。
step たちの行が 1 つも間に合わなかったときは、system がその数を数え、ありうる原因を 1 つ書く要素を持ちます。
パイプの上でバッファされた出力がそう見えるからです。
Ruby と Python は、標準出力が端末でないときにそれをバッファし、ブロックごとに、あるいはプログラムが止まるときに書きます。

```text
  - system default: 6 lines carrying a step's trace id arrived after that step ended (`program-log-late.main.txt`), and none in time, which is what a program that buffers its output on a pipe looks like; fix: if that is the cause, set `STDOUT.sync = true` in Ruby, or `PYTHONUNBUFFERED=1` for Python
```

自分の要素を持つのは head の step だけなので、基点の木や old の木の system は、遅れた行も自分の要素で数えます。
サービスが 2 つ以上の system では、各サービスのログを別々に読むので、各要素は `system default, service billing:` のようにサービスも名指します。

`url` のサービスには、nukadoko が読めるログがありません。
各 step の `observed.program_log.services` の中のそのエントリは `null` で、`run.json` のそのサービスの `program_log` も `null` です。
その要素はこう言います:

```text
  - system staging: not read, since the program runs at https://staging.acme.example, which nukadoko did not start
```

そのリクエストはそれでも `traceparent` を運ぶので、サーバ自身のログやトレーシングは、http.jsonl の行にある id で step のリクエストを見つけられます。
system の URL が無い run は何にもヘッダを付けず、`observed.program_log` は現れません。

プログラムは、各行が扱うリクエストのヘッダを読んで、行にタグを付けます。
Rails は test 環境のログをファイルに書きます。
そこでプログラムはそのログを nukadoko が読む標準出力へ送らせ、各行にリクエストの `traceparent` のタグを付けます:

<!-- engine: neither -->
```ruby
# config/environments/test.rb
config.logger = ActiveSupport::TaggedLogging.logger($stdout) if ENV["RAILS_LOG_TO_STDOUT"].present?
config.log_tags = [ ->(request) { request.headers["traceparent"] } ]
```

プログラムの `env` は `RAILS_LOG_TO_STDOUT: "1"` を設定します(下を参照)。
nukadoko の `ready` の確認や `bin/rails test` からのリクエストのように `traceparent` を持たないリクエストには、タグが付きません。
Rails は空のタグを省くからです。
Node のサーバは、リクエストについて書く各行で同じことをします:

```js
const log = (req, text) => console.log(`[${req.headers.traceparent ?? "-"}] ${text}`);
```

OpenTelemetry が計装したサーバは、すでに `traceparent` を読みます。
id が行のテキストにあれば、形は何でも構いません。

計測は、16 の scenario を持ち 188 の step record を書く受け入れテストのスイートを持つ Rails アプリケーションで行いました。
どの step も、`localhost` の下の名前で開いた Chromium の page を通ります。
582 のリクエストが `traceparent` を運び、146 の step が少なくとも 1 つ送りました。
それらの step の切り出しは、各リクエストのすべての行を持ちました。
どの `Started` の行にも `Completed` の行があり、合わせて 8,223 行です。
遅れて届く行を待つのにかかったのは、run 全体で 1.7 s でした。
64 の step では待たず、中央値は 10 ms、最大は 50 ms です。
交互に続けて実行すると、run は 77.5 s と 79.3 s かかりました。
どのリクエストにもヘッダを付けず、Rails のログをファイルに書いた同じスイートでは 73.6 s と 74.4 s です。

この仕組みが届かないものを、1 つの一覧にまとめます:

- service worker のリクエストは `traceparent` を運びません。
  nukadoko が付けるのはページ自身のリクエストで、service worker はどのページとも別にリクエストを送るからです。
- Firefox と WebKit のページのリクエストも運ばず、Chromium のポップアップの最初のリクエストも運びません(上記)。
- DevTools のセッションが失敗した Chromium の page のリクエストも運びません。
  step はそれを `observed.unmeasured` で名指します(上記)。
- BeforeAll と AfterAll の hook のリクエストも運びません。
  これらの hook はどの境界の中でも実行されないからです。
  fixture の setup と teardown が `fetch`、`node:http`、`node:https` で送るリクエストも運びません。
  それらは step の本体の外で実行されます(「Records」を参照)。
- `port: "auto"` では、nukadoko は見つけた空きポートをプログラムの起動前に閉じます。
  そのポートで `ready` に答えるサーバが自分の起動したものであることは確かめません。
  その間にポートを取ったプロセスがあれば、そのプロセスが代わりに答えます。
  固定の `port` は、プログラムの起動前に確かめられます(「serve」を参照)。

### 実行イベント

nukadoko が serve するプログラムは、各リクエストの中で何をしたかを報告できます。
データベースの文、トランザクション、ジョブ、外への呼び出し、flag、エラーのそれぞれを、[docs/execution-events.ja.md](execution-events.ja.md) の行の形式で、操作ごとに 1 行で書きます。
そうすると各 step record は、自分のリクエストが引き起こした行を、ジョブを実行するプロセスも含めたプログラムのすべてのプロセスから持ち、自分の仕事のうちまだ終わりを報告していないものを述べます。
Then は、その数を claim にできます。
その claim はプログラムが書いた行の上で判定し、step のコードが返した値では判定しません(「実行イベントの数についての claim」を参照)。

プログラムは、そのファイルを `{events}` で名指します。
例では `EXECUTION_EVENTS` を使います。
本番でも同じ書き手がこの変数を読むからです。
名前はプログラムが決めます:

```ruby
# nukadoko.config.rb
Nukadoko.config(
  program: -> {
    {
      serve: { command: "ruby server.rb", ready: "/up" },
      env: { PORT: "{port}", EXECUTION_EVENTS: "{events}" },
    }
  },
)
```

```ts
// nukadoko.config.ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  program: () => ({
    serve: { command: "node server.js", ready: "/up" },
    env: { PORT: "{port}", EXECUTION_EVENTS: "{events}" },
  }),
});
```

- `{events}` は、nukadoko が system を起動するとき、最初の `prepare` のコマンドを実行する前に作る空のファイル `events.jsonl` の絶対パスです。
  そのファイルは、OS の一時ディレクトリの中の専用のディレクトリにあり、ディレクトリはモード 0700、ファイルはモード 0600 で作ります。
  run ディレクトリには決して置きません。
  プログラムは secret も含めてそのファイルに直接書き、run ディレクトリは CI がアップロードするものだからです。
  run ディレクトリに届くのは、行を redact した写しだけです。
  そのディレクトリは system が止まるとき、それより前に nukadoko が終わるときはそのときに消します。
- `{events}` を名指すサービスは、それぞれ自分のファイルを持ちます。
  2 つのサービスが 1 つのファイルに追記することはなく、行がどのサービスのものかは読んだファイルが決めるので、行が自分で名乗る必要はありません(「サービス」を参照)。
  名指さないサービスは、ほかのサービスが何を名指してもファイルを持ちません。
- nukadoko は、プログラムが名指さない変数を設定しません。
  どのサービスも `{events}` を名指さない system はファイルを持たず、その step record は `observed.events` を持ちません。
- nukadoko が serve しない system は、そのファイルを持ちません。
  `url` の system、`serve` も `url` も無い system、`build` のコマンドの `{events}` は、何かを実行する前に名前を挙げて拒否されます(「プレースホルダー」を参照)。
- step は `env` のほかの値を受け取りますが(「env」を参照)、値が `{events}` を名指す変数は受け取りません。
  step が始めるプロセスは step の環境変数を受け継ぐので、それらも同じです。
  step 自身のコードが追記した行はプログラムが書いた行として読まれ、claim は step が選んだ値をプログラムが知らせた値と取り違えるからです。
- `--concurrency` のもとでは親が各サービスのファイルを作り、各 worker が自分の step のためにそれらを読みます。

行は、その `trace` フィールドが持つ trace id の step のものです。
`trace` は形式が定めるとおりに読み、system の 8 文字で始まる `traceparent` か trace id だけのものです。
プログラムのログの規則(行のテキストの中で最初に現れるそうした id)は、ここでは使いません。
イベントの中の値も id を持てるからです。
形式の 1 行として読めない行はどの step のものでもないので、どの step のイベントもそこからデータを取りません。
そのテキストがプログラムのログの規則で step の trace id を持つとき、その step はそれを `unreadable` で数えます。
その行は、その step のどの行でもありえたからです。
よくあるのは、2 つの書き込みが継ぎ合わせた行です。

step は、プログラムのログと同じように各サービスのファイルを読みます(「trace context とプログラムのログ」を参照)。
待ちながら先へ読み、step が終わった時点と自分の最後の行のうち遅いほうから、どのファイルにも自分の行が 30 ms 届かなくなるまで、全部で 300 ms まで待ちます。
ファイルはまとめて読みます。
1 つのサービスへのリクエストが別のサービスに行を書かせることがあり、片方だけを読むと、もう片方の行がまだ来る途中なのに待つのをやめてしまうからです。
あるサービスの行は step record の隣の `events.<service>.jsonl` に入ります。
そこにある各行は、解析した行を step の secret で redact し(trace id はそのまま残します)、JSON として書き直したものです。
そのため、redact した値も JSON のままで、ファイルは読んだものをそのまま示します。
`observed.events` が、step に 1 つとサービスごとに 1 つ、それを数えます:

```json
"events": {
  "trace_id": "4bf92f3577b34da6a3ce929d0e0e4736",
  "stamped": 1,
  "services": {
    "shop": {
      "lines": 5,
      "file": "events.shop.jsonl",
      "kinds": { "db": 2, "job": 2, "request": 1 },
      "stamped": 1,
      "stamped_spans": ["00f067aa0ba902b7"],
      "unreadable": 0,
      "unowned": 0,
      "process_requests": 0
    },
    "billing": {
      "lines": 1,
      "file": "events.billing.jsonl",
      "kinds": { "request": 1 },
      "stamped": 0,
      "stamped_spans": [],
      "unreadable": 0,
      "unowned": 0,
      "process_requests": 0
    }
  },
  "process_spans": [],
  "whole": true,
  "open": []
}
```

- `trace_id` と `stamped` は、`observed.program_log` が持つものと同じです。
  step の trace id は 1 つで、`stamped` は step が system のどのサービスへ送ったものでも、`traceparent` を付けたリクエストの数です。
- `services` は、nukadoko がファイルを読むサービスごとに 1 つの要素を、プログラムがサービスを書く順に持ちます。
  step がリクエストを送ったサービスのうち、イベントを読まないもの(`url` のサービス、`{events}` を名指さないサービス)は `null` です。
  サービスが 1 つのプログラムは、`main` という 1 つの要素を持ちます。
- サービスの `stamped` は、step がそのサービスへ送ったリクエストの数、`stamped_spans` はその span id で、送った順に、全サービスで多くて 1000 個です。
  あとで record を読むとき、それぞれのリクエストをその `request` の行と突き合わせられます。
- `lines` は、step の record を書いたときにそのサービスのファイルでその trace id を持っていた、読める行の数です。
- `file` は、`lines` が 0 のとき `null` です。
- `kinds` は、それらの行を `kind` ごとに数えます。
  書き手自身の `x_` の種類、形式が定めない種類、あとの版の行は、どれも行が名指す種類で数えます。
- `unreadable` は、そのサービスのファイルで、テキストがその trace id を持ち、読めなかった行の数です。
- `unowned` は、そのサービスを読む途中で通り過ぎた読める行のうち、trace がどの step のものでもない行の数です。
  `ready` の確認や BeforeAll の hook のリクエストのように nukadoko が `traceparent` を付けなかったリクエストや、プログラムが自分で作った trace です。
- `process_spans` は、step の `runCommand` のプロセスが受け取った `TRACEPARENT` の値の span id で(「trace context とプログラムのログ」を参照)、多くて 1000 個です。
  各サービスの `process_requests` は、そのどれかを持つそのサービスの `request` の行の数です。
  プロセスが、受け取った値を付けてそのサービスへ送ったリクエストです。
  それらは step の行です。
  プロセスはいくつリクエストを送ってもよく、1 つも送らなくてもよいので、`whole` はそのどれもリクエストに対応させません。
  それらに上限を与えるのは、プロセスが終わることです(下の `processes-unbounded`)。
- `mcp_spans` は、step が `params._meta` に nukadoko の `traceparent` を入れて送った MCP の呼び出しの span id で(「MCP の呼び出し」を参照)、多くて 1000 個です。
  1 つも無いときは現れません。
  HTTP で system へ送った呼び出しは、同じ span id で `traceparent` を付けたリクエストとして出ていくので、その span は `stamped_spans` にもあり、その `request` の行が呼び出しを閉じます。
  ほかの道で送った呼び出しには、それを閉じる行がありません(下の `mcp-unbounded`)。
- `whole` と `open` は、すべてのサービスの行にわたって、step に 1 つの答えです。
  trace は 1 本で、ファイルが複数あるだけだからです。
  別のサービスが渡したリクエストのためにあるサービスが書いた行も、同じ trace id を持つので、ほかの行と同じようにここで数えます。
- `whole` は、step が `traceparent` を付けたリクエストを少なくとも 1 つ送るか、`runCommand` のプロセスを走らせるか、MCP の呼び出しを送り、送った MCP の呼び出しのそれぞれが `traceparent` を付けたリクエストとして出ていき、走らせたプロセスのそれぞれがプロセスグループのプロセスを 1 つも残さずに終わり(`"group": "ended"`、「Records」を参照)、step がリクエストを送ったサービスのそれぞれのイベントを nukadoko が読み、付けたリクエストのそれぞれがそのサービスのファイルに自分の `request` の行を持ち(step が送った span id で対応させ、trace id だけの行は、それを書いたサービスの 1 つのリクエストとして数えます)、trace の中で積んだジョブのそれぞれが、それを積んだサービスのファイルで `enqueue` の行と少なくとも同じ数の `perform` の行を持ち、trace の行に読めないものが無く、各サービスの行がそのファイルに収まり、どのファイルも置き換えられなかったとき `true` です。
- `open` は、`whole` が `false` である理由を、欠けを示す語 1 つずつで、この順に挙げます。
  サービスに関わる欠けは、その `service` を持ちます。
  同じ欠けの 2 つのサービスは 2 つの要素になり、サービス名の順に並びます:
  - `no-requests`: step が system へ `traceparent` を付けたリクエストを 1 つも送らず、`runCommand` のプロセスも 1 つも走らせず、MCP の呼び出しも 1 つも送りませんでした。
    行が終わりを知らせる仕事を引き起こしておらず、何の仕事も引き起こさなかったと言える行もありません。
    ページを読むだけの Then がよくある例です。
  - `processes-unbounded`: step が走らせた `runCommand` のプロセスが、まだ system へリクエストを送るかもしれません。
    step の record を作ったときにまだ動いていたか、プロセスグループのプロセスを動かしたまま残したか(`"group": "running"`)、nukadoko がプロセスグループを見られない Windows で動いたかのどれかです。
    プログラムは system へいくつリクエストを送ってもよく、1 つも送らなくてもよいので、そのすべてが行を書いたと言える数がありません。
    step が自分でも `traceparent` を付けたリクエストを送ったかどうかに関わらず、そうです。
  - `calls` を伴う `mcp-unbounded`: step の MCP の呼び出しのうち、その数が、終わりを知らせる行の無い道でサーバに届きました。
    stdio か、system とは別のオリジンへの HTTP です。
    サーバはそうした呼び出しのためにまだ仕事をしているかもしれず、そのために system へいくつリクエストを送ってもかまいません。
  - `service` を伴う `service-unrecorded`: step はそのサービスへリクエストを送りましたが、nukadoko はそのサービスの実行イベントを 1 つも読みません。
    そのサービスが `{events}` を名指さないか、`url` で動いているからです。
    そのサービスの仕事がどこで終わったかを言う行がありません。
  - `service` を伴う `no-lines`: step はそのサービスへのリクエストに `traceparent` を付けましたが、そのサービスのファイルにその trace id を持つ行がありません。
    書き手が無い、変数が違う、行が遅れた、のどれかです。
  - `service` と `requests` を伴う `request-unreported`: step がそのサービスへ `traceparent` を付けて送ったリクエストのうち、その数が `request` の行を持ちません。
  - `service` と `job_ids` を伴う `jobs-pending`: そのサービスが trace の中で積んだジョブのうち、`perform` の行が `enqueue` の行より少ないものです。
    enqueue と perform は(サービス, `job_id`)ごとに突き合わせるので、あるサービスが積んで別のサービスが perform したジョブは積まれたままになります。
    `job_id` はプログラム自身のもので、2 つのサービスがそれぞれ同じ id を持てるからです。
  - `service` と `lines` を伴う `unreadable`: そのサービスの `unreadable` が持つ数です。
  - `service` を伴う `truncated`: そのサービスの step の行が 16 MiB を超え、そのファイルはその初めのほうを持ちます。
  - `service` を伴う `file-replaced`: system が動いているあいだにそのサービスのファイルが置き換えられたか短くなり、そのあとは何も読んでいません。

`whole: false` は、それ以上何も起きなかったとは決して言いません。
プログラムの仕事がまだ続いているか、行が失われたかもしれず、`open` がどちらかを言います。
system へ何も送らず、`runCommand` のプロセスも走らせず、MCP の呼び出しも送らなかった step は、決してそろいません。
その step が何の仕事も引き起こさなかったと言える行が無いからです。
`runCommand` のプロセスを走らせた step は、走らせたプロセスのそれぞれが終わり、そのプロセスグループにプロセスが 1 つも残っていなければそろいます。
そのプロセスが始めたものは、もう新しいリクエストを送れません。
そして step の切り出しは、そのプロセスが送ったリクエストの行を、`traceparent` を付けたリクエストの行と同じように待ってあります(「trace context とプログラムのログ」を参照)。
デーモンが `setsid` でするように、自分のプロセスグループを離れたプロセスは見えません。
そのプロセスがあとでした仕事が step の trace で書いた行は、step の `events-late.<service>.jsonl` に入ります。
その行が届く前に step の行を数えた claim は、system が止まったときに見つかります(下の `after_system_stop`)。

record を書いたあとに届いた step の行も、その step のものです。
ストリームした本文のあとにプログラムが書くリクエストの行や、あとで perform するジョブの行です。
record は書き直しません。
system が止まるとき、プログラムが止まったあとに、各サービスのファイル全体を 1 回読んでそうした行を step record の隣の `events-late.<service>.jsonl` に、同じように redact して書きます。
`run.json` の step は `"events_late"` を持ち、遅れた行があるサービスごとに 1 つの要素が `{ "lines", "file" }` で、16 MiB を超えたときは `"truncated": true` も持ちます。
run サマリは「What this run does not show」のその step の `after-record` の要素でその行たちを名指し、`nuka do` は stderr の `events-late` の注記と、system が止まったあとに書く自身の record の `events_late` で、それぞれのファイルを名指します。

同じ 1 回の読みで、各サービスのファイルの写し `systems/<environment>/<service>/events.jsonl` も、そのサービスの `program.log` の隣に書きます。
各行は同じように redact し、読めなかった行は redact したテキストのまま残します。
そしてファイルを数えて `run.json` のそのサービスの要素に書きます:

```json
"events": { "file": "systems/default/main/events.jsonl", "lines": 18, "owned": 15, "late": 1, "unowned": 1, "unreadable": 2, "undefined_kinds": {} }
```

- `lines` はファイルのすべての行の数です。
  `owned` は system の trace id を持つ読める行、`late` はそのうち step の record のあとに届いた行、`unowned` はそれを持たない読める行、`unreadable` は読めなかった行の数です。
  `undefined_kinds` は、形式が定めない種類の行を種類ごとに数えます。
- `file` は、写しを書けなかったとき `null` です。

プログラムが 1 行も書かなかったとき、またはどの step record も持たない行をファイルが持つとき、サービスは `run.json` の `limits` と run サマリの「What this run does not show」に `unrecorded-events` の要素を持ちます。
要素はサービスごとに 1 つで、サービスが 2 つ以上の system では、それぞれの要素がサービスを名指します。
遅れた行はその step 自身の要素が名指し、サービスの要素が名指すのは基点の木か old の木の system のときだけです:

```text
- **The program's execution events** (`unrecorded-events`, 1): what of them no step's record holds
  - system default, service shop: 2 lines are not one readable line of the format; the whole file is in `systems/default/shop/events.jsonl`
```

```text
  - system default: the program wrote no line to the file `{events}` names, so no step's record has an event
```

`url` の system には、nukadoko が読めるファイルがありません。
各 step の `observed.events` は `null` で、`run.json` の各サービスの `events` も `null` です。
その要素はこう言います:

```text
  - system staging: not read, since the program runs at https://staging.acme.example, which nukadoko did not start
```

同じ 1 回の読みで、各 step の実行経路も数えます。
実行経路は、step の trace の行が言うプログラムのしたことを、行がしたことごとに、それより細かくせずに数えたものです。
step の record のあとに届いた行も、record の中の行と同じように数えます。
`run.json` の step は、それを `events_late` の隣の `path` に持ちます。
形式の例([docs/execution-events.ja.md](execution-events.ja.md) の「例」)のリクエストの実行経路はこうです:

```json
"path": {
  "requests": [{ "service": "main", "method": "POST", "route": "/rooms/:room_id/scores", "status": 303 }],
  "entries": [
    { "kind": "db", "service": "main", "table": "rankings", "op": "update", "count": 1 },
    { "kind": "db", "service": "main", "table": "scores", "op": "insert", "count": 1 },
    { "kind": "job", "service": "main", "name": "ScoreRecalcJob", "phase": "enqueue", "count": 1 },
    { "kind": "job", "service": "main", "name": "ScoreRecalcJob", "phase": "perform", "count": 1 },
    { "kind": "flag", "service": "main", "name": "score_input_slider", "side": "off", "count": 1, "gates": ["boolean"] }
  ],
  "maybe": 0,
  "open": []
}
```

- `requests` は、各 `request` の行を報告した `service` と、その `method`、`route`、`status` を持ちます。
  順は step がリクエストを送った順(その span の `stamped_spans` での位置)で、そのあとに、trace id だけの行と、step の `runCommand` のプロセスのリクエストが、届いた順に続きます。
- `entries` は、ほかの行を、それを持っていたサービスと、その種類が残すフィールドごとに数えます。
  種類の順はこうです: `error` は `class` と `handled`、`db` は `table` と `op`、`http` は `method`、`origin`、`path`、`status`、`job` は `name` と `phase`、`flag` は `name` と `side` で数えます。
  `flag` は、行が名指した `gate` を、`flags` のセルと同じように `gates` に持ちます。
  同じ種類の中では、サービスを先に、値の順に並びます。
  そのため、あるサービスのデータベースへの書き込みは別のサービスへの書き込みとは別の項目になり、サービスが渡したリクエストは、それを処理したところで数えます。
  system が複数のサービスを動かせるようになる前に書かれた record の項目は `service` を持たず、`service` の無い鍵は、`service` を持つ鍵と同じ鍵には決してなりません。
- 実行経路は、データベースの読み取り、`tx` の行、行の id、`actor` を持ちません。
  読み取りは、今のところ入れません。
  クエリの数はキャッシュのたびに動くので、ほかに何も変わらなくても、同じ受け入れ基準の 2 回の実行の間で違ってしまうからです。
  実行経路はコミットの状態も読まないので、ロールバックした書き込みも書いたものとして数えます。
- 書き込んだサービスのテーブルの一覧が記帳か基盤を持つとするテーブルへの書き込みも、実行経路は持ちます。
  その `db` の項目は、それを `holds` で言います: `{ "kind": "db", "service": "main", "table": "events", "op": "insert", "count": 1, "holds": "bookkeeping" }`。
  そうした書き込みを扱う文はありませんが、そのテーブルを読むほかの読み手は扱うかもしれません(「テーブルが持つもの」を参照)。
  各サービスの一覧は自分の行にだけ印を付けるので、同じ名前のテーブルを持つ 2 つのサービスが、違うものを持っていてもかまいません。
- `maybe` は、trace の行のうち、どの行でもありうる行を数えます。
  読めずテキストに trace id を持つ行、形式が定めない種類の行、あとの版の行です。
  書き手自身の `x_` の種類は数えません。
- `open` は、`observed.events.open` の規則で trace の欠けを名指します。
  system が止まったときに各サービスのファイルにあったすべての行で決めるので、step の record のあとに perform したジョブは、もう欠けになりません。
- system のどのサービスにも実行イベントのファイルが無いとき、また step が走らなかったとき、step は `path` を持ちません。

head の step の実行経路の flag の項目から、`run.json` の `flags` を作り、サービスと flag と側の組ごとに 1 つの要素にします。
flag を全員に有効にするかを決める読み手が、どの受け入れ基準がそれぞれの側で走り、その行が何になったかを見つけられるようにするためです:

```json
"flags": [
  {
    "service": "main",
    "name": "quick_reorder",
    "side": "on",
    "criteria": [
      {
        "feature": "features/orders.feature",
        "line": 7,
        "name": "a customer the switch was turned on for sees the reorder button",
        "verdict": "held",
        "cells": [
          { "environment": "reorder-off", "role": "required", "outcome": "pass", "gates": ["actor"] },
          { "environment": "reorder-on", "role": "required", "outcome": "pass", "gates": ["boolean"] }
        ]
      }
    ],
    "counts": { "held": 1, "proven": 0, "failed": 0, "unproven": 0, "moved": 0, "controls": 0 }
  }
]
```

- 側(`side`)は各行が名指すもので、environment の `conditions` では決してありません。
  condition は宣言で、scenario は off と宣言した system の中で 1 人にだけ flag を有効にできるからです。
  step が両方の側を評価した実行は、上の例のように、その受け入れ基準を両方の要素に入れます。
- head の step の行が名指す `service`、`name`、`side` の組ごとに 1 つの要素があり、サービス、名前、側の順に並びます。
  同じ名前の flag を評価する 2 つのサービスは 2 つの要素です。
  プログラムはそれぞれ自分の切り替えを持ち、それを有効にしようとしている読み手は、1 つのサービスについて読んでいるからです。
  `service` は行を持っていたサービスで、system が複数のサービスを動かせるようになる前に書かれた record から読んだ要素にはありません。
  どの行も flag を名指さないとき、`flags` はありません。
  そのため、flag を報告しないプログラムの run は、以前と同じに読めます。
- head の system がプログラムの flag の一覧を読むと(「一覧」を参照)、一覧が宣言するすべての側も、その一覧を持つ primary のサービスのもとで要素を持ちます。
  どの受け入れ基準も評価しなかった側の要素には `criteria` がありません。
  そのため読む人は、どの step も届かなかった側を、届いた側と並べて見つけられます。
  このとき各要素は `listed_in` を持ち、一覧がその側を宣言する各 environment を run の順に名指します。
  行が名指し、どの一覧も宣言しない側では、これは空です。
  flag の一覧を 1 つも読まなかったときは、どの要素も `listed_in` を持たず、要素は行が名指したものだけです。
- `only_side_evaluated: true` は、受け入れ基準が flag のほかの側を評価しなかったとき、その 1 つの側の要素に付きます。
  flag を有効にしようとしている人は、一覧がほかの側を宣言するかどうかにかかわらず、ほかの側が一度も実行されなかったことを知ります。
- `criteria` は、head の実行がその側で flag を評価した受け入れ基準を、断定の表の行の順に持ちます。
  それぞれは行の `verdict` と、その実行が属するセルを、表の列の順に持ちます。
  各セルは、表が持つとおりの `environment`、`role`、`outcome`、`line` と、`gates` を持ちます。
  `gates` は、そのセルの行が名指した `gate` のそれぞれで、形式の語が先に並び、ゲートを名指さなかった行は `null` です。
  ゲートは要素に分けず、セルの中に並べます。
  1 つの flag と側が、1 つの要素のままであるようにするためです。
- `counts` は受け入れ基準を `verdict` ごとに数え、どの受け入れ基準も 1 回だけ数えます。
  受け入れ基準をその断定で数えるのは、その側のセルのどれかが `required` のときだけです。
  その側で対照のセルにしか現れない受け入れ基準は、`controls` で数えます。
  その断定は、別の側の必須のセルが出したものだからです。
  対照のセルは成否とともに並び、表が読むとおりに読めます。
  `broke` の対照は、決して証明になりません。
  断定は、すべてのセルにわたる行の断定です。
  そのため、別の側で必須のセルが失敗した受け入れ基準は、この側でも `failed` と読めます。
- 要素は証跡で、flag についての断定ではありません。
  nukadoko は、flag を有効にしてよいかを言いません。
  `name` と `side` は行そのものの語です。
  そのため読み手は、プログラムが動く場所で同じ flag について記録するものと、この 2 つの値で要素を突き合わせます。
- `url` の system は要素を生みません。
  nukadoko はその行を 1 つも読まないからです。
  hook のリクエストが引き起こした行も要素を生みません。
  どの step の trace id も持たないからです。
  `--base` のもとでの base と old の system の実行も、要素を生みません。
  そのセルは、表がすでに読んでいるからです。
  消えた受け入れ基準も、実行が無いので要素を生みません。

run サマリは、各要素に「Flags」の下の 1 行を付けます。
サービスを名指すのは要素が 2 つ以上のサービスを名指すときだけで、サービスが 1 つのプログラムと、1 つのサービスだけが flag を報告した run は、以前と同じに読めます:

```text
- `quick_reorder` `on`, 5 criteria: 3 held, 1 proven, 1 failed; gates `boolean`, `actor`
```

```text
- service `shop` `quick_reorder` `on`, 5 criteria: 3 held, 1 proven, 1 failed; gates `boolean`, `actor`
```

run は、各受け入れ基準の 2 つの側の step の実行経路を比べます。
変更を全員に有効にしようとする人が、もう一方の側でプログラムが何を違うふうにしたかを読めるようにするためです。
`nuka run --base` のもとでは、各 environment の base の system と head の system が組になり、base の system がそこで走らせた行を比べます。
両方のプログラムのサービスが `{events}` を名指すなら、それはそこで head のセルが required で走ったすべての行です(「断定」を参照)。
組の鍵はサービスを持つので、片方の側でだけイベントを書くサービスは自分の鍵すべてが違いとして現れ、側のあいだで名前が変わったサービスは、1 つ消えて 1 つ増えたものとして読めます。
また、run の 2 つの environment が宣言する `conditions` がちょうど 1 つの condition だけ違うとき、その 2 つが組になります。
`run.json` の `paths` は、組ごとに 1 つの要素を持ち、基点との組が先に来ます:

```json
"paths": [
  {
    "between": { "kind": "base" },
    "a": { "system": "base", "environment": "reorder-on" },
    "b": { "system": "head", "environment": "reorder-on" },
    "unread": null,
    "counts": { "changed": 2, "open": 0, "same_so_far": 0, "marked_only": 0, "same": 0, "not_compared": 0 },
    "criteria": [
      {
        "feature": "features/orders.feature", "line": 3, "name": "a room page reads the room", "result": "changed", "explained_by": null,
        "a": { "scenario_record_id": "scn-20261029-225441-w8hc", "outcome": "pass" },
        "b": { "scenario_record_id": "scn-20261029-225435-t3mv", "outcome": "pass" },
        "steps": [
          { "line": 4, "text": "the client gets \"/rooms/7\"", "ran": "both", "gaps": { "a": [], "b": [] }, "open": [],
            "changed": [{ "kind": "error", "class": "CacheMiss", "handled": true, "a": { "at_least": 0, "at_most": 0 }, "b": { "at_least": 1, "at_most": 1 } }] }
        ]
      },
      {
        "feature": "features/orders.feature", "line": 6, "name": "a score is placed", "result": "changed", "explained_by": "criterion_change",
        "a": { "scenario_record_id": "scn-20261029-225440-n2kq", "outcome": "pass" },
        "b": { "scenario_record_id": "scn-20261029-225436-c7rd", "outcome": "pass" },
        "steps": [
          { "line": 7, "text": "the client posts to \"/scores\"", "ran": "both", "gaps": { "a": [], "b": [] }, "open": [],
            "changed": [{ "kind": "db", "table": "audit_log", "op": "insert", "a": { "at_least": 0, "at_most": 0 }, "b": { "at_least": 1, "at_most": 1 } }] }
        ]
      }
    ],
    "not_compared": []
  },
  {
    "between": { "kind": "condition", "name": "quick_reorder", "a": false, "b": true },
    "a": { "system": "head", "environment": "reorder-off" },
    "b": { "system": "head", "environment": "reorder-on" },
    "unread": null,
    "counts": { "changed": 1, "open": 0, "same_so_far": 1, "marked_only": 1, "same": 4, "not_compared": 0 },
    "criteria": [
      {
        "feature": "features/orders.feature", "line": 18, "name": "a reorder goes through", "result": "changed",
        "a": { "scenario_record_id": "scn-20261029-211959-i4q4", "outcome": "broke", "line": 19 },
        "b": { "scenario_record_id": "scn-20261029-212001-me8v", "outcome": "pass" },
        "steps": [
          { "line": 19, "text": "customer \"kim\" reorders order 7", "ran": "both", "gaps": { "a": [], "b": [] }, "open": [],
            "changed": [
              { "kind": "request", "method": "POST", "route": "/reorders", "status": 201, "a": { "at_least": 0, "at_most": 0 }, "b": { "at_least": 1, "at_most": 1 } },
              { "kind": "request", "method": "POST", "route": "/reorders", "status": 403, "a": { "at_least": 1, "at_most": 1 }, "b": { "at_least": 0, "at_most": 0 } }
            ] },
          { "line": 20, "text": "the client posts to \"/scores\"", "ran": "b" }
        ]
      }
    ],
    "not_compared": []
  }
]
```

- `between` は、2 つの側が何で違うかを名指します。
  `{ "kind": "base" }` では、a 側は environment の base の system で、b 側はその head の system です。
  base の system はほかの行を走らせないので、基点との組は、その environment での head のセルが required で走った行を比べます。
  `{ "kind": "condition" }` は、違う 1 つの condition と、a 側と b 側での値を名指します。
  a 側は、もう一方が `true` のときにそれが `false` か宣言されていない(`null`)environment で、そうでなければ `environments` で先に来るほうです。
- 2 つの側はどちらも、1 つの feature ファイルから head の pickle を実行します。
  base の system の tree は head の features ディレクトリを持つからです。
  そのため、step はその行で揃えます。
  old の system は基点の feature ファイルを走らせるので、側にはなりません。
  `--repeat` と証明の実行は実行を増やすので、a 側と b 側は、それぞれそのセルの最初の実行から読みます。
  受け入れ基準の `a` と `b` は、その実行と、そのセルの `outcome` と `line` を名指します。
  base が実行経路のためだけに走らせた行では、セルの代わりにその `for_paths` を名指します。
- a 側と b 側の数は、それぞれ範囲です。
  実行経路に欠けが無い step では `[n, n + maybe]`、欠けがあれば `[n, 上限なし]` です。
  形式の 2 つの事実が、それを狭めます。
  リクエストの行はそのリクエスト自身の仕事のあとに書かれるので、欠けが `jobs-pending` だけなら、リクエストの行はすべてそろっていて、リクエストの数には上限があります。
  system に何も送らず行も 1 つも無い step の実行経路は、ちょうど空です。
  flag は、見えたか見えなかったかで数えます。
- 2 つの数は、どちらもちょうどの数で等しいとき同じで、範囲が重なりえないとき `changed`、それ以外は `open` です。
  そのため、欠けた行がまだ届きうる数は変化として読まれず、欠けた行が届きえない数は変化として読まれます。
  `gaps` は、その step での a 側と b 側の欠けを名指します。
  どちらかの側の項目が印を付けたテーブルでの違いは、その項目の `holds` を持ちます。
- 受け入れ基準の `result` は、`holds` を持つ違いを除いたすべての違いを読みます。
  step に変わった項目があるか、片側だけで走った step があれば `changed`、違いがすべて `open` なら `open`、違いが `holds` を持つものだけなら `marked_only`、それ以外は `same` です。
  そのため、どの文も扱わないものを理由に受け入れ基準が読み手の最初に示されることはなく、記帳が違う受け入れ基準が `same` になることもありません。
  開いた数がどれも a 側と b 側で同じ範囲で、各 step の欠けを示す語も両側で同じなら、`open` の受け入れ基準は代わりに `same_so_far` です。
  run が見たものに違いはありませんが、欠けた行がまだ違いを生みえます。
  `counts` は `result` ごとに別に数えます。
  `ran: "a"` の step は、b 側の実行がその前に止まったので、a 側だけで走りました(`"b"` はその逆です)。
  その step がしたことは、その step 自身の `path` にあります。
  `steps` は違いのある step だけを持ち、`same` の受け入れ基準は持ちません。
- 基点と比べるとき、`changed` の受け入れ基準は、その違いを説明するもの `explained_by` を持ちます。
  `intent` は、変更の意図のいずれかの行が、その違いのすべてを宣言していることです。
  そうした違いはそれぞれ、その行を `intent` に名指します(「変更の意図」を参照)。
  `criterion_change` は、受け入れ基準が `new` か `changed` であることです。
  人は変更とともにその新しい文を承認し、その文が、変更に何をさせるつもりかを言います。
  `null` は、受け入れ基準が `unchanged` で、それが違うことをしたことを意図のどの行も宣言していないことです。
  そのため、変更が宣言したもののどれも、それを求めていません。
  それは、文で言わずに作者が意図した変化か、回帰のどちらかです。
  受け入れ基準がすべて `unchanged` のままのリファクタには、1 つもあってはなりません。
  このフィールドを持つのは `changed` の受け入れ基準だけです。
  `open` のものはまだ同じと読めるかもしれず、`marked_only` のものはどの文も扱わないところだけが違うからです。
  environment の組は、2 つの側のあいだでどの文も変わっていないので、このフィールドを持ちません。
- flag の側は、environment の組が切り替えるもので、変化ではありません。
  そのため、そこでは `flag` の項目を比べず、サマリの見出しが condition を名指します。
  基点と比べるときは、flag の側はプログラムがしたことなので、側が変わった flag はほかと同じ違いです。
- `not_compared` は、比べなかった受け入れ基準を、`did not run in reorder-off` のような理由とともに名指します。
  base の system が走らせなかった行の理由は `did not run at the base` です。
- `unread` は、組のどの受け入れ基準も比べなかった理由を言います。
  nukadoko が実行イベントを読まない `url` の system が一方の側にある場合などです。
  基点との組では、`the base's program file names no {events}, so the base system wrote no execution events` もそうで、レビューする変更が `{events}` を加えるものなら、これが普通の理由です。
  どの行もそこで走らなかったので base の system が始まらなかった environment では、組の各受け入れ基準が `did not run at the base` になります。
  2 つの system がどちらも実行イベントを読まなかった組は要素にならず、比べた組が無いとき `paths` はありません。
- 比較は証拠であって判定ではなく、変更が意図を宣言するまでは(下を参照)、どの finding もそれで止めません。
  `run.json` 自身のフィールドだけを読むので、`run.json` だけからもう一度同じ比較ができます。

run サマリは、「Removed criteria」のあとの「Changed paths」の下で、environment の各組に見出しを付け、基点との組にはまとめて 1 つの見出し `base → head` を付けます。
各見出しは数の行を持ちます。
数の行は、受け入れ基準を、いちばん多くを言うところでの結果として 1 回だけ数えます。
そして、実行経路が変わったか `open` の受け入れ基準を、見出しごとに 20 まで並べます。
`base → head` の下では、いくつかの environment で同じ行を持つ受け入れ基準は、それらを名指して 1 回だけ並べます。
側が変わった flag は、``flags `quick_reorder` `off` → `on` ``のように 1 つの違いとして読みます。
`base → head` の下では、2 つ目の行が、比べた `unchanged` の受け入れ基準を、いちばん多くを言うところでの結果として 1 回ずつ数えます。
どれも `same` なら、その行は `Each of the 2 unchanged criteria compared did the same at the base and at head.` のようにそう言います。
リファクタの読み手が探すのはこの文です。
並べる受け入れ基準は 4 つの群に分かれ、それぞれ専用の 1 行の下に、次の順で並びます。
変わった `unchanged` の受け入れ基準(`explained_by: null`)、違いを意図が宣言している受け入れ基準、変わった `new` か `changed` の受け入れ基準、違うかもしれないもの(`open` と今のところ同じもの)の順です。
意図の行が宣言する違いは、`(intent row 1)` のようにその行で終わります。
そのため、feature ファイルのどこも説明しないものを最初に読み、人が新しい文を承認するものはそれと分けて読みます。
受け入れ基準の順は、変わった項目と、片側だけで走った step がしたことのうち、いちばん上の種類で決めます。
種類の順は errors、writes、outgoing calls、jobs、requests、flags、書き手自身の種類で、そのあとは表の順です。
今のところ同じ受け入れ基準は最後に来て、両側に共通の欠けを示す語を名指す 1 行になります。
読み手が最初にそこへ向かわないようにするためです。
`holds` を持つ違いは、受け入れ基準の行に入らず、その順も決めません。
一覧のあとに、そうした違いを持つ受け入れ基準を、専用の 1 行の下に表の順で、見出しごとに 20 まで、もう一度並べます。
各違いはそのテーブルが持つものを添え、違いがそこにしか無い受け入れ基準は `different only in bookkeeping or infrastructure writes` として数えます:

```text
### base → head

2 criteria compared: 2 changed.
Of the 1 unchanged criterion compared, 1 changed.

Unchanged criteria that did something else at head, which nothing in the feature files asks for:

- `features/orders.feature:3` a room page reads the room, in `reorder-off`, `reorder-on`
  - line 4 `the client gets "/rooms/7"`: errors `CacheMiss` handled 0 → 1

New or changed criteria, whose new sentences account for what they do differently:

- `features/orders.feature:6` a score is placed, in `reorder-off`, `reorder-on`
  - line 7 `the client posts to "/scores"`: writes `audit_log` insert 0 → 1

### `reorder-off` → `reorder-on` (`quick_reorder` false → true)

7 criteria compared: 1 changed, 1 the same so far, 1 different only in bookkeeping or infrastructure writes, 4 the same.

- `features/orders.feature:18` a reorder goes through
  - line 19 `customer "kim" reorders order 7`: requests `POST /reorders` 403 → 201
  - line 20 ran only in `reorder-on`, since `reorder-off` stopped at line 19 (`broke@19`): 2 writes, 2 jobs, 1 request
- `features/orders.feature:10` a parked score is placed: the same so far, with `jobs-pending` on both sides

Bookkeeping and infrastructure writes that differ, which no sentence is about, though another reader of those tables may be:

- `features/orders.feature:3` a room page reads the room
  - line 4 `the client gets "/rooms/7"`: writes `events` insert 1 → 2 (bookkeeping)
```

この仕組みが届かないものを、1 つの一覧にまとめます:

- step 自身のコードがファイルに書いた行は、プログラムのものとして読まれます。
  step が受け取るものは、どれもそのファイルを名指しません。
  しかしファイルはOS の一時ディレクトリにあり、そこでそれを見つけた step は見分けられません。
- step が読み込んだページが、その step が返ったあとに送るリクエストは、次の step の trace id を運びます。
  そのため、その行は次の step のものになります。
- `url` の system と、`{events}` が名指すファイルではない場所に行を書くプログラムには届きません。
- system が止まったあとにプログラムのプロセスが書く行(止めたあとも残る、ジョブを実行するプロセスなど)は、どのファイルにも入りません。
  止めるときの読みはもうファイルを読み終えていて、ファイルは消されるからです。
- あるサービスが積んで別のサービスが perform したジョブは、積まれたままになります。
  enqueue と perform はサービスごとに突き合わせ、`job_id` はプログラム自身のもので、2 つのサービスがそれぞれ同じ id を持てるからです。
- サマリの「Changed paths」の行は、項目をプログラム自身の語で、サービスを付けずに名指します。
  そのため、同じ名前のテーブルに書き込む 2 つのサービスは、そこでは同じに読めます。
  サービスは `run.json` の鍵が名指します。
- 変更の意図は、行を実行経路が残すフィールドで絞り、サービスでは絞りません。
  そのため、あるサービスのテーブルへの書き込みについての行は、別のサービスの同じ名前のテーブルへの書き込みも数えます。
- 実行経路は、各行がしたことを数え、それより細かくはしません。
  読み取り、行の id、actor、書き込みが永続したか、書き込みがどこで走ったか(リクエストの中かジョブの中か)、数を超えたリクエストの順は数えません。
  書き手自身の種類(`x_decision`)は、変更の意図がそのフィールドを名指さない限り、種類だけで数えます。
  外へ出す呼び出しのループバックのホストの `origin` は、ポートを除いて保ちます。
  ポートはテストの run が走りながら選ぶからです。
  実行経路の比較は、`--repeat` の下で a 側や b 側の実行どうしが食い違っても、それぞれをそのセルの最初の実行から読みます。
- 基点と比べるとき、プログラムが `{events}` を名指さず、ある environment でどの行も走らせなかった基点は、それを言う記録を残しません。
  そのため、そこでの受け入れ基準は基点で走らなかったものとして読まれます。

#### 変更の意図

`unchanged` の受け入れ基準の違いは、文で言わずに作者が意図した変化か、回帰のどちらかで、比較だけではどちらかを言えません。
そこで変更は、判定される作業より前に、何を違うようにするつもりかを、リポジトリの最上位の `INTENT.md` で宣言できます。
これは対象 × 観測 × 前 → 後 の Markdown の表 1 つで、各セルは実行イベントの書式の言葉で書きます。
書式は [docs/intent.ja.md](intent.ja.md) にあります。
アプリケーション自身がすべての契約の決定を比べるツールのような、nukadoko ではないツールも、自分が作る行に対して同じファイルを読めるように書いてあります。

```markdown
| Target | Observation | Before | After |
| --- | --- | --- | --- |
| x_result.reason=plan:team x_result.seats>=10 | x_decision x_result.features | ["projects","sso"] | ["projects","sso","audit_log"] |
| @overage | http method=POST path=/usage_records | 0 | 1 |
| | x_decision x_result | | |
```

`nuka run --base <ref>` は、head の作業ツリーにあるファイルを、そのテキストが ref のものと違うときに読みます。
基点が同じテキストで持つファイルは、前の変更の意図だからです。
そのとき `run.json` の `intent` が、各行の結果を言います:

```json
"intent": {
  "file": "INTENT.md",
  "declared_in": { "commit": "dbb15c8abd7b1e0c4f2a9d6e8b3c5a7f0e1d2c3b", "subject": "Declare the intent: team with 10+ seats gets the audit log", "first": true },
  "changed_after": [],
  "uncommitted": false,
  "problems": [],
  "rows": [
    { "row": 1, "line": 7, "target": "x_result.reason=plan:team x_result.seats>=10", "observation": "x_decision x_result.features",
      "before": "[\"projects\",\"sso\"]", "after": "[\"projects\",\"sso\",\"audit_log\"]", "result": "not_happening",
      "as_intended": [{ "feature": "features/entitlements.feature", "line": 11 }],
      "not_happening": [{ "feature": "features/entitlements.feature", "line": 7 }] }
  ]
}
```

- `declared_in` は、ref のあとでそのファイルを書いた最初のコミットです。
  `first` は、それが変更の最初のコミット、つまり判定される作業より前かを言います。
  `changed_after` は、そのあとファイルを変えた各コミットを名指します。
  意図の変化そのものも、レビューする人が承認するものだからです。
  作業ツリーだけがファイルを持つとき `declared_in` は `null` で、`uncommitted` は作業ツリーのファイルが HEAD のものと違うことを言います。
- 行は、対象が名指す tag をすべて持つ、比べた受け入れ基準に向きます。
  対象か、値の無いフィールドが行の値を読むときは、どちらかの側の step がそうした行を持つ受け入れ基準に向きます。
  基点との組の比較で、行は、そのとおりに動いた違いを宣言します。
  数なら `before` から `after` へ動いたこと、値の無いフィールドなら、1 つの step の中で `before` を持っていた行が去り、`after` を持つ行が同じ数だけ来たことです。
  前と後がどちらも空の行は、違いを宣言しません。
  観測するものが変わらないと言う行です。
- 行は、向いた各受け入れ基準が言うとおりにしたとき `as_intended`、しなかったものがあるとき `not_happening`、比べたどの受け入れ基準にも向かなかったとき `not_reached` です。
  `not_reached` は、シナリオがその行を扱っていないことで、ほかの比較が扱うかもしれません。
- step の実行経路は、書き手自身の種類を、行が読むすべてのフィールドで、基点でも head でも同じように数え、それ以外では種類だけで数えます(「実行イベント」を参照)。
  各値は redact します。
- 意図があるとき、run は、何も宣言しない違いを持つ受け入れ基準ごと(`intent-unintended`)、`not_happening` の行ごと(`intent-not-happening`)、ファイルを読むときの問題ごと(`intent-unread`)に、受け入れ基準か行を名指して失敗します。
  `not_reached` の行は何も止めません。
  そのため、リファクタは行の無い表か、変わらないと言う行を宣言し、どんな違いでも失敗します。
- 行の判定は、各受け入れ基準の tag とファイルを読みます。
  `run.json` はそれらを丸ごとは持たないので、判定をもう一度作れるのは run だけです。

run サマリは、「Changed paths」の前に、意図の節「Intent」を置きます。
いつ宣言されたか、そのあとの各変化、各行とその結果、何も宣言しないことをした受け入れ基準の数を言います:

```text
## Intent

`INTENT.md` was declared in `dbb15c8abd7b` (Declare the intent: team with 10+ seats gets the audit log), the change's first commit.

1 row: 1 intended but not happening.

- row 1 `x_result.reason=plan:team x_result.seats>=10` `x_decision x_result.features`: `["projects","sso"]` → `["projects","sso","audit_log"]`; intended but not happening in `features/entitlements.feature:7`; as intended in `features/entitlements.feature:11`

2 criteria compared with the base did something the change does not declare, listed first under "Changed paths".
```

#### 実行イベントの数についての claim

Then は、前の step の中でプログラムが何をしたかを claim にできます。
"nothing was written" や "the score row was inserted once" のような文です。
claim step はその数を `events` で名指し、claim はそのキーを実際の値として読みます:

```ruby
# features/steps/nothing_was_written.rb
class NothingWasWritten < Nukadoko::Step
  pattern "nothing was written"
  events writes: { of: [OpenRoom, PlaceScore], count: { kind: "db", op: %w[insert update delete other], committed: true } }
  claims [{ actual: "writes", compare: "equal", expected: { literal: 0 } }]
end
```

```ts
// features/steps/nothing-was-written.ts
import { defineStep, z } from "nukadoko";
import openRoom from "./open-room.ts";
import placeScore from "./place-score.ts";

export default defineStep({
  pattern: "nothing was written",
  args: z.object({}),
  events: {
    writes: { of: [openRoom, placeScore], count: { kind: "db", op: ["insert", "update", "delete", "other"], committed: true } },
  },
  claims: [{ actual: "writes", compare: "equal", expected: { literal: 0 } }],
});
```

- `of` は、そのキーが実行イベントを数える step か、候補の step のリストです。
  `from` のキーの producer と同じく、scenario の前の行でちょうど 1 つが走り、それを走らせた最後の行が数えられます。
  1 つも走っていないとき、claim は `unjudged`(`producer-not-run`)です。
  2 つが走ったとき、claim は `unjudged` で、その両方を名指します。
  `nuka check` は system が起動する前に、そのどちらもエラー `events-producer-missing` と `events-producer-ambiguous` として報告します。
  前の行がどの step にも一致しないとき、生産者がない所見は保留します。
  その行はタイプミスを含んだ生産者かもしれず、その行自身の `undefined-step` のエラーがすでにチェックを失敗させるからです。
- `count` は、種類と、その種類のフィールドの値で行を選びます。
  種類とフィールドは [docs/execution-events.ja.md](execution-events.ja.md) のものです: `{ kind: "db", table: "scores", op: "insert", committed: true }`。
  フィールドは 1 つの値か値のリストを取り、そのどれかに一致すれば選ばれます。
  `null` は、形式が `null` を事実とするところでだけ取れます。
  値は文から取ることもでき(`{ sentence: "table" }`)、期待値の文のキーと同じ規則に従います(「期待値の出所」を参照)。
  そのとき、claim はそのキャプチャを読まなくても構いません。
  `op` が書き込みでありうる `db` の選び方は `committed` を述べます。
  そうしないと、ロールバックした書き込みが書かれたものとして数えられるからです。
  `op: "read"` だけのときは `committed` を述べません。
  `table` を名指さない `db` の選び方は、プログラムのテーブルの一覧が記帳か基盤を持つとするテーブルを除きます(「テーブルが持つもの」を参照)。
  テーブルを名指す選び方は、そのテーブルが何を持っていても、それを数えます。
  書き手自身の `x_` の種類、形式が定めない種類やフィールド、フィールドの値の外の値は、import の時点で拒否されます。
  TypeScript の step のファイルでは、先に選び方の型がそれを拒否します。
- `service` はプログラムのサービスを 1 つ名指し、そのときキーはそのサービスの行だけを数えます: `{ of: PlaceScore, count: { ... }, service: "billing" }`。
  書かなければ、step の trace のすべてのサービスの行を数えるので、「何も書き込まれなかった」はどのサービスも書かなかったことを意味します。
  run が起動する system のどのサービスにもない `service` はエラー `events-service-unknown` で、`nuka check` が何かを実行する前に報告します。
  そのメッセージはプログラム自身のサービスを名指します。
  いないサービスの数は何も数えず、それについての claim はどれも 0 を読むからです。
  名前はサービスの名前の形です: 小文字の英字、数字、`_`、`-`。
- そのキーについての claim は数だけを読み、`view`、`at`、`count`、`each`、その中へのパスを持ちません。
  比較は `equal`、`not-equal`、`greater-than`、`at-least`、`less-than`、`at-most` で、期待値は文が述べる数です。
  つまり `{n:int}` のようなキャプチャか、リテラルの規則が許すリテラルです(数字、数の語、`once`、`twice` はどの比較でも、0 を決める `never`、`no`、`none`、`nothing` は `equal` でだけ)。
  events のキーは `from` のキーや args のキーと同じ名前を持たず、どのキーもいずれかの claim が読みます。
  どれも import の時点で拒否されます。

step が claim を判定するとき、前の step の trace の行を、その step のファイルの切り出しが始まったところから読みます。
そこから後の、どの step のものでもない行も読みます。
その step の実行イベントがまだそろいうる間、つまり `open` が `no-lines`、`request-unreported`、`jobs-pending` を持つ間は待ちます。
そろったとき、行が増えても閉じない欠けがあるとき、待ちが終わったときに止まります。
待ちは claim step の `timeout` か、10 秒か、それより短いときはプロジェクトの `stepTimeout` です。
claim が成り立つまで待つことはありません。
`poll` が読み直すのは `observe` で、実行イベントではありません。

数は範囲です。
そろっている読みでは `[yes, yes + maybe]`、そろっていない読みでは少なくとも `yes` で上限がありません。
`maybe` は、一致するかもしれない行を原因ごとに数えます。
読めなかった trace の行、形式が定めない種類やバージョンの行、選び方が読むフィールドが無いか正しくない行、数が除くテーブルのものかもしれない `db` の行(`holds_unknown`: テーブルの一覧を読まなかったか、書き手がテーブルを名指せなかった)、コミットの状態がわからない書き込み(docs/execution-events.ja.md の「文の変更が永続したか」を参照)、どの step のものでもない行です。
claim は、範囲のどの数でも同じ答えになるときにだけ成り立つか成り立たず、そうでなければ `unjudged` です。
その reason は最初の欠けを示す語を持ちます:

```text
the events of place-score@4 are not whole (jobs-pending): job 3f2a9c4100000000 was enqueued and has not performed, so the count is at least 1, with no upper bound, and equal 1 is not known
```

system が選んだ種類の行を 1 つも報告していない間、読みはそろっていません(`kind-unreported`)。
その種類を報告しないプログラムでは、その不在が成り立ってしまうからです。
`url` の system では `system-unread`、`{events}` を名指さないプログラムでは `inlet-unnamed` になります。
どちらでも claim は `unjudged` で、reason は `were not read` を持ちます。
`nuka check` は、同じ `--env` の指定で run が起動する system について、その両方を名指します。
nukadoko が serve する system で、プログラムが `{events}` を名指さないものはエラー `events-inlet-missing` です。
直す場所がプロジェクト自身のファイルにあるからです。
`nuka run --base` の base と old の tree は、これでは止まりません。
tree のプログラムは基点のコードと一緒に動くので、`{events}` を名指す変更より前の基点ではこれが普通だからです。
そこでは実行イベントの数についての claim がそれぞれ `inlet-unnamed` で `unjudged` になり、tree のほかの claim は走ります。
`url` の system と、プログラムがないプロジェクトは警告 `events-unread` です。
そうした system は、共有の staging サーバーのように、プロジェクトが動かしていないことが多く、ほかの scenario はそこでも走るからです。

claim step の record は、各読みをキーごとに `events_read` に持ちます。
読みが数えたすべての行は、redact して、record の隣の `events-read.jsonl` に置きます:

```json
"events_read": {
  "writes": {
    "of": { "step_record_id": "step-20261029-183140-n9ob", "step": "open-room", "line": 4 },
    "trace_id": "4bf92f3577b34da6a3ce929d0e0e4736",
    "count": { "kind": "db", "op": ["insert", "update", "delete", "other"], "committed": true },
    "range": { "at_least": 0, "at_most": 0 },
    "counted": [],
    "whole": true,
    "open": [],
    "maybe": { "unreadable": 0, "undefined_kind": 0, "unknown_version": 0, "field_unknown": 0, "holds_unknown": 0, "commit_unknown": 0, "unowned": 0 },
    "lines": 2,
    "unreadable": 0,
    "unowned": 0,
    "file": "events-read.jsonl",
    "waited_ms": 1
  }
}
```

- `of` は実行イベントを読んだ step で、`trace_id` はその trace id です。
  前のどの行も走らせなかったとき、どちらも `null` です。
- `count` は選び方で、文から取った値は埋めてあります。
  `service` はキーが名指した 1 つのサービスで、すべてのサービスの行を数えるときはありません。
- `range` は `{ "at_least", "at_most" }` で、読みがそろっていないとき `at_most` は `null` です。
- `counted` は、`at_least` が数える行を、それぞれが報告することでグループにまとめ、行の多いグループから並べます: `{ "kind": "db", "fields": { "op": "insert", "table": "events" }, "lines": 1 }`。
  グループのフィールドは下の表にあります。
- `left_out` は、数が行を除いたときにだけあります。
  テーブルの一覧が印を付けたテーブルの行を `counted` と同じくグループにまとめ、各グループはそのテーブルが持つものを持ちます: `{ "kind": "db", "fields": { "op": "insert", "table": "events" }, "lines": 1, "holds": "bookkeeping" }`。
  行を除くのは `at_least` がその行を数えたはずのときだけなので、ロールバックした書き込みはどちらにも入りません。
- `whole` と `open` は `observed.events` と同じで、読みの欠けである `producer-not-run`、`system-unread`、`inlet-unnamed`、`kind-unreported` が加わります。
  1 つのサービスを名指すキーでも、これは trace のもので、すべてのサービスにわたります。
  別のサービスの欠けは、そのサービスがこれから送る仕事かもしれないので、trace がそろっていない間は 1 つのサービスの行の数もそろっていません。
- `lines` は読みが数えた trace の読める行、`unreadable` はテキストが trace id を持ち読めなかった行、`unowned` は読んだ範囲の、どの step のものでもない読める行の数です。
- 読みが 1 行も数えなかったとき `file` は `null` で、行が 16 MiB を超えたときは `"truncated": true` があります。
- `waited_ms` は読みが待った時間です。

グループのフィールドは、行が報告する仕事を名指し、id や外への呼び出しの path のような、1 つの行だけが持つ値は名指しません。
そのため、グループの数はプログラムの語彙に従い、record はすべてのグループを並べます。
どのフィールドも形式が必須とするものなので、数えたどの行もそれを持ちます:

| 種類 | グループのフィールド |
| --- | --- |
| `request` | `method`、`route`、`status` |
| `db` | `op`、`table` |
| `tx` | `phase` |
| `job` | `name`、`phase` |
| `http` | `method`、`origin`、`status` |
| `flag` | `name`、`side` |
| `error` | `class`、`handled` |

`db` のグループはコミットの状態を持ちません。
選び方の `committed` が、数えるどの行についてもそれを決めるからです。

claim の record は、範囲が 1 つの数のときは数を `actual` に、そうでないときは `actual_range` に持ち、両方は持ちません。
読みの `counted` と `left_out` も、自分のものとして持ちます。
`actual_from` は `events:<step>@<line> count <selection>` で、サービスを名指すキーではそのあとに ` in service <name>` が付きます。
`measured` は claim step 自身の `events_read.<key>` を名指します:

```text
0 (events:open-room@4 count db where op in [insert, update, delete, other], committed true) equal 0 (literal:nothing) held; measured: events_read.writes
```

結果と reason のあとに、行は数が数えた行を名指します。
claim が成り立っても、成り立たなくても、`unjudged` でも同じです。
成り立った数も、claim が扱わない行を数えたかもしれないからです。
GET で feature flag を尋ね、尋ねたことを記録するページは、claim が扱わないテーブルで "nothing was written" を成り立たなくします:

```text
1 (events:open-room@4 count db where op in [insert, update, delete, other], committed true) equal 0 (literal:nothing) broken; counted 1 line: db insert into events; measured: events_read.writes
```

プログラムのテーブルの一覧が `events` を記帳を持つとするとき、数はその行を除きます。
行は、数が数えたもののあとに、除いた行をそのテーブルが持つものと一緒に名指します:

```text
0 (events:open-room@4 count db where op in [insert, update, delete, other], committed true) equal 0 (literal:nothing) held; left out 1 line: db insert into events (bookkeeping); measured: events_read.writes
```

グループが複数あるときは、それぞれがその行の数を名指します: `counted 3 lines: 2 db insert into scores, 1 db update rankings`。
3 つ目のグループより後は、残りのグループが持つ行の数を述べます: `..., and 4 more lines in 2 groups`。
1 行も数えなかった数は、何も加えません。
1 行も除かなかった数は、`left out` を加えません。

1 つの数でない数は、その場所に範囲を示します:

```text
at least 1, with no upper bound (events:place-score@8 count db where table scores, op insert, committed true) equal 1 (literal:once) unjudged: the events of place-score@8 are not whole (jobs-pending): ...
```

claim を判定したあとにも、trace の行が届くことはあります。
リクエストの行をその中の仕事より先に書く書き手や、先に終わった待ちです。
system が止まると、nukadoko は各読みを trace のすべての行で数え直します。
数え直した数が、claim の判定と違う判定をするとき、その claim は `run.json` で `after_system_stop` を持ちます:

```json
"after_system_stop": { "lines": 2, "range": { "at_least": 1, "at_most": 1 }, "outcome": "broken", "reason": "1 line of the trace of step \"open-room\" arrived after this claim was judged on 1 line, and the stop counted 1 more line: db insert into events; over all 2 lines, the count is exactly 1, so the claim breaks" }
```

reason は、数え直した数が数え、claim の数が数えなかった行を、claim の行と同じ言葉で名指します。

step record は書き直しません。
その実行のセルは `broke` で、reason は `a claim at line 6 was judged before every execution event it counts had arrived` です(「断定」を参照)。
claim はまだ届く途中の行で判定されたので、セルはどちらとも示しません。
その scenario は通ったかもしれないので、`nuka run` はその実行を所見 `claim-judged-early` として報告し、run サマリのその claim の行には `after the system stopped, <reason>, and the cell is broke` が加わります。

この仕組みが届かないものを、1 つの一覧にまとめます:

- system にリクエストを送らず、`runCommand` のプロセスも走らせず、MCP の呼び出しも送らなかった step の実行イベントは、そろうことがありません(`no-requests`)。
  record を作ったときにプロセスがまだ動いていた step、プロセスグループのプロセスを動かしたまま残した step、Windows でプロセスを走らせた step の実行イベントも、そろいません(`processes-unbounded`)。
  stdio や、ほかのオリジンへ MCP の呼び出しを送った step の実行イベントも、そろいません(`mcp-unbounded`)。
  そのため、その数についての claim は、下限から上のどの数でも成り立つとき(`at-least` など)にだけ成り立ちます。
- どの step のものでもない行は数える step のものかもしれないので、範囲を広げます。
  リクエストの trace を付けずに行を書くプログラムでは、不在は示せないままです。
- デーモンが `setsid` でするように、自分のプロセスグループを離れたプロセスは見えません。
  グループの残りが終われば step はそろったと読まれ、claim の判定のあとにデーモンが引き起こした行は、system が止まったときにだけ見つかります。
- system が止まったあとに書かれた行は、どの数にも入りません。
- テーブルを名指さない選び方は、受け入れ基準が扱うときでも、印の付いたテーブルへの書き込みを除きます。
  そうしたテーブルを扱う step は、それを名指します。

### MCP の呼び出し

プログラムは、Model Context Protocol(MCP)を通して agent に仕事を差し出せます。
呼び出す tool、読む resource、得る prompt です。
agent と同じようにそれらを呼び出す step は、このプロトコル自身の SDK の `Client` を使い、nukadoko は自分のクライアントを足しません。
`nukadoko` の `measureMcp`(gem では `Nukadoko.measure_mcp`)がクライアントの transport を包み、step がそれを通して送るそれぞれの呼び出しは、その step の record の一部になります:

```ruby
# nukadoko.config.rb
require "mcp"

Nukadoko.fixture(:notes) do |use, base_url:|
  transport = Nukadoko.measure_mcp(MCP::Client::HTTP.new(url: "#{base_url}/mcp"))
  client = MCP::Client.new(transport: transport)
  client.connect
  use.(client)
  transport.close
end
```

```ts
// nukadoko.config.ts
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { defineConfig, measureMcp } from "nukadoko";

export default defineConfig({
  fixtures: {
    notes: async ({ baseURL }, use) => {
      const client = new Client({ name: "acceptance", version: "1.0.0" });
      await client.connect(measureMcp(new StreamableHTTPClientTransport(new URL("/mcp", baseURL))));
      await use(client);
      await client.close();
    },
  },
});
```

- `measureMcp(transport)` は、`send`、`onmessage`、`onclose` を計測するようにした transport を返します。
  読むのはどの MCP の transport も持つメンバ(`start`、`send`、`close`、`onmessage`、`onclose`)だけです。
  そのため、stdio でも streamable HTTP でも、どの版の SDK の transport にも合い、nukadoko は SDK を import しません。
  ほかのメンバはどれも transport 自身のものです。
  stdio の transport の `pid`、HTTP の transport の `sessionId`、`instanceof` は、もとのままです。
- `Nukadoko.measure_mcp(transport)` は、mcp gem のクライアントが transport に対して呼ぶ 2 つのメソッド、`send_request` と `send_notification` を計測し、ほかのメソッドはどれも transport にそのまま渡します。
  `send_request` が答えを返すので、呼び出しは step が先へ進む前に答えを得るか、例外を出します。
  そのため Ruby の行には `unanswered` も `after_step_end` もありません。
  クライアントが自分のスレッドから送るリクエスト(`cancellation:` を渡した呼び出し)は step の外で動き、どこにも記録しません。
- これは `ctx` のメンバではなく import で、`runCommand` がそうであるのと同じ理由によります。
  クライアントはふつう scenario の fixture の中、どの step の外でもつなぎ、いくつもの step から呼び出すので、`send` のそれぞれが、その時点で動いている step を見つけます。
  どの step の外でも送ったメッセージ(上の fixture でのクライアントの `initialize`)は、渡されたとおりに送り、どこにも記録しません。
- step の呼び出しは、step の trace context を `params._meta.traceparent` に入れて運びます。
  これは MCP が W3C Trace Context のために定めるキーで、span id はその呼び出しのために作ります(「trace context とプログラムのログ」を参照)。
  すでに値を持つメッセージはそれを保ち、`params` がオブジェクトでないメッセージはそのまま送ります。
  その値を自分の仕事の trace に写すサーバは、その呼び出しについてのログの行と実行イベントを、step のものにします。
- system のオリジンへの HTTP では、transport が呼び出しのために送るどのリクエストも、同じ値を `traceparent` ヘッダとして運びます。
  そのリクエストは step が `traceparent` を付けたリクエストで(`stamped`、`stamped_spans`)、プログラムがそれについて書く `request` の行が呼び出しを閉じます。
  そのため、呼び出しが書いたものの数は、ちょうどの数になりえます。
- stdio や、ほかのオリジンへの HTTP では、値は `_meta` にだけ入ります。
  そうした呼び出しの終わりを知らせる行はありません。
  step の実行イベントは `mcp-unbounded` で開いたままです(「実行イベント」を参照)。
  stdio のサーバの仕事が step のものになるのは、その値を `traceparent` ヘッダにして system へリクエストを送るときだけです。
  サーバは自分では実行イベントを書けません。
  nukadoko のプロセスは `{events}` が名指すパスを持たないので、transport が起動するどのプロセスにもそれは渡らないからです。
- step の呼び出しは、行が終わりを知らせられる仕事として数えます。
  そのため、MCP の呼び出しだけをした step には、欠け `no-requests` がありません。
- `measureMcp` は判定をしません。
  `isError: true` の結果も JSON-RPC のエラーも step が読む答えで、その意味は step のコードが決めます。
- `connect` の呼び出しの中に `new StdioClientTransport(...)` と書いてつないだクライアントや、Ruby で `MCP::Client.new(transport: MCP::Client::Stdio.new(...))` と書いて作ったクライアントの transport は、何も包めません。
  `nuka check` はそれを注記 `mcp-transport-unmeasured` として名指します(「check と注記」を参照)。

呼び出しのそれぞれは、step record の隣の `mcp.jsonl`(`evidence.mcp`)の 1 行で、`observed.mcp` がその行を数えます(「Records」を参照)。
system への HTTP での呼び出しの行です:

```json
{
  "method": "tools/call",
  "id": 2,
  "tool": "add_note",
  "params": { "text": "{\"name\":\"add_note\",\"arguments\":{\"text\":\"milk\"},\"_meta\":{\"traceparent\":\"00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01\"}}", "bytes": 129 },
  "traceparent": "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01",
  "header_sent_to": ["http://localhost:45915"],
  "duration_ms": 7,
  "result": { "text": "{\"content\":[{\"type\":\"text\",\"text\":\"note 1\"}],\"structuredContent\":{\"id\":1}}", "bytes": 74 }
}
```

- `method` は JSON-RPC のメソッドで、`id` は送ったとおりのリクエストの id です。
  通知は `id` を持たず、`"notification": true` を持ちます。
- `tool` は `tools/call` の tool を、`prompt` は `prompts/get` の prompt を、`uri` は `resources/read`、`resources/subscribe`、`resources/unsubscribe` の resource を名指します。
- `params` と `result` は JSON のテキストで、step の secret で redact し、本文と同じように持ちます。
  それぞれ多くて 16 KiB で、それを超えると `bytes` と `"truncated": true` を持ちます(`evidence.http` を参照)。
  `params` は、出ていったとおりの `_meta` を持ちます。
- `traceparent` は `params._meta` の値で、nukadoko のものか step 自身のものです。
  `header_sent_to` はそれをヘッダとして受け取ったオリジンで、1 つも無いときは現れません。
- `duration_ms` は、送ってから答えまでです。
- `is_error: true` は、`isError` が `true` の結果に付きます。
  tool は動き、エラーを知らせました。
  `error` は JSON-RPC のエラーで、その `code`(数でないときは `null`)と `message` の最初の行を持ち、`result` はありません。
- `unanswered` は、step の record を書いたときに答えが来ていなければ `"step"` です(境界は、リクエストを待つのと同じように、多くて 1 秒それを待ちます)。
  run が先に終われば `"run"`、transport が先に閉じれば `"closed"` です。
  `send_error` は transport の `send` が投げたものの最初の行で、包んだ側はそのエラーをそのまま投げ直します。
- step のコードが、その record を書いたあとに始めた呼び出しも、その step のものです。
  その行は `"after_step_end": true` を持ち、`run.json` の step はそれを `after_step_end.mcp` に数えます。

これが計測しないもの: サーバがクライアントへ送るリクエスト(sampling、elicitation)、サーバが送る通知、そして `measureMcp` が包まなかった transport を通して送った呼び出し。
どれも transport 自身のやりとりで、step record にはその行がありません。

### 一覧

プログラムには、scenario が届きうる箇所があります。
ルートや flag がその例です。
また、プログラムのテーブルは、それぞれ違うものを持ちます。
実行イベントは、step がそのどれに届いたかを言います。
プログラムがどの箇所を持つか、各テーブルが何を持つかは、プログラムにしか言えません。
プログラムの `lists` は、箇所の種類ごとに 1 つのコマンドを名指します。
各コマンドは、その種類のプログラムの箇所を、1 行に 1 つの JSON オブジェクトで出力します:

```ruby
# nukadoko.config.rb
Nukadoko.config(
  program: -> {
    {
      serve: { command: "ruby server.rb", ready: "/up" },
      env: { PORT: "{port}", EXECUTION_EVENTS: "{events}" },
      lists: {
        routes: "ruby scripts/routes.rb",
        flags: ["ruby", "scripts/flags.rb", "{url}"],
        tables: "ruby scripts/tables.rb",
      },
    }
  },
)
```

```ts
// nukadoko.config.ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  program: () => ({
    serve: { command: "node server.js", ready: "/up" },
    env: { PORT: "{port}", EXECUTION_EVENTS: "{events}" },
    lists: {
      routes: "node scripts/routes.mjs",
      flags: ["node", "scripts/flags.mjs", "{url}"],
      tables: "node scripts/tables.mjs",
    },
  }),
});
```

| 種類 | 行の例 | フィールド |
| --- | --- | --- |
| `routes` | `{"method":"PUT","route":"/rooms/:id","handler":"rooms#update"}` | `method` と `route`。どちらも `request` の行が名指すとおりで、メソッドは大文字、ルートはそのテンプレートです。`handler` は任意で、ルートが実行するものをプログラム自身の語で書きます |
| `flags` | `{"name":"quick_reorder","sides":["off","on"]}` | `name` と `sides`。`sides` は、`flag` の行がその flag について名指しうるすべての側です |
| `tables` | `{"table":"events","holds":"bookkeeping"}` | `table` は `db` の行が名指すとおりのテーブルです。`holds` は任意で、テーブルが持つものです。既定の `state`、`bookkeeping`、`infrastructure` のどれかです(「テーブルが持つもの」を参照) |

- 一覧は、各箇所を実行イベントと同じ語で名指します。
  nukadoko は、その 2 つを文字列として、そのまま比べます。
  小文字のメソッドは、メソッドが大文字である `request` の行のどれにも一致しません。
  そのため、それを持つ一覧は拒否されます。
- プログラムが自分のために作るキーは `x_` で始め、nukadoko はそれを何にも使いません。
  種類が持たないそれ以外のキーは拒否されます。
  綴りを誤った `handler` が、無いものとして読まれないようにするためです。
- 空白だけの行は読み飛ばします。
  行送りの前の CR も同じです。
- 2 回出力された項目は、1 つの項目です。
  2 つのハンドラで 2 回出力されたルートは、両方を持ちます。
  `request` の行が名指すのはメソッドとルートで、どのハンドラが動いたかではないからです。
  2 回出力された flag は、どちらかの行が宣言するすべての側を持ちます。
  2 つの違うものを持つとして 2 回出力されたテーブルは、両方の行を名指して拒否されます。
  テーブルが何を持つかで数が何を数えるかが決まるので、どちらの行も優先できないからです。

Rails のアプリケーションは、依存無しでルートを出力できます。
コマンドは `bin/rails runner` への 1 つの argv の語なので、shell はそれを読みません:

```ruby
lists: {
  routes: [
    "bin/rails",
    "runner",
    'Rails.application.routes.routes.reject(&:internal).each { |r| r.verb.split("|").each { |verb| puts({ method: verb, route: r.path.spec.to_s.delete_suffix("(.:format)"), handler: r.defaults.values_at(:controller, :action).compact.join("#").presence }.compact.to_json) } }',
  ],
},
```

```ts
lists: {
  routes: [
    "bin/rails",
    "runner",
    'Rails.application.routes.routes.reject(&:internal).each { |r| r.verb.split("|").each { |verb| puts({ method: verb, route: r.path.spec.to_s.delete_suffix("(.:format)"), handler: r.defaults.values_at(:controller, :action).compact.join("#").presence }.compact.to_json) } }',
  ],
},
```

複数のメソッドに答えるルートは、メソッドごとに 1 行を持ちます。
mount したアプリケーションには controller が無いので、`handler` がありません。

各コマンドは、nukadoko が起動し、プログラムが `{events}` を名指すサービスで、サービスごとに 1 回実行します。
`lists` はサービス自身のキーです。
`routes` と `flags` のコマンドは run を始めた tree の system で実行し、`tables` のコマンドはどの tree のそうした system でも実行します(「テーブルが持つもの」を参照)。
`run.json` の `routes` と `flags` は、step が届く primary のサービスのルートと flag の一覧を読み、各サービスのテーブルの一覧はそのサービスの行だけに印を付けます:

- `serve` が `ready` に答え、`setup` が終わったあとに実行します。
  そのため、コマンドは API のクライアントがするように、動いているプログラムに問い合わせられます。
- tree のルートで、system の env を付けて実行します。
  語は `prepare` のコマンドと同じプレースホルダーを埋めます。
  stderr に出力したものは `program.log` に入り、stdout に出力したものが一覧です。
- 終わるまでの持ち時間は 60,000 ms です(「持ち時間」を参照)。
- `url` のサービス、`serve` も `url` も無いサービス、イベントのファイルが無いサービスは、一覧を読みません。
- `nuka run --base` の base と old の system、そして `nuka do` は、ルートの一覧と flag の一覧を読みません。
  どちらも run の step の行と突き合わせて読むもので、それを持つ system はほかに無いからです。
- environment の `lists` は、トップレベルのものを丸ごと置き換えます。
  そのため `lists: {}` と書いた environment では、どの一覧も読みません。

一覧は、全部を読むか、まったく読まないかのどちらかです。
コマンドが起動できない、0 以外のコードで終わる、持ち時間を過ぎる、16 MiB を超えて出力する、またはその種類の項目ではない行を 1 つ出力する、のいずれかのとき、system はそれでも scenario を実行し、表のどの行も赤になりません。
system の record は、一覧を読まなかった理由を言います。
run は警告の `program-list-unread` を出し、コマンドと、行のときはその番号とどこが誤りかを名指します。
その一覧のものは、何も数えません。
base や old の system の警告は、`system default (base)` のように tree を名指します。
`nuka do` も、その system のテーブルの一覧について同じ警告を出します。
一部だけ読むと、一覧は読めなかった行が名指したものを欠きます。
すると、そのルートへのリクエストは、一覧が名指さないものとして読まれてしまいます。

`run.json` の system は、読んだ各一覧を種類ごとに記録します:

```json
"lists": {
  "routes": { "entries": 31, "error": null },
  "flags": { "entries": null, "error": "lists.flags command bin/rails runner script/flags.rb exited with code 1" },
  "tables": { "entries": 14, "error": null }
}
```

- `entries` は、一覧が持つ箇所の数で、それぞれ 1 回だけ数えます。
- `error` は一覧を読まなかった理由で、そのとき `entries` は `null` です。
- 一覧を 1 つも読まなかった system には、`lists` がありません。

#### どの step もリクエストしなかったルート

head の system がルートの一覧を読むと、`run.json` は `routes` を持ちます。
一覧が名指すか、head の step の `request` の行が名指す、メソッドとルートの組ごとに 1 つの要素があります。
そのため、どの step もリクエストしなかったルートが、リクエストしたものと並びます:

```json
"routes": [
  {
    "method": "PATCH",
    "route": "/rooms/:id",
    "handlers": ["rooms#update"],
    "listed_in": ["default"],
    "requests": 0,
    "statuses": [],
    "criteria": [],
    "counts": { "held": 0, "proven": 0, "failed": 0, "unproven": 0, "moved": 0, "controls": 0 }
  },
  {
    "method": "PUT",
    "route": "/rooms/:id",
    "handlers": ["rooms#update"],
    "listed_in": ["default"],
    "requests": 1,
    "statuses": [200],
    "criteria": [
      {
        "feature": "features/rooms.feature",
        "line": 7,
        "name": "a room is replaced",
        "verdict": "held",
        "cells": [{ "environment": "default", "role": "required", "outcome": "pass", "requests": 1, "statuses": [200] }]
      }
    ],
    "counts": { "held": 1, "proven": 0, "failed": 0, "unproven": 0, "moved": 0, "controls": 0 }
  }
]
```

- `requests` は、head の step が持つ `request` の行のうち、そのメソッドとルートを名指すものを、遅れて届いた行も含めて数えます。
  `flags` が flag の項目を読むのと同じく、step の実行経路の `requests` から読みます。
  `statuses` は、その行が名指す各ステータスを 1 回ずつ、小さい順に持ちます。
  そうした行は、どれもちょうど 1 つの要素に入ります。
- リクエストは、Given のものも Then のものも同じに数えます。
  `request` の行が言うのは、プログラムがどのルートに一致させ、何を返したかで、step が返事について何かを claim したことではありません。
  そのため要素が言うのはリクエストだけで、それ以上は言いません。
  受け入れ基準がリクエストしたルートでも、どの claim も読んでいないことがあります。
- `listed_in` は、一覧がそのルートを持つ各 environment を、run の順に名指します。
  `listed_in` が空の要素は、プログラムの行が名指し、読んだどの一覧も名指さないルートです。
  `route` が `null` の要素は、プログラムがどのルートにも一致させなかったリクエストを持ちます。
- `handlers` は、同じコードを実行するルートをつなぎます。
  どの step もリクエストしなかった PATCH のハンドラに PUT が届いているとき、それはどのリクエストもコードに届いていないルートと見分けられます。
- `criteria` と `counts` は `flags` の規則(「実行イベント」を参照)に、側の代わりにルートを置いて従います。
  各セルは、その実行の step の `requests` と `statuses` を持ちます。
- 要素は、ルートの順(`null` のものが最後)、次にメソッドの順に並びます。
- head のどの system もルートの一覧を読まなかったとき、`routes` はありません。
  そのため、読めなかった一覧が、どのルートもリクエストされなかった一覧として読まれることはありません。
  理由は system の `lists` と、警告の `program-list-unread` が言います。

#### テーブルが持つもの

テーブルの一覧は、プログラムの各テーブルが何を持つかを、プログラム自身の宣言で言います:

- `state`(状態): プログラムが何のためにあるかに当たるものです。
  部屋、得点、feature flag の設定などがその例です。
  一覧が名指さないテーブルは状態を持ちます。
  プログラムがテーブルの一覧を名指さないときは、すべてのテーブルが状態を持ちます。
- `bookkeeping`(記帳): プログラムが自分の仕事について残す記録です。
  各ページが書くテレメトリーのテーブルや、監査の記録がその例です。
- `infrastructure`(基盤): プログラムのフレームワークがプログラムを動かすために持つものです。
  適用済みのマイグレーション、ジョブのキュー、キャッシュ、pub/sub のチャンネルがその例です。

"nothing was written" のような文が扱うのは状態です。
GET で訪問を記録するページや、キャッシュに無いときにキャッシュを埋めるページは、どの文も扱わないテーブルに書きます。
一覧が無ければ、書き込みを数える Then はどれも、扱うテーブルを手で名指すことになります。
そのため、テーブルが何を持つかで、次の 3 つが決まります:

- 実行イベントの数で、`db` の選び方が `table` を名指さないものは、記帳か基盤を持つテーブルの行を除きます。
  その record と行は、除いた行をそれぞれ名指します(「実行イベントの数についての claim」を参照)。
  テーブルを名指す選び方は、そのテーブルが何を持っていても、それを数えます。
- `nuka run` の注記 `undeclared-write` は、`mutates: false` を宣言し、その trace が状態を持つテーブルへのコミットした書き込みを持つ step を名指します(「check と注記」を参照)。
- step の実行経路はすべての書き込みを持ち、記帳か基盤を持つテーブルの項目はそう言います。
  そのため、実行経路の比較は、そこでの違いをほかのものより下に並べます(「実行イベント」を参照)。

記帳と基盤は 2 つの値ですが、数と注記は 2 つを同じに扱います。
人はこの 2 つを分けて読むからです。
テレメトリーの行は、テレメトリーが数えたものを見て flag を off にするガードのように、プログラムのほかの部分が読むものかもしれません。
適用済みのマイグレーションの行を読むのは、受け入れ基準が扱わないものだけです。

一覧は、すべてのテーブルを出力しても、状態以外のものを持つテーブルだけを出力しても構いません。
テーブルが何を持つかはプログラムが決めることです。
そのため、コマンドはそれをプログラムがすでに言っている場所から出力し、config に置いた一覧からは出力しません。
テレメトリーをモデル `Event` に持つ Rails のアプリケーションは、次のように出力します:

<!-- engine: neither -->
```ruby
# script/tables.rb, run as bin/rails runner script/tables.rb
bookkeeping = [Event.table_name]
infrastructure = [ActiveRecord::Base.schema_migrations_table_name, ActiveRecord::Base.internal_metadata_table_name]
ActiveRecord::Base.connection.tables.each do |table|
  holds = bookkeeping.include?(table) ? "bookkeeping" : infrastructure.include?(table) ? "infrastructure" : "state"
  puts({ table: table, holds: holds }.to_json)
end
```

テーブルの一覧は、実行イベントの数を判定するところならどこでも読みます。
nukadoko が起動し、プログラムが `{events}` を名指す、どの tree の system でも読みます。
`nuka run --base` の base と old の system も含みます。
`nuka do` の system でも、その step が実行イベントを数えるときに読みます。
base で判定する claim は base の tree の一覧を読み、head の claim は head の一覧を読みます。
`--concurrency` のワーカーは、その system の一覧を読みます。

- プログラムが名指し、system が読まなかったテーブルの一覧のもとでは、各テーブルが何を持つかはわからず、状態とはみなしません。
  テーブルを名指さない選び方が数えるはずの `db` の行は、数が除くテーブルのものかもしれないので、一致するかもしれない行になります(`holds_unknown`)。
  そのため claim は、どちらにも数えられず、`unjudged` になります。
- 書き手がテーブルを名指せなかった行(`table: "unknown"`)は、一覧が何かのテーブルに印を付けているとき、その印の付いたテーブルのものかもしれないので、同じく一致するかもしれない行になります。
- `run.json` の system は、ほかの一覧と同じく `lists` にこの一覧を記録し、`tables` の `entries` は一覧が名指すテーブルの数です。

### Ruby のプログラム

どちらのエンジンが設定を読む場合も、コマンドはプロジェクトが実行するものなら何でも構いません。
Rails のアプリケーションです:

```ruby
# nukadoko.config.rb
Nukadoko.config(
  program: -> {
    {
      build: ["bundle install"],
      prepare: ["bin/rails db:prepare"],
      serve: { command: "bin/rails server -p {port} -P {dir}/server.pid", ready: "/up" },
      env: {
        RAILS_ENV: "test",
        DATABASE_URL: "sqlite3:{dir}/test.sqlite3",
        RAILS_LOG_TO_STDOUT: "1",
      },
    }
  },
)
```

```ts
// nukadoko.config.ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  program: () => ({
    build: ["bundle install"],
    prepare: ["bin/rails db:prepare"],
    serve: { command: "bin/rails server -p {port} -P {dir}/server.pid", ready: "/up" },
    env: {
      RAILS_ENV: "test",
      DATABASE_URL: "sqlite3:{dir}/test.sqlite3",
      RAILS_LOG_TO_STDOUT: "1",
    },
  }),
});
```

`-P {dir}/server.pid` は pid ファイルを system のディレクトリに置くので、2 つの system が互いの起動を拒むことはありません。
`DATABASE_URL` は、system ごとに専用のデータベースを与えます。
`/up` は Rails が生成するヘルスチェックです。
`RAILS_LOG_TO_STDOUT` は、上の `config/environments/test.rb` の 2 行とともにログを標準出力へ送るので、各 step record は自分のリクエストの Rails の行を受け取ります。

## 実行

### Scenario(スクリプト化された経路)

```sh
nuka run [<feature[:line]|dir>...] [--no-check] [--env <name>]... [--tag <expression>]... [--concurrency <n>] [--repeat <n>] [--order file|shuffled[:<seed>]] [--proof-runs <n>] [--base <git ref>] [--records] [--json]
```

`@cucumber/gherkin` は、ファイルをフラットで自己完結した pickle にコンパイルします。
コンパイラは Background をマージし、Scenario Outline を展開して、table を結び付けます。
nukadoko は各 pickle の step をコミットされた pattern と照合してから、step を順番に実行します。
始まった各 step に 1 つの step record を書き込み、run が終わるとすべての scenario を持つ 1 つの `run.json` を書き込みます。
`run.json` は、各 scenario の feature のパス、行、名前と、各 step の行、テキスト、status、step record を持ちます。

`nuka run` は何かを実行する前に、選んだ scenario について `nuka check` が報告するはずの内容を報告します。
その中に error が 1 つでもあれば、error を stderr に書き、record を書かずに `1` で終了します。
報告されるのは、同じ対象について `nuka check` が出すものです。
すなわち、プロジェクト全体に関わる指摘(config、binding、各 step 自身の宣言、fixture の定義、import に失敗する step ファイル)と、この run が実行する scenario についての指摘です。
`:line` の対象が絞るのは scenario についての指摘だけなので、1 つの scenario の run が、実行しない隣の scenario のせいで拒否されることはありません。
警告は run を止めず、出力もされません。
`--no-check` はこの check を飛ばし、`check` が拒否する scenario を意図して実行するときに使います。
その場合も、以下で述べる実行時の拒否は変わらず働きます。
数秒で終わらなければならないゲートと `additionalFeatureDirs` のためには、`nuka check` が別のコマンドとして残ります。

`nuka run` には実行対象を複数指定できます。
省略した場合は `nuka check` が既定で走査する `featuresDir` を対象にします。
`additionalFeatureDirs` を読むのは `nuka check` だけです。
対象は feature ファイル、`file:line` 形式の行指定、ディレクトリのいずれかです。
nukadoko は `.feature` ファイルからのみ scenario を読み取るため、`.md` で終わるパスを指定すると、そのパスを示して拒否します。
ディレクトリは再帰的に走査され、その下の `.feature` ファイルが選ばれます。
どの深さでも、走査は `node_modules` と `.` で始まるディレクトリ(`.git`、`.nukadoko`、`.vscode` など)をスキップします。
これは step discovery がスキップするディレクトリと同じです。
スキップしても通知はありません。
それらのディレクトリの中の `.feature` ファイルは、チェックされず、実行もされません。
選ばれたファイルは重複を除いた 1 つの集合になり、ファイル全体の指定は、そのファイルに対する行指定を含みます。
ファイルは実パスで区別します。
そのため、リンクしたディレクトリとそのリンク先のように、2 つの対象が別の経路で同じファイルに届くときは、そのファイルを一度だけ、最初に届いた経路の名前で選びます。
選ばれたすべての pickle は 1 つの invocation に属します: 1 つの run_id、1 つのサマリ、1 つの exit code、1 つの messages ストリーム、1 つの Allure results ツリーです。
ファイルはリポジトリ相対パスをロケールではなくバイトごとに比較した、決まった順序で処理されます。
そのため、どの scenario が何番目に実行されたかは run をまたいで安定し、ある record やレポートを別の run のものと比較できます。
後述の `--concurrency` は、この走査順序を保ちつつ位置は手放します。
ファイルは同じ順序で配られますが、record は worker が終えた順に並びます。
`--order shuffled` は、ファイルと各ファイルの中の scenario を、代わりに seed が名指す順序に並べます(「順序」を参照)。
ディレクトリに `:line` を付けると拒否されます。
`:line` は 1 つのファイルの中から 1 つの scenario を選ぶものであり、ディレクトリはその中から選ぶべき単一のファイルを名指ししていないからです。
走査が見つけられる `.feature` ファイルを持たないディレクトリも拒否され、`nuka check` 自身の `no-step-files-found` と同じ語り口で、実際に何を歩いたかを名指しします。
何もしなかった run は、exit 0 で何もしなかったことにするのではなく、それを大声で言わなければならないからです。

`--tag <expression>` は、tag が式を満たす scenario だけを残します。
式は `@name` か `not @name` です。
scenario の tag は、Gherkin がコンパイルするとおり、その scenario 自身のもの、`Feature:` 行のもの、`Examples:` ブロックのものです。
繰り返すと、scenario はすべての式を満たさなければなりません。
それ以外の式(`and`、`or`、括弧)は何かが走る前に拒否されるので、選択が推測した読み方に頼ることはありません。
tag は静的チェックの前に対象を絞るので、チェックは走るものを対象にします。
tag が scenario を外した run は `partial` で、run.json の `tag_selection` とサマリの冒頭が、tag が外した scenario の数を言います。
tag がすべての scenario を外した run は、チェックするものがない run と同じく `nothing-selected` で失敗します。
`:line` の対象と並べた `--tag` は拒否されます。
行がすでに scenario を名指ししていて、ほかを外したのがどちらなのかをサマリが言えないからです。
このフラグは、scenario ごとに必要なマシンが違うスイートのためのものです。
たとえば 1 つの OS でしか動かないシミュレーターです。
スイートは tag で分かれ、ディレクトリはドメインに沿えます。
`--base` のもとでは、行は tag が残した scenario で、すべての scenario を tag が外した対象のファイルも比較に残るので、その受け入れ基準が消えた(`removed`)と読まれることはありません。

`--concurrency <n>` は、複数の feature ファイルを同時に実行します。
既定値は 1 で、1 のときはこの節の他のすべての段落が説明するとおりに動きます。

nukadoko は、作業を worker プロセスに分散します。
親プロセスが pickle を選び、feature ファイルをまるごと各 worker に渡し、各 worker は `--concurrency 1` の run と同じ直列エンジンで、渡されたファイルを実行します。
親プロセスは、run の identity を最後まで保ちます: 1 つの run_id、1 つの stdout ストリーム、1 つの messages ストリーム、1 つの Allure results ツリー、1 つのサマリ、1 つの exit code です。
そのため `run.json` の scenario のエントリは、worker が作ったものでも直列の run が作ったものでも同じように読めます。
run サマリも、feature のすべての行をカバーする 1 つの run として記述します。

この spec が worker プロセスを名指すのは、その選択がこのフラグの約束の中身を決めるからです。
あとでスレッドや promise に差し替えれば、その約束も変わります。
scenario は、ブラウザの中、HTTP 呼び出しの中、またはプロジェクト自身の JavaScript の中で時間を使い、この 3 つのうち最後の 1 つだけが 1 つのイベントループを塞ぎます。
1 つのプロセス内での並行実行は、前の 2 つには届きますが、3 つ目は元と同じだけ遅いまま残し、nukadoko は渡されたスイートがこの 3 つのうちどれでできているかを計測できません。
あるスイートは速くなるのに、別のスイートは何も変わらないフラグは、ツールが守れない約束です。
分かれたプロセスは、この 3 つすべてに届きます。

配る単位は feature ファイルです。
1 つのファイルの中のすべての scenario は、1 つの worker の中で run の順序(`--order shuffled` でなければファイル順、「順序」を参照)で実行されるため、Background とその後の scenario は、並行度 1 のときと同じ関係を保ちます。
ファイルも run の順序で配られるため、どの worker がどのファイルを受け取るかは、同じ順序の run をまたいで揺れません。
したがって、1 つのファイルを名指した run では `--concurrency` が 1 を超えてもすることが何もなく、`nuka run` は、何もすることのない worker を起動する代わりにそう伝えます。

`Feature:` 行に付けた `@nukadoko:serial` タグは、そのファイルを他のどのファイルも実行していない間に実行します。
これは、nukadoko には見えない何かをファイル同士が共有しているスイートのための宣言です: 1 つのテストアカウント、1 つの行、1 つのキューです。
fixture の scope は、この問いに決して答えられません。
scope が届くのは nukadoko 自身が構築するものだけであり、答えが属するのは feature ファイルの側、すでに名指している他のすべての隣だからです。
タグが読まれるのは `Feature:` 行の上だけです。
`Scenario:` の上では何もしません。
1 つのファイルの中の scenario はすでに 1 つの worker の中で実行されるため、`nuka check` はそれを有効な規則であるかのように読ませる代わりに `serial-tag-on-scenario` として報告します。
Gherkin のタグは自由記述なので、名前空間は、短いタグ名をスイートがすでに使っている意味との衝突から守ります。

`--repeat <n>` は、選ばれたすべての scenario をこの 1 回の呼び出しの中で `n` 回実行します。
選択全体を 1 回、それからもう 1 回、という順です。
前に走ったものに依存する失敗が、毎回同じ隣人と出会うためです。
各実行は `run.json` の `scenarios` でそれぞれ自分のエントリになります。
`table` のセルは実行の回数を `runs` として数え、実行が食い違えば `flaky@<line>` になります(「断定」を参照)。
1 回でも失敗した scenario は、failed の一覧の後に `repeat` の行を 1 つ得ます。
`<passed> of <n> passed` の形です。
毎回失敗する scenario は flaky ではなく、読み手に要るのは回数だからです。
このフラグは、数回に 1 回だけ再現する失敗のためにあります。
これが無いときの答えはシェルで `nuka run` を回すループで、それは証拠をその回数ぶんの run id に散らします。
run サマリが読むのは 1 つの run です。
messages ストリームでは、各実行は 1 つの retry ではなく、それぞれ自分の `testCase` になります。
test case を列挙する formatter は、すべての実行を列挙します。
Allure では、1 つの environment の中の各実行が scenario 自身の identity を持つため、レポートは 1 つのテストとして表示し、他の実行をその retry として並べます。
ときどき失敗する scenario が最も読みやすいのはそこです。
run サマリのセルは `pass (3 runs)` や `flaky@12 (3 runs)` と読めます。
3 回 green は 1 回 green とは別の主張であり、レビュアーはその回数を目にします。
`repeated-scenario-prefix` の note は、何回走ったかによらず scenario を 1 回と数えます。
`--concurrency` の下では、各 worker が自分のファイルを繰り返すので、配る単位はファイルのままです。
1 つのファイルを名指す target は変わらず 1 で走ります。
1 つの scenario を複数の worker で同時に走らせることは、このフラグの仕事ではありません。

どの run も、最後にもう 1 つ計測をします。
同じ step で始まる scenario と、その繰り返しにかかったコストです(`repeated-scenario-prefix`、note)。
同じ始まりを共有することはよくあります。
1 つのページについて扱う複数の scenario が、どれもそのページへ移動するところから始まるのは自然です。
その始まりに時間がかかるのに何も切り出されていない場合は腐敗となり、scenario が増えるたびにコストも増えます。
この note は feature ファイルから読むのではなく、計測して得られます。
`run.json` を書く前に、run は自分の scenario を先頭の step でグループ化し、各 step の record から所要時間を読み、そのグループ、step、合計時間を名指しします。
始まりは最初の When または Then の手前で終わり、2 つの step が同じ step とみなされるのは docstring や table も同じときだけです。
同じ始まりを持つ一群ごとに note を 1 件だけ出すため、入れ子になった 1 つのグループが 3 つの深さで重複して数えられることはありません。
どの深さを名指すかは所要時間に左右されません。
共有する step の実行回数(scenario の数と共有する step の数の積)が最も多い始まりを選び、同じなら長いほうを、それも同じなら feature ファイルで先に出てくるほうを選びます。
所要時間で順位を付けていたときは、速いスイートでは run ごとに違う始まりを名指していました。
そこでの差は誤差でした。
note を出す条件は 2 つあり、scenario が 2 つ以上あることと、その run の scenario の合計時間の 2% 以上を占めることです。
この下限は実際のスイートを 1 つ計測して決めました。
そのスイートでは、コストを丸めるとゼロになるグループだけが除かれ、名指せる 101.5 秒のうち失ったのは 0.2 秒でした。
分母に scenario の合計時間を使うため、どの `--concurrency` でも同じ結果になります。
その run で 2 回以上走った scenario(`--repeat`、または 2 つ以上の `--env`)は、最後の実行として 1 回だけ数えます。
この note が報告するのは数値までです。
同じ始まりに対する処置は、その step が後の scenario の読む状態へ書き込むかどうかに左右されます。
step record には、各 step 自身の `mutates` の宣言が載っています。
共有する step がすべて `mutates: false` を宣言しているときは、切り出し先として `process` スコープの fixture を名指します(「Fixtures」を参照)。
そうでない step があるとき(`mutates: true` を宣言している、宣言を持たない compat step である、または step record が無い)は、その step を名指し、`process` スコープの fixture ではその step が書き込むものを scenario の間で共有してしまうと伝えます。
計測した HTTP API のプロジェクトでは、書き込む始まりにこの助言を当てはめると、7 つの scenario のうち 2 つが失敗しました。
節約できる時間を示すことは、切り出しが可能だと主張することになりますが、ここでの計測はその可能性を裏付けません。
共有する step がすべて Background から来ているときは、その step がすでに Background にあると伝え、Background への移動は勧めません。
scenario の status も終了コードも変えません。

system が実行イベントを書く run は、宣言を 1 つ、それと並べもします。
`mutates: false` を宣言し、その trace が、プログラムが状態を持つテーブルにコミットした書き込みを持つ step は、注記 `undeclared-write` です。
読み取り専用の environment と `repeated-scenario-prefix` の助言が信頼するのはこの宣言なので、誤った宣言は、それを読むところでコストになります。
注記は、scenario、step の行、step、プログラムが書いた各テーブルと op を名指します:

```text
note	undeclared-write	features/rooms.feature:4	a room page reads the room: the step at line 4, get-room, declares mutates: false, and its trace holds writes the program committed to tables that hold state, 1 line: db insert into scores
```

注記が読むのは、system のテーブルの一覧のもとでの、プログラム自身の行だけです(「テーブルが持つもの」を参照)。
つまり、自身の `committed` かトランザクションの `commit` で変更が永続した `db` の行で、一覧が記帳か基盤を持つとしないテーブルのものです。
ロールバックした書き込み、どの行もコミットの状態を決めない書き込み、一覧が何かのテーブルに印を付けているときに書き手がテーブルを名指せなかった書き込み、テーブルの一覧を読まなかったときのすべての書き込みは名指しません。
リクエストのメソッドを書き込みとして読むこともありません。
step の record のあとに届いた行は、step の実行経路と同じく数えます。
注記を出すのは head の実行だけで、`--repeat` が何回走らせても、scenario と environment の step の行ごとに 1 回です。
base や old の system が走らせるのはほかの tree の step で、その宣言はレビューする変更ではないからです。
宣言とプログラムのどちらが誤っているかは言わず、scenario の status も終了コードも変えません。

`--base <git ref>` は、pull request の向かう先など、ref が名指すコミットと run を比べます。
新しいか変わった受け入れ基準は基点のコードに対しても走り、そこで Then が失敗しなければ証明されません。
対応づけが変わったときは、変わっていない受け入れ基準も基点の受け入れ基準と対応づけのもとで走り、そこで通らなければなりません。
system、それが走る tree、それが導く断定は「断定」にあります。

`--env` は繰り返せます。
`nuka run --env a --env b` は、1 つの `run_id`、1 つの `run.json`、1 つのサマリ、1 つの終了コードを持つ 1 回の run で、選ばれたすべての scenario を各 environment で 1 回ずつ実行します。
`--env` は、config が定義していてもいなくても `default` という名前を受け付けます。
それは、プログラムが `defaultEnvironments` を名指さず、どの environment も `conditions` を宣言していないときに `--env` なしの run が使い、`--env` なしの `nuka do` が使う environment(トップレベルの設定、またはプログラムが定義していれば `environments.default`)で、`run.json` がそう名付けるものなので、`--env default --env staging` は両方を実行します。
environment は与えた順に 1 つずつ走ります。
`a` で選択全体を実行し、それから `b` で選択全体を実行するので、2 つの environment が同時に同じ対象を共有することはありません。
各回は、それだけを走らせたときと同じ run です。
自分の env file、secret、version の probe、system、policy、自分の BeforeAll と AfterAll、自分の `"process"` スコープの fixture を持ち、その fixture は次の environment が始まる前に teardown され、system は止められます(「テスト対象のプログラム」を参照)。
environment は汎用の設定のままです。
2 つの environment の違いは、それぞれのフィールドが言うことだけです。
nukadoko が走らせる以外に読むのは `conditions` だけで、それは各セルに役割を与え、何も設定しません(「断定」を参照)。
各 scenario のエントリは自分の `environment` を持ちます。
`table` は受け入れ基準と environment の組ごとに 1 つのセルを持ちます。
どれか 1 つの行が赤なら終了コードも赤です。
同じ environment を 2 回名指すと、何も走る前に拒否されます。
そのセルを互いに区別できないからです。
他のフラグとは次のように組み合わさります。
`--repeat <n>` は各 environment の中で繰り返すので、1 つのセルは `n` 回の実行を持ちます。
`:line` の対象は scenario を選び、選ばれた各 scenario がすべての environment で走ります。
`--concurrency` の下では、各 environment は、それぞれ独立した 1 回の実行です。
並列の段階と `@nukadoko:serial` のファイルを終えてから、次の environment の worker が始まります。
シグナルは、次の environment が始まる前に run を止めます。
retention は run を数え、2 つの environment にまたがる run も 1 つの run ディレクトリです。
`repeated-scenario-prefix` の note は、scenario がいくつの environment で走っても 1 回と数えます。
messages ストリームでは、`--repeat` のときと同じく各実行がそれぞれ自分の `testCase` になります。
Allure では environment が result の identity の一部なので、ある environment で通り別の environment で失敗した scenario は、retry ではなく 2 つのテストになります。
environment が 2 つ以上あるとき、所見と `repeat` の行は scenario の後に environment を名指し、進捗のログは各回を `environment <name>` の行で始めます。

worker はプロセスであるため、`"process"` スコープの fixture は worker ごとに 1 回構築され、compat の `BeforeAll`/`AfterAll` も worker ごとに 1 回実行されます。
証明の回(「断定」を参照)も worker を起動するので、`BeforeAll` と `AfterAll` がもう一度実行されることがあります。
「Fixtures」節はすでに `process` スコープを、1 つのアドレス空間ごとに 1 回と定義しています。
このフラグは、その定義が姿を見せる場所です。
データベースのシードやポートを所有するモックサーバのように、system で正確に 1 回だけ起こる必要がある処理は、どの並行度でもこの 2 つの場所のどちらにも属しません。

1 を超えると、意図して変わることが 2 つあります。
親プロセスは worker が報告した瞬間に各 record を書くため、stdout はファイル順ではなく完了順に並びます。
stderr の step ごとの進捗行は、その scenario 自身が終わるまで保持され、そのあとまとめて書き出されます。
複数の scenario の行が入り交じっていては誰も読めないからです。
どちらも record の中身は変えません。

どの scenario もブラウザの状態を持たずに始まるので、scenario が 1 つ前の残したものに依存することはなく、並行度がいくつでも同じ答えになります。
ログイン状態が必要な scenario は、その feature が名指す fixture か Given step から得ます。

`--concurrency` はフラグであり、config のキーには決してなりません。
1 台のマシンが同時に実行できる scenario の数はそのマシンについての事実であり、コミットされた config ファイルはそれを保つ場所として適していません。

各 run は、2 種類の読み手に 2 つの出力チャネルを使います。
stdout はスクリプトのためのもので、求められたものだけを出力します。
`--records` のときは、scenario が終わるたびに、1 行 1 件の scenario を NDJSON として出力します。
各行は、その scenario の `run.json` のエントリです。
`--records` の行は、どの step の `program_log_late` も `events_late` も持ちません。
遅れた行は system が止まるとき、scenario の行が出たあとに見つかるので、どちらも `run.json` にだけ現れます。
`--json` のときは、下で述べる `run.json` の文書を出力します。
どちらのフラグもなければ、端末かどうかにかかわらず stdout には何も出力しません。
`run.json` はフラグにかかわらずディスクにあり、`run` の行がそれを示します。
人もエージェントも stderr を読みます。
エージェントのシェルは端末ではなく、stdout を stderr と一緒に読みます。
そのため、既定で scenario ごとの JSON の行を出すと、進捗の行が埋もれます。
`--concurrency` でも同じ規則です。
プロジェクトのコードが `console.log` や `process.stdout.write` で書いたテキストは、stderr に渡されます。
これは step、Before と After の hook、BeforeAll と AfterAll、fixture の setup と teardown、World のコンストラクタ、読み込み中の step ファイル、timeout の後も動き続ける step に当てはまります。
プロジェクトのコードが `stdio: "inherit"` で起動した子プロセスは file descriptor 1 に直接書くので、その出力は stdout に残ります。
`nuka do` でも同じであり、その stdout は 1 件の step record です。
`--concurrency` の worker プロセスでも同じです。
worker の stdout は、親プロセスが読む envelope の列です。
プロジェクトのコードは `process.exit` で `nuka run` や `nuka do` を終わらせられません。
`nuka run` と `nuka do` では、その呼び出しは呼び出しとコードを名指すエラーを投げるので、呼んだ step、hook、fixture、World のコンストラクタが失敗し、run は自身の判定と exit code まで進みます。
timer や誰も await しない promise からの呼び出しはどこにも捕まらずに投げられ、次に終わる step か hook がそのエラーで失敗します。
エラーを自分で捕まえた step はそのまま進みます。
`--concurrency` の worker は呼び出しを止めません。
worker は終わり、run は `run-incomplete` で失敗します。
run を見守る人向けの出力は stderr に置きます: 各 pickle の前の境界、各 step の後の 1 行、run が書いたパス、1 行のサマリです。
step の行は、その成否を step record と同じ語で示します: `passed`、`failed`、`skipped` のいずれかです。
失敗した step の行の後には、字下げした 2 行が続きます。
1 行目はエラーメッセージの最初の行で、端末の色コードを除いたものです。
2 行目はその step record のパス(`<stateDir>/runs/<run_id>/steps/<id>`)です。
メッセージが Playwright の `expect(...)` の行を含むときは、何を比べたかを示すその行の後の行が 1 行目に続きます。
`expect(...)` の行は 1 行目のこともあり、`expect(value, message)` に渡したメッセージの後の行のこともあります。
`Locator:`、`Expected:`、`Received:`、そして `element(s) not found` のような `Error:` で、最大 4 行、各行は 200 文字で切られ、`Call log:` からは取りません。
matcher の名前だけでは、ページが間違っているのか期待が間違っているのかを区別できず、2 つの値ならそれができます。
始まらなかった step には step record がないため、エラーの行だけが付きます。
この 2 行の間には、`result` が 0 以外で終わったプロセスである `used` のエントリごとに、もう 1 行が入ります。
そのような `result` とは、0 以外の数値の `exitCode` と文字列の `stderr` を持つオブジェクトで、`runCommand` が返す形です。
その行は `used    <step>  exit <code>  <stderr の最初の行>` です。
`--json` で拒否を出すプログラムのように stderr が空のときは、代わりに `stdout: ` と stdout の目に見える最初の行を載せます。
JSON の stdout は 1 行に詰めて 200 文字で切ります。
整形された JSON の最初の行は `{` だけだからです。
どちらにも目に見える文字が無いときは `(no output)` です。
並びは `used` の順です。
エラーの行とこの行は、Node が uncaught error の前に書くヘッダ(投げられた場所、そのソースの行、キャレットの行)を飛ばし、その後の目に見える最初の行を取ります。
たとえば `Error: Cannot find module '../dist/cli.js'` です。
そのため、クラッシュした Node のプログラムはそのエラーで示されます。
場所の前にある文字列と `: ` は残ります。
それ以外の文字列では、その最初の行を取ります。
`init exited 1:` のようにコロンで終わる最初の行は後に続くものの前置きにすぎないので、次の目に見える行と一度だけつなぎます(`init exited 1: Error: ...`)。
つなぐ行でも同じヘッダを飛ばします。
この行は、Then が空の stdout に対して claim した理由を示します。
実行したプログラムが起動しなかったか失敗したのに、それを実行した step は passed のままです。
exit code は結果であって、失敗ではないからです。
成り立たない claim のエラー行はその claim の行であり(「Claims」を参照)、両方の値とそれぞれの出所をすでに運んでいます。
文字列は step record から取るので、そこに含まれる secret はすでに redact されています。
サマリ行の後では、失敗した各 scenario を所見 `failed\tscenario-failed\t<feature>:<line>\t<name>: <エラーの 1 行目>` として stderr に表示します。
その各所見に `  do:` 行が続きます。
`do:` 行は `nuka run <feature>:<line>` で、run が environment を選んだときは、その scenario が走った environment を名指す `--env <name>` も付きます。
`--env`、`defaultEnvironments`、condition を宣言する environment のどれで選んだときも同じで、暗黙の `default` だけを走らせた run では何も名指しません。
単語が必要とする場合は、POSIX シェル向けに引用符で囲みます。
シャッフルした run では、この行はその scenario の前に走ったものも再現します(「順序」を参照)。
この行は直列実行と並行実行の両方で表示されます。
`--json` のとき、stderr は空です。
この段落とその前の 2 つの段落が挙げる行がどれも出ず、retention の行も出ません。
stdout の文書が結果を持っていて、エージェントのシェルは 2 つのストリームを 1 つとして読むからです。
何かがうまくいかなかったことを知らせる警告(書けなかったファイル、失敗した hook や fixture の teardown、拒否の前の `nuka check` のエラー)は、code を持つ所見です。
テキストでは stderr に出て、`--json` では envelope の `findings` に入ります。

機械と監査する人向けの run の結果は `runs/<run_id>/run.json` です。
run が終わったとき、最後の step record と run サマリの後に、直列実行でも並行実行でも書かれます。
これは `nuka run --json` の envelope(「envelope」を参照)なので、`schema_version` は envelope のものです。
読み手が別のファイルを開かずに run について行動するのに要るものを、すべて持っています。

```json
{
  "schema_version": 4,
  "nukadoko": "...",
  "command": "run",
  "check": "ran",
  "verdict": "failed",
  "findings": [
    {
      "severity": "failed",
      "code": "scenario-failed",
      "file": "features/greet.feature",
      "line": 4,
      "message": "greets by name: claim broken: \"Hello, Ada!\" (from:run-greet@5.stdout as text) equal \"Hi, Ada!\" (sentence:text)",
      "do": "nuka run features/greet.feature:4"
    }
  ],
  "run_id": "run-20260801-143022-a1b2",
  "started_at": "...",
  "finished_at": "...",
  "commit": { "sha": "<40 hex characters>", "dirty": false, "working_tree": "<40 hex characters>" },
  "environments": [{ "name": "default", "target_version": null, "base_url": "http://localhost:3000" }],
  "systems": [],
  "selection": "full",
  "counts": { "scenarios": 1, "passed": 0, "failed": 1, "stopped": 0, "not_run": 0, "controls": 0, "controls_not_run": 0 },
  "scenarios": [
    {
      "scenario_record_id": "scn-20260801-143023-c3d4",
      "feature": "features/greet.feature",
      "line": 4,
      "scenario": "greets by name",
      "environment": "default",
      "status": "failed",
      "started_at": "...",
      "finished_at": "...",
      "steps": [
        {
          "line": 5,
          "text": "I run greet with \"Ada\"",
          "step": "run-greet",
          "status": "passed",
          "step_record_id": "step-20260801-143023-e5f6",
          "record": "steps/step-20260801-143023-e5f6",
          "mutates": false,
          "observed": {
            "processes": [{ "command": ["node", "greet.js", "Ada"], "cwd": "...", "exit_code": 0, "duration_ms": 41, "env": { "inherited": true } }],
            "http": null,
            "files": null,
            "unmeasured": []
          }
        },
        {
          "line": 6,
          "text": "the output says \"Hi, Ada!\"",
          "step": "output-says",
          "status": "failed",
          "step_record_id": "step-20260801-143023-g7h8",
          "record": "steps/step-20260801-143023-g7h8",
          "mutates": false,
          "observed": { "processes": null, "http": null, "files": null, "unmeasured": [] },
          "error": { "kind": "claim_broken", "message": "claim broken: \"Hello, Ada!\" (from:run-greet@5.stdout as text) equal \"Hi, Ada!\" (sentence:text)" },
          "used": [
            {
              "step": "run-greet",
              "record": "steps/step-20260801-143023-e5f6",
              "result": { "exitCode": 0, "stdout": "Hello, Ada!\n", "stderr": "" }
            }
          ],
          "claims": [
            {
              "actual": "Hello, Ada!",
              "actual_from": "from:run-greet@5.stdout",
              "view": "text",
              "compare": "equal",
              "expected": "Hi, Ada!",
              "expected_from": "sentence:text",
              "expected_text": "\"Hi, Ada!\"",
              "outcome": "broken",
              "measured": { "step_record_id": "step-20260801-143023-e5f6", "channel": "observed.processes[0].stdout" }
            }
          ],
          "observation": "observed",
          "attempts": 1
        }
      ],
      "hooks": [],
      "do": "nuka run features/greet.feature:4",
      "role": "required",
      "claims": { "held": 0, "broken": 1 }
    }
  ],
  "table": {
    "base": null,
    "mapping_changed": null,
    "mapping_changes": null,
    "systems": [{ "system": "head", "environment": "default" }],
    "rows": [
      {
        "feature": "features/greet.feature",
        "line": 4,
        "name": "greets by name",
        "change": null,
        "conditions": [],
        "cells": [{ "system": "head", "environment": "default", "role": "required", "conditions": {}, "outcome": "fail", "line": 6, "runs": 1 }],
        "verdict": "failed",
        "reason": "a claim broke at line 6 in default"
      }
    ],
    "left_out": 0,
    "proof_runs": 2
  }
}
```

- `commit` は、run の開始時に `HEAD` が指していたコミットです。
  `dirty` は、そのとき作業ツリーに `git status --porcelain` が報告する変更(未追跡ファイルを含む)があったかどうかです。
  `working_tree` は、そのときの作業ツリーを 1 つの git のツリー id にしたものです(「Records」を参照)。
  git リポジトリの外や最初のコミットの前では `null` です。
  `environments` は run が対象にした各 environment を、`--env` が与えた順(`--env` が無ければ run が選んだ順)に並べます。
  environment が `conditions` を宣言していれば、各要素はそれを持ちます。
  各要素の `target_version` は、その environment のバージョン probe が答えた値です(probe がなければ `null`)。
  各要素の `base_url` は、その system の URL です(なければ `null`)。
  これで run は、コミットだけでなく、判定した相手のインスタンスも名指しします。
  `base_url` は `target_version` と同じく redact され、summary の environment の行にも出ます。
- `systems` は、run が起動した各 system を起動した順に並べ、それが実行したもの、各段階にかかった時間、ログを持ちます。
  tree にプログラムが無ければ空です。
  フィールドは「テスト対象のプログラム」にあります。
- `run_dir` は run ディレクトリを、プロジェクトのルートからの相対パスで `/` 区切りで示します。
  スクリプトは state ディレクトリの構成を知らずに、これを `nuka report` に渡せます。
  run.json の中のパスは、これまでどおりこのディレクトリからの相対パスです。
- `selection` は、`:line` の対象か `--tag` がそのファイルの scenario を 1 つでも外したとき `partial` で、それ以外は `full` です。
  部分実行はデバッグの結果であり、レビュアーが feature が通ったと読むべきものではありません(「レビュー」を参照)。
- `tag_selection` は `--tag` のときだけあり、`expressions` は与えた順の式、`left_out` は対象のファイルの scenario のうち式が外した数です。
- `order` は `{ "kind": "file" }` か、`--order shuffled` の run では、引いたか与えられた seed を持つ `{ "kind": "shuffled", "seed": <n> }` です(「順序」を参照)。
- `headed` は `--headed` のときだけあり、`true` です。
  run が `ctx.page()` のために起動したブラウザはウィンドウを持っていました(「人と一緒の walk」を参照)。
- `scenarios` には、scenario の実行ごとに 1 件のエントリが、終わった順に入り、それぞれが走った `environment` と、そのセルの役割である `role`(`required` か `control` で、「断定」を参照)を持ちます。
  `--base` のもとでは、base か old の system の実行は `system`(`base` か `old`)と、それがセルである head の行の `feature` と `line` を持つ `row` を持ちます。
  base が `paths` のためだけに走らせた実行はセルではなく、`for_paths` も持ちます(「断定」を参照)。
  old の実行自身の `feature` と `line` は基点のもので、その step は `step` を名指しません。
  head の語彙がそれを結び付けたのではないからです。
  `counts`、Allure の result、messages ストリーム、表を除くサマリのどの節も、head の実行だけを読みます。
  各 step は、feature ファイルでの `line`、`text`、一致した `step`(一致がないか複数あれば `null`)、`status` を持ちます。
  始まった step は、`step_record_id`(`nuka do --use` が受け取る値)と、step record のディレクトリである `record` を持ち、その `mutates` の宣言と `observed` の計測も持ちます。
  step record を読み戻せなかった step は、その代わりに `record_unreadable: true` を持ち、`step-record-unreadable` の警告がそのファイルを名指します。
  失敗した step、または理由があって始まらなかった step(`undefined`、`ambiguous`)は、step record の `kind`(step record が言わなければ `null`)と最初のメッセージを持つ `error` を持ちます。
  `from` で前の結果を読んで失敗した step は `used` を持ち、各 producer の step、record、読んだ結果を載せます。
  claim step は、その step record と同じ `claims`、`observation`、`attempts` を持ち、poll する step は `settled` も持ちます(「Claims」を参照)。
  そのため、成り立たない claim は step record を開かずに読めます。
  `events_read` も持ち、system が止まったときの数え直しが違う判定をした claim は `after_system_stop` を持ちます(「実行イベントの数についての claim」を参照)。
  プログラムが失敗するのを見た step と、そのすべては見られなかった step は、`underneath` を持ちます(「下で起きた失敗」を参照)。
  `statuses` は、http.jsonl の行が持つ 500 から 599 の status ごとに 1 つ、昇順のエントリで、それぞれ `count` と最初のリクエストの `first`(`method`、`url`、`via`、http.jsonl での位置の `http_line`)を持ちます。
  `page_errors` は、page が投げた `name` ごとに 1 つ(名前が無いものは `null`)、それぞれの最初のものが届いた順のエントリで、`count` と最初のメッセージの最初の行の `first` を持ちます。
  `unseen` は判定できなかったものです。
  `http_lines` は読める行の無いリクエストの数(http.jsonl を読めなかったときは `null`)、`http_omitted` は http.jsonl から省かれた page のリクエストの数(record の `http_omitted` の合計)、`page_errors` は record の上限を超えた数です。
  処理されなかったエラーは step の `path` から読み、写しはしません。
  `@expects:` の tag のもとで走った実行は、それを `expects` に持ちます。
  record を書いたあとに届いたプログラムのログの行を持つ step は `program_log_late` を、実行イベントの行を持つ step は `events_late` を持ちます(「テスト対象のプログラム」を参照)。
  JSON が 4096 バイトを超える結果は、代わりにプレビューになり、`truncated: true` と、値全体の大きさである `result_bytes` を持ちます。
  object のプレビューは、収まるかぎり、最上位の数、真偽値、null と、最上位の各文字列の先頭 1024 文字を残すので、process の `exitCode` と `stderr` の始まりは残ります。
  値全体は producer の `record` にあります。
  args と step 自身の結果は step record に残ります。
  大きくなりうるうえ、次の判断には要らないからです。
- すべての scenario は `claims` を持ちます。
  その scenario の step record の claim を成否ごとに数えたもので、`held` と `broken` は常にあり、`unobserved`、`unjudged`、`for_judgment` は 1 つでもあるときにあります。
  Then の行のどの claim も判定されなかった(成り立つ、成り立たない、判定できなかったのどれでもない)scenario は `judged_by` を持ちます。
  Then の claim がすべて `for-judgment` のときは `judgment`(「判断」を参照)、Then の位置に compat step が結び付いていて、それが throw するかどうかで判定したかもしれないときは `compat`、それ以外は `nothing` です。
  これは行が何に結び付くかではなく step record から読みます。
  そのため、Then の claim step が動かなかった(前の step が失敗した)、何も観測できなかった、判定する claim がなかった scenario も挙げ、どの step にも結び付かない Then の行を持つ scenario も挙げます。
  Given、When、`*` の行にある claim は数えません。
  `scenario-without-then` と同じ規則なので、そのような claim step を動かす `--no-check` の run でも、その scenario を挙げます。
- `check` は、scenario の前に `nuka check` が動いて run を止めるエラーを見つけなかったときは `ran`、`nuka run --no-check` のときは `skipped` です。
  そのため check を飛ばして始まった run は、そのことを述べます。
- 失敗した scenario は、それだけを走らせるコマンドである `do` を持ちます。
  `scenario-failed` の所見の `do:` 行が出すのと同じコマンドです。
  対照は `do` を持ちません。
  その失敗は、表が証明として読むものだからです。
  自分の evidence(最終スクリーンショット、hook の trace や添付)を書いた scenario は、run の `scenarios/` の下のそのディレクトリを `evidence` に持ちます。
  何も書かなかった scenario は `evidence` を持たず、その空のディレクトリは run の終わりに消されます。
- `findings` は、run が出したすべての所見を持ちます。
  失敗した各 scenario と、各 note と、各警告(書けなかったファイル、失敗した hook や fixture の teardown、例外を投げたバージョン probe)で、テキストのとき stderr に出るのと同じ所見です。
- `table` は断定の表です(「断定」を参照)。
  `base` は `--base` が無ければ `null` で、あれば与えられたままの `ref` と、それが名指した `commit` です。
  `mapping_changed` は `--base` が無ければ `null` で、あれば対応づけが変わったかどうかです。
  `mapping_changes` は何が変わったかを述べます。
  features ディレクトリの下の `files`(プロジェクトのルートからのパス)、config の対応づけの部分が変わったかどうかの `config`、`conditions` が変わった environment、`default_environments` が変わったかどうかです。
  その `unseen` は、比較が対応づけのすべてを見られなかった理由を述べ、見られたときは空です(「断定」を参照)。
  `systems` はその列 `{ system, environment }` を並べます。
  run の各 environment の `head` を run の順に、そのあとに、ある行がセルを持つ各 environment の `base` と `old` です。
  `rows` は選んだ受け入れ基準ごとに 1 行を持ち、feature はパス順、scenario は行順に並び、そのあとに消えた受け入れ基準ごとに 1 行が続きます。
  行は `feature`、`line`、`name`、`change`(`--base` が無ければ `null`、あれば `unchanged`、`changed`、`new`、`removed`)、基点が別の同一性のもとで持つ変わっていない行の `renamed_from`(基点での `{ feature, name }`)、tag が基点と違う変わっていない行の `retagged`(`true`)、持っている condition の tag と `@held` を並べた `conditions`、`@expects:` の tag があればそれを並べた `expects`、走った system と environment ごとに 1 つのセル、`verdict`(`held`、`proven`、`removed`、`failed`、`unproven`、`moved`)、1 文の `reason` を持ちます。
  消えた行はセルを持たず、その `line` は基点のもので、`lines` が基点での文を持ちます。
  セルは `system`、`environment`、`role`、その役割のもとになった `conditions`(行の tag が名指す各 condition と、head の environment が宣言する値、宣言しないものは `null`)、`outcome`(`pass`、`fail`、`broke`、`stopped`、`flaky`、`not-run`)、`pass` と `not-run` 以外が名指す `line`、持っている実行の数 `runs`、`fail` のときはすべての実行が成り立たなかった `claim`(step の claim の中の位置で、0 から数えます)と、各実行で見た実際の値を実行の順に並べた `actuals`(`{ value }`、run.json が切り詰めた値には `{ json_start, json_bytes }`、値が無ければ `{ reason }`)、そして `not-run` のときと、証明の回が終わらなかったために `broke` になった対照のときは `reason` を持ちます。
  `left_out` は、`--env` がその condition を満たす environment を名指さなかったために run が外した、選んだ受け入れ基準の数で、`--env` が無ければ 0 です。
  `proof_runs` は `--proof-runs` で、対照と base のセルの `runs` はこれと比べて読みます。
  run サマリが描く表はこれです。
- `flags` は、プログラムの実行イベントのうち head の step の行が flag を名指すとき、または head の system の flag の一覧が flag を宣言するときだけあり、flag と側の組ごとに 1 つの要素を持ちます。
  要素は、その側で flag を評価した受け入れ基準を、その断定とセルとともに持ち、それを数えます。
  一覧があるときは、その側を宣言する environment も持ちます(「実行イベント」を参照)。
- `routes` は、head の system がルートの一覧を読んだときだけあり、一覧か head の step の `request` の行が名指すメソッドとルートの組ごとに 1 つの要素を持ちます。
  要素は、そのハンドラ、一覧がそれを持つ environment、head の step が送ったリクエストとそのステータス、それを送った受け入れ基準を持ちます(「一覧」を参照)。
- `limits` は、run に示さないことがあるときだけあり、run が示さないことを並べます。
  緑の断定が覆わないことの 1 つずつを、上のフィールドから言い直して 1 つの一覧に集めたものです。
  要素は `kind` と `detail`(Markdown の 1 文で、プログラムと step 自身の言葉はコードスパンで書きます)を持ちます。
  種類に応じて、`feature` と `line`(受け入れ基準か step の行)、`text`(受け入れ基準の名前か step のテキスト)、`environment`、`system`(system の要素の木)、`record`(開く step record)も持ちます。
  `do` はそれを閉じるコマンドで、閉じるとわかっているものがあるときだけ付けます。
  `fix` は、閉じるコマンドが無いときの、閉じる編集です。
  種類は、サマリが並べる順に次のとおりです。
  - `left-out`: `--env` が外した `table.left_out` 件の受け入れ基準(「断定」を参照)。
  - `check-skipped`: run が `--no-check` で始まったこと。
    `do` は `nuka check` です。
  - `control-not-proving`: head の対照を持ち、そのどれも Then で失敗しなかった `held` の行。
    通った対照は、スイッチが Then の確かめるものに届いていないか、Then がスイッチの変えるものを確かめていないことを言います。
    `broke@<line>` の対照は Then の前で止まっていて、これまでは行の `reason` だけがそれを言っていました。
    `record` は、そうした最初の対照が止まった場所です。
  - `no-claim`: 必須の実行が `judged_by` を持つ scenario で、environment や繰り返しがいくつあっても 1 つです。
    ただし行が赤いときは付けません。
    その理由が、claim を判定する前に止まったことをすでに言うからです。
    Then の前で壊れた対照もどの claim も判定していませんが、それはその行の `control-not-proving` の要素です。
    `no-claim` の要素を持つ行には `control-not-proving` の要素を付けません。
    その対照は、プログラムが何をしても通るからです。
  - `unmeasured`: `observed.unmeasured` を持つ head の step で、最大 3 つを名指して残りを数え、`child_process` があるときは `fix` を付けます。
  - `after-record`: `after_step_end`、`program_log_late`、`events_late` のどれかを持つ head の step で、record を書いたあとにそのファイルに届いたものです。
  - `unrecorded-log`: ログを読まなかったサービス、ログが trace id を持たなかったサービス、step たちの行をどれも間に合うように付けなかったサービス(「テスト対象のプログラム」を参照)。
  - `unrecorded-events`: 実行イベントを読まなかったサービス、1 行も受け取らなかったサービス、どの step record も持たない行を持つサービス(「実行イベント」を参照)。
  - `judgment`: 判断の上に成り立った行(「判断」を参照)。
    行ごとに 1 つで、判断した人を名指します。
    nukadoko が確かめたのは値が判断した値であることで、判断そのものではありません。

  step の要素は、step、environment、示さないことの組ごとに 1 つで、`--repeat` のもとでは最初の record を名指します。
  head の step の遅れた行は、その step の要素だけが名指します。
  基点の木や old の木の system は、自分で数えます。
  `limits` は赤い行を持ちません。
  その理由と終了コードが、なぜ赤いかを言うからです。
  どの対照も基点も証明しえなかった `held` の行の要素も持ちません。
  それが `held` の意味なので、行ごとの要素はその語を繰り返すだけです。
  コミット、選択、順序、walk の要素も持ちません。
  サマリの条件の行とタイトルが、その帰結と一緒に言うからです。
  どの step もリクエストしなかったルートと、どの受け入れ基準も評価しなかった flag の側は、それらが属する数を持つ「Routes」と「Flags」に残ります。
  `open` のままの実行経路の比較は「Changed paths」に残ります。
  `--base` のもとで実行経路が変わった、変わっていない受け入れ基準は、その変更についての所見であって、run が計測しなかったことではないので、要素にしません。
  `limits` を読み返すものはありません。
  run サマリは同じ一覧を他のフィールドから計算し直すので、以前のビルドが書いた run.json も、`limits` を書き換えた run.json も、同じに描かれます。
  読み手は種類を run をまたいで数えるので、種類の名前を変えるのは破壊的な変更としてだけです。
- `counts` は、必須の head のセルの実行を数える `scenarios`、`passed`、`failed`、`stopped`(walk が中止したもので、`--step` の外では 0)と、`not-run` の必須の head のセルを数える `not_run` と、証明の実行を含めて head の対照の実行を数える `controls` と、`not-run` の head の対照のセルを数える `controls_not_run` を持ちます。
  対照はゲートするテストではなく証拠なので、別に数えます。
  base と old の実行は、表が読むものです。
- BeforeAll や AfterAll の失敗は、その environment を名指す `hook-failed` の所見になり、その `do` は同じ対象をその environment で走らせます。
- `verdict` は終了コードの断定です。
  どの scenario も持たない BeforeAll や AfterAll の失敗、必須のセルを持たない行、`unproven` か `moved` の行も数えるので、`counts.failed` が 0 でも `failed` になることがあります。

`run.json` の中のパス(step の `record`、`used` のエントリの `record`、scenario の `evidence.dir`)はすべて、`run.json` 自身を持つ run ディレクトリからの相対パスです。
CI からアップロードした run ディレクトリを別の場所にダウンロードしても、同じように読めるからです。
stderr の書き込み先の行は、このファイルを `run` として、プロジェクトのルートからの相対パスで示します。
scenario を 1 つも選ばなかった run は record を書かず、`run.json` も書きません。
その run は何も確かめていないので合格ではなく、`nothing-selected` で失敗します(exit 1)。
強制終了された run にもありません。
retention は、それによって終わった run と見分けます。
scenario record のファイルはありません。
`run.json` の中の scenario のエントリが、その record です。

`--json` は、同じ文書をファイルとバイト単位で同じまま stdout の唯一の JSON 文書として、`--records` が出力する scenario の行の代わりに出力します。
スクリプトは 1 回の解析で結果全体を読めます。
scenario を 1 つも選ばなかった run は、代わりに verdict が `failed` で `nothing-selected` の finding を持つ envelope を出力します。
何かが実行される前の拒否では、`--json` なしのときと同じく stdout に何も出力しません。
stderr は変わりません。

書き込み先の行が名指すのは、その run が書いたもの、つまり step record と run サマリです。
`nuka report` は、run の後に自分が書くパスを同じやり方で名指します(「Allure results」と「Messages stream」を参照)。

`run.json` の scenario 自身の `browser` フィールド(`{ "type": "firefox", "version": "133.0" }`)には、この run が実際に起動したエンジンとバージョンが入ります。
これは Playwright が返す実際の `Browser` オブジェクトから読んだ値であり、`config.browserType` から読んだ値ではありません。
両者は食い違うことがあります(step が `page` fixture をこの run 自身の `ctx` が一度も起動していない別のブラウザで上書きすることがあるからです)。
記録に足るだけの信頼性があるのは計測された側だけです。
run の pickle が一度もブラウザを起動しなかった場合、このフィールドは何らかの既定値になるのではなく、存在しません。
`page`、`context`、`pageAs` を分割代入しない step だけの pickle は何も起動せず、このフィールドが一度も走っていないブラウザを名指すことはありません。

`:12` は 1 つの scenario だけを選び、これが反復のための経路です。
feature のフル実行はすべての scenario の分数を消費し、その中の 1 つを正しくすることが、たいてい次の数回の実行の目的です。
これは同じものの縮小版ではありません: 部分実行の run サマリは選んだ scenario しか扱わないので、green になったところでそれはデバッグの結果でしかなく、レビュアーが feature が通ったと読むべきものではないからです(「レビュー」を参照)。
行番号が与えられ、それがファイルの持つ scenario より少ない数を選んだとき、`run.json` と run サマリは `selection: partial` でそれを告げます。
行番号がファイルのすべての scenario を選ぶ場合(scenario が 1 つの feature など)、それはすでにフル実行なので、`selection` は `full` です。

1 つの pickle 内の step は 1 つの context を共有します(Cucumber ユーザーが期待する World の意味論です)。
ログインする Background は、以降のすべての step にブラウザと cookie を引き継ぎます。
失敗した step は scenario の残りをスキップし、スキップされた step には step record が作られません(始まってすらいない実行が引用可能であってはならず、「skipped」と言うのは `run.json` の scenario のエントリの役目です)。
Evidence は自然なスコープに従います。
各 step の record は、その step 自身の http.jsonl と、その step 自身の Playwright trace の両方を持ちます。
trace はかつて、共有された context 全体にまたがる 1 本のファイルとして scenario 自身のディレクトリに置かれ、`page` を bag に名指した最初の step で一度だけ開かれ、最後に一度だけ閉じられていました。
今は step の境界ごとに切られ、ブラウザに一度も触れない step にはそもそも trace の chunk が無く、触れた step にはその step 自身の操作だけが入った chunk があります(これは step 自身の fixture bag がすでに持っていた「必要な名前だけ構築する」という性質と同じ切り方です)。
落ちた step の trace を直接開けるほうが、何が起きたかを scenario 全体の録画からスクラブして探すより速く、それがこの変更の理由のすべてです。
シナリオ全体の 1 本の trace がついでに与えていたもの、つまり全 step をまたいだネットワークの通し view は、step ごとの trace には無くなります。
各 step 自身の trace にはその step 自身の通信は変わらず入っているので、1 つの step 単体の通信について失われるものは無く、失われるのは scenario 全体の通信を 1 つのファイルだけ開いて眺められるという点だけです。
`request` fixture の通信と page 自身の通信は、いまや同じ step ごとの view を共有します。
どちらも同じ http.jsonl に載り、各エントリには `via: "request"` か `via: "page"` の印が付くため、読み手はどちらの経路が通ったかを推測せずに済みます。
`page.request` と `context.request` の呼び出しも `via: "request"` です。
それらは page とその browser context に Playwright がぶら下げる APIRequestContext であり、`request` fixture と同じ種類の呼び出しで、page の `request` イベントは発火しません。
`via: "page"` として載る page 由来のリクエストは `document`/XHR/`fetch` の 3 種類だけです(1 回のページ読み込みは画像やスタイルシート、スクリプトの束を何十件も引き込みうるため、それを全部保持しようとするファイルは読み手が開けるものではなくなってしまいます)。
ただし落とされたことが黙って消えるわけではありません。
落とされた分は step record 自身に、リソースタイプ別に `http_omitted` として載ります(「Records」を参照)。

pickle が実行される前に、その step たちの `from` 宣言は自分自身の step の順序と照合されます。
required な連鎖キーの生産者が欠けているか、より後ろで束ねられている場合、その scenario は何かが起動するより前に失敗します。
実行しても、数分後に同じ失敗に終わるだけだからです(「step の連鎖」を参照)。
ファイル内の他の scenario はそのまま実行されます。
これは 1 つの scenario の性質であって、ファイル全体の性質ではないからです。

undefined な step は、マッチに失敗したテキストを名指しして scenario を失敗させ、`nuka scaffold` を提案します。
同梱の skill に従う agent が、欠けている型付き step を作成して PR として提出します。
feature のバックログが語彙の成長を駆動します。

### 順序

```sh
nuka run [<feature[:line]|dir>...] --order shuffled
nuka run [<feature[:line]|dir>...] --order shuffled:<seed>
```

1 つの environment の scenario は、1 つの system に対して 1 つずつ順に走ります。
そのため scenario は、前に走った scenario がプログラムに残したもの(行、アカウント、切り替えた flag、ファイル)に出会います。
必要なものを前の scenario が作ったから通る scenario や、それを損なう scenario が後で走るから通る scenario は、ファイル順ではどの run でも通ります。
両方を書いた agent は緑の run を読み、run は証明した以上のことを主張します。
`--order shuffled` は同じ選択を別の順序で走らせるので、そうした scenario は失敗します。

`--order` は `file`、`shuffled`、`shuffled:<seed>` を取り、seed は 0 から 4294967295 までの整数です。
既定の `file` は、対象が選ぶ順序です(「Scenario(スクリプト化された経路)」を参照)。
`shuffled` は、feature ファイルを並べ、次に各ファイルの中の scenario を並べます。
並べる鍵は、seed と、各ファイルのパスまたは各 scenario の行から作ります。
`shuffled` は seed を自分で引き、`shuffled:<seed>` はその seed が名指す順序をもう一度走らせます。
ファイルは分かれません。
`--concurrency` はシャッフルした順序でファイル全体を配り、worker は各ファイルの scenario をその順序で走らせるので、1 つの seed はどの並行度でも 1 つの順序を名指します。
複数のファイルの scenario を混ぜるシャッフルは、worker の数ごとに別の順序を与えてしまいます。
`@nukadoko:serial` を付けたファイルは、これまでどおり他のどのファイルも走っていない間に走ります。
run のすべての pass は、各 environment でも `--repeat` の各回でも、同じ順序で走ります。
environment は `--env` が与える順序を保ちます。
それぞれが自分の system を持つからです。
`--base` のもとでは、base と old の system は、head が行を走らせた順序でセルを走らせます。
base や old のセルはある行の head のセルとの比較であり、head と違う scenario の後に走ったセルは、比べる変更ではなくその違いのせいで結果が変わりうるからです。

scenario の鍵は、他に何が選ばれたかに依りません。
そのため、選択のどの部分も、選択全体が与えた順序で走ります。
seed は、それを読むどの nukadoko でも同じ順序を名指します。
鍵は形式の一部であり、その変更は、docs/typescript/upgrading.md に移り方を書く破壊的な変更です。

シャッフルした run は、引いた seed も与えられた seed も、4 つの場所で言います。
1 つ目は stderr で、最初の scenario の前に `order shuffled:<seed>` と書きます。
そのため、シグナルで止まって run.json を書かない run も seed を言います。
2 つ目は run.json の `order`、3 つ目はサマリの `order` の行です。
4 つ目は、run が表示する、scenario をもう一度走らせるすべてのコマンドです。
順序がいちばん効くのは、失敗した scenario の `do:` 行です。
他の scenario の後で失敗し、単独では通る scenario は、それを単独で走らせる行では通ります。
そのためシャッフルした run では、この行は、その pass でその scenario の前に走った scenario と、その scenario 自身を名指し、順序と run 自身の `--env` フラグを付けます。
その `--env` フラグが、その pass と同じ scenario を選びます。

```text
failed	scenario-failed	features/accounts.feature:3	nobody has signed up yet: claim broken: 1 (count of observe:names) equal 0 (sentence:count)
  do: nuka run features/accounts.feature --order shuffled:1
```

そこまでにすべての scenario が走ったファイルは、対象がそのファイル全体を名指し、`--tag` がそのどれも外していなければファイル全体で、そうでなければ行で名指します。
そのため、この行に `--tag` は要りません。
行から対象を消しても、残りは同じ順序で走ります。
読み手はこうして、失敗した scenario が必要とする scenario や、それを損なう scenario を見つけます。
`--repeat` が 1 を超えるときや `--concurrency` が 1 を超えるときは、scenario の前に走ったものは順序の一部分ではありません。
前の回がすべての scenario を走らせたか、別の worker が同時に走らせたからです。
そのときの行は、run 自身の対象に `--tag`、`--order`、`--repeat`、`--concurrency`、`--env` フラグを付けたものです。
`hook-failed` の所見の `do` は run 自身の対象を `--tag` 付きで名指し、それと `--base` の行の所見の `do` は、すでに名指しているものに順序を加えます。
ファイル順では、`do:` 行はこれまでどおり scenario を単独で走らせます。

run は、scenario がシャッフルした順序でなぜ失敗したかを言いません。
ある順序で失敗し別の順序で通るのは、順序への依存の姿であり、flaky な scenario の姿でもあります。
`do:` 行は両者を見分けます。
順序への依存なら、その行でもう一度失敗するからです。
nukadoko は、計測していない原因ではなく、何が走ったかを報告します。
`--repeat` はどの回でも 1 つの順序を保つので、最初の回より後の回は、前の回が残したものにも出会います。
前の scenario が損なう scenario は、ファイル順でも 2 回目から失敗し、そのセルは `flaky` と読めます。

### 断定

run は 1 つの表で終わります。
行は 1 つの受け入れ基準で、1 つの scenario か、outline の Examples の 1 行です。
列は 1 つの system と environment の組です。
system の `head` は run を始めた tree で、どの run もそこに自分の environment ごとの列を持ちます。
`nuka run --base <ref>` は system の `base` と `old` を加えます(下記)。
行と列が交わるところがセルで、各行は 1 つの断定を持ち、終了コードはそれに従います。

すべての environment で通る scenario は、コードが言うとおりに動くことを示します。
しかし、そうでなかったときに scenario が気付くことは示しません。
その答えが見える場所は 2 つあります。
1 つはスイッチの後ろにある機能です。
スイッチが切れているところで scenario を走らせ、そこで Then が失敗すれば、scenario が 2 つを見分けることが分かります。
もう 1 つは変更の前のコードです。
新しいか変わった scenario を基点のコードに対して走らせ、そこで Then が失敗すれば、同じことが分かります。

そこで environment はプログラムのスイッチを `conditions` として宣言し(「テスト対象のプログラム」を参照)、scenario は必要とする condition を `Feature:`、`Rule:`、`Scenario:`、`Examples:` の行の tag で名指します。
tag は Gherkin の tag と同じように積み重なります:

- `@with:<condition>` は condition が入っていること、つまり `true` か何かの値であることを求めます。
- `@with:<condition>=<value>` はその値を求めます。
  `@with:x=true` と `@with:x=false` は形が誤っています。
  テキストで書いた値は、program ファイルが宣言する真偽値ではないからです。
  `@with:x` か `@without:x` と書きます。
- `@without:<condition>` は condition が切れていること、つまり `false` か宣言されていないことを求めます。

condition の名前は英字、数字、`_`、`.`、`-` で、値は空白も `@` も含みません。
Gherkin はそこで tag を終えるからです。
セルは、その environment が行の condition の tag をすべて満たすところで必須(`required`)、それ以外で対照(`control`)です。
condition の tag を持たない行は、すべての environment で必須です。
対照のセルはほかのセルと同じように走り、run を赤にすることはありません。
そこでは condition が成り立たないので、そこで失敗する Then は scenario の証拠になり、そこで通る Then は何の証拠にもならないからです。
`@held` は、基点がすでにその振る舞いを持つと述べます。
すでに動いているコードのために書いた scenario のように、振る舞いの変わらない新しいか変わった受け入れ基準のためのものです。
`@held` は行の `conditions` に残り、それを読むのは `--base` だけです。

```gherkin
@with:banner
Scenario: the sale banner is shown
  When the visitor opens the home page
  Then the banner reads "Sale"
```

`banner-on`(`conditions: { banner: true }`)と `banner-off`(`{ banner: false }`)の run では、`banner-on` のセルが必須で、`banner-off` のセルが対照です。

`conditions` は nukadoko がそのまま信じる宣言です。
どのセルを数えるかを決めますが、nukadoko はそれをプログラムと照らし合わせません。
プログラムと合わない宣言は、必須であるべきところでセルを対照にし、対照であるべきところで必須にし、行の断定はそこから読まれます。
program ファイルは、プログラムの設定を condition から導くことで 2 つを同じに保ちます。
`env: { BANNER: "{condition.banner}" }` のように書けば(「プレースホルダー」を参照)、直す値は 1 つです。
`run.json` の表の各セルは、その役割のもとになった condition を名指し、サマリの列見出しはその environment の condition を示します。
そのため読み手は、各列が何であると宣言されていたかを見られます。

`--env` の無い run は、`defaultEnvironments` が名指す environment を選びます。
それが無ければ、`conditions` を宣言するすべての environment をプログラムが並べる順に選び、1 つも宣言していなければ `default` を選びます(「Environment」を参照)。
配備先のようにその選択の外にある environment は、`--env` が名指したときに走ります。
`--env` のもとでは、名指したどの environment も満たさない scenario は走りません。
その行は表から外れ、`run.json` の `table.left_out` がそれを数え、stderr が件数の行の後ろで 1 行でそう言います。
`<n> criteria not run: their conditions hold in no selected environment` です。
サマリは同じことを「What this run does not show」の `left-out` の要素として言います。
environment を 1 つ名指せばそこに当てはまるものが走るので、environment を 1 つ名指す hook の失敗の `do:` 行は、出力されたとおりに走ります。
`--env` が選んだすべての scenario を外すと何も走らず、run は `nothing-selected` で失敗します。
その fix は、このプロジェクトで `--env` の無い run がどの environment を選ぶかを言います。
その environment が選んだすべての scenario を満たすとき、`do:` 行は `--env` を除いた同じ run です。
そうでないときは、プログラムファイルの environment のうちすべてを満たす最初のもの、無ければいくつかを満たすものを `--env` で名指し、どの environment もどれも満たさないときは `do:` 行はありません。
`nuka check` は、run が選ぶ environment(`nuka check --env` が名指すもの、または `--env` の無い run が選ぶもの)に照らして tag を読み、3 つのエラーを報告します:

- `condition-tag-malformed`: `@with:` か `@without:` で始まり、3 つの形のどれでもない tag。
- `condition-unknown`: どの environment も宣言していない condition を名指す tag。
  スイッチを取り除いたときは、残した側が決めます。
  `@with:` の側のコードが残ったなら tag を消し、もう一方の側のコードが残ったなら scenario を消します。
- `condition-unmet`: 選んだどの environment も満たさない scenario。
  そのセルはすべて対照になります。
  これは既定の選択についてだけ報告されます。
  その選択はプログラムが決めたもので、tag が名指すすべての condition を覆うことが期待されるからです。
  `--env` のもとでは、そのような scenario は代わりに run から外れます。

**受け入れ基準とその変化。**
`nuka run --base <ref>` は、選んだ各受け入れ基準を、pull request の向かう先など、ref が名指すコミットと比べます。
受け入れ基準の同一性は、その feature ファイルと名前です。
その中身は、人が承認したものです。
step の並び(Background の step が先で、各 step は実効の keyword、本文、docstring、表を持ち、`And` と `But` は続けている keyword を取ります)、Examples の行、どこで成り立たなければならないかを決める condition の tag と `@held`、そして下で起きたどの失敗を認めるかを決める `@expects:` の tag です(「下で起きた失敗」を参照)。
ほかの tag、名前、ファイルの中の位置は中身に入りません。
そのため、名前を変えた scenario、別のファイルへ移した scenario、`@smoke` を付けた scenario は、言っていたことをそのまま言っています。
それでも tag は走るものを変えることがあります(tag で選ばれる hook、tag を読む World)。
そのため、tag が基点と違う `unchanged` の受け入れ基準は `retagged` です。
同一性と変化はそのまま保ち、行は `retagged: true` を持ち、対応づけが変わった行と同じように old の system で走ります。
名前とファイルも走るものを変えることがあります(scenario の名前やその文書を読む hook や World)。
そのため `renamed_from` を持つ `unchanged` の受け入れ基準も、同じように old の system で走ります。
基点と比べて、受け入れ基準は次のどれかです:

- `unchanged`: 同一性と中身が同じもの、または別の同一性のもとで中身が同じもの。
  後者は行が `renamed_from` で名指します。
  名前の変更は、答えが 1 つのときだけ取ります。
  同じ feature ファイルの中の一致が先で、次にどのファイルの一致でもかまいませんが、head の受け入れ基準にそのような一致が 1 つだけあり、ほかの head の受け入れ基準がそれを取り合わないときに限ります。
  そうでなければ head の受け入れ基準は `new` です。
  そのため、答えはファイルを読む順に左右されません。
- `changed`: 同一性が同じで、中身が違うもの。
- `new`: head にあり、そのどちらでもないもの。
- `removed`: 基点にあり、もう head に無いもの。

両側で中身の違う同じ名前が重なるときは、位置で対にせず、`new` と `removed` のままにします。
受け入れ基準は、run の対象が何を選ぶかにかかわらず、両側とも、各側の features ディレクトリの下のすべての feature ファイルと、対象の各ファイルから、まるごと読みます。
そのため受け入れ基準の同一性、名前の変更、`removed` は選び方によって変わりません。
1 つの行を対象にする `do:` 行は、run 全体がした比較と同じ比較をします。
対象が選ぶのは head の行だけで、対象を与えた run が `removed` と呼ぶのは、対象が基点で名指す feature ファイルの受け入れ基準だけです。
head が別のファイルに持つ受け入れ基準を `removed` と呼ぶことはありません。
対象の外にある head の feature ファイルが parse できないとき、それは比較に受け入れ基準を与えません。
parse できない基点の feature ファイルは `base-feature-unparsed` の警告になり、その中の head の受け入れ基準は `new` と数えます。

**対応づけ。**
対応づけは、文を実行されるものへ変えるものです。
features ディレクトリの `.feature` 以外のすべてのファイル(step ファイル、その補助、support のコード、データ)、`stateDir`、`retention`、`program` を除く config のすべて、そしてプログラムの各 environment の `conditions` と `defaultEnvironments` です。
最後の 2 つは、受け入れ基準のどのセルが必須かを決めます。
除く config の初めの 2 つのフィールドは、step が送るものも見るものも変えられません。
1 つは record を書く場所で、もう 1 つはそれを何回分の run だけ残すかです。
`program` はコードと一緒に動き、その condition と既定の選択だけが対応づけです。
ブラウザ、タイムアウト、env ファイルを含むほかのフィールドはどれも変えられるので、config に後から加わるフィールドも対応づけです。
config は、利用者が書いたファイルとして対応づけです。
読み込んだ値(関数はそのソースの文字列で比べます)と、`program` のソースを切り取った config ファイルそのもののバイトを比べます。
切り取るのは、そのソースがファイルにちょうど 1 回現れるときだけです。
そうでなければファイル全体を比べるので、変わったと読む回数が増えることはあっても、減ることはありません。
関数はファイルが隣で宣言するもの(定数や、ファクトリの引数)を閉じ込めますが、それはソースの文字列にも値にも現れないからです。
config ファイルが import するモジュールは、step ファイルが features ディレクトリの外を import するときと同じく、たどりません。
そのため `stateDir` や `retention` だけの編集も対応づけの変化として読まれます。
old の system が変わっていない行を走らせるので 1 回分の実行がかかり、最悪でも old の system が走らせられない行が `moved` になるだけで、偽りの `held` にはなりません。
対応づけは 1 つの単位として比べます。
run が知るのは対応づけが変わったか変わらなかったかだけで、変わった補助がどの受け入れ基準に届くかは知りません。
基点で読み込めない config やプログラムは、変わったと数えます。
features ディレクトリの外のコードはプログラムのもので、それは base の system が測ります。
`featuresDir` がプロジェクトのルートであるプロジェクトには、コードから離れた対応づけが無いので、`--base` は `base-features-at-root` で拒否します。

**system。**
`--base` は 2 つの system を加えます。
それぞれ run ディレクトリの下の自分の tree、`trees/base` と `trees/old` で走り、run は終わるときにそれを取り除きます:

- `base` は、head の受け入れ基準と対応づけのもとで基点のコードを走らせます。
  その tree は基点の git worktree で、基点の features ディレクトリと config の上に head のものを写します。
  プログラムはコードと一緒に動きます。
  base の tree は基点のものを、基点の config から(以前のリリースの基点ならそのプログラムのファイルから)読んで持ち、基点に無いときだけ head のものを取ります(その system は `program_from_head: true` を持ちます)。
  base の system は、environment とその condition を、そのプログラムから読みます。
- `old` は、基点の受け入れ基準と対応づけのもとで head のコードを走らせます。
  その tree は head の作業ツリー(追跡しているファイルと、git が無視しない追跡していないファイル)の写しで、head の features ディレクトリと config の上に基点のものを置き、head のプログラムの手順で起動します。
  承認された文が、承認されたときの step で読んで、今も同じ意味であるかを示します。

どちらの tree も `node_modules` や git が無視するほかのものを持たず、何もインストールしません。
各 tree は自分のプログラムを自分の `build` のコマンドで build し、どちらも head のプロジェクトの中にあるので、tree のファイルが import するパッケージは、nukadoko も含めて head のものに解決されます。
依存も変えた変更では、基点を head の版で build します。
リポジトリの中から `node_modules` にリンクされたワークスペースのパッケージは、head の写しを基点のコードとして走らせてしまうので、そのとき `--base` は base の system を作りません(後述)。
プロジェクトの外の依存(Ruby の gem、システムのツール)はマシンのものです。
コードがリポジトリの外のチェックアウトにあるサービスは、どの tree でも同じディレクトリです。
その `build` は run ごとに 1 回、それを必要とする最初の system で走り、各 system はそれを自分のディレクトリと自分のポートで起動します。
各 system のエントリの `commit` と `dirty`、そして run のサマリーの 1 行が、head の system と base の system のどちらもが走らせたコードを示します(「サービス」を参照)。
tree の system のディレクトリは `systems/<environment>@base` か `systems/<environment>@old` で、`url` の関数はどの tree のために答えるのかを知ります(「テスト対象のプログラム」を参照)。
tree の scenario は、`--concurrency` にかかわらず、その tree で始めた worker プロセスで走ります。
各 worker は、`--no-check` でなければ、まず tree のファイルに `nuka check` を走らせます。
ファイルが読み込めないか check を通らない tree のセルは、理由を添えて走らないままです。
worker は environment の env file を head の root から読み、書くものを tree の secret の集合だけでなく head の secret の集合でも redact します。
そのため、old の system が読み込む基点の config が、head の値の 1 つを表に出してよいと決めることはありません。
worker に渡すファイルは run ディレクトリに書きます。
そのファイルは head の secret の集合を作る元のファイルとキーを名指し、値は書きません。
シグナルは、まず tree の worker を止めます。
SIGTERM を送り、system と同じ 5 秒を待ち、それから SIGKILL を送ります。
step の中で手が離せない worker は、自分のハンドラを走らせられないからです。
そのあと、head の system を止めるのと同じように tree の system を止めます。
起動中ならすぐに止め、動いている system には SIGTERM と 5 秒を与えます(「テスト対象のプログラム」を参照)。
tree は nukadoko が終了する前に取り除かれます。
nukadoko は、head の pass でのシグナルと同じく、worker がどれほど早く従っても、128 にシグナルの番号を足した値で終了し、`run.json` を書きません。
止められた worker が残したセルはシグナルのもので、worker の失敗ではないからです。

nukadoko が tree に対して走らせる git のコマンドは、どれもリポジトリの hook を止めて(`core.hooksPath=/dev/null`)走るので、`post-checkout` の hook が base の tree に手を出すことはありません。
Git LFS や `.gitattributes` のフィルタのようなチェックアウトのフィルタは止めません。
リポジトリがコードであるファイルを作る方法だからです。
base の tree は、run のあいだ git が登録しておく worktree です。
run は、終わるとき、失敗したとき、シグナルを受けたときにそれを取り除きます。
tree を作っているあいだに来たシグナルでも同じです。
run は git が checkout を終えるのを待ち、tree と登録を取り除き、128 にシグナルの番号を足した値で終了します。
SIGKILL で止められた run はそれができないので、次の `nuka run --base` と `nuka clean` が、state ディレクトリの `runs/` の下にあってもう存在しないディレクトリの登録を取り除き、ほかの登録には触れません。

行が system を必要とするのは、断定を変えうるところだけで、head が通ったあとだけです:

- `new` か `changed` の行は、head のセルが必須で通った各 environment で、base の system で走ります。
  ただし head の対照がすでに証明しているときは走りません。
  `@held` の付いた行は、基点がその振る舞いを持つことを示せるのは基点だけなので、常にそこで走ります。
- `unchanged` の行は、対応づけが変わったとき、または行が `retagged` か名前を変えたもの(`renamed_from`)のとき、基点の feature ファイルが与える行で、old の system で走ります。
  どの environment で走るかも基点の対応づけです。
  基点のプログラムが選ぶ environment(その `defaultEnvironments`、`conditions` を宣言するすべての environment、または run の `--env` の名前)のうち、基点がそれに与える condition で行が必須になるところで、同じ名前の environment の head の手順を使って走ります。
  基点が必須とする environment を head のプログラムがもう持たないとき、その old のセルは理由とともに `·` で、行は `moved` です。
  基点にプログラムが無いときは、old の system の environment は head のものです。
- 必須の head のセルが通らなかった行は、どちらでも走りません。

実行経路だけは例外です。
変わっていない受け入れ基準のもとでのコードの変更こそ、全員に有効にする前に人がいちばん見る必要があるもので、どのセルもそれを示さないからです。
ある environment について head のプログラムと基点のものがどちらも `{events}` を名指すとき、base の system は、そこで head のセルが required で走った行のうち、base のセルが走らせないものを、失敗した行も含めて 1 回ずつ走らせます。
`run.json` の `paths` がそれを比べられるようにするためです(「実行イベント」を参照)。
この実行はセルではありません。
証明の実行は無く、表と断定はそれを読まず、表はそれが無いときとバイト単位で同じです。
これは `for_paths` を持つ `scenarios` のエントリで、`for_paths` は、それが何になったかをセルの言葉で言います。
`outcome` と、通らなかったものの `line` です。
stderr のその scenario の行は `(for paths)` で終わります。
費用は、基点での head の行のおよそ 1 回分の pass です。
プログラムが `{events}` を名指さない基点は、その system に比べる実行経路が無いので、どれも走らせません。
base の tree も、このためだけに作ります。
選んだ行がどれも `new` でも `changed` でもなく、head のプログラムが run の environment で `{events}` を名指すとき、run は基点を checkout し、そうした各 environment でその system を始めます。
受け入れ基準がすべて `unchanged` のままのリファクタでも、実行経路が比べられるようにするためです。
費用は environment ごとにもう 1 つの system で、そのビルドと起動も含みます。
`{events}` が無ければ head だけを走らせる run での費用です。
基点のプログラムは tree からしか読めないので、決めるのは head のものです。
そのため、プログラムが `{events}` を名指さない基点では、tree を作ってもその中では何も走らせません。

**セル。**
セルは、その実行がどうなったかです:

| セル | その実行 |
| --- | --- |
| `pass` | すべて通った |
| `fail@<line>` | すべて、Then の位置のその行で成り立たなかった同じ claim で止まった |
| `broke@<line>` | すべて、その行で claim が判定される前に止まった。throw した Given や When、Then の位置でアサーションが失敗した compat の step や `run` を持つ step、どの step にも一致しない行、nukadoko が判定できなかった claim。または scenario の行で、すべての実行で同じ hook が失敗した。その hook と走った時を `reason` が言います。After hook は claim が判定された後で失敗するからです。または、すべての実行が、何に終わったかにかかわらず、その行に、system が止まったときの数え直しが違う判定をした実行イベントの数についての claim を持つ。`reason` は `a claim at line <n> was judged before every execution event it counts had arrived` です(「実行イベントの数についての claim」を参照)。または、すべての実行が通り、その行の step の下で、scenario のどの `@expects:` の tag も名指さない形でプログラムが失敗した。`reason` がその失敗を名指します(「下で起きた失敗」を参照) |
| `stopped@<line>` | 人がその行で walk(`nuka run --step`)を中止したので、その後の step は走らなかった。受け入れ基準が成り立つことを示すものが何もないので、行は `failed` |
| `flaky@<line>` | 食い違った(1 つの行の 2 つの claim が成り立たなかった 2 回も、2 つの hook が失敗した 2 回も食い違いです)。行は通らなかった最初の実行のもの |
| `·` | 1 つも走らなかった。理由は `reason` にある(その system でプログラムが起動しなかった、BeforeAll が失敗した、tree のファイルが読み込めなかった、または `--base` がその system を作らなかった(後述)) |

証明するのは Then だけです。
振る舞いが無いところでエラーになる When は、Then が違いを見分けられるかどうかについて何も言いません。
そのためそれは `broke` で、`fail` にはなりません。
証明するのは claim だけでもあります。
Then の位置に結び付けられた compat の step や `run` を持つ step は claim を判定しないので、その失敗したアサーションは `broke` です。
そのため compat のスイートの受け入れ基準は、その Then が claim step になるまで、`held` か `failed` で、`proven` にはなりません(「Claims」を参照)。
`--base` のもとでは、`new` か `changed` の受け入れ基準は同じ理由で `unproven` です。
ただし `@held` が付いていて基点で通るときは除きます。
その理由は、基点で何が起きたかにかかわらず、その Then が claim を判定しないことを言います。
old のセルの行は、old の system が走らせる基点の feature ファイルのものです。

必須の head のセルは 1 回、または `--repeat` の回数だけ走り、base と old のセルは 1 回走ります。
振る舞いが無いところのセル(head の対照か、base のセル)が Then の行で失敗したときは、同じ pass の同じ system でもう一度走ります。
その行で同じ claim が `--proof-runs` 回(既定は 2)成り立たなくなるか、実行が食い違って `flaky` になるまでです。
1 回の失敗は、プログラムが一度遅かっただけかもしれません。
証明は失敗を良い知らせとして読む唯一の断定なので、失敗の繰り返しを要するのも証明だけです。
実行が一致するのは、同じ行で、step の中の位置が同じ claim が成り立たなかったときです。
1 つの行で成り立たなかった 2 つの claim は 2 つの理由で、スイッチでありうるのはそのうち 1 つだけだからです。
一致に同じ値は要りません。
生成された id や時刻のように実行ごとに正当に違う値があれば、どの証明も `flaky` になってしまうからです。
セルの `actuals` が各実行の値を残すので、読み手は 503 と 404 を見比べて判断できます。
通ったセルや、`broke` になったセルはもう走りません。
各証明の実行は、番号の付いた scenario の行とは別に、stderr の `proof run <k>/<n>` の行になります。
対照自身の scenario の行は `(control)` で終わり、tree の scenario の行は `base <environment>` か `old <environment>` で始まります。
セルが走らない tree は、そのわけを `<system> <environment>  not run: <reason>` の行で述べます。

`--concurrency` のもとでは、各証明の回は自分の worker で走り、その worker は `BeforeAll` と `AfterAll` をもう一度実行します。
回の中でうまくいかなかったこと(それらの hook の失敗、または与えられたセルの record を書かずに worker が終了したこと)は、その回のセルが負い、run は負いません。
その回の対照のセルはそれぞれ、理由とともに scenario の行で `broke` になり、その environment の証明の回は止まり、`proof-run-incomplete` の warning が何が起きたかを言います。
終わらなかった証明は何も証明しないので、行はそれを証明する対照がない行として読まれます。
`--base` が無ければ `held` です。
`--base` のもとでは、`new` か `changed` の行は、それを証明する対照がないどの行とも同じく base の system で走ります。
この warning そのものが run を赤にすることはありません。

**断定。**
行は 6 つの語のどれかです。
3 つは緑です:

- `held`: 必須の head のセルがすべて `pass` で、それを証明する対照がなく、それ以上を求められないとき。
  `--base` のもとでは、`unchanged` で対応づけが変わらなかったとき、old の system でも通ったとき、または `@held` の付いた `new` か `changed` の行が基点で通ったときです。
- `proven`: 必須の head のセルがすべて `pass` で、振る舞いが無いところのセルが `--proof-runs` 回以上 `fail` だったとき。
  そのセルは対照か、`new` か `changed` の行では base のセルです。
  `--base` のもとでも、対照が証明する `unchanged` の行は `--base` が無いときと同じく `proven` です。
  ただし `moved` のときは除きます。
  基点が答えるのはその意味が動いたかどうかで、その Then が振る舞いを見分けるかどうかではないからです。
  このように証明された `@held` の行は、その tag が要らないと述べます。
- `removed`: 基点がその受け入れ基準を持ち、head が持たないとき。
  行はセルを持たず、基点での文を引用するので、読み手は何が落とされたかを見られます。

3 つは赤です:

- `failed`: 必須の head のセルが `pass` でないとき、または行が必須のセルを持たないとき。
  後者は `nuka check` が `condition-unmet` を報告するので、`--env` の無い `--no-check` の run でだけ起きます。
  そのような行は `criterion-without-required-cell` の finding を持ちます。
  その `do:` 行は、プログラムの中でその行を満たす environment で scenario を走らせ、そのような environment が無ければそのファイルに `nuka check` を走らせます。
  必須の head のセルが `pass` でないとき、理由はそうした最初のセルを名指し、同じ結果になった他の必須の environment もあわせて名指し、最後に通った必須の environment を挙げます: `a claim broke at line 5 in tokyo, and passes in utc, where it is required too`。
  そのセルはどれも必須なので、受け入れ基準はそのすべてで成り立つと宣言されています。
  失敗の隣に通ったセルがあるのは、タイムゾーンや固定した時計のように environment に依存する欠陥が残す形です(「Out of scope」を参照)。
  理由は原因を名乗りません。
  environment は condition 以外の点でも違いうるので、計測したのはセルが違ったことだけだからです。
- `unproven`: `new` か `changed` の行が head で通り、その振る舞いが無いところで Then が失敗したことを示すものが無いとき。
  base のセルが通った、`broke` になった、食い違った、`--proof-runs` 回より少なくしか失敗しなかった、または走らなかったときで、それを証明する対照も無いときです。
  base のセルが `pass` でない `@held` の行も、振る舞いが無いところのセルがそれを証明しない限り `unproven` です。
- `moved`: `unchanged` の行が head で通り、対応づけが変わったか行が `retagged` か名前を変えたもので、old の system で通らなかったとき。
  承認された文を、承認された step で読むと、もう head のコードに対して成り立たず、その意味がその下で動いたということです。
  基点の対応づけが head に対して読み込めないか check を通らないために走らなかった old のセルも、その理由を添えて行を `moved` にします。
  文が今も同じ意味であることを示すものが無いからです。

`unproven` の行は `criterion-unproven` の finding を、`moved` の行は `criterion-moved` の finding を持ちます。
どちらも stderr の数の行のあとと `run.json` の findings に出て、行の理由を述べます。
その `do:` 行は、run の `--env` を付けた `nuka run <file>:<line> --base <commit>` で、同じ基点に対してその行をもう一度断定します。
与えられたままの ref ではなく、ref が解決したコミットの完全なハッシュを名指します。
ブランチや `HEAD` は行が走る前に動くことがあり、そのとき行は別のコミットと、あるいはその行自身と比べることになるからです。

**`--base` がまだ扱わないもの。**
いくつかの形は、tree がその system の名指す組み合わせを持つことを妨げます。
それらはどちらの tree を作るよりも前に両側から読まれ、そのどれかが及ぶ system は作られません。
その system のセルはどれも理由を添えた `·` になります。
それで赤になった行の finding は、`--base` を付けずにその行を走らせる `do:` 行を持ち、編集で `--base` がその system を作れるようになるときは `fix:` 行も持ちます。
形が対応づけの一部を比較から隠すときは、対応づけは変わったものとして数えられ、`mapping_changes.unseen` がその理由を述べます。
そのため `unchanged` の行は作られない old の system を必要とし、`moved` になります。
対応づけを見られなかった比較の上で `held` になることはありません。
形ごとに 1 行です。

- どちらかの側で、features ディレクトリ、その上のディレクトリ、その下、または config のファイルにあるシンボリックリンク: 両方の system で、対応づけを隠します。
  fix はリンクをそれが指すファイルで置き換えます。
- features ディレクトリの外にある、選ばれた feature ファイル(これを選ぶのはコマンドラインで名指した対象だけです): 両方の system で、その隣の step ファイルは比べられないので、対応づけを隠します。
  fix はそれを features ディレクトリの下へ移します。
- ワークスペースのパッケージ、つまりプロジェクトかリポジトリの最上位の `node_modules` の下にあり、パスに `node_modules` を含まないリポジトリの中のディレクトリを指すシンボリックリンクのパッケージ: base の system だけで、そこでは head の写しが基点のコードとして走ってしまいます。
- どちらかの側のサブモジュール、または head の作業ツリーの中で自分のリポジトリを持つディレクトリ(入れ子のリポジトリ): 両方の system で、features ディレクトリの下にあるときは対応づけを隠します。
  run が自分の tree を作る state ディレクトリは head の作業ツリーとして読まないので、`.gitignore` に書く必要はありません。

`--base` が無ければ変化は分からないので、行は `held`、`proven`、`failed` のどれかです。
行が赤のとき、または run がどの scenario の外でも失敗したとき(hook、system、worker)、終了コードは 1 です。
environment の回で失敗した `BeforeAll` や `AfterAll` は、どの `--concurrency` でも run を失敗にし、証明の回の worker で失敗したものは失敗にしません。
対照が通った `held` の行は、読むべき行です。
スイッチが Then の確かめるものに届いていないか、Then がスイッチの変えるものを確かめていないかのどちらかです。
stderr の件数の行は必須の head のセルだけを数えます。
その実行と、走らなかったセルです。
対照のある run は、その後ろに、対照を同じように数える `<n> control runs, <k> not run` の行と、`criteria: <held> held, <proven> proven, <failed> failed` の行を加えます。
`--base` のもとではどの run もこの `criteria:` の行を持ち、そのあとに `unproven`、`moved`、`removed` の数が続きます。
下で起きた失敗が、通った実行のセルを `broke` にした run も、この行を持ちます。
示さないことのある run は、それらの行に続く所見の後ろに `limits: <n> <kind>, ... (run.json limits)` の行を加えます。
この行は `run.json` の `limits` を、サマリの順に種類ごとに数えます。

`proven` に届かない変更もあります。
間欠的なバグの修正は、基点でも十分な頻度で通るので、そこで毎回失敗する Then はありません。
基点が一度も持たず、どのスイッチも切らない振る舞いの最初の受け入れ基準は、base のセルでだけ証明され、それには基点が走る必要があります。
step ファイルのリファクタリングは対応づけを変えるので、そのとき変わっていない行はすべて old の system に頼ります。
基点の step がもう head のコードに対して読み込めないときは、そうした行はすべて `moved` になり、理由がそのわけを述べます。

表は `run.json` の `table` で、run サマリはそれで始まります。
`--base` のもとでは何を比べたかを名指す 1 行があり、そのあとに受け入れ基準ごとに 1 行、system と environment ごとに 1 列(head の列の見出しにはその environment が宣言する condition が続きます)で、その下に赤い行ごとに理由を述べる 1 行と、その実行が止まった場所が載ります。
ゲートは `nuka run` の終了コードで、対照がそれを赤にすることはありません。
Allure の result は各対照を走った結果のままの状態で、対照と分かる形で残すので、失敗した対照はそこでは設計どおり失敗した result です。
messages ストリームは、対照を外します(「Allure results」と「Messages stream」を参照)。
どちらも head の実行だけを持つので、示すのは scenario の結果であり、断定の表ではありません。
`unproven` や `moved` の行は、head での実行がすべて通っていても赤です。
下で起きた失敗の上で実行が通った `failed` の行も同じです。
CI のジョブは終了コードでゲートし、このストリームから作った JUnit のレポートではゲートしません。

`--base` は、プロジェクトのリポジトリで git が解決するコミットを名指すものを取ります。
ブランチ、tag、`origin/main` のようなリモート追跡の名前、またはコミットです。
プロジェクトが git のリポジトリの中に無いとき(`base-outside-git`)、ref がコミットを名指さないとき(`base-ref-unknown`)、git が失敗したとき(`base-git-failed`)は、何かを走らせる前に拒否します。
そのコミットを持たない浅いクローンでは拒否は `base-shallow` で、その `do` はそれを取ってくる `git fetch` です。
完全なコミットのハッシュはそれだけを取ってきます。
`origin/main` は `main` を `refs/remotes/origin/main` へ取ってきます。
ブランチの名前は `origin` から同じ名前で取ってきて、完全な `refs/` の名前も同じ名前で取ってきます。
サーバーがコミットを取らせるのは完全なハッシュのときだけなので、短くしたハッシュや `main~2` のようなリビジョンの式には `git fetch --unshallow origin` を出し、これは履歴全体を取ってきます。

### 下で起きた失敗

step は、その下でプログラムが失敗していても通ることがあります。
500 を返した page の上で成り立った claim は、受け入れ基準について何も言いません。
そのため、通った実行は、その step のどれかが、scenario のどの `@expects:` の tag も名指さない形でプログラムが失敗するのを見たとき、そのセル(「断定」を参照)で、その step の行の `broke@<line>` になります。
セルの `reason` がその失敗を名指します。
失敗は次の 3 つのどれかです。
どれも失敗した側自身の言明で、nukadoko はそれを写すだけで、推し量りはしません:

- step の http.jsonl の行にある、500 から 599 の status のレスポンス。
  オリジンは問いません。
  サーバは、失敗したと言うためにその status を選んだからです。
  4xx は、プログラムが設計どおりにクライアントへ答えたものなので、判定しません。
- page が投げて、何も捕まえなかったエラー(`page_events.page_errors`、「Records」を参照)。
  `TypeError` のように、その `name` で名指します。
  捕まえたエラー、`console.error`、失敗したリクエストは、これに当たりません。
- プログラムが実行イベントで `handled: false` と報告した `error`。
  step の `path` のエントリです(「実行イベント」を参照)。
  `handled: true` のエラーは、プログラムが続けたということです。

そのような失敗をわざと起こす scenario は、その `Feature:`、`Rule:`、`Scenario:`、`Examples:` の行の tag でそれを名指します。
tag は Gherkin の tag と同じように足し合わさります:

- `@expects:status=<500-599>` は、`@expects:status=503` のように、1 つの status を認めます。
  範囲も、`5xx` のような分類もありません。
  run はほかの status を判定せず、1 つの tag は 1 つの status を名指すからです。
- `@expects:page-error=<name>` は、`@expects:page-error=TypeError` のように、page が投げたエラーをその名前で認めます。
  `Error` でない投げられた値や、名前が空のものには名前がなく、どの tag もそれを認めません。
- `@expects:error=<class>` は、`@expects:error=Payments::CardDeclined` のように、プログラムが `handled: false` で報告したエラーをそのクラスで認めます。

値は、condition の値と同じく、空白も `@` も含みません。
この tag は中身です。
`--base` のもとでは、1 つ加えても、消しても、変えても、受け入れ基準は `changed` になります。
失敗を認め始めた受け入れ基準は、人がもう一度承認するものだからです。
行は、読める tag を `expects` に持ち、サマリは condition の tag の横にそれを示します。

```gherkin
@expects:status=503
Scenario: the maintenance page
  When the visitor opens the home page during maintenance
  Then the page reads "Back soon"
```

動くのは pass だけです。
`fail` はすでに数えるべき最初の失敗で、振る舞いが無いところではそれが証明です。
Then で失敗した対照や base のセルは、その下に何があっても証明のままです。
`broke` や `stopped` の実行はそのままです。
規則はどの system でも同じです。
名指されない失敗の上で通った head の対照は `broke` になり、その pass と同じく何も証明しません。
`@held` の行の base のセルはもう通らないので、その行は `unproven` になります。
old の実行は基点の tag のもとで走るので、`broke` になった old のセルはその行を `moved` にします。
早すぎる時点で判定された claim(「実行イベントの数についての claim」を参照)が先に判定され、そのセルはその claim の行で `broke` になります。

step の status は変わらず、scenario の status も変わりません。
step record は step が計測したものを持ち、stderr の scenario の行と `counts.passed` は、その実行を通ったものとして数えます。
それを言うのは表です。
セルの `reason` は、step の行と、tag が名指すものによる失敗を名指し、status ならリクエストのメソッドとパスも名指します。
`the step at line 4 got a 500 response to GET /broken, which no @expects tag of the scenario names` のようにです。
件数、ホスト、ポート、クエリ文字列は決して入れないので、同じように失敗した 2 つの実行は一致します。
クエリ文字列は、page がキャッシュを避けるために変えることがあるからです。
run は、scenario と environment ごとに 1 つの `unexpected-failure` を出します。
それは、失敗を持つ最初の step の下にある、tag が名指さないすべての失敗を名指します(最初のリクエストの URL 全体と http.jsonl のその行、page のエラーのメッセージの最初の行、プログラムの行の数)。
加えて step record と、それらを認める tag を綴る `fix:` の行を持ちます。
そのような run では、通った実行の数ではそれが分からないので、件数の行の後ろに `criteria:` の行が続き、赤い行の下のサマリの行も同じ失敗を名指します。
各 step の失敗は、`run.json` のその `underneath` です(「Scenario(スクリプト化された経路)」を参照)。

見えなかったものは、決して失敗になりません。
書かれなかったか読み取れない http.jsonl の行、読めなかった http.jsonl、record の上限の 100 件を超えた page のエラーは、step の `underneath.unseen` に数えられ、その step の `unmeasured` の示さないこととして挙がります。
どの行でもありうる trace の行(`maybe`)は、エラーとして数えません。
script や画像のように http.jsonl が省く page のリクエストは、status の無いまま `http_omitted` としてそこに数えられ、示さないこととしては挙がりません。
ほとんどどの page もそれを読み込むからです。
通ったセルのすべての実行で、その種類のすべてを run が見たところで(page のリクエストが 1 件も省かれていない http.jsonl のすべての行、page のエラーをすべて残した browser、`maybe` の行も、実行されなかった job のように開いたままの trace も無いプログラムのイベント)、何にも一致しなかった tag は、`expects-unseen` の注記を受けます。
失敗が起きなくなった後も残された tag は、それ以降のどの run でもその失敗を認めてしまうからです。
`nuka check` は、読めない tag を error の `expects-tag-malformed` として報告します。
また、run が起動するどの system も実行イベントを読まないところの `@expects:error=` の tag を、warning の `expects-unread` として報告します。
そこではその tag は決して一致しないからです。

この版で判定しないもの:
ある step の終わりから次の step の始まりまでの間の page のエラーと、hook の間のそれ。
browser のエラーは step ごとに集めるからです。
hook の trace の中のエラー。
どの step の `path` もそれを持たないからです。
Before や After の hook が `ctx.request()` で送ったリクエストの 5xx。
その行は scenario 自身の http.jsonl に入り、どの step の `underneath` もそれを読まないからです。
http.jsonl が記録しないリクエストの 5xx。
page が読み込む script、stylesheet、画像、フォントなどです。
記録されるのは page の `document`、XHR、`fetch` のリクエストだけです(「実行」を参照)。
そこでの失敗は、セルをそのままにします。

### 判断

どの比較でも決められない受け入れ基準があります。
挨拶が初めての訪問者に親しみやすいか、エラーメッセージが次に何をすればよいかを読み手に伝えるか、ページが仕上がって見えるか、といったものです。
それを述べる Then は判断を求めます。
`compare: "judged-as"` の claim で、実際の値は判断する値、期待値は文が名指す性質で、キャプチャかパターンの固定の語から取ります。

```ruby
class GreetingReadsAs < Nukadoko::Step
  pattern "the greeting reads as {quality:string}"
  args do
    string :quality
    field :stdout, RunGreet.returns[:stdout]
  end
  from stdout: [RunGreet, :stdout]
  claims [{ actual: "stdout", view: "text", compare: "judged-as", expected: "quality" }]
end
```

```ts
export default defineStep({
  pattern: "the greeting reads as {quality:string}",
  args: z.object({ quality: z.string(), stdout: runGreet.returns.shape.stdout }),
  from: { stdout: [runGreet, "stdout"] },
  claims: [{ actual: "stdout", view: "text", compare: "judged-as", expected: "quality" }],
});
```

run は値を読み、何も判定しません。
claim の outcome は `for-judgment` です。
step はこれで通り、`held` には数えず、run.json は値を `value_digest` とともに記録します。
`value_digest` は、step record が持つとおりの(伏せ字を入れた)値の JSON を、各オブジェクトのキーを並べ替えてから取った sha256 です。
判断する人は run のあとでその値を文に照らして読み、`nuka judge` で判断を記録します。
`meets` か `misses`、名前(`--by`)、1 文(`--because`)です。
次の run は受け入れ基準をそれに照らして読みます。
nukadoko が確かめるのは 2 つだけで、どちらも厳密です。
判断が run の record にある値をダイジェストで引いていること、そしてこの run が読んだ値がその値であるかどうかです。
判断そのものは確かめず、誰が下したかも確かめません。
`--by` は名前で、判断を加えるコミットとそのレビューが、誰が判断したかの記録です。

判断する人は、変更を書いたエージェントではありません。
そのエージェントはコードを書きながら文を読んだので、その値の読み方は、コードが満たすように書かれた読み方そのものです。
文と値だけを渡された別のエージェントか人が、読み手に見えるものを判断します。

**判断が引ける値。**
nukadoko が計測した値だけです。
step record のどこかの channel が持つ値(レスポンス、プロセスの出力、ファイル)を `view` と `at` で読んだものか、observe がロケーターかページを返したときに nukadoko が取る ARIA スナップショットです。
step のコードが計算した値はコードの言い分なので、それを判断すると、走ったものではなくコードの計算を判断することになり、その読みは `uncitable` です。
ページでは、スナップショットが値です。
役割、名前、テキストを保ったまま見た目だけを変えても判断は残ります。
判断する人がその隣で見るのは、判定した読み取りのビューです(「ページが見せていたもの」を参照)。
step が読み取りの直後に取るスクリーンショットと ARIA スナップショットです。
`poll` のもとで判断する値は、続けて 2 回同じ値を読んだときだけ poll を止めるので、判断する値はページが落ち着いた値です。

`defineStep` は、`each` の中の `judged-as`(判断は 1 つの値を引き、多くの要素の 1 つを引くのではありません)、`count` との組み合わせ(要素の数は比較が決める数です)、`from` や observe から来る期待値(feature を読む人に、何を求めたかが見えなければなりません)、`expected_view` を拒否します。

**判断を置く場所。**
feature ファイルごとに 1 つ、プロジェクトのルートの `judgments/<feature のパス>.json` です(`features/greeting.feature` なら `judgments/features/greeting.feature.json`)。
features のディレクトリの外に置くので、feature は受け入れ基準のまま、判断はそのレビューのままです。
state directory の外に置くので、retention が消すこともありません。
このファイルはコミットします。
要素は、受け入れ基準、Then のテキスト、claim の番号、性質、値とそのダイジェスト、断定、理由、判断する人の名前、判断した run とコミット、日時を持ちます。
同じ値をもう一度判断するとその要素を置き換えます。
同じ claim の別の値を判断すると、隣に要素を足します。
そのため、戻ってきた値(変わってから元に戻ったテキスト)は、前の判断をまた見つけます。

**判断の列。**
必須の head のセルがすべて通り、判断のための値を読んだ行は `judgment` を持ちます。
これは断定の隣に置き、断定に混ぜません。
`state`、`reason`、`reads` を持ち、`reads` は値ごとに 1 つで、行、Then、claim、environment、性質、`value_from`、`value_digest`、`measured`、`record`、自身の state、引いている判断を持ちます。
判断する Then は何も比較しないので、対照でも基点でも通ります。
断定に混ぜると、判断する Then だけを持つ受け入れ基準は決して証明できず、どの比較も成り立たせていない行を判断が緑にできてしまいます。
state は次のとおりで、行の state はこの順で各読みから選びます。

- `misses`: この値を引く判断が、文を満たさないと言っています。
- `uncitable`: step record のどの channel もこの値を持たないので、どの判断も引けません。
  step はその値を channel から読まなければなりません。
- `stale`: この claim のどの判断も、この run が読まなかった値を引いているので、走ったものを覆う判断がありません。
  理由は、最後に判断した値とどこが違うかを名指します。
  ある environment が読む値が、別の environment が読んだ判断済みの値と並ぶときは、古びたのではなく `pending` です。
  それはそれで判断する値です。
- `pending`: この値を引く判断がありません。
- `judged`: 各値を引く判断があり、文を満たすと言っています。

state が `judged` でない行は `judgment-<state>` の所見(failed)になり、理由と、`uncitable` を除いて判断する値を見せる `do:` を持ち、run は 1 で終わります。
読めない判断のファイル(`judgments-unread`)も同じです。
head が通らなかった行は判断を持ちません。
読んだものは受け入れ基準が成り立っていることではなく、その断定はすでに赤です。

**`--base` のもとで。**
Then の claim が `judged-as` だけの scenario は `judged_by: "judgment"` を持ちます。
その行は `unproven` になりません。
何も比較しない claim は基点でも対照でも成り立たなくならないので、新しいか変わった行は `held` で、理由は判断が決めると言い、base の system はそれを走らせません(`@held` のときを除きます)。
これは `no-claim` の limit にも `control-not-proving` の limit にもなりません。
判断の上に成り立った行は、代わりに `judgment` の limit になり、判断する人の言葉の上に立つものを示します。
`--base` のもとでは、`table.judgments_changed` が基点と違う判断のファイルを並べるので、レビューする人は変更がどの判断を持ち込むかがわかり、サマリもそれを 1 行で言います。

自分の出力の判断を足す変更は、自分を判定する変更です。
自分を判定する Then を書き換える変更と同じです。
old system は、変わらない受け入れ基準を ref の Then のもとに置き続けます。
判断には同じことができません。
新しい受け入れ基準には、基点に置き続ける判断がそもそも無いからです。
そのため `--base` のもとでは、read が引く判断のそれぞれが `in_base` を持ちます。
feature の基点の判断ファイルが、まさにその項目(同じ受け入れ基準、Then、claim、値のダイジェスト、断定、判断した人、理由、時刻)をすでに持っていれば `true`、変更が持ち込んだなら `false` です。
判断をし直した項目も `false` です。
判断が変更と一緒に来た行は、その `judgment` の limit で `stands on a judgment by <name> that this change added` と言います。
レビューする人は、変更が作りもし判断もした受け入れ基準を先に読めます。
これは 2 つのファイルの比較で、誰が判断したかを読むものではありません。
`--base` が無いとき、また基点の判断ファイルを読めなかった feature の read では、`in_base` はありません。
変更で移した feature ファイルは、基点でも新しいパスで探します。
そのため、一緒に移った判断は持ち込まれたものとして読まれます。

### 単体 step(agent の経路)

```sh
nuka do create-project --args '{"name":"acme"}' [--env <name>]
nuka do archive-project --use step-20260801-143022-a1b2
```

1 つの型付き step を実行し、その step record を stdout に出力します(ok なら exit 0、failed なら 1)。
step、その fixture、または step ファイルが `console.log` や `process.stdout.write` で書いたテキストは stderr に渡されるので、その record は 1 つの JSON 値のままです。
これが適応的なループです。
agent はバリデーション済みの result を読み、次の呼び出しを決めます。
agent が選べるのはどの step をどの args で呼ぶかだけで、何が記録されるかを選ぶことはできません。
`do` には意図的にグループ化のラベルがありません。
ad-hoc な一連の呼び出しは作業記録であり、evidence ではありません。
証明する価値のあるものはすべて scenario として表現され、`nuka run` によって証明されます(Self-healing を参照)。

`--use <step-record-id>`(繰り返し指定可)は、scenario なら chain が渡していたはずの値の代わりに、以前の実行から step の `from` キーを供給します(「step の連鎖」を参照)。
上流の step の名前がコマンドラインに書かれないのは、step record がすでにそれを運んでいるからです。
nukadoko はその record がどの step のものかを読み、そこを指す `from` のエントリを見つけ、名指しされたキーをその record に保存された `result` から取り出します。
この step が `from` を宣言していない step の record は、黙った no-op ではなくエラーになります。
実行が失敗した step record も同様にエラーになります。
失敗した step は読み取れるバリデーション済みの結果を一度も生み出していないからです。
同じキーについては scenario の中で pattern の capture が勝つのとまったく同じように、`--args` は今も `--use` に勝ちます。
id はまず `do/` で、次に各 run の `steps/` で探されるので、`nuka do` の呼び出しの step record も `nuka run` の step record も解決できます。
実際に取り出された record id はこの実行自身の `used` に載るので、複数回の `do` 呼び出しにまたがって手で組み立てた chain も、scenario が駆動した chain と同じくらい後から追跡できます。

claim step の `events` のキー(「実行イベントの数についての claim」を参照)も、同じように step record を受け取ります。
キーの `of` がその step を名指す step record が、そのキーの実行イベントを供給します。
claim は、その record が残した行、つまり各サービスの `events.<service>.jsonl` と `events-late.<service>.jsonl` を数え、そのサービスのプログラムが報告した種類には、各サービスのファイルの写しを使います。
読みの `of` はその record を名指し、claim の `actual_from` は producer を `<step>@<step record id>` として名指します。
1 つのキーに 2 つの step record を渡すと拒否されます。
claim は 1 つの実行のイベントを数えるからです。
どの `--use` も供給しないキーでは、その claim はキーの `of` を名指して `unjudged` になります。
record の読みが読む範囲は、producer の切り出しまでです。
切り出しが見た、どの step のものでもない行はそれぞれの数を広げ、そのあとに来たそうした行は読みません。
`nuka do` は system を止める前に、その step 自身の実行イベントがまだそろいうる間(行のまだないリクエスト、まだ perform していないジョブ)、最大 10 秒待ちます。
そこでは、あとの step のタイミングが変わることがないからです。
record は step の切り出しが読んだものを保ちます。
その間に届いたものは `events-late.<service>.jsonl` にあり、record の `events_late` はそうした行がサービスごとにすべてそろっているかを示すので、あとの `--use` は自分の読みがそろいうるかを知ります。
まだ 1 行も書いていないプログラムの system は待ちません。

claim step の `files` のキー(「前の step が変えたファイル」を参照)も、同じように step record を受け取ります。
キーの `of` がその step を名指す step record が、その `observed.processes` を供給し、claim の `actual_from` は producer を `<step>@<step record id>` として名指します。
1 つのキーに 2 つの step record を渡すと拒否され、どの `--use` も供給しないキーでは、その claim はキーの `of` を名指して `unjudged` になります。

`--use` が運ぶのは値そのものであり、それが指すものがまだそこにあるという保証ではありません。
上流の step が返した path は、fixture が所有するリソースを指していることがあります。
`do` の下では 1 回の実行が fixture の scope のすべてなので(「Fixtures」を参照)、後から別の `--use` 呼び出しがその path を読み込む時点では、その fixture はすでに teardown 済みかもしれません。
返り値が fixture が teardown するものを指しているかどうかは、schema からも step 自身のコードからも読み取れません。
だからこれは、実行より前に `check` が捕まえられる間違いではありません。

`do` の下で通った step は、それだけでは `run` の下でも通ることが示されたわけではありません。
`do` はすべての実行にそれぞれ専用のブラウザとそれ以外のすべてを与えますが、scenario はそのすべての step に 1 つの context を与えるので、2 番目の step は 1 番目が残したものをそのまま引き継ぎます(すでにログイン済みかもしれず、別のページにいるかもしれず、ダイアログが開いたままかもしれません)。
この 2 つの問いは別物であり、どちらの答えも他方の代わりにはなりません: `do` はその step が動くかどうかを問い、`run` はそこで動くかどうかを問います。
ログイン状態も含めて、`do` の呼び出しをまたいで持ち運ばれるものはありません。
ログイン状態が必要な step は、それを fixture から得ます。
これがいちばん厳しく効くのは、自分自身の setup が 2 回目の実行では no-op になってしまう step で、直すべきは engine ではなく feature の側です: 状態は step ごとに毎回立てるのではなく、それを行うと名前が言っている step の中で一度だけ立てます。

### 繰り返せない状態

ここまではすべて、何もない状態から始まります。
`nuka do` は実行のたびに専用のブラウザとそれ以外のすべてを与え、それが 1 回の呼び出しを単独で読めるものにする一方、探索を高くつくものにもします: 20 番目に試したいことの前には、19 個のことが立ちはだかります。
読み取りだけならこれは遅いだけで済みます。
繰り返せない作業、たとえば一度しか開けないアカウントや二重に発行されてしまう請求書では、それすら不可能です。

nukadoko は、そのために system を開いたまま保持することはしません。
agent のホストはすでに Playwright MCP サーバを動かせます。
このサーバは呼び出しをまたいで 1 つのブラウザを開いたまま保ち、agent は直前の呼び出しが残したページの上で操作できます。
nukadoko skill は、状態を繰り返せないブラウザのアプリについては agent をそちらへ向かわせ、そのサーバがつながっているかどうかの見分け方も示します。
nukadoko 自身のプロセスで同じことをすると、管理すべき 2 つ目のブラウザ、生の認証情報を保持する socket、アイドルタイムアウトが増えます。
それでいて、ホストのサーバがすでにしていること以上のものは何も得られません。

そのサーバがすることは何も evidence にはなりません。
step record も `run.json` も書きません。
レビュアーが読む run サマリは `run.json` から組み立てられます(「レビュー」を参照)。
だから探索からそのサマリへの道は、誰かが書いた feature と本物の `nuka run` を通るか、そもそも存在しないかのどちらかです。
30 回の呼び出しを経た system は、誰にも再現できません。
だからこそ、探索から出てくるのは、それをもとに書かれ、`nuka check` で確かめられ、ゼロからもう一度実行される scenario です。

### 人と一緒の walk

```sh
nuka run features/checkout.feature:12 --step      # バックグラウンドで
nuka step wait
nuka step next 1 --walk 1
nuka step stop 2 --walk 1
```

agent を隣にして scenario をレビューする人は、各 step を、その system がまだそこにあるうちに見たいものです。
step が残したページ、step が話しかけたプログラム、step が用意した fixture です。
`nuka run --step` は 1 つの scenario を実行し、各 step の後で、AfterStep hook が走って step record が書かれた時点で一時停止します。
system、ブラウザ、fixture は開いたままで、一時停止は答えが来るまで続きます。
答えるのは別のコマンドです。
`nuka step next <n> --walk <w>` は次の step を実行し、`nuka step stop <n> --walk <w>` は walk をそこで中止します。
walk が受け取る入力はこの答えだけで、それも feature が名指す 2 つの step の間だけです。
そのため前の節はそのまま成り立ちます。
scenario の外から nukadoko を通して system を動かすものは何もなく、walk には socket もアイドルタイムアウトもありません。

walk は 1 つの scenario の 1 回の実行です。
1 つの `<file>:<line>`、または scenario を 1 つだけ持つファイルを、1 つの environment で、`--repeat` を 1 より大きくせず、`--base` も付けずに実行します。
それより広い選択は `step-needs-one-scenario` で拒否されます。
中止の意味を 1 つにし、一時停止の番号を step の番号と同じにするためです。
1 つのプロジェクトで同時に走る walk は 1 つだけで、2 つ目の `nuka run --step` は `walk-in-progress` で拒否されます。

ブラウザを見守りたい人は、walk を始める前にそれを頼みます。
`nuka run --step --headed` は、nukadoko が `ctx.page()` のために開くブラウザを、ウィンドウ付きで起動します。
config の `browser` が何と言っていても、`headless: false` が優先されます。
walk は、すでに headless で起動したブラウザを切り替えられません。
ウィンドウを得るために walk を始め直すと、一時停止までのすべての step が、書き込む step も含めて、もう一度実行されます。
だから、選ぶのは始めるときです。
walk を始め直すために walk が出力するコマンドは、どれも `--headed` を保ちます。
このフラグは `--step` に縛られません。
run 全体を見守ることもでき、その run はほかの run と同じように判定します。
fixture や step が自分で起動したブラウザはそれ自身のもので、このフラグは届きません。
ウィンドウに名前付きのディスプレイが要るシステム(Linux と、そのほかの X11 や Wayland のシステム)では、`DISPLAY` も `WAYLAND_DISPLAY` も設定されていない `--headed` の run は、何も実行する前に `headed-no-display` で拒否されます。
そうしなければ、最初のページが、その前の step が書き込んだあとで失敗するからです。
名前はあっても開けないディスプレイは、ページを開く最初の step で Playwright が報告します。

2 つのコマンドは state ディレクトリのファイルを通して出会い、各ファイルの書き手は 1 つだけです。
`walk.lock/` は lock を取った walk ごとに 1 つのファイルを、walk の番号を名前として持ち、いちばん大きい番号が lock を持ちます。
その中身は、walk が生きているあいだは run の pid で、終わった後は `released` です。
run は次の番号のファイルを、存在しないときにだけ、pid を書いた状態で作って lock を取ります。
そのため、同じ持ち主が死んでいる、または解放されていると見た 2 つの run のうち、作れるのは 1 つだけで、もう 1 つは拒否されます。
作った後に自分より大きい番号を見つけた run は、身を引きます。
いちばん大きい番号より下のファイルは、そこから引き継いだ run が消します。
そのため、どの時点でクラッシュしても、いちばん上には死んだ pid が残り、次の run がそれを引き継ぎます。
`walk.json` は walk の状態(`starting`、`running`、`paused`、`ended`)を持ち、run だけがそれを丸ごと書いて、所定の場所へ rename します。
walk がないことを意味するのは、`walk.json` がないときだけです。
`nuka step` の呼び出しは、読めない `walk.json`(Windows では、run がファイルを rename で置き換えている最中に読むことがあります)を `--timeout` まで読み直し、それでも読めなければ、そのファイルを名指して `unexpected-error` で拒否します。
答えは `<run_dir>/answers/<n>.json` です。
`nuka step` はこれを存在しないときにだけ作って書き直さず、run は 100 ms ごとにこれを探します。
ファイル名が一時停止の番号なので、答えが動かせるのは、その人に見せた一時停止だけです。
答えは `--walk` で自分の walk も名指します。
これは各一時停止が表示する番号です。
そのため、後の walk が始まってから同じコマンドをもう一度実行すると `walk-not-current` で拒否され、そこにある walk を名指すだけで、何も動かしません。
同じ呼び出しを 2 回しても、2 回目は何も書きません。
同じ答えをもう一度送ると、その後に起きたことを表示します。
同じ一時停止への別の答えは `pause-answered` で、walk がいない一時停止や、終わった walk がたどり着かなかった一時停止への答えは `pause-not-current` で拒否されます。
これらの拒否はどれも `nuka step wait --walk <n>` を名指します。
これは、その walk がどこにいても、終わっていればその終わりも含めて報告します。
`nuka step wait` は walk が一時停止するか終わるまで待ち、何も答えません。
`--walk` を付けない wait は、ある `nuka step` の呼び出しがその walk の終わり方を表示するまで、いちばん新しい walk を対象にします。
そのため、誰も見ないうちに終わった walk(拒否、シグナル、kill)も 1 回は報告されます。
その後の wait は次の walk を待ち、1 つも始まらなければ、前の walk とその終わり方を名指して `walk-not-found` で拒否されます。
`nuka step` はこの事実を state ディレクトリの `walks-reported/<n>` として残します。
これは `nuka step` だけが 1 回だけ作る空のファイルです。
`--walk <n>` を付けた wait は、前に何が報告されていても walk n を報告します。
`nuka step` の各呼び出しが待つのは最長で `--timeout` 秒です(既定は 90 で、ホストがフォアグラウンドのコマンドに与える 2 分より短くしてあります)。
それを過ぎると、walk を、run がまだ scenario を始めていなければ `starting`、そうでなければ `running` として表示し、同じ呼び出しを `do` に載せます。

各一時停止で、run は `<run_dir>/pauses/<n>/` の下に、scenario が起動した各ブラウザコンテキストの開いている各ページについて、スクリーンショットと ARIA スナップショットを書きます(`page.png` と `page.aria.yml`、2 つ目のページは `page-2.*`、`pageAs` のコンテキストは `page.<name>.*`)。
fixture が自分で起動したブラウザは写しません。
このビューは step の record が書かれた後に取るので、record の中には決して入りません。
スクリーンショットはキャレットを残します(`caret: "initial"`)。
Playwright の既定はフォーカスのあるフィールドの style を書き換えてキャレットを隠し、次の step はその style を読んでしまうからです。
その人自身のブラウザに Chrome DevTools Protocol の口を開く案は、計測したうえで退けました。
その口に 2 つ目のクライアントがつながると、run が次に読むページを、fixture のサインインのまま、認証なしでクリックできてしまいます。
しかもその口を持つのは Chromium だけです。
walk が待っている間にページが送るもの(ポーリングするページや EventSource)は、一時停止した step の仕事ではありません。
そのため `pauses/<n>/http.jsonl` に書き、step の `http.jsonl` にも `after_step_end` にも数えません。

ARIA スナップショットは、各フィールドが持つ値を、パスワードのフィールドの値も含めて持ちます。
run は、どの record とも同じく、ロードした secret をすべてそこから redact し、各ビューの URL とタイトルからも redact します。
そのため、step が env file の値を入力したものは `{{secret.NAME}}` と読めます。
ロードした secret でない値は、ページが持つとおりに書かれます。
スクリーンショットは、ロードした secret を表示している部分を、テキストでも input や textarea の値でも、すべての frame で黒い四角で覆います。
最終スクリーンショットと同じです(「Environment、secret」を参照)。
ページそのものは元のままです。
1 つのページの 3 つの取得は、5 秒の締め切りを 1 つ共有します。
スクリプトが制御を返さないページは、どれにも答えないからです。
時間内に終わらなかった取得はビューの中で `null` になり(タイトルも同じです)、それでも walk は一時停止します。

中止すると、一時停止の後の step は飛ばされますが、After hook と teardown は走ります。
After hook には cucumber の `SKIPPED` が渡ります。
これは、step が全部は走らなかったテストケースを指す cucumber の語です。
fixture の `use()` には `"failed"` が渡ります。
scenario が終わっていないからです。
scenario のエントリは `status: "stopped"` と `stopped: { after_step, line }` を持ち、中止の後の step は `skipped` です。
セルは `stopped@<line>` で、行は `failed` です。
受け入れ基準が成り立つことを示すものが何もないからです。
`counts.stopped` はこれを `failed` とは別に数え、finding は `scenario-failed` ではなく `walk-stopped` です。
Allure の結果は `skipped` で、中止のことは status details に書かれます。
messages の stream では、中止の後の step が `SKIPPED` になります。
最後の step の後や、失敗した step の後(失敗の後の step はどのみち飛ばされます)には、中止するものが残っていません。
その一時停止の `remaining` は 0 で、`do` は `next` だけを名指します。
そこでの `stop` は答えとして残り、scenario の status は走ったとおりのままです。

scenario が失敗した一時停止は `failure` を持ちます。
`by` は、失敗した step なら `step`、通った step の後で AfterStep hook が失敗したなら `hook` です(一時停止の `status` は step 自身のままです)。
`message` は失敗した内容です。
`nuka step` はその一時停止を赤として表示します。
finding は失敗したものを名指す `walk-failed` で、終了コードは 1 です。
それでも walk は `next` を待ち続けます。
終了コードだけを読む呼び出し側に、失敗した scenario が通ったと伝わることはありません。

誰も答えない一時停止を終わらせるのはシグナルだけです。
どんな制限を設けても、考えている途中の誰かを断ち切ってしまうからです。
シグナルは、どの run とも同じく scenario とその fixture を片付け、walk は `interrupted` として、シグナルと終了コードとともに終わります。
`run.json` は書かれません。
scenario が走る前に止まる run(拒否、または `nothing-selected`)は、walk を `not-run` として、表示した finding とともに終わらせます。
例外を投げた run は、walk を `error` として、その `unexpected-error` とともに終わらせます。
どちらの場合も、その lock は解放されます。
kill されたりクラッシュしたりした run は、pid の死んだ walk を残します。
`nuka step` はそれを `walk-gone` として報告し、walk を始め直す `nuka run <file>:<line> --step` を添えます。

`run.json` の `walk` は `--step` のもとでだけあり、各一時停止を並べます。
並ぶのは、その step record、一時停止した時刻と答えが来た時刻、答え、ビュー、そしてその間にページが何かを送ったときの `http` です。
run サマリは、その run が walk だったこと、一時停止の数と最長のもの、そしてそれがレビュアーの承認する run ではないことを述べます。
step の間、system とブラウザは何に対しても開いていたからです。
すべての step を走った walk は計測した断定をそのまま持ち、読み手や CI のジョブは `walk` でそれを見分けます。

## Records

step record は、1 回の step 実行に対するツールの計測を含みます。
step が scenario 内で実行された場合も、`do` で実行された場合も形は同じです。
scenario record(「実行」を参照)は、次の粒度で同じ問いに答えます。
1 つの pickle の run が、順序付けられた step 全体で何をしたかを示します。
2 つの record は、同じ概念を異なる粒度で示します。
scenario record は独立したファイルではなく、その run の `run.json` の中の scenario のエントリです。
その `steps` 配列は各 step record を id とパスで示し、step record は自分の scenario record の id を持つので、どちらの record からでも他方にたどり着けます。

```json
{
  "schema_version": 4,
  "nukadoko": "...",
  "step_record_id": "step-20260801-143022-a1b2",
  "step": "create-project",
  "kind": "do",
  "args": { "name": "acme" },
  "args_origin": { "name": "command_line" },
  "result": { "id": "p_0001", "name": "acme" },
  "returns_dropped": [],
  "status": "passed",
  "mutates": true,
  "observed": { "processes": null, "http": 1, "files": null, "unmeasured": [] },
  "environment": "dev",
  "target_version": "1.4.2+abc123",
  "scenario_record_id": null,
  "run_id": null,
  "started_at": "...",
  "finished_at": "...",
  "evidence": {
    "dir": ".nukadoko/do/step-20260801-143022-a1b2",
    "trace": "trace.zip",
    "screenshots": [{ "file": "final.png", "at": "..." }],
    "http": "http.jsonl"
  }
}
```

- `schema_version` が先頭に来るので、読み手は残りを読む前に、どの形を持っているかを確かめられます(「CLI summary」を参照)。
  `nukadoko` は record を書いたバージョンです。
  `run.json` も、envelope のものとして両方を持ちます。
- `result` は信頼の錨です。
  returns のスキーマを通過しており、それを作ったのは(呼び出し側ではなく)ツールです。
  失敗時には `error: { kind, message }` がそれに置き換わります。
  compat の step は `result: null` を記録します。
- `returns_dropped` は、step のコードが返したキーを step の `returns` が落とした、`result` の中の場所を 1 つずつ示します。
  `z.object` は宣言していないキーをすべて落とし、それを含む union や intersection も同じく落とすので、そのようなキーは `result` のどこにもありません。
  このフィールドがあるので、読み手は、step が返さなかったキーと、`returns` が捨てたキーを見分けられます。
  `{ "at": ["user"], "keys": ["password"] }` は、step が返したとき `result.user` のオブジェクトが `password` を持っていたことを示します。
  `at` は `result` からのパスで、`result` そのものなら `[]` です。
  配列の添字は文字列で書きます。
  返された値がある場所にキーを持ち、`result` がその場所にそのキーのないオブジェクトを持つとき、どのスキーマが落としたかによらず、そのキーを数えます。
  catch が自分の値で置き換えた場合も数えます。
  値が `undefined` のキーは数えません。
  値のどのコピーも、そのキーを持たないからです。
  step が何も返さなかった場所に入った default や prefault も数えません。
  `returns` がどのキーを落としたかを nukadoko が見られない場所では、エントリは `keys` の代わりにその理由を示します。
  `{ "at": ["user"], "unmeasured": "the step returned a Proxy at user, which nukadoko does not read" }` がその例です。
  そのエントリは、その場所と、その内側のすべての場所を覆い、そこにあるスキーマがキーを失いうる場所にだけ現れます。
  nukadoko は、返された値を、値自身のコードを動かさずに読みます。
  getter は呼ばず、Proxy を通しては何も読まず、クラスのインスタンスがプロトタイプから得るキーも読まないので、これらは `unmeasured` になります。
  pipe や transform(最初のスキーマが `z.unknown()` か `z.any()` の pipe を除く)、キーのスキーマがキーを変えうる record(`z.string().toLowerCase()`)、そのどちらかを含む union や intersection は、step が返していない場所に値を置きうるので、これらも `unmeasured` になります。
  `returns` が何も落とさなかったとき、リストは `[]` です。
  動いた型付き step は、`passed` な record にこのフィールドを持ちます。
  claim step と compat の step にはパースする `returns` が無く、以前の nukadoko が書いた record にもこのフィールドはありません。
  その step の値についての claim は、このフィールドを読みます(「claim が判定する値」を参照)。
- `args` も同じ分かれ方をします(この背後にある拒否については「型付き step」を参照)。
  `passed` な record では `run` が実際に受け取った、スキーマで検証済みの値です。
  呼び出し側が書かなかったキーにスキーマ自身の `.default(...)` が入った場合も含みます。
  `failed` な record では与えられたものをそのまま保持します。
  スキーマがすでに拒否した値を、検証済みの形に組み立て直すことはできないからです。
  compat の step の `args` は、検証対象のスキーマが無いため、どちらの結果でも検証されません。
- `args_origin` は、`args` の各キーの出所を示します。
  `"capture"` は pattern の capture です。
  `"docstring"` と `"table"` は feature の行に付いたものです。
  `{ "from": { "step_record_id", "step", "key" } }` は前の step の result で、scenario の中の `from` か `nuka do` の `--use` を通したものです。
  `key` は読んだ result のキーです。
  `"command_line"` は `nuka do --args` です。
  `"schema"` は、検証の間に args のスキーマがそのキーを作ったことを示します(`.default(...)` や transform)。
  間違った値を見つけた読み手は、feature の行、step、上流の record を手で突き合わせずに、どの入力を直すべきかが分かります。
  位置で引数を受け取る compat の step と、キーのない args では現れません。
- bigint は、`args` でも `result` でも record のほかのどこでも、10 進数の文字列として保存されます。
  JSON には bigint が無いからです。
  `{biginteger}` のキャプチャを `z.bigint()` に結び付けると、`"v": "123456789012345678901234567890"` と記録されます。
  1 つの `nuka run` の scenario の中では、`from` の連鎖は次の step に bigint そのものを渡します。
  `nuka do` は `--use` の値を保存された record から読み、`--args` を JSON として読みます。
  そのため、step の `args` スキーマが bigint や Date を期待するところでは、保存された文字列を先にそれへ戻します。
  それ以外の文字列は、文字列のままスキーマに届きます。
  このとき読むのは、スキーマが受け取る側の型です。
  `z.coerce.bigint()` へ pipe した文字列、文字列を decode する codec、`z.preprocess()` の関数は、与えられた文字列をそのまま受け取ります。
  `z.bigint().transform(...)` は bigint を受け取ります。
  union のどれかの選択肢が、与えられた文字列をそのまま受け付けるなら、選択肢を宣言した順序にかかわらず、文字列はそのまま残ります。
- `scenario_record_id` と `run_id` は、この実行が何に属するかを名指しします。
  `run`-originated な step(`kind: "run"`)では所属する scenario record の id と `nuka run` 呼び出し自身の id、`do`-originated な step ではどちらも `null` です(`do` はどの scenario にも run にも属さないため)。
  `run_id` が無かったころは、ある step record がどの run のものかを知るのに別のファイルを開く必要がありましたが、いまは step record 自身が、この 1 回の実行が何をしたかについてすでにそうしているのと同じように、それに自分で答えます。
- `error.kind` は閉じた集合を使い、人が読むメッセージの隣に置かれます: `args_invalid`、`result_invalid`、`binding_invalid`、`world_invalid`、`timeout`、`unsupported`、`claim_broken`、`unobserved`、`claim_unjudged`、`step_error`。
  閉じているのは、レポートがこれに対して分類を行うからです(step ごとに拡張される開いた集合では、何も分類できません)。
  最初の 4 つは、契約があるからこそ存在する失敗を指し、return 値を捨てる runner の上に作られたレポートでは埋められない部分です。
  確信が持てない分類器が `step_error` を返すのは、契約違反を誤って主張するほうが、主張しないより悪いからです。
  `claim_broken` は、受け入れ基準が失敗したことを述べる唯一の種別です。
  claim step が値を読み、ある claim が成り立たなかったことを表します。
  `observe` が throw した claim step は `unobserved`、nukadoko が claim を判定できなかった claim step は `claim_unjudged` なので、壊れた準備、nukadoko 自身の失敗、失敗した受け入れ基準が同じ種別になることはありません(「Claims」を参照)。
  scenario record の中の hook record も同じフィールドを持ちます。

  | `error.kind` | step が失敗した理由 |
  | --- | --- |
  | `args_invalid` | args が step の `args` スキーマに合わなかった |
  | `result_invalid` | 返した値が step の `returns` スキーマに合わなかった |
  | `binding_invalid` | feature の行のテキスト、テーブル、doc string を step の args に bind できなかった(`nuka run` のみ) |
  | `world_invalid` | 宣言された World のキーへの書き込みが `defineWorld` のスキーマに合わなかった |
  | `timeout` | step または hook が決着する前に期限が来た |
  | `unsupported` | nukadoko が実装していない compat の形(`done` コールバック、または `"pending"` や `"skipped"` を返した) |
  | `claim_broken` | claim step が値を読み、少なくとも 1 つの claim が成り立たなかった |
  | `unobserved` | claim step の `observe` が throw し、claim を一つも判定しなかった |
  | `claim_unjudged` | claim step が値を読み、nukadoko が claim の判定の途中で失敗したので、その claim について何もわからない |
  | `step_error` | それ以外で、step または hook 自身のコードが throw した |

  `error.kind` が `step_error` の step record には `error.at` も入ります。
  コードが throw した場所で、スタックのうちプロジェクト自身のフレームを、プロジェクトのルートからの `path:line` で並べたものです。
  `node_modules` の中、インストールされた gem の中(bundle を含む `Gem.path` の下)、プロジェクトの外のフレームは除くので、先頭は読み手が開いて直せる行です。
  最大 5 つで、メッセージと同じように伏せ字にし、プロジェクト自身のフレームがなければこのフィールドはありません。

- `mutates` は step 自身の宣言を保持します(compat の step には記録すべき宣言がないため `null` になり、`false` にはなりません)。
  step record が計測したものと並んで置かれるため、宣言された値と計測された値を別の artifact なしに比較できます。
  claim step は、宣言すべき操作を持たないので `false` を記録します。
- `claims`、`observation`、`attempts` は claim step の record にだけ現れます。
  比較した値とそれぞれの出所を持つ各 claim、step が値を読めたかどうか、値を何回読んだかです。
  poll する claim step は `readings` も持ち、残した読み取りの実際の値を載せます。
  `settled` を宣言する step は `settled` も持ちます。
  各フィールドは「Claims」が述べます。
  claim step の `result` は `{}` です。
  後の step が読めるものを何も返さないからです。
- Evidence は harness によって収集され、step が自己申告することは決してありません。
  ブラウザが使われるときは Playwright の trace とスクリーンショット、`request` fixture の呼び出し、`page.request` と `context.request` の呼び出し、page 自身の document/XHR/fetch の通信はすべて http.jsonl に記録され、step record 自体が一次記録になります。
- `evidence.screenshots` は browser context ごとに 1 つのエントリを持ちます。
  デフォルトの context は `{ "file": "final.png", "at": "..." }`、`pageAs(name)` の context はそれぞれ `{ "file": "final.<name>.png", "at": "...", "as": "<name>" }` で、デフォルトが先です(「1 つの scenario の複数の人」を参照)。
  `pageAs` の context がある step で書いた trace チャンクは、`evidence.trace` の隣の `evidence.named_traces` に `{ "as", "file" }` として載ります。
  その context からの `actions`、`page_events` のエントリ、http.jsonl の行は `as` を持ちます。
  `showRequests`(「Environment、secret」を参照)を有効にすると、step 自身のリクエストを描いたページの trace が `evidence.requests_trace` に載ります。
  ブラウザを使う実行の evidence は以前は 2 つのファイルで、step が失敗するたびに同じバッファを別名でもう 1 つ保存していました。
  それを書くこと自体にコストは無かったものの、ツールが一度も計測していないことを暗に主張していました。
  「失敗」スクリーンショットが、最後に撮られたものとは別個の事実として存在するという主張です。
  実際にはそうではありませんでした。
  スクリーンショットは `run` がすでに返るか投げたあとに一度しか撮られないため、その 2 つ目のコピーは、それが名指す失敗に対してすでに古びている可能性がありました。
  `at`(ISO 8601。
  `started_at`/`finished_at` と同じ形式)は、その 2 つ目のファイルが一度も明言せずに肩代わりしていたものを、実物として言い当てます。
  この実行自身のタイムラインから何秒後にそのスクリーンショットが実際に撮られたか、です。
  `nuka run` では、スクリーンショットは scenario のもの(scenario record の `evidence.screenshots`)で、scenario が終わるときに撮り、step record の一覧は空です。
  `final.png` は scenario の終わりで、どの Then が判定した瞬間でもありません。
  ページを読んだ claim step には、その瞬間のための `judged_view` があります(「ページが見せていたもの」を参照)。
- `observed` は、その実行が届いたものとしてツールが見たものを、チャネルごとに 1 つのキーで持ちます。
  キーは `processes`、`http`、`files`、`unmeasured` で、step の page が http.jsonl に行を書いたときは `page_http` もあり、step が `measureMcp` を通して MCP の呼び出しを送ったときは `mcp` もあり、run に system の URL があるときは `program_log` もあります。
  system のプログラムのサービスが `{events}` を名指すとき、または system が `url` にあるときは `events` もあります。
  どのチャネルも 1 つの規則に従います。
  正確に計測できるものは計測し、計測できないものはそうと印を付け、メソッドから書き込みを推測しません。
  実行が一度も届かなかったチャネルは `0` ではなく `null` です。
  「何も計測しなかった」と「0 を計測した」は別の事実だからです。
  `unmeasured` は常にリストです。
  見えたが計測できなかったものを挙げるリストです。
  空のリストは、下の差し替えが計測できないものを何も見なかったことを言います。
  どの差し替えも届かないもの(この項目の終わり)については、何も言いません。
  step が書き込んだかどうかを述べるフィールドはありません(「キーワードの意味論」を参照)。
  POST はリクエストであって書き込みではなく、ファイルが `files` に載るのはディスク上のそのファイルの同一性が変わったからです。
  チャネルを記録するのは、step 自身の `run`、それが呼ぶ part、compat step の関数、Before、AfterStep、After の hook の関数の中です。
  hook の行は scenario の record ディレクトリに書かれます。
  executor はその周りにスコープを開きます。
  nukadoko は `fetch`、`node:http`、`node:https`、`node:child_process`、`net.Socket#connect` と `write` と `end`、`node:fs` の書き込み、`worker_threads.Worker`、`dgram.Socket#send` をプロセスごとに 1 回だけ差し替え、そのスコープに記録します。
  step の外では、差し替えたものは元の関数を呼ぶだけで、何も記録しません。
  差し替えたどの関数も、元の関数の `name`、`length`、promise の形(`exec` と `execFile` の `util.promisify`)、同期的な throw を保ちます。
  そのため step の外のコードには、Node が出荷したとおりの組み込みに見えます。
  step の中でも、記録が step のコードへ throw したり run を終わらせたりすることはありません。
  元の関数が拒む引数(ホストを持つ file URL、Symbol)は元の関数に届き、step は step の外と同じく元の関数自身のエラーを受け取ります。
  step の中の nukadoko 自身の I/O は、step のものとして記録しません。
  `runCommand` の起動、ブラウザの起動、`request` fixture の呼び出しの送信(その行がすでに記録します)、state ディレクトリの下への書き込みがそれです。
  Playwright のサーバ側のコードが行う書き込みも、どのコードがブラウザを起動したかによらず、step のものとして記録しません。
  trace のチャンク、ネットワークのログ、リソース、HAR、動画がそれです。
  Playwright のサーバは step 自身のプロセスと非同期コンテキストで動きます。
  そのため、これがなければ、context のオプションをヘッダと資格情報ごと持つ trace の書き込みが、step のファイルとして読まれてしまいます。
  `node:fs` の差し替えは、書き込み先のディレクトリではなく、呼び出しを行ったコードを呼び出しスタックから読んで、この 2 つを見分けます。
  Playwright のクライアントからの書き込みと、step が渡したパスでクライアントの呼び出しを実行するサーバのコードからの書き込みは、step のものです。
  そのため `page.screenshot({ path })`、`context.storageState({ path })`、`download.saveAs(path)`、`tracing.stop({ path })` が書く zip は載ります。
  Playwright のサーバからのそれ以外の書き込みは載らず、それを仕上げるために Node が行うこと(再帰的な `rm` が消すエントリ)も載りません。
  起動が `tracesDir` を名指さないとき、Playwright は trace の呼び出しスタックを自分の一時ディレクトリに置き、step の中の `tracing.stop` は step の呼び出しの一部としてそれを消します。
  そのため record は、そのディレクトリを removed として載せます。
  nukadoko が起動するブラウザは、起動の `artifactsDir` と `tracesDir` に書き、動画は context の `recordVideo.dir` に書きます。
  `config.browser` と `config.browserContext` が名指せばそのディレクトリで、名指さなければ nukadoko が実行の evidence directory の中に作り、ブラウザを閉じるときに消すディレクトリです。
  state ディレクトリの中にあるので、それを飛ばした終了のあとは、retention と `nuka clean` が消します。
  差し替えより前に `fetch` や `http.request` を変数に写したモジュールは元の関数を持ち続けます。
  そのため `nuka run` と `nuka do` は、config や step のファイルを読み込む前に差し替えを入れます。
  インターセプタは、どちらの順で入れても動き続けます。
  どの差し替えも、すべての引数をそのまま渡し、元の関数が返したものを返すからです。
  Node 22.22.0 で msw 2.15.0 と nock 14.0.17(どちらも @mswjs/interceptors 0.41.9 の上)を使い、step の中でモックした `node:http` の GET と `fetch` を 1 つずつ送って計測しました。
  差し替えより前に入れた場合は、どちらのリクエストもモックのレスポンスを持つ行になりました。
  差し替えより後に入れた場合は、`node:http` のリクエストは行になり、`fetch` はなりませんでした。
  インターセプタの `fetch` が、自分が置き換えた `fetch` を呼ばずに答えるからです。
  Worker 自身のグローバル、ネイティブアドオン、子プロセス自身の通信、差し替えより前に写された関数、差し替えより前に開いた接続、step より前に開いた接続を step が読むだけのときにその接続が運ぶもの、step の非同期コンテキストの外で動く処理(fixture が始めたサーバが呼ぶコールバック、ダウンロードが終わる前に呼んだ `download.saveAs` など)には、どの差し替えも届きません。
  ダウンロードが終わる前に呼んだ `download.saveAs` は、ブラウザが終わりを知らせたときに Playwright が実行します。
  これらは `unmeasured` に載りません。
- `observed.processes`(実行が一度も `runCommand` を呼ばなかったときは `null`)は、その実行の間に `runCommand` が起動した子プロセスを、呼び出し順に並べます。
  各エントリは `{ "command", "cwd", "exit_code", "duration_ms" }` です。
  シグナルがプロセスを終了させた場合は `"signal"` が加わり、`timeout` オプションがプロセスを止めた場合は `"timed_out": true` が加わります。
  POSIX の step の中では、各エントリに `"group"` も加わります。
  プロセスが終わったときにそのプロセスグループのプロセスがもう動いていなければ `"ended"` で、そのプロセスが始めたものはもう system へリクエストを送れません。
  1 つでも動いていれば `"running"` です(「実行イベント」を参照)。
  `command` は配列で、プログラムとその引数を順に持ちます。
  `command` は、ほかのフィールドと同じく redact されます。
  step の中では、各エントリに `"files"` も加わります。
  これは、起動の前と終了の後に `cwd` をたどった結果の差で、`added`、`changed`、`removed` のパスを `cwd` からの相対パス(区切りは `/`、ディレクトリは末尾に `/`)で並べます。
  サイズ、更新時刻、変更時刻、inode のどれかが違えば変更とみなすので、同じバイト列での書き直しも載ります。
  ファイルの中身は読みません。
  `node_modules` と `.git` のディレクトリ、そして run 自身が書き込む project の state ディレクトリはたどらず、`"skipped"` に名前を載せます。
  エントリが 20000 を超える作業ディレクトリや読めない作業ディレクトリでは、代わりに `{ "unmeasured": "<理由>" }` になります。
  その下のファイルやディレクトリが、たどっている間に消されたときは、そのたどりには無いものとして扱うので、走りながらディレクトリを作っては消すプログラムでも一覧が残ります。
  計測するのはプロセスではなくディレクトリなので、同じときにそこへ書き込んだほかのものも差に含まれます。
  プロセスがその stream に書き込み、実行に evidence directory があるときは、各エントリに `"stdout"` と `"stderr"` も加わります。
  値はその directory にあるファイルの名前(`process-<n>.stdout.txt` または `process-<n>.stderr.txt`)で、ファイルは stream の全体を持ちます。
  中身は http.jsonl と同じく redact され、step 自身の `redact` の値も置き換えられます。
  出力をフィールドではなくファイルにするのは、出力は大きくなることがあり、`run.json` が写すエントリを小さく保つためです。
  step がプロセスに `input` を書いたときは、`"stdin"` がそれを持つ `process-<n>.stdin.txt` を指します。
  中身は同じように redact されます。
  各エントリには `"env"` も加わります。
  これはランナーの環境変数に対するプロセスの環境変数の差で、`{ "added": {...}, "changed": {...}, "removed": [...] }` か、step が `env` を渡さなかったときは `{ "inherited": true }` です。
  環境変数の全体ではなく差にするのは、ランナーの環境変数は step について何も言わない変数を何十も持ち、その一部は資格情報だからです。
  名前はすべて記録され、`removed` は名前のリストです。
  値を見せるのは、資格情報ではないと nukadoko が判断できるときだけです。
  それは、制御文字を含まず、プロセスが終わったときに存在する絶対パス(`/...`、または `C:\...` のような Windows のドライブのパス)、10 進の整数、`true` か `false` で、エントリのほかの部分と同じく redact されます。
  それ以外の値は `{ "hidden_bytes": <n> }` で、UTF-8 のバイト長です。
  ここでは、読み込んだ secret を redact するだけでは足りません。
  step は、自分で持つ値(step が署名したトークンなど)を `env` で渡すからです。
  record が資格情報の漏れる場所になってはいけません。
  それでも、step を判断する読み手にはパスと数値が必要で、バイト長は値が空かどうかを伝えます。
  パスが存在することを求めるのは、形だけでは何も証明できないからです。
  base64 は `/` で始まることがあるので、トークンがパスに見えることがあります。
  しかし、トークンはどのファイルも指しません。
  その結果、プログラムに作るよう伝えたのに作られなかったパスは隠されます。
  `"traceparent"` は、nukadoko がプロセスの環境変数に入れた `TRACEPARENT` です(「trace context とプログラムのログ」を参照)。
  run に system が無いとき、または step が自分で設定したときは、ありません。
  `env` は step が選んだものなので、その値を示しません。
  `n` は実行の中のプロセスを 1 から数えます。
  1 つの scenario の hook が同じ directory を共有するときは、空いている次の番号に進みます。
  step を確かめる人には、プログラムが出力したものが必要です。
  step の result には、step が返すと決めた部分しか残りません。
  step 自身が持つ値(step が署名したトークンなど)は読み込んだ secret ではありません。
  `redact: { NAME: value }` を渡すと、その値は `command` の中で `{{secret.NAME}}` と書かれ、プログラムには本当の値が渡ります。
  `secret(name, value)` は、ほかのすべての面からもその値を外します(「Environment、secret」を参照)。
  `runCommand(command, args, { cwd, env, input, timeout, redact, files })` は `nukadoko` からの import であり、fixture ではありません。
  0 以外を含むすべての終了で `{ exitCode, signal, stdout, stderr, files }` に resolve し、reject するのは、プログラムを起動できなかった場合と `timeout` がプロセスを止めた場合だけです。
  POSIX の step の中では、プロセスは自分のプロセスグループと自分のセッションで起動するので、制御端末を持たず、端末の Ctrl-C も届きません。
  step を走らせるプロセスは、受け取った SIGINT、SIGTERM、SIGHUP のそれぞれを、まだ動いているそのようなプロセスのグループへ渡します。
  `timeout` は、グループのすべてのプロセスに SIGTERM を送ります。
  ほかの場所での呼び出しは、呼び出し元のプロセスグループのままです。
  `files` はエントリの `"files"` と同じ値で、step の外でそれを読む呼び出し元のためのものです。
  コマンドが書いたものについての claim は、step が返す値からではなく、claim step の `files` を通してエントリを読みます(「前の step が変えたファイル」を参照)。
  `files` は step の中では必ずあり、step の外では `files: true` を渡したときだけあります。
  Windows では、`npm` のような拡張子のないプログラム名を `PATH` と `PATHEXT` で探し、`.cmd` と `.bat` のファイルは `cmd.exe` を通して各引数をそのまま渡して実行します。
  そのため step はどのプラットフォームでも同じ名前でプログラムを指定でき、`command` には step が書いた名前が残ります。
  step の `run`、part、compat step の中の呼び出しはエントリを加えます。
  それ以外の場所の呼び出しは同じように動き、エントリを加えません。
  step がほかの手段(`node:child_process` の直接利用)で起動したプロセスは計測されず、代わりに `observed.unmeasured` に載ります。
  step の record を作る時点でまだ動いているプロセスは載りません。
  step の record を書いたあとに step のコードが起動したプロセス(残したタイマーから、またはタイムアウトのあとに)は、その step のものであり、そのとき動いている step のものではありません。
  record は確定しているので、そのエントリは record の隣に `"after_step_end": true` を付けた `process-<n>.json` として書かれ、出力のファイルはいつもどおり書かれ、run サマリがそれを数えます(下の `after_step_end`)。
- `observed.http`(実行が何も送らなかったときは `null`)は、step 自身のプロセスが `fetch`、`node:http`、`node:https`、または Playwright の request context(`request` fixture、`page.request`、`context.request`)を通して送ったリクエストを数えます。
  各リクエストは step の http.jsonl(下の `evidence.http`)の 1 行で、本文を持ちます。
  page 自身の通信は、ここでは数えません。
  送ったのはブラウザであり、その行は `observed.page_http` が数えます。
  step のコードが自分で作った request context(`playwright` の `request.newContext()` で、compat の World が作ることがあります)は step 自身のプロセスから送るので、そのリクエストは `via: "node:http"` か `"node:https"` の行です。
  step の record を書いたあとに step のコードが始めたリクエストは、ここでは数えません。
  その行は、`"after_step_end": true` を付けて、その step の http.jsonl に書かれます。
- `observed.page_http` は、step の http.jsonl のうち、step の page が書いた行(`via: "page"`、下の `evidence.http`)を数えます。
  数えるのは、record を作る時点までに届いたレスポンスの行を書き終えてからです。
  1 行も無かったときは現れません。
  page がすべての通信をしたブラウザの step は、`http: null` で `page_http` が 0 より大きくなります。
  step 自身のコードは何も送らず、page のリクエストは測られた、という意味です。
  record を書いたあとに届いたレスポンスも、その step の http.jsonl に書かれますが、ここでは数えません。
- `observed.program_log` は、プログラムのログのうち step の切り出しで、`{ "trace_id", "lines", "file", "stamped" }` です。
  `url` の system では、nukadoko がそのログを読まないので `null` です。
  run に system の URL が無いときは現れません(「テスト対象のプログラム」、「trace context とプログラムのログ」を参照)。
- `observed.events` は、プログラムの実行イベントのうち step の切り出しで、`{ "trace_id", "stamped", "services", "process_spans", "whole", "open" }` で、step が MCP の呼び出しを送ったときは `"mcp_spans"` も持ちます。
  `url` の system では `null` です。
  `services` の各要素は `{ "lines", "file", "kinds", "stamped", "stamped_spans", "unreadable", "unowned", "process_requests" }` で、実行イベントを読まないサービスでは `null` です。
  system のプログラムのどのサービスも `{events}` を名指さないときは現れません(「実行イベント」を参照)。
- `observed.mcp` は、`measureMcp` が包んだ transport を通して step が送った MCP の呼び出しと通知を数えます。
  それぞれは step の mcp.jsonl の 1 行です(下の `evidence.mcp`、「MCP の呼び出し」を参照)。
  1 つも送らなかったときは現れないので、MCP のクライアントを使わない step は前と同じに読めます。
  step のコードが record を書いたあとに送った呼び出しは、ここでは数えません。
  その行も、その step の mcp.jsonl に `"after_step_end": true` を付けて書かれます。
- `observed.websocket` は、step の websocket.jsonl(下の `evidence.websocket`)の行を数えます。
  行は、step が走っている間に、グローバルの `WebSocket` で作った socket が開いたこと、閉じたこと、送ったフレームと受け取ったフレームのそれぞれです。
  1 つも無かったときは現れません。
  送ったフレームは、それを送ったコードの step に数えます。
  開いたこと、受け取ったフレーム、閉じたことは、socket を作った文脈(多くは fixture)に届くので、届いたときに走っていた step に数えます。
  step の record を書いたあと、次の step が始まる前に届いたものは数えません。
  その行は、その record の隣に `"after_step_end": true` を付けて書かれます。
  このような socket の下の接続は記録されたものとして扱うので、`unmeasured` の socket にはなりません。
  `node:http` の上のライブラリ(`ws` パッケージ)で作った socket はこの方法では見えません。
  そのハンドシェイクは http.jsonl の行になり、運ぶものは `unmeasured` の socket になります。
- `observed.files`(実行が何も変えなかったときは `null`)は、step が変えたパスを並べ替えて並べます。
  各エントリは `{ "path", "change", "bytes", "content" }` です。
  2 つの出どころをまとめます。
  1 つは scratch のディレクトリ(「Context API」を参照)の、step の `run` の前と後の比較です。
  これは `runCommand` の子プロセスを含むどのプロセスの書き込みも見ます。
  step の間に作られた scratch のディレクトリは、空のディレクトリと比べます。
  もう 1 つは、step 自身のプロセスの `node:fs` の書き込みの呼び出し(`writeFile`、`appendFile`、`mkdir`、`rm`、`rename`、`copyFile`、書き込みフラグ付きの `open`、書き込み stream と、それぞれの sync 版と promise 版)です。
  これは state ディレクトリの外のどこのパスでも、system のディレクトリ(「テスト対象のプログラム」を参照)の中のパスでも名指し、最初の呼び出しと step の終わりとでそのパスの同一性(サイズ、更新時刻、変更時刻、inode)が違えば、そのパスを数えます。
  したがって、失敗した呼び出し、すでにあるディレクトリの `mkdir`、step の中で作って消したファイルは載りません。
  `lstat` の `ENOENT` と `ENOTDIR` は、そのパスが存在しないことを示します。
  最初の呼び出しか step の終わりで同一性を読めないパス(`lstat` が `EACCES`、`ELOOP` などのエラーで失敗したもの)は、どちらの種類の変化でもありません。
  そのパスは kind が `files` の `unmeasured` のエントリ `<path> could not be inspected: <code>` になり、run は続きます。
  両方の出どころが同じパスを名指すときは、scratch の比較が勝ちます。
  project のルートはたどりません。
  たどると多くの step の所要時間より長くかかり、dev サーバの書き込みを step のものと読んでしまうからです。
  同じ理由で、system のディレクトリもたどりません。
  テスト対象のプログラムがそこに書くファイルは `observed.files` に載らず、プログラムの仕事はプログラムのログに現れます。
  step 自身のプロセスがそこに書いたものは、ほかと同じように載ります。
  `path` は絶対パスで、ディレクトリは末尾に `/` が付きます。
  `change` は `added`、`changed`、`removed` のどれかです。
  `bytes` は step の後のファイルのサイズで、`content` は step の後のそのテキスト(下記)です。
  `content` は 1 ファイルあたり 8 KiB までです。
  step がファイルの中身を読むのは全部で 64 KiB までで、テキストでもバイナリでも、読んだバイトはすべてこの上限に数えます。
  バイナリのファイルはテキストを残しませんが、読む手間は同じだからです。
  step の上限を超えたファイルは開きません。
  その `bytes` は `lstat` によるサイズで、`content` は `{ "text": "", "bytes", "truncated": true }` です。
  ディレクトリと消えたパスはどちらも持ちません。
  `run.json` は `content` を除いてリストを写します。
  20000 を超えるパスに書いた step では、最初の 20000 が載り、残りについて `unmeasured` のエントリが 1 つ加わります。
  比べられなかった scratch のディレクトリも `unmeasured` のエントリになります。
- `observed.unmeasured` は、step が行い、ツールには見えたが計測できない操作を、異なる操作ごとに 1 回ずつ `{ "kind", "detail" }` で並べます。
  `child_process` は `runCommand` ではなく `node:child_process` で起動したプロセスです。
  `detail` は、その呼び出し、プログラムの名前(パスの最後の部分をどちらの区切り文字でも切り出したもの、またはシェルのコマンドラインで `NAME=value` の代入ではない最初の語の、同じ最後の部分)、渡された引数の数で、たとえば `execFile git with 2 arguments` です。
  引数は載せません。
  そのプロセスは計測しておらず、step は自分が持つトークンを、ほかのどこへでも渡すのと同じくらい簡単にコマンドラインへ渡します。
  しかもこれらの呼び出しには、それを名指す `redact` のオプションがありません。
  同じ理由で、`detail` は `=` を含む語を持ちません。
  代入は数えず、`=` を含むプログラムの名前は `(name hidden: it holds an equals sign)` になります。
  シェルのコマンドラインは POSIX のシェルと同じように語に分けます。
  ただし Windows の上と `cmd.exe` のシェルでは、バックスラッシュはパスの区切り文字で、語をまとめるのはダブルクォートだけです。
  呼び出しは、プロセスを起動していれば、そのプロセスがどう終わっても記録します。
  プログラムが 0 以外で終了した、または時間切れになった `execSync` や `execFileSync` も記録し、step はその呼び出し自身のエラーをそのまま受け取ります。
  引数で throw した呼び出しや、プログラムが見つからなかった呼び出しは何も起動しておらず、記録しません。
  コマンドを記録したい step は、それを `runCommand` で起動します。
  `worker_thread` は `worker_threads.Worker` です。
  そのグローバルにはどの差し替えも届かず、`detail` はそのスクリプトを名指します。
  `socket` は、記録したリクエストのどれにも属さないクライアントの通信で、step の record を作るときに判定します。
  step が開いた接続(データベースのクライアント)では、`detail` は `connect <host>:<port>` か socket のパスです。
  step より前に開いた接続に step が書いた場合(fixture が開いたプール、keep-alive のクライアント)は、接続ごとに 1 回、`write to <host>:<port>, a connection opened before the step` です。
  Upgrade した接続や CONNECT のトンネルがハンドシェイクのあとに運ぶものは、`traffic after the upgrade of <url>` か `traffic through the CONNECT tunnel to <host>:<port>` です。
  そのハンドシェイクのリクエストは、それ自身の行になります。
  step が `node:dgram` で送った UDP のデータグラムには記録するレスポンスがなく、宛先ごとに 1 回、`send to <host>:<port>` です。
  接続済みの socket では、宛先は接続先です。
  接続は、nukadoko 自身の I/O が開いたとき、または `fetch`、`node:http`、`node:https`、`request` fixture、ブラウザからの記録したリクエストを運ぶときに、計測済みと数えます。
  agent がいつその接続をリクエストに渡しても同じで、少し遅れて接続する proxy の agent も含みます。
  判定するのは `Socket#connect` を呼ぶ接続だけです。
  そのため、コンソールの出力、`process.stdout` と `process.stderr`、`runCommand` が書く stdin、サーバが受け入れた接続、`--concurrency` の worker プロセスが使う IPC のチャネルは、これに当たりません。
  `files` は、比べられなかった scratch のディレクトリ、step が書いたパスのうち同一性を読めなかったもの、またはパスの上限を超えた step です。
  `page_request` は、page の DevTools のセッションを開けなかった、またはその Fetch のフィルタを拒まれたために、`traceparent` なしで system へ送られた Chromium の page のリクエストで、step と理由ごとに 1 回です。
  `detail` はその理由とブラウザ自身のメッセージで、たとえば `requests a page sends to the system go without a traceparent: cdpSession.send: Protocol error (Fetch.enable): Internal error` です。
  run サマリは、ここにエントリがある step ごとに 1 行を載せ(下の run サマリを参照)、エントリがない step については何も加えません。
- `after_step_end`: step のコードは、残したタイマーから、またはタイムアウトのあとに、record を書いたあとも動き続けることがあります。
  そのとき始めたリクエストや `runCommand` のプロセスは、その step のものであり、そのとき動いている step のものではありません。
  どの境界も、開いたときの evidence のディレクトリを持ち続けるからです。
  record は確定しており書き直さないので、その操作は record の隣に `"after_step_end": true` を付けて書かれます。
  リクエストはその step の http.jsonl の行に、プロセスは `process-<n>.json` のエントリに、MCP の呼び出しはその step の mcp.jsonl の行になります。
  scenario record の step のエントリと `run.json` の step は、`"after_step_end": { "requests", "processes" }` を持ちます。
  MCP の呼び出しをあとで始めたときは `"mcp"` も持ちます。
  これは scenario が終わる前に始まったものの数です。
  リクエストを始めたときは `"http": "http.jsonl"` も加わります。
  これはその行を持つ、step record のディレクトリにあるファイルで、すべての行が record のあとのものなら、record の `evidence.http` はそれを名指しません。
  run サマリは、その数とそのファイルを step の行に挙げます。
  数えたリクエストには、どれも行があります。
  run(または `nuka do` の呼び出し)が終わるときにまだ開いているリクエストは、そのとき、`run.json` より前に書かれます。
  その行は `"status": 0` と `"error": "no response before the run ended, <n> ms after it was sent"` を持つか、届いた分の本文を持ちます。
  record を書いたあとのファイルの書き込み、socket、`runCommand` を通さずに起動したプロセスは、どこにも記録されません。
- 本文やファイルの中身はテキストとして `{ "text", "bytes" }` で残します。
  `text` が先頭だけを持つときは `"truncated": true` が加わります。
  バイト列が UTF-8 でなければ `"binary": true` が加わり、`text` はありません。
  nukadoko がまったく読まなかったとき(Playwright が自分でエンコードする multipart の本文、または step が `fetch` の `init` に渡した stream や FormData の本文で、`fetch` が送るものを変えなければ読めないもの)は `{ "unread": "<理由>" }` です。
  バイト列はデコードし、redact してから切り詰めます。
  そのため、切り詰めが分断するはずの secret はすでに置き換わっており、読んだ部分の終わりに残った secret の断片は捨てられます。
  `bytes` は、終わりまで読んだ本文か、サイズが分かる本文(文字列、バッファ、Blob)の、redact する前の全体のサイズです。
  nukadoko が自分の複製から読む `fetch` の本文(レスポンス、または Request のアップロード)は、最初の 32 KiB を 1 チャンク超えるところまでしか読まず、そこで手放します。
  そのため、どれだけ長い本文でも、記録のために step のプロセスが使うのはその分までで、step 自身の複製は自分のペースを保ちます。
  nukadoko がそこで読むのをやめた本文と、nukadoko が待つのをやめたとき(step の境界、または run の終わり)にまだ届いていた本文は、`bytes` の代わりに `"bytes_read"` を持ちます。
  これは nukadoko がやめる前に読んだバイト数で、全体のサイズではありません。
  そうした本文には必ず `"truncated": true` が付き、nukadoko が待つのをやめたときは `"incomplete": true` も付きます。
  nukadoko が起こしたのではないエラー、中断、終わる前の close で終わった本文(サーバが中断した、step がレスポンスを destroy した)は、`"bytes_read"` と、起きたことの最初の 1 行である `"error"` を持ちます。
  そうした本文は `incomplete` を持ちません。
  2 つはリクエストについて別のことを述べるからです。
  step の境界は、まだ届いているレスポンス本文を最大 1 秒待ち、届いた分を残します。
  event stream は終わらず、step record はそれを待たないからです。
  step が読み始めなかった `node:http` や `node:https` のレスポンス(`data` や `readable` のリスナーがなく、resume も pipe もされていない)は待ちません。
  その行は flush のときに `"response_body": { "unread": "the step did not read the body" }` を付けて書かれます。
  各行はリクエストが終わったときに追記されます。
  そのため、step がどれだけ多く送っても、終わったリクエストが step のプロセスに残すのはその数だけです。
  step が文字列として求めた本文(`setEncoding` のあと、またはエンコーディングを渡した書き込み)は、まずバイト列に戻すので、同じようにデコードし redact します。
- `evidence.http`(少なくとも 1 回の呼び出しが記録されたときだけ現れます)は http.jsonl を指します。
  1 行に 1 つの JSON オブジェクトで、形は `{ "method", "url", "status", "duration_ms", "via", "request_body", "response_body" }` です。
  `via` は、`request` fixture、または `page.request` か `context.request` を通した呼び出しなら `"request"` です。
  step 自身のコードがその API で送ったもの(`observed` を参照)なら `"fetch"`、`"node:http"`、`"node:https"` です。
  page 自身が行ったもの(`page` のナビゲーションや page 内の `fetch`/XHR)なら `"page"` です。
  どのエントリにも必ず付くため、読み手はその行がどの経路から来たかを形だけから推測せずに済みます。
  `"page"` 以外のどの行にも `"request_body"`(リクエストが何も送らなかったときはありません)と `"response_body"`(レスポンスが届かなかったか、HEAD、204、304、`content-length: 0` のように本文がなかったときは、どのクライアントでもありません)があり、それぞれ 16 KiB までのテキストとして残します(下記)。
  本文がない行は、ステータスの時点で書かれます。
  `traceparent` を持って出ていったリクエストの行は、出ていった値(nukadoko のものか step 自身のもの)を `"traceparent"` として、それを受け取ったオリジンを `"traceparent_sent_to"` として持ちます(「テスト対象のプログラム」を参照)。
  page の行も、ブラウザが送った値として持ちます。
  それ以外のヘッダは書きません。
  ヘッダは cookie と資格情報を運び、page のヘッダは trace が持つからです。
  page の行は本文を持ちません。
  page の通信は trace がすでに持つからです。
  step 自身が行った呼び出しは、結果にかかわらず記録されます。
  接続の拒否や、エラーステータスに対する `failOnStatusCode` のように、throw した呼び出しも含みます。
  `url` はレスポンスが返ってきた絶対 URL で、`params` が適用され、リダイレクトも辿られた後のものです。
  `via: "page"` のエントリと同じ形です。
  `declared_url` は step が渡した文字列で、`url` と異なるときだけ現れます。
  レスポンスが無いときは `status` が `0` になり、`error` に失敗メッセージの最初の 1 行が入ります。
  そのとき分かっている URL は宣言された文字列だけなので、それが `url` になります。
  `status` が `0` なら、必ず `error` があります。
  どのクライアントにも 1 つの規則が当てはまります。
  step の境界が待つのをやめたとき(最大 1 秒)にレスポンスがないリクエストは、そのときに `"error": "no response before the step ended, <n> ms after it was sent"` を付けて書かれ、あとで届いたレスポンスは何も変えません。
  `<n>` はそのリクエストに与えられた時間で、待つ間に step の残ったコードが送ったリクエストでは、境界が待った時間より短くなります。
  レスポンスもエラーもなく閉じたリクエストは `"error": "the request was closed before a response arrived"` を持ちます。
  送る前に throw する `fetch`(使用済みの Request、本文付きの GET)は、`fetch` が出すエラーを持つ行になり、step はそのエラーをそのまま受け取ります。
  `fetch` は step が渡した引数を、複製せずそのまま受け取ります。
  `init` は Request でも、メンバーがプロトタイプ上の getter であるオブジェクトでもよく、複製するとそれらが落ちるからです。
  system へのリクエストの `traceparent` は、undici が送る各ホップに足し、step の引数には決して足しません(「テスト対象のプログラム」を参照)。
  `node:http` を通る Upgrade(`ws` パッケージの WebSocket で、グローバルの `WebSocket` は `evidence.websocket` に残ります)や CONNECT は、ハンドシェイクの実際のステータス(101 またはトンネルのステータス)を持つ行で、CONNECT の `url` はその宛先の `<host>:<port>` です。
  接続がそのあとに運ぶものは `unmeasured` の socket になり、step の境界はそれを待ちません。
  追記の失敗で step が失敗することはありません。
  失敗は `http_log_failed`(下記)に数えられます。
  page のリクエストの行は、そのリクエストを送った step のものです。
  パスはリクエストが始まった時点で決まり、その step が返ったあとにレスポンスが届いても、そこへ追記されます。
  page の通信のうち http.jsonl に届くのは `document`、`xhr`、`fetch`(Playwright 自身の `request.resourceType()`)のリクエストだけです。
  実際のページ読み込みは画像やスタイルシート、スクリプトを何十件も引き込みますが、それを受け入れ確認の目的で読み手が 1 つずつ追うことはなく、そのすべてを保持しようとするファイルはそもそも読み手が開けるものではなくなってしまいます。
- `evidence.mcp`(少なくとも 1 つの MCP の呼び出しが記録されたときだけ現れます)は mcp.jsonl を指します。
  1 行に 1 つの JSON オブジェクトで、`measureMcp` が包んだ transport を通して step が送った呼び出しと通知のそれぞれです(行の形は「MCP の呼び出し」にあります)。
  行は、呼び出しに答えが来たとき、step の境界が答えを待つのをやめたとき、または transport が閉じたときに追記します。
  通知の行は、送ったときに追記します。
  追記に失敗しても step は失敗しません。
- `evidence.websocket`(少なくとも 1 つの WebSocket の出来事が記録されたときだけ現れます)は websocket.jsonl を指します。
  1 行に 1 つの JSON オブジェクトで、nukadoko が見た順の出来事のそれぞれです。
  形は `{ "event", "socket", "url", "at" }` で、`event` は `open`、`sent`、`received`、`close` のどれかです。
  `socket` はプロセスの中で socket に振った番号なので、同じ URL への 2 人の socket のフレームも区別できます。
  テキストのフレームは、step の secret を redact して本文と同じように残した `data`(最大 16 KiB で、それを超えて切り詰めたときは `"truncated": true`)と、UTF-8 での大きさ `bytes` を持ちます。
  バイナリのフレームは `"binary": true` と `bytes` だけを持ちます。
  `open` はサーバーが subprotocol を選んだときに `protocol` を持ち、`close` は `code` と、空でないときは `reason` を持ちます。
  開いていない socket への send はフレームになりません。
  socket がそれを捨てるからです。
  追記に失敗しても step は失敗しません。
- `evidence.attachments`(空でないときだけ現れます)は、`evidence.attach`/`evidence.path` がこの実行で実際に書き込んだものを、`{ "name", "file", "at" }` の形でそれぞれ並べたものです(「Context API」を参照)。
  `name` は step が頼んだ名前、`file` は実際にディスクへ書かれたファイル名で、`evidence.dir` からの相対パスです。
  この 2 つが違うのは、同じ `name` がこの実行で 2 回以上使われたときだけです。
  大文字小文字だけが違う `name` も、ここでは同じ名前です。
  2 回目以降の使用には、拡張子の手前に `-2`、`-3`、... が挿入され、最初のファイルを上書きすることはありません(`dup.txt` の次は `dup-2.txt`、`Report.txt` の次は `report-2.txt` になり、1 つのファイルが黙って置き換わることはありません)。
  `at` は harness 自身が取得し、step が渡すことはありません。
  `attach` については書き込みが完了した時点、`path()` で払い出したファイルについては実行がその存在を確認した時点のそのファイル自身の mtime です。
  これは `sections`/`polls`/`evidence.screenshots[].at` がすでに従っている、計測であり宣言ではないという同じ規則であり、attachment を同じ絶対的なタイムラインに乗せます。
  `path()` を呼んだだけで、返されたパスに何も書かれなければ、エントリは 1 つも現れません。
  ディスク上に存在すると確認できたファイルだけが載るという、`evidence.http`/`evidence.trace` がすでに従っている「証跡は存在するファイルだけを指す」規則と同じです。
  `path()` で払い出したファイルが実際に書かれたかどうかは、harness が確認して決めるのであって、fixture 自身が呼び出しを覚えておいて決めるのではありません。
  パス区切りを含む、あるいは `.`/`..`/空文字列のいずれかと等しい `name` は、何も書き込む前に拒否され、黙って安全な形に書き換えられることはありません。
  `record.json`、`final.png`、`trace.zip`、`http.jsonl`、どのサービス名についても `program-log.<service>.txt` と `program-log-late.<service>.txt` と `events.<service>.jsonl` と `events-late.<service>.jsonl`、`events-read.jsonl`、`mcp.jsonl`、`judged`(claim step の `judged_view` が入るディレクトリ)と等しい `name`、`nuka do` での `system` という `name`、有効な `pageAs` の名前についての `trace.<name>.zip` と `final.<name>.png` という形の `name`、そして `process-<n>.stdout.txt`、`process-<n>.stderr.txt`、`process-<n>.stdin.txt`、`process-<n>.json` という形の `name` も、同じように拒否されます(`ReservedEvidenceNameError`)。
  大文字小文字だけが違う綴りも拒否されます。
  それらは harness がこの directory に自分で書くファイルです。
  100 件で上限を設け、`at` で並べ替えます。
  `page_events`/`actions` と同じ規約です。
  その上限に達したときの真の総数は、下記の `truncated.evidence` に載ります。
  `truncated.actions` がすでに使っている、同じ兄弟フィールドです。
  step record の `name`/`file` という文字列は、他のどのフィールドとも同じ 1 回の redact を通ります。
  attachment 自身のファイルの *中身* は決して redact されません(任意のバイト列を redact すれば、保護するのと同じくらいの頻度で壊してしまうからです)。
  `attach` に渡すものを secret 抜きに保つのは、step 自身の責任です。
- `evidence.scratch`(空でないときだけ現れます)は、`scratch.dir`/`scratch.copy` がこの実行で作ったディレクトリの絶対パスを、作った順に並べたものです(「Context API」を参照)。
  ディレクトリは scenario が終わるときに削除されます。
  そのため、ここにあるパスは step が作業した場所を示すもので、まだ存在するファイルを示すものではありません。
- `http_omitted` は、少なくとも 1 件の page 由来のリクエストが省かれたときだけ現れます。
  省かれたものを数えることで、その省略を可視化します。
  http.jsonl に入らなかった分をリソースタイプ別に数えます。
  例えば `{ "image": 34, "stylesheet": 5, "script": 12 }` です。
- `http_log_failed`(数値)は、少なくとも 1 行の http.jsonl への追記に失敗したときだけ現れます。
  例えば step のディレクトリが無い、ディスクが満杯、権限が無い、といった場合です。
  失われた行の数を数えるので、step が送ったのに http.jsonl に無いリクエストが黙って消えることはありません。
  追記の失敗で step が失敗することはありません。
  計測が実行を壊してはならないからです。
- `used`(空でないときだけ現れます)は、この実行が値を引き出した以前の実行の一覧です。
  `from` による注入、`resultOf` の呼び出し、あるいは `nuka do` での `--use` の step record のいずれかを通じたものです。
  どの経路もライブラリのコードを通るため、読み取りは計測されるのであって宣言されるのではありません。
  各エントリは `{ "step_record_id": "step-…", "step": "create-project" }` の形です。
  step 名は引用元の step record と重複していますが、それでも書き留めます。
  読むために他のファイルと突き合わせなければならない record は、単独で読める record より読み手にとって劣ったものであり、突き合わせる相手になるファイルはローカルな作業記録にすぎず、retention がすでに消しているかもしれないからです。
  エントリは record id で重複排除され、最初に読まれた順に並びます。
  依存関係はこうして二重に可視になります: 静的には `from` か import として、実行時には step record 連鎖の provenance としてです。
  値がどの上流の *step* から来たかは、その step ファイルが書かれた時点ですでに決まっていました。
  そのどの *実行* が値を供給したかは、ここでしか分かりません。
- **失敗した** step record だけが、各 `used` エントリに `result` を追加します。
  id/step のすぐ隣に置かれる、上流の step record のバリデーション済みの result 全体です。
  これにより、step が実際に何を見たかを確かめるためだけに 2 つ目の `record.json` を開かなくても、失敗した step record 単体を読むだけで済みます。
  `passed` な step の `used` エントリが `result` を持つことは決してありません。
  重要だった値はすでにその step 自身の `result`(`from` 経由で入ってきた場合は `args`)に載っているため、そこで上流の値を繰り返しても冗長になるだけだからです。
  運ぶのは result 全体であり、`from` の注入や `resultOf` の呼び出しがたまたま読んだ 1 つのキーに絞り込まれることはありません。
  失敗を診断するのに必要なのは、どのキーが参照されたかではなく、上流の値が *なぜ* そうなったかだからです。
  参照されたキーに絞り込んでしまうと、step record 側で同じ罠を作り直すことになります。
  それは「後続の step が参照するものを返す」という、参照だけに頼る罠であり、「型付き step」ですでに戒められているものです。
  これはまた、このフィールドが運べるのは上流の step 自身の `returns` スキーマがそもそも保持していたものだけだということも意味します。
  値を落とす `returns` は、ここからもその値を落とします。
- `calls`(空でないときだけ現れます)は、この実行が `call` fixture を通じて実行した part を、呼び出しを開始した順に列挙したものです(「Parts」を参照)。
  各エントリは `{ "step": "create-project", "args": {...}, "result": {...}, "started_at": "...", "finished_at": "..." }` の形です。
  part が失敗したときは `result` の代わりに `error` を運び、その分類は step record 自身の `error` と同じです。
  step record 自身のトップレベルの `args`(上記)とは違い、ここでの `args` はどちらの結果でも常に `call()` に渡された生の値です。
  part について変わったのは `call()` が何を受け入れるかであり、何を書き残すかではありません。
  part がさらに part を呼んでいれば、そのエントリの下に自分自身の `calls` を運びます。
  これらは step record ではなく、`step_record_id` を持ちません。
  `--use` が引用するのは step record であり、この実行が後続の実行に差し出すのはその実行自身の `result` だからです。
  各内部境界で args と result を記録することこそが、複合 step の record が失敗したあとに読まれる理由です。
  その境界を越えた値は、そうでなければどこにも残らないからです。
- `sections`(空でないときだけ現れます)は、この実行中に行われた `section` の呼び出しを、`{ "label": "...", "at": "..." }` の形でそれぞれ、呼ばれた順に並べたものです。
  `used` と違って重複は除きません。
  ループやリトライで 2 回入ったラベルは 2 回入ったのであり、配列はそのとおりに読めるべきです。
  一方 `used` が step record id を 1 回しか名指ししないのは、id が一連の中の一点ではなく、1 回引用する価値のある identity だからです。
  `at` は当初省かれていました。
  `sections` が答える問いは「どこで遅かったか」ではなく「どこで実行が止まったか」だという理屈からでしたが、それは半分しか正しくないとわかりました。
  ラベル 1 つだけでは、ある段階に到達したことしか言えず、この同じ record が運ぶ他の何に対して *いつ* だったかは言えません。
  実際の run がまさにその隙間を露呈させました。
  `status: "failed"` の隣に、対象がまだ存在していることを示す `final.png` が、およそ 8 秒違いで並んでいたにもかかわらず、record にはそれを言うものが何もありませんでした。
  額面どおりに読めば状態が点滅していたように見え、実際にそう誤診断されました。
  `at`(ISO 8601。
  `section` が呼ばれた時点でコレクタ自身が取得し、step が渡すことはありません)は、すべてのラベルを、`started_at`/`finished_at`、`polls` 自身の `at`、`evidence.screenshots[].at` がすでに共有している同じ絶対的なタイムラインに乗せます。
  これにより、「状態が実際に変化したのか」と「その読み取りは状態が落ち着く前に行われたのか」が、step record 単体からは見分けが付かない状態でなくなります。
  失敗した step の `sections` も、失敗するまでに到達したラベルをそのまま保持しており、その配列の最後の要素がすでに「どの段階にいたか」に答えているため、同じ事実の置き場所をもう 1 つ作る `error.section` フィールドは別途ありません。
  `section` を持つのは typed step の fixture bag だけで、compat step には `this` 上に対応するものがないため、`sections` は単に省略されます。
  これは、typed step が一度も chain から読み取らなかったときに `used` が省略されるのと同じです。
- `polls`(空でないときだけ現れます)は、この実行中に完了したすべての `poll` 呼び出しを記録します: `description` が渡されていればそれ、`at`(その呼び出しが始まった ISO 8601 の時刻)、predicate が実行された回数、経過したミリ秒、そしてどう終わったか(`resolved`、`timed_out`、あるいは predicate 自身が投げた場合の `failed`)です。
  呼び出し順ではなく完了順です。
  入れ子になった poll は、それを内包する poll より先に完了し、完了した poll だけが述べるべき件数を持つからです。
  timeout した poll も他と同じように記録されます。
  その timeout で失敗した step 自身の record こそが、まさにその数値が求められる場所だからです。
  `sections` と違って `polls` は、裸のラベルを超えたタイミングを常に運んでいました。
  それが存在する理由がタイミングの問いだからです: 0ms での 1 回の試行は、条件がすでに真だったこと、つまり待ちが no-op だったことを述べ、20 秒かけての 40 回の試行は、それが本当に遅かったことを述べます。
  この 2 つは step の外からは同じに見えながら、正反対の直し方を求めます。
  `at` は欠けていた半分、すなわち長さだけではない絶対的な開始点を加えるものであり、これにより poll は、測る基準点を持たない長さとして読まれる代わりに、`sections` と `evidence.screenshots` がいま共有しているのと同じタイムラインに置けるようになります。
  compat step にはそれを呼び出す fixture bag がなく、`polls` は単に省略されます。
  これは `sections` が省略されるのと同じです。
- `required_env`(空でないときだけ現れます)は、この実行中に `requireEnv` が呼ばれた名前を、初めて読まれた順に重複なく並べたものです。
  `used` や `sections` がすでに持っているのと同じ、宣言ではなく計測という形です。
  `requireEnv` はライブラリが制御できる唯一の呼び出し口だからです。
  キーが見つからず投げる前に記録されるため、`MissingEnvError` で失敗した実行の record にも、その step が何を要求したかが残ります。
  記録されるのは名前だけで、値は決して記録されません。
  値は secret になり得るからです。
  `env[name]` を直接読んだ場合はここには残りません。
  このフィールドが数えるのは `requireEnv` を通った読み取りだけで、ライブラリが関知しないプレーンなオブジェクトの読み取りは含まれません。
- `page_events`(少なくとも 1 つの種類が空でないときだけ現れます)は、step が動いている間に browser context 自身が見たものを記録します。
  console error(`console.error` の呼び出しだけを対象とし、warning は対象外です。
  ほとんどの SPA は warning を日常的に出すため、それはノイズになります)、page 自身が投げた捕捉されないエラー(`BrowserContext` の `weberror`。
  `Page` の `pageerror` に相当する context 側の対応物です)、そしてネットワークレベルで失敗したリクエストの 3 種類です。
  service worker は、browser context が見ているものの外側にあります。
  `BrowserContext` のイベントが対象とするのは context 内の page であって worker ではなく、また Playwright の `Worker` 型が持つのは `close` と `console` だけで、耳を傾けられる request や error のイベントはありません。
  そのため service worker が出す console と、その中で起きるバックグラウンドの fetch 失敗は、どちらも記録されません。
  cucumber-js には、これらを保持する browser context がそもそも存在しません。
  step は(`status: "passed"` のまま)裏で page がずっとエラーを投げていても pass することがあり、このフィールドが無かった頃は record にはそれを言うものが何もありませんでした。
  各種類は、少なくとも 1 件記録されたときだけ現れます。
  常に素の配列であり、件数によって種類自身の型が変わることはありません。
  `console_errors` は各エントリが `{ "text", "location": { "url", "lineNumber", "columnNumber" }, "at" }`、`page_errors` は各エントリが `{ "name", "message", "at" }` です。
  `name` は投げられた `Error` の名前で、`TypeError` などです。
  投げられた値が `Error` でないときや、名前が空のときは現れません(エラー自身の stack は決して含みません。
  trace.zip がすでに全体を運んでおり、stack を足しても redact が届くべき範囲を広げる割に得るものが少ないからです)、`failed_requests` は各エントリが `{ "method", "url", "failure", "at" }` です。
  `at`(ISO 8601)はコレクタ自身が取得します。
  `sections`/`polls` がすでに従っている、宣言ではなく計測という同じ規則です。
  種類ごとに 100 件で上限を設けます。
  リダイレクトループやうるさい page は 1 つの step で数千件を出しうるため、それをすべて保持しようとする step record は、読み手が開けるものではなくなってしまいます。
  上限に達した種類は素の配列のまま(引き続き 100 件が上限)であり、代わりに自分の名前を `page_events` の兄弟フィールド `truncated` に追加し、そこへ本当の総数を対応付けます。
  少なくとも 1 つの種類が実際に打ち切られたときだけ現れます。
  `"truncated": { "console_errors": 4213 }` という形です。
  以前のバージョンは同じ事実を、打ち切られた種類自身を `{ entries, total, truncated: true }` に変えることで報告していました。
  そのため件数によって種類自身の型が変わり、読み手はそこから件数を読む前にその型を判定して分岐する必要がありました。
  兄弟フィールドがある理由は、どの種類も常に同じ形のままにし、打ち切りは 1 か所で 1 回だけ報告される別の事実にするためです。
  他のどのフィールドとも同じように redact されます。
  secret はコンソールのテキストにも、失敗したリクエストの URL にも、他のどこにと同じくらい容易に載りうるため、このフィールド専用の別の redact 経路は存在しません。
  成功した step の record にも失敗した step の record にも、同じように現れます。
  page のエラーは step の status を変えません。
  step record は step が計測したものを持ちます。
  断定の表は、捕捉されない page のエラーを、その実行の下で起きた失敗として読みます。
  scenario の `@expects:page-error=<name>` の tag がそれを名指さない限り、通った実行は `broke` になります(「下で起きた失敗」を参照)。
  console error と失敗したリクエストは、page についての証跡のままです。
- `actions`(空でないときだけ現れます)は、この step 自身の trace chunk(上の `evidence.trace`)から読み出されます。
  この step が `page` fixture を通して行った Playwright の呼び出しすべてで、`expect` の待ちも含み、trace が完了を記録した順に並びます。
  ただし例外が 1 つあります。
  Playwright 自身が、すべての browser context について `console`/`weberror`/`requestfailed` イベントを内部で監視しており、その監視は step 自身のコードが行った呼び出しではないため、`actions` からは除外され、報告されません。
  `expect` も fixture ではありません(「Context API」を参照)。
  step は Playwright のテストファイルと同じやり方(`import { expect } from "playwright/test"`)でそこにたどり着き、trace はそのラッパーの下、Playwright 自身の層でその呼び出しを記録します。
  `goto`、`click`、その他すべての呼び出しがすでに同じ場所に載っているのと同じです。
  各エントリは `{ "method", "expression"?, "selector"?, "url"?, "is_not"?, "timeout_ms"?, "ms", "outcome", "at" }` です。
  `method` と 5 つの任意フィールドは trace 自身の呼び出しからそのまま写され、`ms` はその呼び出し自身の所要時間を trace 自身の時計で測ったもの、`outcome` は trace がその呼び出しに error を記録していれば `"failed"`、そうでなければ `"passed"` です。
  `at`(ISO 8601)は trace 自身の monotonic clock から絶対時刻に変換したもので、`actions` を `sections`/`polls`/`evidence.screenshots[].at` がすでに共有しているのと同じタイムラインに載せます。
  5 つの任意フィールドは allowlist であり、その呼び出しが運んでいたものすべてではありません。
  `setContent` 呼び出し自身の HTML 本文は一例ですが、数キロバイトに達することもあり、trace.zip にすでに全体があるのに step record にそれを必要とするものは何もないからです。
  上限は 100 件で `page_events` と同じ規約であり、上限に達したときに真の総数を報告する兄弟フィールド `truncated` も同じです: `"truncated": { "actions": 214 }`。
  `evidence.attachments` 自身の打ち切り(上記)も同じフィールドを通じて報告され、`truncated.evidence` として現れます。
  同じ実行で両方の上限に達したときは `truncated.actions` と並んで現れ、片方だけのときはそちらだけが現れます。
  他のどのフィールドとも同じ 1 回の redact で覆われます。
  secret は `url` や `selector` にも、他のどこにと同じくらい容易に載りうるため、このフィールドにも専用の別の redact 経路はありません。
  trace chunk がそもそも読めないとき(壊れている、あるいは step が `page` を一度も分割代入せずそもそも開かれなかったとき)は `actions` は黙って失われます。
  このリストにある他のどの evidence 読み取りフィールドもすでに従っている、計測が実行を壊してはならないという同じ規則です。
  唯一の声を上げる例外は、この build が認識しない trace format のバージョンです。
  検証していない形を推測することは、何も報告しないことより悪いため、`actions` はやはり省かれますが、`nuka run`/`nuka do` は stderr にも一度だけ警告します(`warning: trace format version <n> is not readable by this build; step actions were not recorded`)。
  `evidence.trace` は確かに存在するのに `actions` だけが黙って空になっていると、それは「この build が読めなかった」ではなく「何も起きなかった」と読めてしまうからです。
- Before、After、AfterStep hook は step record を持ちません(docs/typescript/doors.ja.md の「Compat steps(移行の扉)」を参照してください)。
  そのため、その呼び出し自身の trace 証跡は代わりに scenario record の `hooks` 配列にあるその呼び出し自身のエントリに載ります。
  `trace`(step record の dir ではなく scenario 自身の directory からの相対パスです。
  hook には record dir 自体がありません)、`actions`、`truncated` は、上と全く同じ形で、全く同じ規則のもとで現れます。
  hook の呼び出しには `sections`/`polls` は並びません。
  どちらも typed step の `section`/`poll` fixture から来るものであり、hook はどちらを呼ぶための fixture bag も持たず、持つのは World(`this`)だけだからです。
  hook 自身が明示的に呼んだものではなく trace chunk 自体から読み出される `actions` は、この gap の影響を受けません。
  ブラウザに一度も触れなかった hook の呼び出しは chunk を開かず、この 3 つのフィールドのどれも運びません。
  `page` を一度も分割代入しなかった step と同じです。
- `fixtures`(空でないときだけ存在します)は、その step 自身の bag 解決が実際に触れた `config.fixtures` エントリすべてを列挙します。
  `{ "name", "scope", "setup_ms"?, "at"?, "reused" }` です(完全な形と、`setup_ms`/`at` が新しく構築されたエントリにしか存在しない理由は「Fixtures」を参照)。
  teardown 自体はこのリストに含まれません。
  teardown はこの step record がすでに閉じたあとに走るので、`scenario` scope の fixture 自身の teardown 失敗は scenario record の `teardown_errors` に載ります(「Fixtures」を参照)。
- `run.json` の `commit` は `{ "sha", "dirty" }` です。
  `sha` は run が始まったときに working tree があったコミットの 40 文字の完全な sha で、`dirty` はそのとき `git status --porcelain=v2 --branch`(untracked なファイルを含む)が `#` で始まるヘッダ行以外を出したかどうかです。
  pickle ごとではなく run の開始時に 1 回だけ計測するので、step が実行中に追跡対象のファイルを編集しても値は変わりません。
  git リポジトリの外、最初のコミットより前、git の呼び出しが失敗したときは `null` です。
  そのことで run 自体が失敗することはありません。
  run サマリがこれを報告するので(後述)、レビュアーはどのコミットが実行されたか、working tree に未コミットの変更があったかを見られます。
- `commit.working_tree` は、run が始まったときの作業ツリーを 1 つの git のツリー id にしたものです。
  追跡しているファイルはディスク上の内容で、未追跡のファイルは `.gitignore` が除かないものをすべて含みます。
  state ディレクトリは、run のたびに書かれるので除きます。
  `dirty: true` は未コミットの編集であれば何でも true ですが、`working_tree` が同じ 2 つの run は、同じパスにある同じバイトを判定しています。
  クリーンな作業ツリーでは `HEAD^{tree}` と同じなので、run のあとのコミットでは変わりません。
  `sha` と並べて、一時ディレクトリに置いた index のコピーを通して計測します。
  本物の index にステージすることもロックすることもなく、最後の `git add` 以降に変わったファイルだけをハッシュします。
  ファイルの中身はオブジェクトデータベースに書きません(id は `update-index --info-only` で記録します)。
  `write-tree` は変わったディレクトリのツリーオブジェクトを保存しますが、どの ref からも辿れず、`git gc` が消します。
  追跡ファイルが 2,000 のリポジトリで約 20 ms です。
  大きな未追跡ファイルは run のたびにハッシュするので、そのぶん長くなります。
  中に入れ子になった未追跡のリポジトリは含まず、submodule はチェックアウトしているコミットとして数えます。
  `sha` が `null` のとき、git の呼び出しが失敗したとき、以前のリリースが書いた run.json では、このキーはありません。
- `nuka verdict` は、これをいまの作業ツリーと比べます。
  終わった run のうち最新のものを読み、run を始めることはありません。
  その run がちょうどこの作業ツリーを記録していて、ファイル全体を走らせていて(`:line`、`--tag`、`--step` なし)、緑のときだけ通ります。
  出力する red の所見はその run 自身のもので、run.json にあるとおりです。
  それも、この作業ツリーを判定した run のものだけです。
  通ったときに言えるのはそこまでです。
  変更に自分の受け入れ基準があるとは言いません。
  どの scenario も触れない変更は、もとからある受け入れ基準が成り立つ限り通ります。
  そのため `--base` のもとでは、新しい受け入れ基準も変わった受け入れ基準も無いときに注記 `criteria-unchanged` がそう言い、run に新しい受け入れ基準を証明する基点が無かったときは `run-without-base` がそう言います。
  run がどの feature ファイルを名指したかも言いません。
  git の外や最初のコミットの前には比べる作業ツリーの id が無く、注記 `working-tree-unknown` を出して、断定はその run 自身の断定の表に任せます。
  git が数えるファイルを step やプログラムが書くと、run のたびに作業ツリーが動き、`.gitignore` がそのファイルを除くまで断定は `run-stale` のままです。
- `nuka verdict --trailer` は、同じ答えでコミットに印を付けます。
  止めずに観察する形です。
  git の trailer を 1 行、`Nukadoko-Verdict: <word> run <run_id> tree <tree id>` と出し、拒否のときも含めて、何と言っても終了コード 0 で終わります。
  word は、この作業ツリーを判定した run なら `passed` か `failed`、別の作業ツリーを判定した run なら `stale`、終わった run が無いなら `none`(行はそこで終わります)、git が作業ツリーの id を返さなかったなら `unknown` です。
  tree は run が記録した作業ツリーで、記録が無ければ書きません。
  そのため、印はあとで正確に確かめられます。
  コミットの `git rev-parse <commit>^{tree}` がその tree なら、印はそのコミットについて言っています。
  作業ツリーの一部だけをコミットすると、別の tree になります。
  `prepare-commit-msg` フックでは `git interpret-trailers --in-place --trailer "$(npx nuka verdict --trailer)" "$1"` で付けます。
  git はフックをリポジトリの最上位で動かし、`$1` もそこからのパスです。
  そのため、プロジェクトがその下にあるときは、`$(...)` の中でプロジェクトへ `cd` します。
  印は何も止めません。
  それが使いどころです。
  チームは、素の `nuka verdict` に止めさせる前に、それが何回止めたはずかを数えられます。
- run の step record は、その `run.json` の隣の `.nukadoko/runs/<run_id>/steps/<id>/` の下に、`nuka do` の step record は `.nukadoko/do/<id>/` の下に置かれます(「成果物」を参照)。
  どちらもローカルな作業上の計測であり、人が手元に残すのは pull request 上の run サマリです(後述)。

**run サマリ。**
record は機械とエージェントのために書かれます。
pickle を 1 つ以上実行した `nuka run` は、run 全体を 1 つにまとめた Markdown のサマリも書きます。
これは run をレビューする人のためのものです。
すべての record と run scope の hook の後に、run の `run.json` の文書だけから、1 つの純粋な関数で描画されます。
そのため `--concurrency` の run でも、worker ごとではなく親プロセスが 1 つのサマリを書きます。
サマリが `run.json` の言わないことを言うことはなく、CI のマシンからコピーした `run.json` からサマリを描画し直すこともできます。
中身は次のとおりです。

- 先頭の `<!-- nukadoko:run -->` という行。
  CI の step は、これで前に投稿した pull request のコメントを見つけて更新できます。
- run の断定、受け入れ基準の数、ある行が持つ語ごとの行の数を載せた表題。
  断定は終了コードのものです。
  そのため、すべての scenario が green でも AfterAll が失敗すれば `failed` と読め、失敗が走ったどの scenario の外で起きたかを述べる 1 文が付きます。
  その文は、プログラムが起動しなかった system をそのログとともに名指します。
- `--step` のもとでは 1 文。
  run が walk だったこと(headed だったときは `nuka run --step --headed`)を一時停止の数と最長のものとともに述べ、それがレビュアーの承認する run ではないことを述べます(「人と一緒の walk」を参照)。
- `--base` のもとでは 1 行。
  ref とその短いコミットを名指し、`unchanged`、`changed`、`new`、`removed` の受け入れ基準を数え、対応づけが変わったかどうかを、変わったもの(変わった各ファイル、config の対応づけの部分、condition が変わった environment、`defaultEnvironments`)を名指して述べます。
- 断定の表(「断定」を参照)。
  受け入れ基準ごとに 1 行を feature のパスと行の順に並べ、そのあとに消えたものを並べて、その断定、場所、名前、condition の tag を載せます。
  `--base` のもとでは `change` の列があり、名前が変わった行には `renamed from` と基点での場所が付きます。
  system と environment ごとに 1 列で、列名は `head <environment>`、`base <environment>`、`old <environment>` です。
  セルは `pass`、`fail@<line>`、`broke@<line>`、`stopped@<line>`、`flaky@<line>`、`·` と読め、対照には `(control)` が、2 回以上走ったときは実行の数が付きます。
  どれかの行に見せるものがあるときは `seen` の列があります。
  その列は、受け入れ基準の head の実行(通らなかった最初のもの、無ければ最初のもの)の各 Then の行番号を、それを見られる最初の場所へのリンクにします。
  その場所は `judged_view` の最初のスクリーンショット(「ページが見せていたもの」を参照)で、ページを読まず step がリクエストを送った Then ではその `http.jsonl` です。
- 赤い行ごとに 1 行。
  その場所、名前、行の理由を載せます。
  その下には、走ったセルについて、通らなかった最初の実行が止まった場所(passed でも skipped でもない最初の step、それが無ければ最初に失敗した hook)、そのエラーの 1 行目、その step が読んだ step のうちプロセスが 0 以外で終わったものとその exit code と stderr の最初の行(stderr が空なら stdout の最初の行で、stderr と同じもの)、その step が `runCommand` で実行して 0 以外で終わった最後のコマンド、record のパス、Then ではそれを見られる各場所を載せた `seen` を載せ、base か old の system のセルではその前に `base:` か `old:` を付けます。
- `run.json` が `limits` を持つときは「What this run does not show」。
  種類ごとに 1 つの項目で、その名前、コードスパンの種類、数を載せ、続けてその要素が共有する文を載せます。
  2 つ以上の要素を持つ種類で、どの要素も同じ `do:` か `fix:` を持つときは、それもここに 1 度だけ載せます。
  その下に要素ごとに 1 行で、その場所とテキスト(environment が 2 つ以上の run ではその environment)か system、`detail`、record、その要素自身の `do:` か `fix:` を載せます。
  run 全体についての要素が 1 つだけの種類(`left-out`、`check-skipped`)は 1 行です。
  この一覧は `run.json` の他のフィールドから計算し直したもので、`limits` からは読みません:

  ```text
  ## What this run does not show

  Each item below is something the verdicts above do not cover, listed under its kind in run.json's `limits`.

  - **Static check skipped** (`check-skipped`): the run started with `nuka run --no-check`, so no finding of `nuka check` held it back; do: `nuka check`
  - **Held, and no control failed at a Then** (`control-not-proving`, 1): a control of each criterion below ran where its conditions do not hold, and none failed at a Then, so nothing shows its Then notices the behaviour is absent
    - `features/orders.feature:3` criterion 3: no control failed at a Then where its conditions do not hold (reorder-off: broke@4); record `steps/c`; fix: make the steps before the Then run where its conditions do not hold, so the Then is what fails there
  ```
- 条件。
  短いコミット sha と未コミットの変更があったかどうか(`commit` から読み、無ければ unknown)、各 environment とその target version、scenario が起動したすべてのブラウザ(`--headed` のときはそのあとに headed、無ければ none launched)、`selection`(`partial` は、行の対象がそのファイルの他の scenario を外したことを言います)、`--order shuffled` のときの `order: shuffled, seed <n>`(ファイル順では何もなし)、`--proof-runs` が 2 でないときの `proof runs: <n>`、nukadoko のバージョン、run id、開始と終了の時刻です。
- `--base` のもとでは「Removed criteria」。
  消えた各受け入れ基準の場所と名前、そして基点での文を `gherkin` のブロックで載せます。
- run.json が `paths` を持つときは「Changed paths」。
  組ごとに、それが切り替えるものを名指す見出しと数の行を付け、実行経路が変わったか `open` の受け入れ基準を 20 まで、各 step の違いと一緒に載せます。
  そのあとに、記帳か基盤を持つテーブルでの違いを載せます(「実行イベント」を参照)。
- run.json が `flags` を持つときは「Flags」。
  flag と側の組ごとに 1 行で、そこで flag を評価した受け入れ基準の数、断定ごとの数、その側で対照にしか現れなかったものの `only in controls`、行が名指した各ゲート(ゲートを名指さなかった行は何も足しません)を載せます。
  そのあとに、flag の唯一の側には `only this side was evaluated` を、どの一覧も宣言しない側には `no flags list that was read declares this side` を続けます。
  一覧が宣言し、どの受け入れ基準も評価しなかった側は、そのことを代わりに言います。
  flag の一覧を読まなかった system も、それぞれ名指します(「実行イベント」を参照)。
  プログラムのテキストの中の制御文字は `\u` のエスケープで書きます。
  名前が行を終わらせないようにするためです。
- run.json が `routes` を持つとき、または head の system のルートの一覧を読まなかったときは「Routes」。
  一覧のルートのうち head の step がリクエストした数、一度もリクエストしなかったルート(ハンドラに別のルートからリクエストが届いたものは分けます)、system の一覧が名指さないルートへのリクエストと、プログラムがどのルートにも一致させなかったリクエスト(それぞれの数とともに)、ルートの一覧を読まなかった各 system を載せます(「一覧」を参照)。
  1 行が名指すルートは 20 までで、残りは数だけを書きます。
- 「Claims」。
  claim を宣言した Then ごとに 1 つの項目で、その場所と文、複数の environment の run ならその environment、対照のものなら `control`、読み取りが 2 回以上ならその回数、`settled` を宣言して失敗した step なら落ち着いた読み取り(`settled on reading 4 (screen equal "scoring")`)か `not settled`、claim を判定した読み取りでレスポンス待ちだった各リクエスト(`read with a request in flight (GET <url> on page 1, sent during the step at line 9)`、「ページが受け取っていたもの」を参照)、`judged_view` の各ファイルへのリンクを載せた `seen:`(読み取りの 100 ms 以上あとに取ったものには `(taken <n> ms after the reading)` が続きます)、またはページを読まず step がリクエストを送った Then ではその step の `http.jsonl` へのリンクを載せ、その下に claim ごとに 1 行を、失敗メッセージと同じ言葉に成否と `measured: <channel>` か `measured: none` を続け、`from` か `observe` から来た期待値には `expected measured` も続けて載せます(「Claims」を参照)。
- 「Findings」。
  失敗した scenario 以外の所見(書けなかったファイルや失敗した teardown などの警告)を run が出したとき、重大度、code、場所、メッセージを 1 件 1 行で載せます。
- 失敗した run では、失敗した各 scenario の `do` である `nuka run <feature>:<line>` コマンド。
  run に `--env` があれば、その scenario が失敗した environment を名指す `--env` も付きます。
  シャッフルした run では、代わりにその順序を再現するコマンドです(「順序」を参照)。

サマリは毎回 `.nukadoko/runs/<run_id>/summary.md` に書かれます。
`$GITHUB_STEP_SUMMARY` が設定されていれば、それが指すファイルに追記されます(GitHub Actions はすべての step にこれを設定するので、設定なしでジョブのサマリページに run が載ります)。
サマリのリンク(`seen`)は、`summary.md` がある run のディレクトリからの相対パスです。
そのため、`summary.md` そのもの、run のディレクトリのコピー、そこに書いた `nuka report --format markdown --out` からは開けます。
ジョブのサマリページと pull request のコメントでは、どこにもつながりません(docs/ci.md を参照)。
終わった run であれば `nuka report --format markdown` が同じ本文を出し、`--out <path>` はそれをファイルに書きます。
書く先は、たとえば CI の step が pull request のコメントとして投稿するファイルです。
サマリの中のエラー文は `run.json` のものなので、secret はすでに伏せてあります。
書けなかったサマリは stderr の警告になり、終了コードを変えることはありません。
書けなかった `run.json` は、`run-result-not-written` の所見で run を失敗させ、その所見はサマリにも `--json` の文書にも載ります。
`run.json` はサマリを描く前に書くので、`run.json` を書けなかった run が passed と読まれることはありません。
後のコマンドはどれも `run.json` から run を読むので、それなしの緑の終了は、存在しない record を主張することになるからです。
書けなかった `sources.json` も、`run-sources-not-written` で同じように run を失敗させます。
それがないと、`nuka report` は run を描き出せないからです。
`sources.json` は最初に書くので、その所見はサマリにも、`run.json` にも、`--json` の文書にも載ります。
`run` の場所の行は、書けた `run.json` についてだけ出ます。
`steps` の場所の行は、そのディレクトリが持つ step record を数え、`--base` のもとでは tree の system のものも含めます。
record を何も書かない setup の失敗は、サマリも書きません。

## Environment、secret

nukadoko は、Cucumber が提供しなかった実行インフラを提供します:

- **呼び出しをまたいで持ち運ばれる状態はありません。**
  `nuka run` の各 scenario も、`nuka do` の各呼び出しも、クリーンに始まります。
  ログイン状態が必要な step は、それを fixture から、またはその feature が名指す Given step から得ます。
- **Environment** は、config の `program` の中でデプロイ先に名前を付けます(「テスト対象のプログラム」を参照)。
  各 environment はプログラムへの届き方を上書きでき、`envFiles`、`policy: "read-only"`、任意の `version` プローブを定義できます。
  read-only policy は mutate する step を拒否します。
  各 step record はプローブの結果を `target_version` として保存します。
  run サマリは各 environment と version を述べるので、レビュアーは run が green だったデプロイ先を知ります。
- **Secret**。
  git が分類するのは「出自」です。
  git が追跡していない env file(ignore されているか untracked。
  この 2 つは区別されません)は secret の源です。
  そこで定義される値はすべて secret であり、宣言は不要です。
  追跡されている env file は、working tree が HEAD と一致するときだけただの設定です。
  一致しているとき、その値はコミットされたものであり、nukadoko も secret であるふりをしません。
  コミットされていない変更(index に載っているものも含む)があるファイルは secret の源です。
  ディスク上の値は、コミットされた値ではないからです。
  git リポジトリの外では、すべての envFile が secret の源として扱われます。
  ただし出自と「扱い」は別の問いです。
  `secrets.public` は個々の secret 源のキーを降格し、二度と redact しません。
  `secrets.redact` はその逆で、追跡済みファイルの個々のキーを名指しし、それでも redact します。
  `redact` は git 自身の出自判定に異を唱えるものではなく、あるキーが secret 源ファイルに含まれるのと同じ意味で「secret である」という主張でもありません。
  それは、リポジトリがすでにその値を持っているからといって、新しい面(ターミナル、CI ログ、誰かが貼り付けるバグ報告、エージェント自身の会話ログ)にその値を広げないでください、という指示です。
  どちらの出自も同じ token、`{{secret.NAME}}` を共有します。
  2 つ目の `{{redacted.NAME}}` マーカーはなく、step record を読む側は redact の形を 1 種類だけ覚えればよいということです。
  同じキーを `public` と `redact` の両方に名指しすることはできません。
  それは config エラーです。
  2 つのリストは、1 つのキーについて正反対の指示を与えるからです。
  secret の値は、出自にかかわらず、step record が出力されるあらゆる場所(`record.json`、`do` の stdout コピー、http.jsonl)で `{{secret.NAME}}` として redact されます。
  `nuka run`(worker を含む)と `nuka do` の間にプロジェクトのコードが stdout や stderr に出力したものも、env ファイルを読んだ時点から、同じ値を redact して stderr に届きます。
  2 回の書き込みに分かれた値は見つかりません。
  そのような出力を引用する `nuka run` の finding(`worker-output-unreadable` など)は、run.json とサマリでも同じく redact された文を持ちます。
  直列の `nuka run` と `nuka do` では、プロジェクトのコードが stdio を継承させて(`stdio: "inherit"`)起動した子プロセスは file descriptor 1 と 2 に直接書くので、その出力はどちらでも redact されません。
  redact したままにするには、親が各 worker のストリームをパイプで読む `--concurrency` で走らせるか、子を `stdio: "pipe"` で起動してその出力を step から出力します。
  これは書き込み時に executor によって適用され、step の `run` から制御することは決してできません。
  読み込んだ値は、次のどの綴りで現れても、同じ `{{secret.NAME}}` に置き換わります。
  綴りは、値そのもの、`encodeURIComponent` が返すパーセントエンコードされた形、その形の `'` をそれぞれ `%27` にしたもの、`URLSearchParams` が返す `application/x-www-form-urlencoded` の形、そして `JSON.stringify` が文字列の中に書く JSON エスケープされた形です。
  `JSON.stringify` が足す引用符は、その形に含みません。
  URL の href は `%27` の綴りを使い、空白は `%20` のままです。
  `URLSearchParams` は空白を `+` と書き、`encodeURIComponent` がそのまま残す `!`、`'`、`(`、`)`、`~` をパーセントエンコードします。
  そのため、ログに残る前にこれらのどれかでエンコードされたクエリ文字列からも secret は消え、引用符やバックスラッシュがエスケープ済みの JSON テキストからも消えます。
  その形が、いずれかのキーの読み込んだ値そのものでもあるときは、そのキーの名前を使います。
  同じ値を共有するキーが複数あるときは、名前の辞書順で先の方です。
  どのキーも読み込んだ値そのものとしては持っていないパーセントエンコードされた形、`application/x-www-form-urlencoded` の形、JSON エスケープされた形は、その形を生むキーのうち辞書順で先のものの名前を使います。
  長い形から先に置き換えるので、短い secret が長い secret の一部だけを置き換えて壊すことはありません。
  数値の secret と数として等しい JSON の数値は、数値のまま残します。
  それを置き換えると、読み込んだ値とたまたま一致した件数や所要時間まで書き換わり、そのフィールドの型も変わってしまうからです。
  その数字の並びは、テキストとして現れた場所ではこれまで通り消えます。
  env ファイルはそれぞれ自分の値を出します。
  追跡するファイルが仮の値を持ち、あとに読む追跡しないファイルが本物の値を持つキーは、step がどちらを読んでも、両方の値が redact されます。
  正直な限界もあります。
  4 文字未満の値は、どの形でも決して redact されません(この下限は `redact` で名指しされた値にも、他の secret とまったく同じように適用されます)。
  system の trace id と、それを持つ `traceparent` の値も、中に secret が現れても redact されません(「trace context とプログラムのログ」を参照)。
  redact するのは、nukadoko 自身が読み込んだ値、step が登録した値、`redactFields` のフィールドが運んだ値だけです(下記)。
  step の result の中のほかのテキストを token だと推測することはしません。
  そして `secrets.redact` に名指しされていない、HEAD と一致する追跡済みの値は、それらの面のすべてに平文のまま届きます。
  エージェント自身の会話ログも含めてです。
  その会話ログは、`.gitignore` の追跡/未追跡という線が引かれた時代にはまだ存在しておらず、「すでにリポジトリにある」がその会話ログについての判断だったことは一度もありません。
  nukadoko が撮るスクリーンショット(scenario の最終スクリーンショット、一時停止のビュー)は、ロードした secret をそのままの綴りでテキストに持つ要素と、値に持つ input や textarea を、すべての frame で黒い四角で覆います。
  それらの要素が 5 秒以内に見つからないときは、スクリーンショットを書きません。
  複数の要素にまたがる secret、canvas に描かれた secret、画像の中の secret、別の綴りの secret は覆われません。
  探すときに大文字と小文字を区別しないので、secret より少し広く覆うことがあります。
  Trace は redact されません。
  その中のスクリーンショットと DOM スナップショットはページをそのまま持ち、step が自分で保存したスクリーンショットも同じです。
  state directory は機密性の高いものです。
  **プログラムが実行中に発行する token**(token のレスポンスの OAuth `access_token`、テナント作成のレスポンスが運ぶ token)は、どの env file にもないので、ここまでの仕組みでは redact されません。
  2 つの宣言が、nukadoko がそれを知った時点から secret にします。
  token を得た step はそれを登録します。
  TypeScript では `nukadoko` から import する `secret(name, value)`、Ruby では `Nukadoko.secret(name, value)` で、値をそのまま返します。
  その呼び出しから後は、どの面もその値を、上のどの綴りでも `{{secret.NAME}}` と書きます。
  fixture ではなく import なのは、executor が 1 つの step に渡すものを何も必要としないからで、fixture、hook、補助関数からも呼べます。
  名前は英字、数字、アンダースコアで、数字から始まりません。
  文字列でない値と 4 文字未満の値は、値を引用しないエラーで拒否します。
  そのような値は決して redact されず、手当て済みに見える step が値をすべての record に残すことになるからです。
  config の `secrets.redactFields` は、`["access_token", "refresh_token"]` のような JSON のキーとフォームのフィールド名を並べます。
  http.jsonl が残すリクエストかレスポンスの本文が、そのどれかを文字列の値で持つとき、その値は同じように run の secret に加わり、`{{secret.field:NAME}}` と書かれます。
  コロンはどの env のキーにも登録した名前にも入らないので、token はどの config の項目がそれを作ったかを示します。
  数えるのは解析したフィールドだけです。
  本文は JSON として、どの深さでも配列の中でも読みます。
  JSON でなくフォームの形(空白を含まず、`name=value` の組を `&` でつないだもの)のときは、フォームのパラメータとして読みます。
  名前に触れているだけのテキストはフィールドではありません。
  値が数やオブジェクトのフィールドは取らず、32 KiB より長い本文と、nukadoko が最後まで読まなかった本文は解析しません。
  既定のリストはありません。
  `password` のようなフィールドは Then が読むものかもしれず、nukadoko が選んだリストは、プロジェクトが言っていないのにそれを redact してしまうからです。
  始めるなら `access_token`、`refresh_token`、`id_token`、`client_secret`、`password` を勧めます。
  どちらの方法でも、値はその呼び出しの残りのあいだ secret のままです: run の後のすべての step と scenario、後の environment の pass、`nuka do` の 1 つの step、そして stderr です。
  値を知った step は、record を書くときに自分のファイルをもう一度 redact するので、token を運んだレスポンスの http.jsonl の行も `{{secret.NAME}}` を持ちます。
  それより前の step のファイルは書き直しません。
  token が存在する前に仕上がった証拠であり、前の step がすでに書いた値はそこに残ります。
  `--concurrency` では、worker がそれぞれの値を、system の `program.log` を書く親に渡します。
  親がその値を知る前にプログラムが書いた行には、値が残ります。
  `redactFields` のフィールドの 4 文字未満の値は、env file と同じく redact されません。
  `nuka check` は、空でない文字列ではない `redactFields` の項目を、不正な config として拒否します。
  `nuka check` はキーの値を決して報告しません。
  出す warning は 2 つです。
  1 つ目の `secrets-redact-key-too-short` は、`secrets.redact` が、値が短すぎて実際には redact されないキーを名指ししている場合です。
  2 つ目の `tracked-secret-looking-key` は、HEAD と一致する追跡済みの env file についてだけ、キーの「名前」が secret を保持しているように見えるのに `secrets.redact` に名指しされていない場合です。
  名前が secret に見えるのは、`SECRET`、`PASSWORD`、`TOKEN`、`CREDENTIAL` のいずれかを含む場合と、`KEY` がアンダースコアで区切られた 1 つの語として現れる場合です(`KEY`、`API_KEY`、`KEY_ID`、`PUBLIC_KEY_URL`)。
  `KEYWORD`、`MAX_KEYS_PER_PAGE`、`APIKEY` のように、文字が含まれているだけの名前は secret に見えるとは扱いません。
  この検査は名前パターンによるヒューリスティクスであり、使い道はただ 1 つ、warning を出すかどうかを決めることだけです。
  それが redact を決めることは決してありません。
  名前が secret に「見える」ことは、実際に redact されるものを増やしはしません。
  それを決めるのは git の分類(未追跡、ignore、HEAD と異なる追跡済みファイル、HEAD と一致する追跡済みファイル)と `secrets.redact` だけです。
  `nuka check` は、残りの 2 つの指摘も警告として報告します。
  `secrets-public-key-unknown` と `secrets-redact-key-unknown` は、`secrets.public` または `secrets.redact` が、設定されたどの envFile にも定義されていないキーを名指ししている場合です。

Configuration は `nukadoko.config.ts` にあり、`defineConfig` を使います。
次の表は、受け付ける各キーを示します。
詳細があるキーは、後の段落か、その機能を説明する節を指します。
nukadoko が読むのは、そのファイルの default export です。
default export が無いファイル、または default export が Promise であるファイルは、そのファイルを名指す `ConfigError` で拒否されます。
名前付き export は config ではありません。
読み込まれるのはオブジェクトそのもので、`export default defineConfig({ ... })` もその形です。
ファイルは `nuka` を実行したディレクトリから読み、親ディレクトリからは読みません。
`nukadoko.config.ts` も `nukadoko.config.mts` も無い場所では、config を読むコマンドはすべて、そのディレクトリと適用される既定値を示す 1 行を stderr に書きます。
`.git` を持つ最も近いディレクトリまでの親ディレクトリに config があるときは、その行はそのファイルも現在のディレクトリからの相対パスで示し、`nuka scaffold` は書き込みを拒否します。
そこに書いた step ファイルは、その config が読むものではないからです。
`nuka init` はファイルを書くので、この行は出しません。
`export default {}` は空の config で、ファイルが無いときと同じ既定値が入ります:

| キー | 内容 |
| --- | --- |
| `featuresDir` | feature ファイルと step のコード。`nuka run` が無人で実行する集合そのもの(デフォルトは `features`。Cucumber 流のやり方) |
| `additionalFeatureDirs` | `nuka check` が語彙を結び付ける対象を広げる追加のディレクトリ。`featuresDir` そのものを広げることはない(デフォルトは `[]`。下記) |
| `envFiles` | すべての environment が読み込む env file。config の `program` の environment が自分のものを追記する(下記) |
| `stateDir` | nukadoko が実行時に書き込む場所(デフォルトは `.nukadoko`。「State directory」を参照) |
| `retention` | Measurement を残す長さ。`runs`(既定 20)は丸ごと残す最新の run の数、`adHocDays`(既定 7)はどの run にも属さない record の日数(「成果物」を参照) |
| `browserType` | `page` fixture が起動する Playwright のエンジン: `chromium`(デフォルト)、`firefox`、`webkit`(下記) |
| `browser` | Playwright 自身の `LaunchOptions`。そのエンジンの `launch` にそのまま渡される(下記) |
| `browserContext` | Playwright 自身の `BrowserContextOptions`。`browser.newContext()` に渡される(下記) |
| `requestContext` | `request` fixture に対応する `newContext` のオプション(下記) |
| `showRequests` | 実験的。step が自分のプロセスから送るリクエストを、trace されるページに描く(デフォルトは `false`。下記) |
| `judgedView` | ページを読む Then が、判定した読み取りの直後に開いている各ページのビューを残すか(デフォルトは `true`。「ページが見せていたもの」を参照) |
| `secrets` | `public`/`redact` のリスト。キーごとの redact の扱いを調整する。`redactFields` は、プログラムが発行する値を secret にする本文のフィールド(上記) |
| `parameterTypes` | カスタムの cucumber-expressions parameter type(下記) |
| `worldParameters` | compat の World が `parameters` として受け取るオブジェクト(デフォルトは `{}`。下記) |
| `fixtures` | ユーザー定義の fixture(「Fixtures」を参照) |
| `fixtureTimeout` | fixture インスタンスごとの setup/teardown の既定タイムアウト(ms)(「Fixtures」を参照) |
| `stepTimeout` | typed step 自身の `run` に許す時間(ms、既定 1,200,000。`defineStep({ timeout })` が上書きし、compat step は対象外) |

`additionalFeatureDirs`(デフォルトは `[]`)は、`featuresDir` とは違う問いに答えます。
`featuresDir` は無人で *実行される* 集合です。
引数なしの `nuka run` はちょうどそのディレクトリだけを反復し、このキーがそれを広げることは決してありません。
`featuresDir` と `additionalFeatureDirs` を合わせたものが、静的チェックが語彙を *結び付ける* 対象となる集合です。
引数なしの `nuka check` はこの広い集合を歩きます。
ある step の pattern が結び付けられているかどうかはプロジェクト全体の性質であり、今日の無人の run が何を実行するかの性質ではないからです。
だからこそ、取り込み済みの変更のための feature(「レビュー」を参照)は、`featuresDir` の外に留まる限り `additionalFeatureDirs` に属します。
`additionalFeatureDirs` にそのディレクトリを名指しすれば、その feature が結び付ける step は `pattern-unbound` として報告される代わりに結び付けられていると数えられ、それでいてなお無人では実行されません。
プロダクト自身の中核の経路を述べる feature は `featuresDir` へ移り、ここへのエントリは要りません。
ディスク上に存在しないエントリは config の誤りであり、空のスキャン結果として素通りさせてよいものではありません。
`nuka check` はそれをエラー(`additional-feature-dir-missing`)として報告します。

この feature の走査は、`featuresDir` でも、各 `additionalFeatureDirs` エントリでも、`nuka run` に渡したディレクトリでも、どの深さでも `node_modules` と `.` で始まるディレクトリをスキップします。
step discovery も同じディレクトリをスキップします。
その中にある `.feature` ファイルは `nuka check` にも `nuka run` にも含まれず、スキップしても通知はありません。

`browserType` は `page` fixture が起動する Playwright のエンジンを選びます: `"chromium"`(デフォルト)、`"firefox"`、`"webkit"` のいずれかです。
これは `browser` の中のフィールドではなく、別のキーです。
`browser` 自身の型である `LaunchOptions`(下記参照)には、エンジンを選ぶキーがそもそも無いからです。
Playwright はエンジンを、`chromium`/`firefox`/`webkit` のどの名前空間から `launch` を呼ぶかで選びます。
渡すオプションでは選びません。
エンジンを選ぶキーを `browser` に混ぜてしまうと、`LaunchOptions` 自体には存在しないキーを受け付けることになり、`browser` 自身の「Playwright の型をそのまま渡す」という契約が壊れます。
firefox と webkit はそれぞれ専用のバイナリのインストールが必要です(`npx playwright install firefox`/`webkit`)。
すでにインストール済みかどうかは、実際に起動してみないと分かりません。
そのため `nuka check` はそれについて何も主張しません。
バイナリが無い場合は、Playwright 自身のエラーがそのまま起動時に現れます。
握り潰したり言い換えたりはしません。
`run.json` の scenario 自身の `browser` フィールド(「実行」を参照)には、run が実際に起動したエンジンとバージョンが、同じように計測されて載ります。

`browser` は Playwright 自身の `LaunchOptions` 型をそのまま受け取ります。
zod は「これがオブジェクトかどうか」以上には形を再検証しません。
型は `defineConfig` から来るため、`tsc` は `nukadoko.config.ts` の他の場所と同じやり方で typo を捕まえます。
Playwright のオプションを zod で列挙し直すと、Playwright が 1 つ追加するたびに追随が必要になり、その追随が追いつくまでのあいだ、config を書く人は本当は使える Playwright のオプションを使えなくなってしまいます。
`browser` は、選ばれたエンジン自身の `launch` にそのまま渡されます(どのエンジンかを選ぶのは上記の `browserType` です)。
省略した場合は Playwright 自身の既定値(`headless: true`)が適用されます。
`newContext` の `viewport` のようなオプションは別の Playwright の型であり、この `browser` キーでは受け付けません(下記の `browserContext`/`requestContext` を参照)。

`browserContext` と `requestContext` は、`browser` の `launch` に対応する `newContext` 側のキーです。
`browser.newContext()`(step の bag が `page` を名指すと構築されます)と `playwrightRequest.newContext()`(step の bag が `request` を名指すと構築されます)は別々の Playwright 呼び出しであり、オプションの型も別々なので、1 つの共有キーではなくそれぞれに専用のキーを用意しています。
これは `browser` が従っているのと同じ「Playwright 自身の型に委ねる」方針です。
これにより `ignoreHTTPSErrors` のようなオプションに初めて手が届くようになります。
自己署名証明書を使うローカルの接続先では、どちらの fixture にもそれを設定する手段がこれまでありませんでした。
どちらのキーも `baseURL` は理由を述べたエラーで拒否し、黙って無視することはしません。
config の `program` の `serve` か `url` から来る system の URL が base URL の唯一の出所であり、2 つ目の出所はそれと食い違いうるからです。
`storageState` はそのまま Playwright に渡ります。
ログイン状態のファイルを持つプロジェクトは、ここでそれを名指します。

`showRequests` は実験的な機能で、デフォルトは `false` です。
step が自分のプロセスから送るリクエスト(`request` fixture、`fetch`、`node:http`)にはページがありません。
そのため trace viewer の画面はその横で空白になり、API を呼ぶだけの step には trace そのものがありません。
`showRequests: true` にすると、nukadoko はそうしたリクエストを 1 つずつ専用のページに描き、そのページを trace します。
ページは step から届かない browser context に開きます。
リクエストごとに `POST /notes → 201` のような名前の trace グループが 1 つでき、送った本文と受け取った本文が画面に出ます。
ページに出すのは redact 済みの http.jsonl の行そのものなので、http.jsonl に無い値は出ません。
trace は step の `trace.zip` の隣に `requests.zip`(hook では `<chunk>-requests.zip`)として書かれ、`evidence.requests_trace` に載ります。
その action は step record の `actions` に入りません。
ページを描くための操作であり、step 自身の操作ではないからです。
page のリクエストは描きません。
それはすでに画面に出ています。
ページは scenario のブラウザに開き、まだどの step も起動していなければ最初のリクエストで起動します。
そのため `browserType` のバイナリが必要です。
描けないときは run が `show-requests-failed` で 1 回だけ警告し、どの step もこの機能が無いときと同じように走ります。

`parameterTypes` のエントリは、カスタムの cucumber-expressions parameter type を登録します(`{ name, regexp, transformer? }`)。
たとえば `{ name: "negation", regexp: /( not)?/, transformer: (s) => s === " not" }` は、`will{negated:negation} return` という pattern を素の `z.boolean()` の args キーに結び付けられるようにします。
登録が config に住むのは、config が既に実行可能な TypeScript だからです(version probe が関数である理由と同じです)。
nukadoko には登録を置くための support ファイルという形式がありません。
名前は組み込み型と衝突してはなりません。
`{int}` の意味をプロジェクトごとに再定義できてしまうと、それを使うすべての pattern の意味が静かに変わってしまうからです。
transformer は型強制です。
その `this` はその scenario の World であり、返した Promise は step が走る前に await されます。
契約であり続けるのは args のスキーマです。

`worldParameters` は、compat の World のコンストラクタが `parameters` として受け取るオブジェクトであり、glue はそれを `this.parameters` として読みます。
cucumber-js は同じオブジェクトを自分の設定か `--world-parameters` から取っていました。
デフォルトは `{}` です。
設定する場所は config だけです。
キーの横にコマンドラインのフラグを置くと、1 つのオブジェクトに出所が 2 つでき、両者が食い違うことがあります。
値はプレーンなオブジェクトでなければなりません。
配列、文字列、`null` は config のエラーであり、step が欠落として読んでしまう空のオブジェクトにはなりません。

environment は config の `program` の `environments` のエントリです(「テスト対象のプログラム」を参照)。
プログラム自身のフィールドのほか、`envFiles`、`policy: "read-only"`、`version: () => string | Promise<string>` を持ちます。
その `envFiles` は config の `envFiles` のあとに追加されます(あとのファイルが勝ちます。
dotenv のユーザーにはおなじみの、共通設定と上書きの重ね方です)。
ディスク上にないパスは、何も寄与しません。
`nuka check` は `env-file-missing` で警告し、environment 自身のリストにあるパスは `environment-env-file-missing` で警告します。
存在しているが読めないパス、またはそのパスにあるディレクトリは、setup を止めます。
拒否は `env-file-unreadable` で、`nuka check`、`nuka run`（`--no-check` の有無を問わず）、`nuka do` のどれでも exit 2 です。
拒否は、設定されたパスと errno を名指しします。
同じ読み取りが `env` fixture と secret の集合の両方を埋めるので、ファイルがロードされたかどうかは両者で一致します。
`policy`、`version`、`conditions` は environment ごとにしか存在しません。
`--env` の無い `nuka do` は `default` という名前の environment を使い、これはエントリを必要としません。
どの environment も `conditions` を宣言していないときは、`--env` の無い `nuka run` も同じです(「断定」を参照)。
それでも `default` という名前のエントリは書けます。
そこに `policy: "read-only"` を置くことが、`--env` 無しで打った `nuka do` をどこにも書き込ませない手段です。
明示的に名前を付けた environment は存在していなければなりません。
名前を付けるということは、それが存在すると主張することだからです。
`version` プローブが関数になっているのは、config がすでに実行可能な TypeScript だからです(URL と jsonPath の DSL は `fetch` を書くにはより悪い方法でしょう)。
ツールはこれを実行ごとに 1 回、10 秒の予算で呼び出し、throw やタイムアウトが犠牲にするのは `target_version` だけで、実行そのものが失敗することはありません。

env file は `KEY=VALUE` のテキストです。
`env` fixture と secret set は、同じパーサでこれを読みます。
コメント、引用符、バックスラッシュのエスケープ、複数行にまたがる値は、dotenv のデフォルトのパーサに従います。
区切りは `=` だけです。
`:` は区切りではありません。
改行は LF、CRLF、または単独の CR です。
値が複数行にまたがるとき、ファイルがどの改行を使っていても、値の中の改行は LF です。
空行は無視します。
空白以外の最初の文字が `#` の行はコメントです。
`export` のあとに空白が続くとき、それは省略できる接頭辞です。
最初の `=` がキーと値を分け、その前後の空白は除きます。
キーは、その `=` より前に残った文字列であり、空ではいけません。
ASCII の英字に限りません。
同じキーのあとの行は、前の行を置き換えます。
`$NAME` は展開しません。
引用符で囲まない値は、行末か `#` までです。
その `#` は、直前に空白がなくてもコメントの開始です。
値の前後の空白は除き、値の中に `=` があっても構いません。
二重引用符、一重引用符、バッククォートの値は、複数行にまたがれます。
閉じる引用符の直前のバックスラッシュは、その引用符を値の中に残します。
閉じたあとの行末までは、空白か `#` のコメントだけです。
それ以外が続くときは、引用符を含めて、引用符で囲まないテキストとして読みます。
二重引用符の中では、`\n` は改行になり、`\r` は復帰になります。
その直前のバックスラッシュは特別ではないので、`\\n` はバックスラッシュと改行です。
一重引用符とバッククォートは、エスケープを展開しません。
閉じない引用符は、その行の普通の文字であり、引用符そのものも値に残ります。
次の行は、別の行として読みます。
空行でもコメントでもなく、代入の一部でもない行は、読み飛ばします。
`nuka check` は、それを warning の `env-file-skipped-line` として報告します。
報告が名指しするのはファイルと行番号であり、行のテキストではありません。
そのテキストは secret かもしれないからです。
実行は、読めた代入をそのまま読み込みます。

`envFiles` と `fixtures` を名指しする例です。
environment は config の `program` にあります(「テスト対象のプログラム」を参照):

```ruby
Nukadoko.config(envFiles: [".env"])

Nukadoko.fixture(:tenant) do |use, request:|
  t = create_tenant(request)
  use.(t)
  destroy_tenant(request, t)
end
```

```ts
export default defineConfig({
  envFiles: [".env"],
  fixtures: {
    tenant: async ({ request }, use) => {
      const t = await createTenant(request);
      await use(t);
      await destroyTenant(request, t);
    },
  },
});
```

### State directory

nukadoko が実行時に書き込むものはすべて `.nukadoko/` の下に置かれ(`init` によって gitignore されます)、そのどれもコミットされることを意図していません。
データは measurement と export の 2 種類に分かれます(「成果物」を参照):

- `runs/<run_id>/`(`nuka run` の呼び出しごとに 1 つのディレクトリ)。
  その run が計測したものをすべて持ちます。
  CI は run ごとに 1 つのディレクトリをアップロードし、retention と `clean` は 1 つのディレクトリを消します(「成果物」を参照)。
  - run の結果である `run.json` と、run サマリである `summary.md`(「Records」を参照)。
    そして、run が parse したすべての feature ファイルの本文である `sources.json`。
    これがあるので、`nuka report` はこのディレクトリだけから run を描き出せます
  - `steps/<id>/`(step record ごとに 1 つのディレクトリ: record の JSON とその evidence ファイル(trace.zip、screenshots、http.jsonl))
  - `scenarios/<id>/`(自分の evidence を書いた scenario の実行ごとに 1 つのディレクトリ: scenario 自身の最終スクリーンショット、そしてブラウザに触れた Before/After/AfterStep フックの呼び出しごとの trace chunk)。
    各呼び出しに一意な名前が付きます(例えば `hook-before-0.zip`、`hook-after_step-1-2.zip`)。
    複数の hook がこの 1 つのディレクトリを共有しうるからです。
    自分自身の `steps/<id>/` を決して共有しない step とは違います。
    これは Playwright 自身のテストごとの `test-results/` という規約を 1 階層上でなぞったものです。
    scenario 全体をまたぐ trace.zip はここにはありません。
    各 step 自身の trace は、その step 自身の `steps/<id>/` の下に置かれます(「実行」を参照)。
    これらを何も書かなかった scenario はディレクトリを残しません。
    `run.json` の中のそのエントリが、その record です。
  - `exports` は、`nuka report` がその run について state directory の下に書いたすべてのファイル(Allure の result、container、attachment、そして `--out` でそこへ書いた messages ストリームやサマリ)を、ルートからの相対パスで 1 行に 1 つ列挙したものです。
    これがあるので、run の export 出力は run と一緒に消え、同じ run を描き直すときに置き換えられます。
    状態や時刻は持ちません。
    それは `run.json` が持ちます。
  - `nuka run --step` のときは `pauses/<n>/` と `answers/<n>.json`。
    `pauses/<n>/` は一時停止 n での開いているページのビューと、walk が待つ間にページが送ったものである `http.jsonl` を持ちます。
    `answers/<n>.json` は、`nuka step` が一時停止 n に書いた答えです(「人と一緒の walk」を参照)
- `do/<id>/`(`nuka do` の step record ごとに 1 つの、run の `steps/<id>/` と同じ形のディレクトリ)。
  `nuka do` の呼び出しはどの run にも属さないので、その record はどの run ディレクトリからも離れて置かれます。
- `walk.json`、`walk.lock/<n>`、`walks-reported/<n>`。
  最新の walk の状態、どの run が walk を持つか、そして `nuka step` の呼び出しが終わりを表示した各 walk です(「人と一緒の walk」を参照)。
  これらは measurement でも export でもありません。
  次の walk がこれらを置き換え、合わせて walk の番号を決めます
- `export/allure-results/`(`nuka report --format allure` の既定の書き込み先。
  持つのは多くても `runs/` が持つ run までです。
  run のファイルは run と一緒に消えるからです(「成果物」を参照)。
  新しい Allure launch が欲しければ削除してよい)。
  `init --allure` もこれを空のまま作ります。
  Allure 自身の CLI は、存在しないディレクトリでは起動を拒む一方、空のディレクトリなら受け付けるからです。
  これにより、最初に描き出すより前から `allure watch` を起動しておけます。

日常の削除は retention で、`nuka run` 自身が毎回の run の終わりに適用します(「成果物」を参照)。
`nuka clean [--dry-run] [--json]` は、2 種類を一度に消すコマンドです。
すべての run ディレクトリ、すべての `do/` の record、run の exports manifest が名指す `export/` の下のファイル、そして `export/allure-results/` の中身を消します。
生きている walk の run ディレクトリは残します。
その run がまだそこに書き、`nuka step` がそこを通して答えるからです。
残したことは note の `walk-run-kept`(`--json` の計画では `kept`)で伝えます。
walk が始まりつつある間は、`run.json` のない run ディレクトリをすべて残します。
その walk の run が、walk.json に名前が載る前にディレクトリを作っているかもしれないからです。
`walk.json`、`walk.lock/`、`walks-reported/` は決して消しません。
`export/` のそれ以外の entry は残ります。
Allure の history ファイル、`allure generate` のレポート、人が置いたファイルなどです。
nukadoko が消すのは、自分が書いたものだけです。
run がファイルの一覧を残すようになる前に書かれた `allure-results/` を消すのもこのコマンドです。
retention はそこに決して触れません。
以前のリリースが state directory の下に書き、今は何も読まない `cache/` と `records/` のディレクトリも、一覧に出して消します。
`cache/sessions/` は、各 session のブラウザの storage state を、cookie も含めて持っていました。
`--json` の計画は、それらを `legacy` に挙げます。
state directory の外へ `--out` で書いたレポートは呼び出し側のファイルであり、`nuka clean` は読みも消しもしません。
run ディレクトリを消したあと、`runs/` の下にあった git の worktree の登録も取り除きます。
自分の tree を取り除く前に止められた `nuka run --base` の base の tree です。
あった results ディレクトリは空の状態で作り直すので、そこを指す `allure watch` は見失いません。
空の results ディレクトリは一覧に出さないので、clean の直後の clean は `ok: nothing to clean` を出します。
なかった results ディレクトリは作りません。
カテゴリを問わず決して触れないファイルが 1 つあります。
`export/allure-history.jsonl` は `export/allure-results/` の隣にあり、その中にはなく、`.nukadoko/` の下にある成果物の中で唯一、再実行では作り直せないものです。

リポジトリには、feature ファイルと型付き step という耐久性のある成果物を置きます。

## レビュー

変更が受け入れ基準を満たすかどうかは人が決めます。
nukadoko はその人に 2 つの読み物を渡します。
feature ファイルと run サマリです(「Records」の run サマリの説明を参照)。
feature は、何が合意されたかをレビュアー自身の言葉で述べます。
run はその証跡であり、サマリはその証跡を述べます。
これらの scenario がこのコミットで、この条件のもとで、この計測とともに走ったこと、そして `nuka run --base <ref>` のもとでは、基点から、どの受け入れ基準が変わらず、変わり、増え、消えたかです。
新しいか変わった各受け入れ基準が基点のコードに対して Then で失敗したかどうか、そして step が変わったときに、変わっていない各受け入れ基準が基点の step のもとで今も通ったかどうかも述べます(「断定」を参照)。
nukadoko が述べるのはこの主張だけです。
誰が承認するかは決めず、承認も記録しません。
承認をどこに記録するかはチームのプロセスで、nukadoko の外にあります。
pull request のレビューも、変更チケットも、監査ログも、サマリが名指すコミットと run id でその run を指せます。
後の変更は、自分の表を持つ新しい run として現れます。

green の run は「この scenario はコミット X で通った」という過去形の主張です。
サマリもそのように述べます。
コミット、working tree に未コミットの変更があったかどうか、environment、ブラウザ、時刻です。
そのコミットより後のソフトウェアについては何も主張しません。
この範囲の取り方が、要求のトレーサビリティマトリクスの劣化を防ぎます。
マトリクスは現在のシステムを記述すると主張するので、変更のたびにずれていきます。

チケットへのリンク欄も要りません。
tag と `Feature:` の下の自由な説明文が、チケットの id、その URL、レビュアー自身の言葉による基準を運び、差分がそのすべてを見せます。
nukadoko にはチケットという概念がありません。
計画のサブシステムや推論の欄もありません。
feature ファイルと、それに結び付いた型付き step が、何が基準を証明するかに答えます。
scenario が基準を表しているかどうかは、レビュアーが pull request のレビューの中で判断します。

変更が取り込まれた後、プロジェクトは feature の今後の役割を選びます。
ほとんどの受け入れ基準は、依頼された変更を記述します。
その変更が取り込まれれば、もう一度実行しても確かめる主張は残っていません。
そうした feature は `featuresDir` の外に置いたまま `additionalFeatureDirs` に列挙できます(「Environment、secret」を参照)。
すると静的チェックはその step を結び付け続け、無人では何も実行しません。
削除してもかまいません。
製品を通る持続的な経路を記述する scenario もあります。
そうした feature は `featuresDir` に移り、`nuka run` は以後のすべてのコミットでそれを選びます。

### 受け入れループ

agent は、チケットの受け入れ基準に対して次の手順を実行します。

1. 語彙を読みます(`nuka steps --json`、そして関連しそうなものの契約については `nuka describe <step>`)。
2. 操作が欠けているときは `nuka scaffold <name>` し、それを実装し、step record が正しく見えるまで `nuka do` で単体で動かします。
   feature を先に書いたときは、`nuka scaffold --feature <file>` が、step が一致しない行ごとに stub を 1 つ書きます。
3. feature を書きます。
   tag と `Feature:` の下の説明文が、チケットの id とレビュアーの言葉による基準を運びます。
   scenario は、その基準を語彙に翻訳したものです。
4. 何かが実行される前に、`nuka check <feature>` を行います(未定義の step、pattern と schema の不一致、実行する step に結び付いた Then)。
   feature が置かれているディレクトリが `additionalFeatureDirs` に列挙されていない限り、パスを渡します。
   引数なしの `nuka check` は `featuresDir` とそのリストを歩くため、`featuresDir` の外に意図的に置かれ、どこにも名指しされていない feature こそが、まさにそれが届かない対象だからです。
5. green になるまで `nuka run <feature>` します。
   デバッグ中は `<feature>:<line>` の run でかまいません。
   その run サマリは選んだ scenario しか扱いません。
6. pull request などで、変更をレビューに出します。
   CI が feature を実行し、run サマリをその横に公開します(`docs/ci.ja.md` を参照)。
   `--base <base>` には、変更の基点を名指します。
7. 人が feature とサマリを読みます。
   run が証跡です。
   その人が承認をどこに記録するかは、チームのプロセスです。
   サマリの冒頭の表は、受け入れ基準ごとに、基点から何が変わったかを述べます。
   そして、振る舞いが無い system がそれを失敗させたか(`proven`)、通ったことだけを示すか(`held`)、どちらでもないか(`unproven`)を述べ、変わっていないものが今も同じ意味か(そうでなければ `moved`)を述べます(「断定」を参照)。

手順 1 から 4 に作業があります。
新しい型付き step と feature は通常のレビューの題材です。
手順 5 と 6 は機械的です。
手順 7 は、nukadoko が人に残す 1 つの判断です。
scenario がチケットの求めたことを述べているか、そしてサマリが記述する run が数えるべき run かどうかです。

このループは受け入れ基準から始まります。
探索はこのループの手順 3 で合流します。
`nuka do` の一連の呼び出しを実行した agent は、各 step とその args を知っているので、keyword と主張も含めて scenario を書きます。
そのあと `nuka check` が、何かを実行する前に、各行を語彙に照らして読み戻します。

## Allure results

`nuka report --format allure` は、終わった 1 つの run について、scenario の実行ごとに 1 つの Allure test result を書きます。
読むのは run ディレクトリだけです。
run.json、step record、そして run が parse した feature の本文である `sources.json` です。
そのため CI のマシンから持ち出した run ディレクトリも、それを実行したプロジェクトにある run ディレクトリと同じ result を描き出します。
そうしたディレクトリは信頼できない入力なので、record が名指すパスはどれも、symlink も含めて解決し、run ディレクトリの中にとどまるときだけ読みます。
このプロジェクト自身の run でも、読める範囲は広がりません。
state ディレクトリへコピーしたディレクトリも自身の run として扱われるからで、`nuka run` が記録するファイルはどれも run ディレクトリの中にあります。
report が自分で開くファイル（run.json、`sources.json`、各 step の `record.json`、run の exports manifest）も、実パスで同じ規則に従うので、その中の symlink をたどって外へ出ることはありません。
`<stateDir>/runs/` の下の run ディレクトリが symlink であれば、`run-invalid` で拒否します。
ここまでの確認はどれも run ディレクトリを基点にしているからです。
`runs/` の外のパスで名指した run ディレクトリは呼び出し側の選択であり、その実体が基点になります。
外へ出るパスは読まず、`report-incomplete` の finding になり、そのファイルが result にも messages ストリームにも入ることはありません。
report は `run_id` をパスへつなぐので、`nuka run` が生成する 1 つのパス要素（`run-YYYYMMDD-HHMMSS-xxxx`）でない `run_id` を持つ run.json は `run-invalid` で拒否します。
3 つの形式のどれかが読むフィールドが欠けている、null である、あるいは別の型である run.json も、同じく `run-invalid` で拒否します。
この検査は 3 つの形式が読むものすべてを覆うので、どの形式も推測で読むフィールドに出会いません。
result は Allure 2 のファイル形式を使い、Allure 2 と Allure 3 の両方が読めます。
nukadoko は HTML をレンダリングしません。

`nuka run` は Allure の result を書きません。
nukadoko を単体テストの隣で走らせるプロジェクトの多くは Allure のレポートを読まず、それでも書いていた run は、誰も読まない export ファイルを十数個残していました。
run の後に描き出せば、1 つの run を別の形式や別のディレクトリへ、何も実行し直さずに描き直すこともできます。

result の出力先は `.nukadoko/export/allure-results/`、または `--out` が名指すディレクトリです。
相対の `--out` はプロジェクトの root を基準に解決し、絶対パスはそのまま使います。
`--out` までの途中にないディレクトリは、呼び出し側がそのパスを名指したので作ります。
それ以外のものが行く手にあれば、run を読む前に `report-out-invalid` で拒否します。
Markdown や messages がファイルを書く場所にあるディレクトリ、Allure がディレクトリを書く場所にあるファイル、FIFO などの特殊なファイル、リンク先のないシンボリックリンク、通常のファイルの下のパスです。
export ディレクトリの `allure-history.jsonl` も、大文字小文字を問わず、そのディレクトリへのリンク越しでも拒否します。
その上に描き出すと、履歴が失われて戻らないからです。
markdown や messages のファイルをファイルシステムが書き込ませないとき（読み取り専用のディレクトリの下、`/proc` の下）も、同じコードで、返されたエラーコード（`ENOENT` や `EACCES` など）を添えて拒否します。
Allure のディレクトリにファイルシステムが書き込ませないときは、結果を 1 ファイルずつ書くため `report-incomplete` になります。
拒否は `--out` の値を入力されたとおりに名指し、`--out` がなければ既定の Allure ディレクトリを名指します。
run ディレクトリを渡さない `nuka report` は最新の run を描き出し、run ディレクトリを引数に渡せばその run を描き出します。
その run がこのプロジェクトの run であれば、`<stateDir>/export/` の下に書いた各ファイルはその run の exports manifest に記され、retention が run と一緒に消します。
同じ run を同じディレクトリへ描き直すと、前回その run を描き出したときにそこへ書いたファイルと、manifest のその行を先に消すため、ディレクトリには各 scenario が 1 つずつ残り、manifest は各ファイルを 1 度だけ名指します。
result、container、attachment の名前は、ランダムではなく run id、scenario record、environment から決まります。
そのため、同じ run の 2 回目の描き出しは、どこへ書いても 1 回目を上書きします。
state ディレクトリの外の `--out` のディレクトリでも、既定のディレクトリへ描き出したコピーの run でも同じです。
別の run を描き出すと、その result はほかの result の隣に加わります。
2 つの run を 1 つの Allure launch とみなすか 2 つとみなすかは、呼び出し側が決めます。
`nuka clean` は `.nukadoko/export/allure-results/` を空にし、state directory の外へ `--out` で書いたディレクトリを消すのは呼び出し側です。
`categories.json` と `environment.properties` は、描き出すたびに書かれます。
`nuka init --allure` は既定のディレクトリを作るため、最初に描き出すより前に `allure watch` を開始できます。

描き出しは、読めたものを書き、書かなかったものを名指します。
読めなかった、対応づけられなかった、書けなかった scenario、step record、attachment は、どれも severity が `failed` の `report-incomplete` の finding になり、report は 1 で終了します。
そのため、それを公開するスクリプトが run の全体だと取り違えることはありません。
attachment が 1 つ欠けても、失うのはその attachment だけで、result の残りは書かれます。
run が書いた step record がディレクトリにもうない step は `broken` になり、その record と run.json がその step に与えた状態を名指すメッセージを持ちます。
そうした step を含む passed の scenario も `broken` になります。
詳細のない passed の result は、完全なものに見えてしまうからです。
messages ストリームでは、同じ step は `UNKNOWN` です。
`nuka report` がディレクトリの隣に出す数は、書いた result の数です。

各 result は pickle の名前を使い、Gherkin の step を `steps[]` に格納します。
step 名は Gherkin keyword と AST の空白を保ち、`And` も正規化しません。
各 step entry は status、時間、parameter、attachment、宣言された log、call、計測された子 timeline を保持します。

result は次の label と path を持ちます。

- `feature` label は Feature 名を持ちます。
- `package` label はプロジェクト名と feature の path をドットで区切って持ちます。
- pickle が継承した各 tag は、次の二つの形を除いて、`@` を保つ `tag` label になります。
  `@allure.label.<name>:<value>` という tag は、その値を持つ `<name>` label になります。
  `@allure.id:<value>` という tag は、その値を持つ `ALLURE_ID` label になります。
  どちらの形も `:` の代わりに `=` を受け付け、`tag` label にはなりません。
- scenario result は宣言されたすべての label と link を受け取ります。
- `titlePath` はプロジェクト名、feature のディレクトリ要素、Feature 名を持ちます。
- result は `parentSuite` と `suite` を未設定のままにします。
  この階層が必要な利用者は、宣言された label を使って suite label を追加できます。

`fullName` は `{project}:{feature path}#{scenario name}` です。
SDK は `fullName` から `testCaseId` を作ります。
`historyId` は `fullName`、`testCaseId`、そして scenario result が持つ `excluded` でないすべての parameter から作られる決定的なハッシュです。
scenario 自身の名前は独立した hidden parameter ではありません。
`fullName` を通じてすでに `historyId` に届いています。
すべての scenario result が identity のために持つ唯一の hidden parameter は `nukadoko.scenario.steps` で、その scenario 自身のすべての step のテキストを順番に連結したものです。
これは `excluded: true` ではなく `mode: "hidden"` です。
Allure はハッシュの計算前に `excluded` な parameter を落としてしまい、それでは意図そのものが無効になるからです。
`hidden` は parameter を UI から外すだけです。
Scenario Outline の行は、Examples の各セルを可視 parameter として追加し、これも `historyId` に加わります。
可視セルは以前の隠された行 parameter を置き換え、行を区別します。
result は、run の表でのその行の断定である `verdict` を `excluded` の parameter として、そのセルの役割である `role` を label として持ちます(「断定」を参照)。
対照の result の名前は `<scenario> (control)` です。
`fullName` は名前だけを保つので、その履歴は分かれません。
失敗した対照は、設計どおり走ったとおり `failed` と表示されます。
その失敗こそがその行を証明するもので、`verdict` が、run がそう読んだことを述べます。
run ごとに変わる断定は 1 つのテストの結果が変わることなので、`historyId` には加わりません。
CI の job がゲートにするのは、対照が赤にすることのない `nuka run` の終了コードで、Allure の result ではありません。

2 つの scenario が Gherkin の名前を共有することがあります(たいていは 1 つの Scenario Outline の 2 つの行です)。
ハッシュへの入力がこれ以上なければ、両方が同じ `historyId` を使い、2 つ目が 1 つ目の scenario の history に入ります。
`nukadoko.scenario.steps` は通常の scenario についてこの隙間を塞ぎ、Outline の行自身が持つ Examples のセルは行についてこの隙間を塞ぎます。
どちらも救えないのは、名前と、すべての step 自身のテキストの両方を共有し、区別する Examples の行も無い 2 つの scenario です。
この組み合わせは、意図的に、区別が付かないままです。
誤った接続は接続が無いことより悪いため、この identity は見分けられる以上のことを決して推測しません。

この identity は、通常の scenario の history を構造変更の前後で維持します。
Scenario Outline の行は可視 parameter により identity が変わるため、変更後に 1 回だけ新しい history を始めます。
`nuka report` は TestOps の移行用フィールド `_fallbackTestCaseId` を書きません。

step entry には run をまたいで残る identity がありません。
Allure の step-result モデルには、その identity を保存できる `labels`、`links`、`historyId` のフィールドがありません。
この設計より前に、それでも identity を計算する方法が 4 通り試されましたが、どれも別々の 2 つの step を同じものであるかのように誤接続しました。
step のテキストはそれ自身と衝突します(2 つの step がまったく同じ文言を持つことがあります)。
位置(index、行番号)は、feature ファイルのそれより前のどこかが編集されるたびにずれます。
出現回数を数える方法は、挿入された重複を元のものと区別できません。
行番号ベースの方式は、この失敗のしかたを具体的に見せてくれました。
feature ファイルの冒頭にコメント行を 1 行足しただけで、すべての step が隣の step の history を静かに乗っ取り、それが起きたという手がかりは出力のどこにもありませんでした。
誤った接続は接続が無いことより悪く、試したすべての方式が誤った接続を生んだため、step entry には identity をまったく与えません。
1 つの scenario result の中にネストされた 1 エントリとしてのみ読まれます。

`historyPath` の設定により、scenario の history が見えるようになります。
この設定は nukadoko ではなく Allure 3 を設定する `allurerc.mjs` に書きます。
この設定がないと、scenario の `historyId` が安定していても、Allure 3 は `generate`、`watch`、`report` の history を組み立てません。
identity が完全に安定していて `historyPath` の無いプロジェクトは、trend も、regressed/fixed の遷移も、flaky の検出も一切見えず、レポート自身のどこにも、config のキーが欠けていることを指すものがありません。
`nuka init --allure` は生成する `allurerc.mjs` にこれを無条件で書き込み、`.nukadoko/export/allure-history.jsonl` を指します。
使い捨ての `allure-results/` ディレクトリの中ではなく、その隣に置かれるため、run のたびに result をクリアしても消えません。
[`examples/allure/allurerc.mjs`](https://github.com/meganemura/nukadoko/blob/main/typescript/examples/allure/allurerc.mjs) は、`nuka init` を使わないプロジェクト向けに同じフィールドを持ちます。
`historyPath` を設定しても、step entry 自身の history が見えるようになるわけではありません。
step entry はそもそも、それを組み立てるための identity を持たないからです。

既存のスイートを nukadoko に移行するチームは、Allure history、trend、retry tracking を新しく始めます。
以前のツールは別の `historyId` の計算方法で history を作っており、nukadoko は意図的にそれを再利用しません。
compat door は nukadoko に移るためのものであり、留まるためのものではありません。
nukadoko に移った後は、scenario の history が nukadoko 自身の run から新しく積み上がっていきます。

step entry は trace、HTTP log、MCP log、検証済み result、`record.json`、宣言された attachment を含みます。
Data table は `Data table` という名前の CSV attachment になります。
Doc string は text attachment になり、allure-cucumberjs が省く内容も保持します。
Examples table は `Examples` という名前の scenario attachment になります。
`final.png` などの scenario evidence は scenario result に直接付きます。
claim step の `judged_view`(「ページが見せていたもの」を参照)は、その step のエントリに付きます。
各スクリーンショットは `judged view`、各 ARIA スナップショットは `judged view ARIA`(`text/plain`)という名前で付き、複数のページが開いていたときは `judged view (page 1 of aki)` のように丸括弧でページを名指します。
そのため、読み手が開く step は claim を判定したときのページを見せ、scenario result は scenario が終わったときのページを見せます。

step record を持つ各 step entry は、合否を問わず、完全な record を `record.json` として含みます。
これはディスクに書き込まれたのと同じオブジェクトです。
そこですでに redact 済みなので、ここで 2 度目の redact は行いません。
フィールドごとに分解せず丸ごと添付しているのは意図的なものです。
`record.json` に後からフィールドが増えても、対応付けを変更しなくてもレポートに自動で届きます。
この節の他の場所で個別にマップされたフィールドもそのまま残ります。
1 つの事実を知りたいだけの読み手が attachment を開かなくて済むようにするためです。
`record.json` は、個別のマッピングが書かれていない場合でもレポートを完全に保つ、その受け皿です。

宣言された attachment には `declared:` を接頭辞に付けた名前が付きます。
すべてが同じ result ファイルに収まったとき、この接頭辞こそが provenance(nukadoko によって計測されたのか、step によって自己申告されたのか)の生き残る唯一の場所です。

宣言された log、計測された timeline entry、part の call は Gherkin step の下に子 step として現れます。

step entry は `sections`、`polls`、`actions` を 1 本のネストされた child step タイムラインにまとめます(「Records」を参照)。
それらは `at` の昇順でマージされます。
同じミリ秒に複数の entry が重なったときは、`sections`、`polls`、`actions` の順という決まった並びを保ちます。
同じ step record を読み直すたびに順序が入れ替わって diff が読めなくなる、ということがないようにするためです。
section は、自分のラベルを名前に持つ幅ゼロのマーカーとしてレンダリングされます。
poll は自分の開始点から `waited_ms` 後まで幅を持ち、名前は `<description> (<attempts> attempts)` です。
所要時間だけでは、1 回の試行で解決した待ちと 40 回かかった待ちを見分けられず、その回数こそが名前でしか運べない唯一の事実だからです。
poll 自身の outcome は child step の status を決めます。
`resolved` は passed、`timed_out` は failed(待っていた条件が満たされなかった、つまり step 自身の契約が成立しなかった)、`failed` は broken(poll のコールバック自身が例外を投げた、それは何を待っていたかとは無関係)です。
action は自分の開始点から `ms` 後まで幅を持ち、名前は自分の `method` に、呼び出しが持っていれば `selector` か `url` を添えたものです(例: `goto /orders`)。
`expect` の呼び出しだけは代わりに matcher と対象で名付けられます(例: `expect #late to.be.visible`)。
否定された assertion では `not` が畳み込まれます。
`goto` の対象が `url` から自明であるのと違い、`expect` の matcher と対象はどちらも `method` だけからは分かりません。
`ms` も `timeout_ms` も名前には決して入りません。
`ms` は child step 自身の幅としてすでに見えており、これは `page_events` の件数を step の名前に入れない理由と同じです。
`timeout_ms` は `record.json` という attachment の中にとどまります。
`actions` 自身が 100 件で打ち切られていたとき(「Records」の `truncated.actions` を参照)、タイムラインの末尾にもう 1 つ、幅ゼロで passed の child step が加わり、打ち切りの事実を名指しします(例: `... 4113 more actions not shown`)。
タイムラインだけを見た読み手が、打ち切られたリストを全部だと取り違えることが決してないようにするためです。
親 step entry 自身の start/stop の範囲にクランプすることは決してありません。
その範囲の外に出た timeline entry は実際に起きたことであり、隠せば読めなくなるだけで、起きなかったことにはなりません。

claim は assertion であり、Allure で assertion を表す単位は自分の status を持つ step です。
そのため claim step の各 claim は、タイムラインの後に置かれる幅ゼロの child step 1 つになります(「Claims」を参照)。
名前は claim の行で、run サマリが出力するのと同じ言葉です(例: `0 (from:run-tally@16.exitCode) equal 0 (sentence:code) held`)。
status は、claim が成り立ったときは passed、成り立たなかったときは failed、step が何も観測できなかったときや nukadoko が claim を判定できなかったときは broken です。
parameter は `actual`、`actual from`、`expected`、`expected from`、`measured` で、`measured` の値は生の actual 値を持つ channel か `none` です。
`none` は、run サマリと同じく、定数がどう見えるかを示します。
`from` か `observe` から来た期待値には、そのチャネルか `none` を値とする `expected measured` が加わり、`each` では、それを持つ宣言ごとに 1 つ加わります(`expected measured claims[0]`)。
step が何も観測できなかった claim には、`measured` の parameter はありません。
読み手は `record.json` を開かずに両方の値を確認できます。
`claim_broken` で失敗した step は、`step_error` や `result_invalid` と同じく failed です。
成り立たなかった claim は基準が満たされなかったことであり、それが Allure の failed の意味だからです。

`page_events` は最大 3 つの parameter になります(「Records」を参照)。
parameter は `console errors (observed)`、`page errors (observed)`、`failed requests (observed)` です。
1 件以上の entry を持つ種類だけに parameter が加わるため、読み手は `record.json` を開かずに件数を確認できます。
収集側が打ち切った種類は、表示件数の隣に真の総数を示します(例えば `100 of 4213`)。
表示件数だけでは、実際に起きたことを過少に見せてしまいます。

step entry の parameter は、その宣言である `mutates (declared)` と、compat の step では World で読み書きしたもの `world reads (observed)` / `world writes (observed)` を運びます。
HTTP の書き込みを数える parameter はありません。
メソッドによる回数はプロキシであり、書き込みの計測ではないからです(「キーワードの意味論」を参照)。
step が送ったものと受け取ったものは、隣に添付された step record が持ちます。

失敗した scenario は `statusDetails.message` に `[nukadoko.failure=<kind>]` を入れます。
元の error message は `statusDetails.trace` に書きます。
marker は、失敗した step の step record(hook が scenario を止めた場合は、その hook 自身の record)がすでに持つ同じ `error.kind` を名指しし、同じ `error.kind` は `nukadoko.failure` という result label としても書き出されます。
2 つの Allure 世代は、それを別々の経路で category に変換し、利用者に求めるものも異なります。

- **Allure 2** には result ごとの category フィールドが無いため、`nuka report` は描き出すたびに `categories.json` も書きます。
  このファイルは `error.kind` ごとに 1 つ、合計 10 個の rule を持ち、メッセージの接頭辞を正規表現で照合します。
  メッセージの接頭辞と category rule は同じ分類を表すため、利用者は追加の設定を必要としません。
- **Allure 3** は `allure generate` または `allure report` の実行時に、results directory の `categories.json` を読みません。
  Allure 3 は category を config だけから取得し、result の label と照合します。
  `nukadoko.failure` がその label を供給します。
  `nuka init --allure` はプロジェクトの root に `allurerc.mjs` を書き出し、`error.kind` ごとに 1 つ、10 個の label-matcher rule を持たせます。
  この 10 個の名前は `NAME_BY_KIND`(`src/report/allure/categories.ts`)から組み立てられるため、result 自身が使う名前と決してずれません。
  プロジェクトの root に置けば自動で検出されます(Allure 3 はカレントディレクトリから `allurerc.{js,mjs,cjs,json,yaml,yml}` を自動検出するため、`--config` フラグは不要です)。
  `nuka init` はこの 6 つの拡張子すべてを先にチェックし、プロジェクトに既にどれか 1 つあれば何も書かず、見つけたファイル名を stderr に出します。
  そのどれも置かないと、すべての nukadoko の失敗は Allure 3 に組み込まれた 1 つの category「Product errors」に落ちてしまいます。
  `nuka init` を使わないプロジェクトは、[`examples/allure/allurerc.mjs`](https://github.com/meganemura/nukadoko/blob/main/typescript/examples/allure/allurerc.mjs) を手でコピーして置くこともできます。

Before hook と After hook は scenario scope の 1 つの Allure container を共有します。
各 hook は trace、attachment、子 timeline を持つ fixture になります。
hook 自身の trace と `actions` は、その hook 自身の fixture に付きます。
step entry と同じやり方でマップされ、trace は `trace` という名前の attachment として、`actions` は同じマージによって fixture 自身の child step タイムラインに合流します。
hook には合流させる `sections`/`polls` がありません。
`section`/`poll` を呼ぶための fixture bag を持たないからです。
それでも trace から読み出された `actions` は変わらずレンダリングされます。
`this.openPage()` に一度も触れなかった hook の呼び出しは、trace の attachment もタイムラインの entry もどちらも持ちません。
`page` に一度も触れなかった step entry が「何も表示するものがない」のと同じです。
Before hook の失敗は scenario result を failed にし、予定された各 Gherkin step を skipped にします。
BeforeAll と AfterAll には result が対応できる run level の record がありません。
scenario record は hook ごとの timestamp を持たないため、hook の duration は scenario の境界を使います。

すべてのファイルは temp file の rename を通じて着地するため、`allure watch` のような読み手が書きかけの result を目にすることは決してありません。
run の result が現れるのは、run の後に `nuka report` がそれを描き出したときです。
進行中の run をライブで見るのは、`nuka run` が stderr に出す進捗の出力です。

ad-hoc な `nuka do` の record はダッシュボードの対象外です。
探索した内容は feature に記録し、`nuka run` がその scenario を実行して `nuka report` がその run を描き出した時点でレポートの対象になります。

各 run は Allure が表示し、nukadoko 自身には web UI がありません。
history、trend、flakiness も Allure の機能です。
上の identity の段落のとおり、この result はそれらを `historyPath` が設定されていれば scenario 粒度で供給し、step 粒度では決して供給しません。
後の呼び出しの step entry が今回の呼び出しに紐づくことは何もなく、紐づくのは scenario だけです。

未実装なのは、`@issue:123` などの tag に対する link-template の設定です。

要点はフォーマットの派閥争いではありません。
従来の cucumber の実行が Allure レポートを満たすのは、glue の作者が手で evidence を添付した箇所だけですが、nukadoko の harness はどのみちすべてを計測しており、Allure 自身のモデル(attachment、label、parameter)には、その全部の一級の置き場所が既にありました。
Allure の result は、nukadoko の計測の余剰が見えるようになる場所です。
下にある messages ストリームは 2 つ目の、より狭い出力であり、その役割は計測の余剰ではなく compat の忠実さです。

## Messages stream

`nuka report --format messages` は、終わった 1 つの run を、`@cucumber/messages` を通して 1 つの cucumber messages ストリームとして書きます。
1 行 1 envelope の NDJSON です。
出力先は stdout、または `--out` が名指すファイルです。
相対の `--out` はプロジェクトの root を基準に解決し、絶対パスはそのまま使います。
Allure の result と同じく、ストリームは run の後に run ディレクトリだけから描き出され、`nuka run` は何も書きません。
scenario 自身のスクリーンショットと各 hook の trace はストリームに envelope がないので読みませんが、そのうち run ディレクトリの外へ出るパスは、Allure の result と同じく `report-incomplete` の finding になります。
このプロジェクト自身の run について `<stateDir>/export/` の下に書いたファイルは、その run の exports manifest に記されるので、retention と `nuka clean` が run と一緒に消します。

- 1 回の描き出しは、1 つの run の 1 つのストリームです。
  2 つの run がストリームを共有することはなく、書き終えたストリームは変わらないので、読み手が目にする書きかけのストリームはありません。
  run をライブで見るのは stderr の進捗の出力の仕事であり、このストリームの仕事ではありません。
- `meta` は scenario を実行した nukadoko の version を名指し、`testRunStarted` と `testRunFinished` は run.json が記録した run 自身の開始と終了を運びます。
  同じ run を 2 回描き出すと、id を除いて同じストリームになります。
- cucumber-messages には、test case がどの environment に対して走ったかを書くフィールドがありません。
  そのため 2 つ以上の environment にわたる run(`--env a --env b`)では、各 pickle に environment ごとの複製を 1 つずつ与えます。
  複製は新しい id を持ち、名前の後ろの丸括弧に environment が入ります(`checkout (staging)`)。
  Examples の行がそれぞれ自分の pickle を持つのと同じやり方です。
  1 つの environment だけの run は、parse したままの pickle を使います。
  このストリームから `@cucumber/junit-xml-formatter` で作った JUnit レポートがその名前を示すのは、Examples の行だけです(`a cart with items - #1.1: a cart with items (staging)`)。
  formatter は test case の名前を pickle ではなく Gherkin の scenario から付け、pickle の tag も property も出力しないので、素の Scenario の environment を書ける、formatter が出力するフィールドはこの形式にありません。
  そうした Scenario を 2 つの environment で走らせると、同じ名前の 2 つの test case になり、`--env` が environment を名指した順に並びます。
  JUnit を読み、それらを見分ける必要がある CI のジョブは、1 つのジョブで 1 つの environment を走らせるか、environment を名指す run サマリか Allure の result を読みます。
  1 つの environment で 1 つの pickle を `--repeat` で実行するたびに、それぞれが自分の test case になり、`attempt` は 0、`willBeRetried` は false です。
  どの実行も cell に数えられるからです。
  最後の attempt 以外に `willBeRetried` を付けた 1 つの test case という再試行の形は採りません。
  `@cucumber/query` のような読み手は最後の attempt だけを残すので、red の実行の後に green の実行が続くと green に見えてしまいます。
- このストリームは Allure の result と逆の役割を持ちます。
  Allure は nukadoko の計測の余剰を公開し、このストリームは compat の忠実さを保ちます。
  唯一の仕事は、移行したスイートの既存フォーマッタと JUnit ベースの CI が、nukadoko の run を従来の cucumber-js の run と同じように読み続けられるようにすることです。
- step record の内部情報は、claim step の claim(後述)を除いて、ストリームに入りません。
  対象はバリデーション済みの result、`mutates`、`observed`、`error.kind`、`calls` です。
  `TestStepResult` と `TestStepFinished` は closed schema(`additionalProperties: false`)であり、そのどれにもフィールドがなく、Allure 自身の `[nukadoko.failure=<kind>]` label のような marker を通じてこっそり忍び込ませることもできません。
  `calls` には、それに加えてもう 1 つの理由があります。
  この形式には step の中の step という概念がそもそもありません。
  そのためスキーマが開いていたとしても、part がここで取る形はありません(「Parts」を参照)。
  Allure がそれを入れ子にできるのは、Allure 自身のモデルがそうしているからです。
- Attachment は step が自分自身について宣言したものだけを含みます: `declared` の attachment、ログの行、claim step の claim です。
  claim は media type `application/vnd.nukadoko.claims+json` の `claims.json` という attachment になり、step record と同じ形の `claims`、`observation`、`attempts` と、poll する step では `readings`、`readings_left_out`、`settled` を、ページを読んだ step では `pages`、`page_requests`、`judged_view` を持ちます(「Claims」を参照)。
  `judged_view` はファイルを名指すだけで、埋め込みません。
  claim は、step ファイルが確かめると宣言したものであり、比べた値を伴い、読み取りは各読み取りが読んだものを示します。
  ログの行は cucumber-js の `text/x.cucumber.log+plain` という media type(`this.log()` が生成するもの)を使います。
  trace、スクリーンショット、HTTP log、バリデーション済みの result は Allure だけに留まります。
  その計測の余剰にはすでに置き場所があり、ここで trace を base64 で埋め込んでも、それを望む消費者がいないままストリームを太らせるだけだからです。
- step の開始と終了は、同じ scenario record から作る Allure のレポートと同じです。
  step record のある step は、その record の `started_at` と `finished_at` を保ちます。
  step record のない step(skipped、undefined、ambiguous、または始まる前に拒否されたもの)は自分の時刻を持ちません。
  そのため両方の形式が、その step を直前の step の終了時刻に幅ゼロで置きます。
  最初の step なら scenario の `started_at` に置きます。
  この基準点は `record.json` だけから読むので、run の後に record から作ったレポートも同じタイムラインになります。
- ストリームは、証明の実行も含めて、対照のセルの実行をすべて外します(「断定」を参照)。
  対照はゲートするテストではなく証拠です。
  失敗した対照はその行を証明するもので、JUnit のレポートはそれを green の run の失敗として数えてしまいます。
  `run.json`、run サマリ、Allure の result はそれらを残します。
- ストリームが示すのは scenario の結果であり、断定の表ではありません。
  `unproven` や `moved` の行が赤なのは base か old の system で走ったもの、または走らなかったもののためで、ストリームはそれを外します。
  その行の test case は head での実行で、どれも通っています。
  必須のセルを持たない行には、test case が 1 つもありません。
  そのとき false になるのは `testRunFinished.success` だけで、`@cucumber/junit-xml-formatter` はそれを出力しません。
  そのような run の JUnit のレポートは、失敗を 1 つも数えません。
  `nuka run` の終了コードでゲートしてください。
- 各 test case は、media type が `application/vnd.nukadoko.verdict+json` の `verdict.json` 添付を、最後の step の後に `testStepId` なしで持ちます。
  その中身は、行の `verdict` と `reason` です(「断定」を参照)。
  `TestCaseFinished` は実行がどう終わったかを述べ、断定のためのフィールドを持ちません。
- `testRunFinished.success` は常に run の断定と一致します。
  BeforeAll/AfterAll はこのストリームに書き込む場所を持ちません(汲み取れる run スコープの record が存在しないからです)。
  そのため run スコープのフックが失敗した run は、どの scenario の中にも現れず、ここにしか現れません。
- 内部の一貫性に加えて、実際の消費者がストリームの動作を確認しています。
  このストリームを `@cucumber/junit-xml-formatter@0.14.0`(envelope ストリームの上で `@cucumber/query` を駆動するもの)に通してもエラーは投げられず、解決が必要なすべての id(pickle から testCase、testStepFinished へ、そして `pickleStepId` から gherkin の step へ)は解決できます。
  失敗した scenario の `<failure>` は step 自身のエラーメッセージを運び、`<system-out>` は step ごとの passed/failed/skipped の trace を運び、`<testsuite tests="...">` は実際の scenario 数と一致します。
  `<failure>` 自体には `type` も `message` の属性も付きません。
  `TestStepResult.exception` がセットされるのは成り立たなかった claim だけだからです(後述)。
  この確認ができているのは junit-xml の経路だけです。
  公式の HTML レポートやサードパーティの formatter はまだこのストリームに対して試されていません。
  確認できているのは、これが実際の消費者がエラーなく読める well-formed な cucumber messages ストリームであるということであり、既存のあらゆる formatter がこれをレンダリングできるということではありません。

正直な限界も、隠さずに書いておきます。
フックは 1 つの汎用 Before と 1 つの汎用 After に潰れます。
同じ種類の hook が 1 つの Hook envelope を共有するからです。
保存された `name` は、Allure の fixture、run サマリで失敗した hook、trace chunk、失敗メッセージのタイトルになります。
その共有 envelope の名前にはなりません。
フック自身の duration は常にゼロです。
これは Allure の result が抱えるのと同じ限界です。
`declared` の label、link、parameter はプロトコルの closed schema に入れる場所が無く、落とされます。
`stepDefinition` の envelope は出力されません。
record は step 自身の定義の位置情報を保持しておらず、それでも出力すればでっち上げの事実になってしまうからです。
そして `TestStepResult.exception` がセットされるのは `claim_broken` で失敗した step だけで、type は `nukadoko.ClaimBroken`、message は claim のメッセージです。
プロトコルは `Exception.type` を要求し、成り立たなかった claim は nukadoko 自身が type を決めた唯一の失敗です。
それ以外の失敗した step はメッセージだけを運び、それが JUnit `<failure>` が body だけになる理由です。

## Self-healing(監査付き)

アプリケーションの変更によって、スクリプト化された scenario が現実にマッチしなくなった場合は、次の修復ループを使います:

1. agent は `nuka do` を使い、目標を 1 step ずつ適応的に実行します。
   agent は各 step record を読んでから、次の呼び出しを選びます。
2. step record は、スクリプト化された scenario との差分を含め、実際に動いた一連の呼び出しを記録します。
   それらは修復を説明しますが、証明にはなりません。
   agent はこの一連の呼び出しを PR で引用できます。
3. PR は型付き step、feature ファイル、またはその両方を更新します。
   修復された scenario の green な run が、scenario record と step record を通して証明を供給します。
   レビュアーは、それらの記録を他の変更と同じように調べます。
   証明は常に scenario を通り、ad-hoc な一連の呼び出しは通りません。

nukadoko はすべての段階を記録します。
同梱の agent skill が執筆のワークフローを提供し、エンジンが scenario を自動で修復するわけではありません。
監査証跡がないと、self-healing によってテストスイートの検査対象が気づかないうちに消える可能性があります。
逸脱の記録は、その消失が隠れたままになることを防ぎます。

## check と注記

`nuka check` は、プロジェクトを実行せずに nukadoko が判断できることをすべて報告します。
所見はそれぞれ、次の 3 つの severity のどれかを持ちます。

- **エラー**(`error`)は、プロジェクトと green な run の間に立ちはだかるものです。
  スキーマに合わない pattern、どの step にも一致しない feature の行、前のどの line も成り立たせていない state を step が必要とする line、config の誤りがそうです。
  `nuka run` は、選んだ scenario のエラーがあれば実行を拒否します。
- **警告**(`warning`)は、人が見るべき緊張関係ですが、run を止めません。
  compat step に結び付いた Then、Then のない scenario、どの envFile も定義していないキーを名指す `secrets` のエントリがそうです。
- **注記**(`note`)は、壊れていることではなく腐っていることです。
  プロジェクトはあらゆる check を通過していても、それでも腐ることがあります。
  宣言は、何年も行使されないまま残ることがあります。
  契約は、それを選ばなければならない agent にとって読めなくなることがあります。
  これらの問題は run を止めません。
  しかし、どれも時間とともに高くつくようになります。
  この失敗のパターンが、このツールの名前の由来です。
  ぬか床は毎日の手入れで熟成し、放置すると死にます。

exit code は、報告にエラーが 1 つ以上あるか、`--fail-on`(後述)が名指す code があるときに 1 です。
警告と注記だけなら 0 で終了します。
テキストの出力は、エラー、警告、注記の順に並べます。
`ok: no issues found` を出力するのは、3 つのどれもないときだけです。

注記はプロジェクト全体についての事実です。
step の pattern が結び付いているか、`from` 宣言が一度でも行使されるかは、プロジェクトがスキャンするすべての feature(`featuresDir` と、各 `additionalFeatureDirs` エントリ)で決まります。
そのため、注記を計算するのは対象を指定しない `nuka check` だけです。
対象を指定した `nuka check` と、`nuka run` が実行の前に走らせる check は、注記を計算しません。
`nuka run` は、終わったばかりの run から自分自身の注記を 2 つ報告します。
`repeated-scenario-prefix` と `undeclared-write` です(「実行」を参照)。

注記は、かつては別の `tend` コマンドが出していました。
nukadoko を使う 11 のプロジェクトを調べたところ、その 14 の code のうち 10 はどのプロジェクトでも発火せず、サマリーを読む人もおらず、使われていたのは 2 つの code でゲートを掛ける 1 つのテストだけでした。
同じプロジェクトを読み込み、同じ文法で所見を出力するコマンドが 2 つあると、ツールを読むすべての agent に負担がかかります。
そこで今は 1 つのコマンドが静的なものをすべて報告し、何でゲートを掛けるかはプロジェクトが `--fail-on` で選びます。

`nuka check --codes` は、すべての code を、その severity、1 行の説明、その code の一般的な fix とともに一覧にします。
`--json` を付けると、同じ一覧を `codes` の下に JSON で出力します。

次の注記は、`nuka check` が何をスタイルの問題ではなく腐敗として読むかを示します。

- **何にも行使されない `from` 宣言**(`from-unused`)。
  その step があらゆる feature 内で出現するたびに、そのキーは行から直接キャプチャされます。
  そのため、宣言された生産者は一度も何も供給しません。
  これはただの事実として報告されます(その宣言は `nuka do --use` を通じてなお到達可能です)。
  削除すべきだという指示としてではありません。
- **どの feature からも束ねられていない pattern を持つ step**(`pattern-unbound`)。
  CLI 専用のつもりの step は pattern を一切持つべきではありません。
  pattern を持っている場合、それは自分が占めていない scenario 上の場所を主張していることになります。
  この注記の `file` は、プロジェクトのルートからの相対パスで step ファイルを名指しします。
  メッセージは、スキャンしたディレクトリを名指しします。
  `additionalFeatureDirs` から漏れたディレクトリでだけ結び付いている step は、結び付いていないように見えるからです。
  `nuka check` と `nuka run` も、同じ step を `undefined-step` のメッセージの末尾で名指しします。
  文や pattern の名前を変えると、1 つの行が未定義になり、1 つの step が結び付けられなくなることが同時に起きるからです。
  この末尾は、対象がより少ないファイルを選んでいても、同じスキャン対象のディレクトリで判断します。
  そのため、対象から外れたファイルで結び付けられている step を結び付けられていないと呼ぶことはなく、1 つの行のメッセージが対象によって変わることもありません。
- **`.describe()` を持たないスキーマフィールド**(`schema-field-undescribed`)。
  これは agent にまっすぐ狙いを定めた注記です。
  agent がフィールドの意味を知る手段は `nuka describe` です。
  description のないフィールドは、名前がすでに伝えていた以上のことを何も agent に伝えません。
  step ファイルを読む人間は周囲のコードを見られます。
  しかし、2 つの step のどちらかを選ぶ agent にはそれができません。
  `from` が埋める args のフィールドは、名指すすべての生産者がその `returns` フィールドに description を持つなら、記述済みとして数えます。
  agent はその値を書きません。
  `nuka describe` が生産者を名指し、その生産者のフィールドが意味を説明します。
  同じ文をすべての消費者に書かせると、ずれていく写しが増えるだけです。
- **description が scaffold の TODO のままの step**(`step-description-todo`)。
  `--description` なしの `nuka scaffold` は `TODO: describe <name>` を書きます。
  それは import でき、行に結び付き、実行もできるので、ほかに報告するものはありません。
  一方で `nuka steps` と `nuka describe` は、step を選ぶ人にその TODO を見せます。
  この注記はその文字どおりの接頭辞だけに一致します。
  そのため、scaffold が書いて誰も置き換えていないものだけを主張します。
  step はそのまま実行できるので、エラーではなく注記です。
- **どの pattern からも使われていない設定済みの parameter type**(`parameter-type-unused`)。
  これは使われていない設定であり、他のものと同様に報告されます。
- **どの型付き step も必要としない `config.fixtures` のエントリ**(`fixture-unused`)。
  直接にも、別の fixture を通しても必要とされないものです(「Fixtures」を参照)。
- **nukadoko が読み込む `.ts` や `.js` のファイルを支配する、`"type"` のない `package.json`**(`package-type-missing`)。
  Node はそのようなファイルを CommonJS として読み、ES module の構文を見つけると解析し直し、`MODULE_TYPELESS_PACKAGE_JSON` の警告を出します。
  これは、そうしたファイルを読み込むたびに起きます。
  支配する `package.json` は Node 自身が使うもの、つまりそのファイルから見て最も近い `package.json` です。
  注記はそれを名指し、直し方を示します。
  `"type": "module"` を追加するか、プロジェクト自身の `.js` ファイルが CommonJS なら `.mts` の名前にすることです。
  run は動くので、これは注記です。
- **`connect` の呼び出しの中で作った transport につなぐ MCP のクライアント**(`mcp-transport-unmeasured`)。
  config の fixture か型付き step の中の `client.connect(new StdioClientTransport(...))` や、Ruby の `MCP::Client.new(transport: MCP::Client::Stdio.new(...))` のようなものです。
  その transport は引数の中にしか無いので、何もそれを `measureMcp` に通せません。
  そのクライアントが送るどの呼び出しも step record に届かず、trace context も運びません(「MCP の呼び出し」を参照)。
  先に作って名前で渡す transport は、作ったところで包んでいるかもしれないので報告しません。
  run は動くので、これは注記です。

どの envFile も定義していないキーを名指す `secrets.public` や `secrets.redact` のエントリ(`secrets-public-key-unknown`、`secrets-redact-key-unknown`)は、注記ではなく警告です。
その指示は実在しますが、何にも届きません。
自分が記述している対象のファイルから設定がずれているということです。
その隣にある所見は対比する価値があります。
値が短すぎて redact されない `redact` エントリと、secret らしいキーを持つ追跡済みの env file は、どちらも run が始まった瞬間に平文がログに届くことを意味します。

`--fail-on <code>`(繰り返し指定、またはカンマ区切り)は、その code の所見が報告されたときに、その 1 回の呼び出しを 1 で終了させます。
そのことを stderr に `fail-on: <code> reported <n> finding(s)` として告げます。
`--json` では、エンベロープの `fail_on_hits` がそうした code をそれぞれの件数とともに並べます。
`--fail-on` はそれぞれ 1 つの値(code 1 つか、カンマ区切りの並び)を取るので、その後ろの feature のパスは対象です。
所見そのものは、出力の中で自分の severity のままです。
変わったのはそのジョブに対するプロジェクトの方針であって、所見の性質ではないからです。
check の報告に決して含まれない code は、何も分析する前に拒否されるので、打ち間違いが「決して発火しないゲート」になることはありません。
その拒否は `nuka check --codes` を案内します。
対象を指定した check は注記を計算しないので、そこでの注記の code も `fail-on-note-with-targets` で拒否されます。
その `do:` 行は、同じ `--fail-on` を付けたプロジェクト全体の check です。
これが、他の全員にとってその注記を赤くせずに、pull request のジョブが `pattern-unbound` でゲートを掛ける方法です。

フラグの陰に控えさせる注記はありません。
注記は exit code を変えないので、既定で外す code が減らせるのは出力の量だけです。
その代わりに、素の `--json` を読むゲートは、一度も見ない所見を失います。

`nuka check` は報告するだけで、修復はしません。
直すということは、description を書くこと、step を削除すること、feature を移すことを意味します。
どれも背後に書き手がいる判断です。

## CLI summary

npm パッケージは `nukadoko` で、それがインストールするただ 1 つのコマンドが `nuka` です。
`nuka --help` は最後に、skill を読み込んでいない agent が最初に読むファイル `node_modules/nukadoko/llms.txt` を示します。

```
nuka run [<feature[:line]|dir>...] [--no-check] [--env <name>]... [--tag <expression>]... [--proof-runs <n>]
                              check, then execute scenarios (featuresDir when
                              no target is given). An error nuka check reports
                              for the selected scenarios stops the run before
                              anything executes (exit 2, no record);
                              --no-check skips that check. Step records, plus the Allure
                              and messages exports their config keys turn on.
                              --env targets a named environment; repeated,
                              it runs every selected scenario once in each,
                              in order, in one run with one cell per
                              criterion and environment. Without it, every
                              environment that declares conditions runs,
                              or "default" when none does. A scenario's
                              @with:/@without: tags make its cell required
                              where the environment meets them and a
                              control elsewhere; a row is held, proven (a
                              control broke one claim at a Then line in each
                              of --proof-runs runs, default 2), or failed,
                              and the exit code is 1 when a row is failed.
                              With a program, each environment's
                              system (build, prepare, serve, setup) starts
                              before its scenarios and stops after them;
                              run.json names it in systems.
                              :line runs one scenario, for iteration only;
                              its summary covers only that scenario. Each target
                              can be a file, file:line, or directory. Targets
                              form one deduplicated set in deterministic byte
                              order and one invocation: one run_id, one
                              summary, one exit code, one messages stream, and
                              one Allure results tree. :line on a directory is
                              refused, and a
                              directory with no .feature file outside
                              node_modules and dot-directories fails setup,
                              naming what it walked. That skip reports
                              nothing. stderr
                              gets per-step/per-scenario progress as it runs,
                              then every location this run wrote and a summary
                              line. A failed step's line is followed by its
                              error's first line (and an expect's Locator,
                              Expected, Received, and Error lines), a used line
                              for each step
                              it read from whose process exited nonzero
                              (its exit code and first stderr line), and its
                              step record path.
                              Each failed scenario follows the summary with
                              its feature, line, and name, then a rerun
                              line (nuka run <feature>:<line>). Then one retention
                              line, when a run older than the newest
                              retention.runs was removed (see "Artifacts").
                              A repeated-scenario-prefix note names
                              scenarios that open with the same steps up to
                              the first When, docstrings and tables compared
                              too, and what that opening took (measured, no
                              advice); the exit code is unchanged.
                              An undeclared-write note names a step that
                              declares mutates: false whose trace holds a
                              write the program committed to a table that
                              holds state, with each table and op; the exit
                              code is unchanged.
                              --json drops every one of these lines, and
                              warnings go into run.json's findings.
                              stdout is empty unless asked: --records
                              prints NDJSON, each scenario's run.json
                              entry as the scenario finishes, on a terminal
                              or not (a step's program_log_late and
                              events_late are only in run.json, written
                              when the system stops). --json prints
                              run.json (commit, environments, selection,
                              counts, table, each scenario's steps with line,
                              status, record, and error, each failed
                              scenario's do, the findings) as the one
                              document on stdout instead; run.json is
                              written to runs/<run_id>/ either way. Text project code (a step, a hook, a
                              fixture) writes through console.log or
                              process.stdout.write is delivered on stderr.
                              --concurrency <n> (default 1) hands whole feature
                              files to n worker processes while the parent
                              keeps one run_id, one run.json, one summary,
                              and one exit code.
                              Above 1, stdout lands in completion order and the
                              progress lines are held per scenario. A file
                              tagged @nukadoko:serial runs while no other file runs.
                              --repeat <n> (default 1) runs every selected
                              scenario n times in this one invocation, each
                              execution its own record under the one run_id;
                              a scenario that failed at least once gets a
                              repeat line after the failed list.
                              --order shuffled runs each pass's feature files,
                              and each file's scenarios, in an order a seed
                              nukadoko draws; --order shuffled:<seed> runs
                              that order again, and file (the default) is
                              the order the targets select. The seed is on
                              stderr before the first scenario, in run.json's
                              order, in the summary, and in every rerun line, which
                              names the scenarios that ran before the
                              failed one (the run itself under --repeat or
                              --concurrency above 1).
                              --base <git ref> compares each criterion with
                              the commit the ref names: a new or changed one
                              also runs against the base's code (the base
                              system), and, when the mapping (step files,
                              support code, the config's mapping part, the
                              program's conditions) changed, an unchanged one
                              runs under the base's criteria and steps (the
                              old system). Each row gets held, proven,
                              removed, failed, unproven, or moved, and the
                              run exits 1 on failed, unproven, or moved. A
                              project outside git (base-outside-git), an
                              unknown ref (base-ref-unknown), a shallow clone
                              without the commit (base-shallow, with the
                              fetch), a git failure (base-git-failed), and a
                              featuresDir at the project root
                              (base-features-at-root) are refused.
                              --step pauses after each step of the one
                              scenario it runs, with the system, the
                              browser, and the fixtures still open, until
                              the pause is answered with nuka step (one
                              file:line, one environment, no --repeat
                              above 1, no --base, else
                              step-needs-one-scenario; one walk per
                              project, else walk-in-progress).
                              --headed launches the browser nukadoko opens
                              for ctx.page() with a window (headless:
                              false over the config's browser), with or
                              without --step, and run.json says headed:
                              true; with no DISPLAY or WAYLAND_DISPLAY on
                              Linux it is refused (headed-no-display).
                              Each pause writes a screenshot and an ARIA
                              snapshot of each open page under
                              runs/<run_id>/pauses/<n>/, and outside
                              --json two lines on stderr. A walk stopped
                              at a pause records its scenario as stopped
                              (walk-stopped), and run.json lists the
                              pauses in walk.
                              Every run writes a Markdown run summary to
                              runs/<run_id>/summary.md and appends it
                              to $GITHUB_STEP_SUMMARY when set, and writes
                              no export file
nuka report [<run dir>] --format markdown|allure|messages [--out <path>] [--json]
                              render one finished run from its run directory
                              alone (markdown: run.json; allure and
                              messages: run.json, the step records,
                              sources.json); with no run dir, the newest
                              run. markdown: the run summary, on stdout or
                              to --out; allure: an allure-results directory,
                              .nukadoko/export/allure-results or --out;
                              messages: a cucumber-messages NDJSON stream, on
                              stdout or to --out. Files written under
                              <stateDir>/export/ leave with the run, and a
                              second render of the same run there replaces
                              the first; no other file is noted. --json prints {run_id, format, written}
                              and needs --out for markdown and messages.
                              A run directory with no run.json is refused
                              (run-not-found), one whose run.json is not
                              one this release reads (run-invalid), and,
                              for allure and messages, one with no
                              sources.json (run-sources-missing) or one
                              whose sources.json is corrupt or of another
                              version (run-sources-invalid). A
                              render that left out part of the run exits
                              1 with report-incomplete. A missing
                              directory on the way to --out is created;
                              anything else in the way is refused
                              (report-out-invalid)
nuka verdict [--json] [--trailer]
                              whether the newest run that ended judged the
                              working tree as it is now and left nothing
                              red, from run.json and one git tree id; it
                              never starts a run. Exit 1 with run-missing
                              (no run ended), run-stale (the run recorded
                              another commit.working_tree, or none),
                              run-partial (a :line target, --tag, or a
                              walk), or the newest run's own failed and
                              error findings, relayed as it printed them
                              (run-failed when it holds none); notes
                              run-without-base, criteria-unchanged, and
                              working-tree-unknown. A pass does not say
                              the change has a criterion of its own (see
                              "Records"). --json adds judged (missing,
                              stale, judged, unknown), working_tree,
                              run_id, run_dir, run_working_tree, base, and
                              trailer. --trailer prints only the trailer,
                              one git trailer line that stamps a commit
                              (Nukadoko-Verdict: passed, failed, stale,
                              none, or unknown, with the run id and the
                              tree the run recorded), and exits 0
                              whatever it says
nuka judge <feature:line> [--run <run-id>] [--meets|--misses --by <name> --because <sentence>] [--json]
                              show what a criterion's judged-as Thens read
                              in a run that ended (the newest, or --run):
                              each value, the quality the sentence names,
                              the channel that holds it, its digest, its
                              step record, and the judged view's files.
                              With --meets or --misses, --by, and
                              --because (one sentence), record one judgment
                              of each value in judgments/<feature>.json;
                              it never runs. Refused (judgment-refused)
                              for a criterion whose required head cells
                              did not pass or that read no value for a
                              judgment, an uncitable value, both verdicts,
                              a missing --by or --because, and a step
                              record whose value does not have the digest
                              run.json recorded (see "Judgments")
nuka do <step> [--args '<json>'] [--use <step-record-id>] [--env <name>]
                              execute one typed step; step record to stdout.
                              A claim step reads its values, judges every
                              claim, and records them as in a run.
                              --env as on nuka run; each call starts clean,
                              and with a program it starts that
                              environment's system for this one execution
                              and stops it after.
                              Text the step or its fixtures write through
                              console.log or process.stdout.write is
                              delivered on stderr.
                              --args is required unless --use supplies
                              every key; --use fills its `from` keys
                              from an earlier execution's result, and its
                              `events` keys from that execution's
                              execution events; before it stops the system,
                              it waits up to 10 s while the step's own
                              execution events may still become whole
nuka step wait [--walk <n>] [--timeout <s>] [--json]
                              wait until the walk a nuka run --step
                              started pauses or ends, then print where it
                              stands: the step, its record, the views of
                              the open pages, the system, and the answers.
                              At a pause it answers nothing. A wait that
                              names no walk reports the newest walk until
                              a nuka step call has printed how it ended,
                              and then waits for the next one
                              (walk-not-found, naming the last walk, when
                              none starts); --walk reports that walk alone
nuka step next <pause> --walk <n> [--timeout <s>] [--json]
                              answer the pause the person saw, of the walk
                              --walk names (required): run the next step,
                              then print the next pause or the end. The
                              same answer again prints the same and
                              writes nothing; another answer to that
                              pause is refused (pause-answered), and so
                              are a pause the walk is not at
                              (pause-not-current) and a walk that is not
                              the walk in the project (walk-not-current)
nuka step stop <pause> --walk <n> [--timeout <s>] [--json]
                              answer the pause by stopping: the steps
                              after it do not run, After hooks and
                              teardown do, and the scenario is stopped;
                              after the last step or a failure no step
                              is left, and the scenario keeps the status
                              it ran to. For all three, --timeout (default 90
                              seconds) bounds the wait, and on expiry the
                              walk prints as starting (its run has not
                              begun the scenario) or running, with the
                              same command as do. Exit 0 for a walk
                              paused, starting, running, or ended green;
                              1 for one paused where its scenario failed
                              (walk-failed), ended red, interrupted, or
                              gone (walk-gone); 2 for a refusal
nuka steps [--json]           list the whole vocabulary, typed and compat:
                              name, file (the step file, relative to the
                              project root), patterns, description, mutates, timeout
                              when the step declared one, a claim step's
                              claims, poll, and events (text: one claim:
                              line per claim, one events: line per key,
                              naming the selection and its steps), which
                              fixtures each step needs (needs, needs_browser,
                              or needs: null plus needs_error for the one it
                              can't read), where each chained args key
                              comes from (from, or from_errors naming the
                              key and why for the one it can't read), and
                              the states it requires (each with given_by,
                              the steps that give it), gives, and ends;
                              --json prints the envelope with steps beside
                              findings; a step file that failed to import
                              is a step-file-import-failed finding, exiting
                              1 if there is one or
                              any step's needs_error or from_errors is
                              present, output printed either way, and
                              under --json each such part is a
                              contract-unreadable finding naming the
                              step. Text
                              wraps at 80 columns, in a terminal or not
nuka steps <target>... [--json]
                              the vocabulary of the scenarios a target
                              selects: a feature file, a file:line, or a
                              directory, selected the way nuka run selects
                              them, and refused the way it refuses them.
                              It lists the steps the selected lines bind
                              and the steps those call through parts, in
                              the order of the whole list. Each listed
                              step adds lines, the file:line of each
                              selected line that binds it (a Background
                              line once), and a step listed through parts
                              adds part_of, the listed steps that call it,
                              with lines empty (text: one lines: line and
                              one part of: line). A selected line that
                              binds no step is an undefined-step finding,
                              and one that binds more than one is an
                              ambiguous-step finding, the same as nuka
                              check reports them; either exits 1, output
                              printed either way
nuka describe <step>          full contract, the step file as file,
                              schemas as JSON Schema, plus
                              timeout when the step declared
                              one, a claim step's claims, poll, and
                              events, the states it requires, gives, and
                              ends, plus
                              the envelope's findings beside it (the same
                              findings as nuka steps'). When args or returns cannot be
                              represented as JSON Schema, that side is null
                              and args_error or returns_error names the step
                              and why; the rest of the contract is still
                              printed. Exits 1 when a step file did not
                              import, or when the described step is typed
                              and carries its own needs_error, from_errors,
                              args_error, or returns_error, each also a
                              contract-unreadable finding naming the
                              step. A broken sibling step
                              elsewhere in the vocabulary does not fail it
nuka scaffold <name> [--pattern <text>] [--then | --command [<entry point>] [--cwd <key>] [--argv <key>] | --request "<METHOD> <path>" [--body <key>]] [--from <step>.<key>]... [--description <text>] [--replace]
                              typed step template that fails until
                              implemented; the thrown message names the
                              args it was given, so the file compiles
                              under noUnusedParameters. --pattern writes
                              the pattern and one args field per
                              {key:type} capture, and
                              refuses a pattern check would refuse in
                              this project, a type it does not register
                              included, with the registered type names.
                              --then writes a claim step, for a step a Then
                              line binds: claims in place of run, and no
                              returns or mutates. With exactly one value the
                              line states (a capture, the docstring, or the
                              table) and exactly one --from, the claim
                              compares the two with equal; a chained stdout
                              or stderr string against a stated string gets
                              view: "text", which trims the trailing newline
                              a program prints last. When the two are of two
                              different JSON types (a {string} capture
                              against a z.number()), --then refuses: a claim
                              across them never holds, and a claim on a word
                              of the line instead would leave the stated
                              value read by nothing, which a step with no
                              observe may not do. Otherwise it writes an
                              observe stub that throws "not implemented:
                              <name>" and one
                              claim on what observe returns against the
                              first stated value. A line that states no
                              value but holds a word that fixes one (no,
                              none, nothing, neither, never, empty) needs
                              exactly one --from
                              whose returns schema is a bare z.string(),
                              z.number(), or z.array(): its claim compares
                              that value with the word's literal of the same
                              JSON type ("", 0, or []), with equal, or with
                              not-equal right after the word "not",
                              "neither", or "nor". A number word from zero
                              to twelve, once, or twice does the same with a
                              z.number()
                              --from, written with equal, which the step may
                              change to the compare the line says. With no
                              --from, several, one of another type, or one
                              whose type the word fixes no value of, --then
                              refuses and writes no literal. A pattern that
                              states no value at all is refused, so --then
                              never writes an expected value that observe
                              computes.
                              observe's key is actual, or actual2, ...
                              past a key args holds. When every feature line the
                              pattern matches carries a docstring, args
                              gets docstring: z.string(), and for a
                              table, table: z.array(z.array(z.string()));
                              --then claims it as it would a capture.
                              With no such line, or lines that disagree,
                              the key is left out. --command never gets
                              one.
                              --from (repeatable) chains one key of an
                              earlier step's returns: the import of that
                              step's file, an args field typed by its
                              schema (producer.returns.shape.key), the
                              from entry, and the key in run (in the
                              claim, under --then). It refuses a
                              producer that does not return the key and
                              names the keys it does return. The same key
                              given for several steps writes one from
                              entry listing each as a candidate producer;
                              their schemas for the key must have the same
                              JSON Schema, descriptions aside, and the
                              args field reads the first one's. --command
                              writes a When step that runs a program
                              instead of the stub:
                              runCommand(process.execPath, [cli,
                              ...captures], { cwd: scratch.dir() }),
                              returns exitCode, stdout, and stderr (so
                              --from can chain them at once), and
                              const cli = resolve("<entry point>"), the
                              value given, relative to the working
                              directory; a value that is not a file
                              there is refused, and a step name read as
                              the value (--command before the name) is
                              named as such. A .ts, .mts, or .cts entry
                              point is refused when one of its own static
                              imports names a relative .js (.mjs, .cjs)
                              file that is absent while its TypeScript
                              sibling is present: the step runs it with
                              node, which does not rewrite the specifier. Without a value that line
                              holds a TODO, and run throws "fill in the
                              entry point: <file>:<line>" before it calls
                              runCommand, so do and run fail by name at
                              that step while check still passes.
                              --command with --then is refused. A
                              --from key is never argv: it is the
                              program's context, so until it is placed
                              (an env variable, a flag, or --cwd) run
                              throws "pass <keys> where the program reads
                              them: <file>:<line>" with the values.
                              --cwd <key> (with --command) runs the
                              program in the directory that args key
                              holds, { cwd: <key> }, instead of
                              scratch.dir(), and leaves the key out of
                              argv; the key must be a capture or a --from
                              key whose schema is a bare z.string().
                              --argv <key> (with --command) splits that
                              string capture into argv elements on
                              whitespace only, with no quoting rule:
                              ...<key>.split(/\s+/) without empty
                              elements, and the description says so. A
                              key that is no string capture is refused,
                              and the do: line names one that is. The
                              step writes mutates: true, the default,
                              under a comment that says to set it to
                              false when the program changes nothing
                              outside a scratch directory.
                              --request "<METHOD> <path>" writes a When
                              step that sends one request through
                              Playwright's request fixture, unwrapped:
                              request.fetch(path, { method }), resolved
                              against the system's URL, returning status
                              (response.status()) and body (the response
                              text). Each {key} in the path is that args
                              key's value, inserted as it is; a {key} no
                              capture or --from fills, and any other
                              brace, is refused. --body <key> sends that
                              args key (a capture, a --from key, or the
                              docstring) as data. A value the request
                              does not read throws "pass <keys> where the
                              request reads them: <file>:<line>" until it
                              is placed. It writes mutates: true under a
                              comment: the method is only a proxy for
                              write semantics. --request is refused with
                              --then or --command, and --body without
                              --request.
                              --description writes the step's
                              description; without it the description
                              is "TODO: describe <name>" (with
                              --command, a sentence about running the
                              program), which nuka check notes as
                              step-description-todo. A file already at
                              the step's path is refused. --replace
                              overwrites it only while it is, byte for
                              byte, what scaffold writes today for that
                              name and path under some set of options:
                              the options are read back from the file
                              (pattern, description, entry point, cwd,
                              --argv key, imports, from entries), and
                              the variant, the attachment, and each
                              chained value's class are tried every way.
                              Any other file is refused with rm in its
                              do: line. Without --replace, such a file's
                              refusal names this same command with
                              --replace
nuka scaffold --feature <path>
                              one stub for each line nuka check <path>
                              reports as undefined-step, so a sentence is
                              typed once, in the feature. The pattern is
                              the line as cucumber-expressions' generator
                              reads it over the project's registry: a
                              quoted literal becomes {value:string}, an
                              integer {value:int}, a decimal
                              {value:float}, keyed value, value2, ... A
                              Then line (and its And/But) gets --then's
                              claim step; one that states no value, or
                              states it with a word alone, gets a note
                              and no stub, since a stub chains nothing.
                              A line with a
                              docstring gets a docstring: z.string()
                              key, and one with a table a table key of
                              rows, which a Then compares. The name is the pattern's
                              literal words in kebab-case, with -2, -3
                              added past a name the project already
                              holds; lines that read as one pattern share
                              one file. When the line reads more than one
                              way (a registered type against a built-in),
                              or the reading would also match a line of
                              the project that a step binds, that reads
                              as another pattern, or that sits in another
                              file as a Then where this one is not (or
                              the reverse) or with another attachment (a
                              docstring, a table, or none), the pattern
                              is the line as written with no capture, and a
                              "note:" line on stderr says so. An outline
                              line whose Examples rows read as different
                              patterns gets no file and a note. Prints
                              each written path on stdout, then on
                              stderr a "next:" line and, for each stub,
                              nuka scaffold <name> --pattern <pattern>
                              [--then] --replace: the single scaffold
                              that writes that stub again byte for byte,
                              left out for a stub it would write
                              differently. Refuses while
                              a step file does not import, and takes no
                              name, --pattern, --then, --command, --from,
                              --cwd, --argv, --request, --body,
                              --description, or --replace
nuka check [feature..] [--json] [--fail-on <code>] [--env <name>]...
                              static checks: pattern/schema mismatches, a
                              Then bound to a step that runs, a claim step
                              bound outside Then position, a claim whose
                              from path the producer's returns does not
                              declare or whose two sides are the same
                              place, a claim step whose observe receives
                              what an expected from reads, an expected
                              value a parameter type's transformer
                              rewrites, a claim step that observes a page and
                              does not state poll, a claim step whose events
                              counts a step no earlier line runs or two that
                              did, or a system that reads no execution events
                              (an error when nukadoko serves it, a warning
                              otherwise), a scenario no claim
                              judges, undefined steps per
                              feature (each naming the patterned steps no
                              scanned feature line binds), ambiguous steps (one line two patterns
                              both match), duplicate patterns, a pattern
                              that captures the same key twice, a required
                              args key nothing on that line could fill, a
                              required `from` key whose producer is absent,
                              bound later in the scenario (held back while
                              an earlier line matches no step), or
                              ambiguous between two producers, a `from`
                              naming a step discovery never registered, a
                              line whose step requires a state that no
                              earlier line can have left holding, a state
                              some steps write with a key and others
                              without, a
                              fixture
                              dependency cycle, a process-scope fixture
                              depending on a scenario-scope one, a page
                              override that owns none of page, context, and
                              pageAs,
                              config coherence, unreadable step files
                              (reported, not fatal, the rest of the project
                              is still checked), a `.cjs` or `.cts` file discovery
                              walks but never imports, a featuresDir scan
                              that found nothing loadable, unsupported hook
                              tag expressions, a compat hook or step declaring more
                              parameters than nukadoko passes (read as a done()
                              callback), a step whose patterns bind different key
                              sets, a table or docstring with no single args key
                              left to fill, a pattern that is unnamed, unterminated,
                              has an invalid capture key, a syntax error, or an
                              unregistered or duplicate parameter type, an
                              undefined-step finding held back until such a cause
                              is fixed, a feature that does not parse, a
                              scenario outline with no Examples row that runs,
                              warnings for a scenario with no Then and for an
                              outline with several rows and no <column> in its
                              name, a
                              fixture that destructures a name nukadoko does not
                              know, a step whose `parts` form a
                              cycle, declare `mutates: false` over a part that
                              mutates, or name something that is not a registered
                              step, a `@nukadoko:serial` tag on a Scenario line (it
                              is only read from the Feature line), a compat step
                              bound in Then position, an envFile that is missing or
                              has an unreadable line, a tracked envFile key that
                              looks secret but is not in secrets.redact, a
                              secrets.redact key too short to redact, a
                              secrets.public or secrets.redact key no envFile
                              defines, a condition tag that does not read,
                              names a condition no environment declares, or
                              that no environment of the run meets (read
                              against --env's environments, or the ones a
                              run without --env selects); with no target, scans featuresDir plus
                              additionalFeatureDirs and adds notes, none of
                              which changes the exit code: a `from` nothing
                              exercises, a patterned step no feature binds
                              (naming the scanned directories), a schema field
                              with no `.describe()`, a description still the
                              scaffold's TODO, a configured parameter type no
                              pattern uses, a fixture no typed step requires,
                              and a package.json with no "type" over a file
                              nukadoko loads; --fail-on <code> (repeatable, or
                              comma-separated) exits 1 when a finding with
                              that code is reported, and the finding keeps its
                              severity; a code a check report never contains
                              is refused; --env <name> (repeatable) checks
                              the placeholders of the systems a nuka run with
                              the same --env flags would start, and no
                              other system;
                              targets select files the way nuka run's do
                              (several files, a directory walked for .feature
                              files), so the errors
                              nuka run prints before executing equal nuka
                              check's for the same targets. :line is refused,
                              since check analyzes whole files. A path that
                              does not exist is named; any other failed read
                              keeps the error's own text
nuka check --codes [--json]   list every finding code nuka check can produce,
                              with a one-line description and the code's
                              general do, instead of checking a project
nuka clean [--dry-run] [--json]
                              delete accumulated runs/do/export under
                              the state directory, all together; --dry-run
                              prints the same plan the real run would act on
                              without removing anything; under export/,
                              only the files a run's manifest names and
                              the contents of allure-results/; the cache/
                              and records/ directories earlier releases
                              left go too; the run directory of a walk
                              that is live stays (walk-run-kept)
nuka init [--allure]
                              set up a project; ends with a self-check.
                              Writes nukadoko.config.ts, features/steps/,
                              .nukadoko/, .env, .env.*, and !.env.example in
                              .gitignore, and a package.json
                              "test:scenarios" script ("nuka run") unless one
                              exists; appends the steps and the config to
                              tsconfig.json's include when it leaves them out,
                              or prints one stderr line naming them when the
                              file has comments. --allure writes
                              allurerc.mjs and creates
                              .nukadoko/export/allure-results.
                              --server and --server-url are removed: the
                              program under test is the config's
                              program (see "Program").
                              After a passing self-check, its last
                              stderr line names this package's llms.txt
nuka skill path               where the bundled skill lives, for a project
                              that wants the copy matching this nukadoko
```

文字列または数値を 1 つ取るフラグを 2 回以上与えると、nuka はそのフラグを拒否し、そのコマンドは何も書き込みません。
`nuka do` の `--use`、`nuka run` の `--env`、`nuka check` の `--fail-on` は繰り返し可能で、与えた値をすべて与えた順に残します。

テキスト出力(`--json` なし)は、それを読む人間向けに整形されます。
`--json` が機械可読な契約です。
stdout は、報告でも run の結果でも拒否でも、2 つの空白で整形したちょうど 1 つの JSON 文書を出します。
stderr は空です。
進捗、場所、件数、警告の行も、その文書が持つものの写しも出しません。
stdout でも stderr でも、ストリームが端末かどうかで変わる出力はありません。
`nuka steps` はどこでも 80 桁で折り返し、nukadoko は色を書きません。

nukadoko が書く、または出力する JSON の文書はすべて `schema_version` で始まります。
これはその種類の文書に固有の整数です。
対象は step record と envelope です。
`run.json` は `nuka run --json` の envelope なので、envelope の番号を持ちます。
この番号は、文書がすでに持つフィールドの意味、型、名前が変わったとき、またはフィールドが削除されたときに上がります。
フィールドが追加されただけでは上がりません。
読み手は、形を信頼する前にこの番号を確かめます。
step record は 4 です。
2 で、実行が届かなかった `observed` のチャネルが `null` になり、`observed.processes` が常に存在するようになりました。
3 で `session` フィールドがなくなりました。
4 で、`observed` から HTTP メソッドによる 2 つの回数がなくなりました(`observed.http`、`observed.files`、`observed.unmeasured`、プロセスの `stdin` と `env`、`args_origin` も同時に入りました)。
envelope は 3 です。
run.json の scenario から `probes` が、各 step の `observed` から同じ 2 つの回数がなくなりました。
`schema_version` のない record は nukadoko 0.16.1 以前が書いたものです。

### envelope

すべてのコマンドの `--json` は 1 つの envelope を出力します。
テキスト形式を持たない `nuka describe` は、常にそうします。

```json
{
  "schema_version": 4,
  "nukadoko": "0.17.0",
  "command": "check",
  "verdict": "failed",
  "findings": [
    {
      "severity": "error",
      "code": "undefined-step",
      "file": "features/greet.feature",
      "line": 4,
      "message": "No step definition matches \"I run greet with \"Ada\"\"",
      "do": "nuka scaffold --feature features/greet.feature"
    }
  ]
}
```

`command` はコマンドのパス(`check`、`skill path`)で、argv がどのコマンドも名指さないときは `""` です。
`verdict` は終了コードの断定で、0 なら `passed`、2 なら `refused`、それ以外は `failed` です。
コマンド自身のフィールドは `findings` の後に置かれ、5 つのフィールドを置き換えることはありません。
それは `steps`(`nuka steps`)、契約(`nuka describe`)、`fail_on_hits`(`nuka check`)、`run.json` のフィールド(`nuka run`)、計画(`nuka clean`)、`codes`(`--codes`、各エントリは場所を持たない所見)です。
`nuka do` は step record を出力します。
これは報告ではなく record なので、envelope も `--json` も持ちません。
その拒否と警告は stderr の所見です。

### 所見

所見、拒否、失敗した scenario は 1 つの形です。
フィールドは `severity`、`code`、`message` で、わかっているときは `file`、`line`、`step` が続き(fixture についての注記では `fixture`)、その後に `fix` と `do` が続きます。
severity は `error`、`warning`、`note`(`nuka check`、あらゆるコマンドの警告、`nuka run` が報告する注記)、`refused`(「拒否」を参照)、`failed`(失敗した scenario、BeforeAll または AfterAll の hook)です。
`file` はプロジェクトのルートからの相対パスです。
1 つの step についての所見では、その step を定義する step ファイルです。
複数の step を挙げる `duplicate-pattern` では、最後に挙げた step のファイルです。
config のエントリについての所見では、config ファイルです。
compat の hook についての所見は `file` を持ちません。
discovery は、どのファイルが hook を登録したかを記録しないからです。

`do` は常に、シェルがそのまま実行できるコマンドです。
値は埋められ、POSIX シェル向けにクォートされます(`nuka scaffold --feature features/greet.feature`、`nuka run features/greet.feature:4`)。
`fix` は言葉で書いた編集で、変えるファイルと書く内容を示します。
編集どうしの選択である次の一手や、nukadoko が埋められない値を持つコマンドは `fix` であり、推測した `do` には決してなりません。
どちらも名指さない所見は、`--codes` が一覧にするコードの一般的な `fix` を受け取ります。
そのため、どの所見も、それを越える方法を示します。
`do` だけを名指す拒否も、その一般的な `fix` を横に残します。
`do` は次に打つコマンドで、`fix` は拒否が変えるよう求めるものだからです。

テキストでは、所見は 1 行の `<severity>\t<code>\t<where>\t<message>` です。
`<where>` は `<file>:<line>`、`<file>`、step 名、または `-` です。
値の中の改行やタブは空白になります。
その後に字下げした行が続くことがあります。
まとめた所見が覆うファイル、次に `  fix: <text>`、次に `  do: <command>` です。
`nuka check --codes` は、各コードを同じ文法で出力します。

### 拒否

報告するものが何もないうちにコマンドが止まるとき、コマンドは拒否します。
対象は、yargs またはコマンドが受け付けないフラグ、読み込めない config、存在しない対象、知らない step 名、そして `nuka run` では、選んだ scenario について `nuka check` が報告するエラーです。
終了コードは 2 で、拒否は severity が `refused` で code を持つ所見です。
code は `invalid-arguments`、`target-not-found`、`config-invalid`、`check-errors` など `nuka check --codes` が一覧にするもの、または同じ原因の check の code です(parse できない feature ファイルは、どのコマンドが見つけても `feature-parse-error` です)。
`--json` のときは envelope の `findings` に入り、`verdict` は `refused` で、stderr は何も出しません。
それ以外のときは、その行が stderr に出ます。
`nuka run` は、`check-errors` の拒否の前に、止まる原因になった `nuka check` の所見を出力します。
次のコマンドがわかっているとき、拒否の `do` はそれを名指しします。
知らない step には `nuka steps`、入っていない peer dependency にはインストールの行、`check` が受け付けない `:line` には `nuka check <file>` です。
`check-errors` には、対象の各ファイルを `:line` を除いて 1 回ずつ名指し、run の `--env` フラグを付けた `nuka check` です。
プロジェクトのファイルが `nuka scaffold` を妨げるとき(step ファイルがすでにある、または `--from` が名指す step の `returns` がそのキーを持たない)、`fix` がそのファイルへの変更を名指しし、`do` は同じ `nuka scaffold` のコマンドラインです。
それ以外では、`fix` はそのコードの一般的な編集で、`do` はそのコマンド自身の `--help` です。

### ストリームと終了コード

stdout は、コマンドに求められたものを出します。
stderr は、コマンドが何をしているかを人が見るためのものを出します。
終了コードは 3 つのうちどれが起きたかを示すので、スクリプトはどちらのストリームも読まずに「suite を直す」と「呼び出し方を直す」を区別できます。

| 終了コード | 意味 | 例 |
| --- | --- | --- |
| 0 | コマンドは求められたことをし、その報告または run は green です。 | warning だけの `nuka check`、通った `nuka run` |
| 1 | コマンドは実行され、その報告または run が red であるか、実行中に失敗しました。 | `nuka check` のエラー、失敗した scenario、run の一部を書かなかった `nuka report`、失敗した `nuka do` の step、`nuka steps` や `nuka describe` で import できなかった step ファイル、`nuka check` が報告した `--fail-on` の code、作業ツリーを判定した run が無いか red の run を見つけた `nuka verdict`(`--trailer` なし)、`judged` でない判断を持つ `nuka run` |
| 2 | コマンドは拒否しました。何も実行されず、何も報告されていません(「拒否」を参照)。 | 知らないフラグやコマンド、読み込めない config、存在しない対象、`nuka check` への `:line`、不正な `--repeat`、`--concurrency`、`--order`、入っていない peer dependency、書き込みを拒否した `nuka init` や `nuka scaffold`、知らない `--fail-on` の code や対象を指定したときの注記の code、`nuka do` や `nuka describe` での知らない step、`nuka check` が報告するエラーで止まった `nuka run` |
| 128 + n | `nuka run` または `nuka do` が、シグナル n を受けて teardown のあと止まりました。 | SIGINT なら 130 |

| コマンド | stdout | stderr |
| --- | --- | --- |
| `nuka run` | `--records` なら 1 行に 1 つの scenario の `run.json` のエントリ、`--json` なら `run.json`(envelope)、それ以外は何も出さない | 進捗、書き込んだ場所、summary の行、`scenario-failed` の所見、警告。`--json` なら何も出さない |
| `nuka do` | step record(失敗した step でも) | 警告の所見 |
| `nuka check` | 報告、`--json` なら envelope | 何も出さない(`--json` なしの拒否と警告、`fail-on` の行を除く) |
| `nuka steps`、`nuka describe` | vocabulary または契約(`steps` は `--json`、`describe` は常に envelope) | import に失敗した step ファイルの所見(`--json` のときは `findings` に入るので除く) |
| `nuka clean` | パスごとに 1 行、`--json` なら envelope | 何も出さない(`--json` なしの拒否と `walk-run-kept` の note を除く) |
| `nuka verdict` | 最新の run が何を判定したかを言う 1 行とその所見、`--trailer` なら trailer の 1 行だけ、`--json` なら envelope | 何も出さない(`--json` なしの拒否を除く) |
| `nuka judge` | 判断する値、判断した値ごとに 1 行、`--json` なら envelope | 書いた判断のファイルと、それを読む run(`--json` なしの拒否を含む) |

`--json` のときの拒否は報告の代わりになります。
envelope は拒否の所見を持ち、コマンド自身のフィールドは持ちません。
step record の `error.kind` は「Records」に一覧があります。

### 報告は寛容に、実行は速く失敗する

壊れた step ファイルへの反応は、この一覧の中で 2 通りに分かれます。
その分かれ目は 1 つの問いです。
そのコマンドはこれから step を実行しようとしているのか、それとも語彙を報告するだけなのか、です。
`nuka steps`、`nuka describe`、`nuka check` は報告する道具です。
それぞれがファイル単位で step を発見します。
そのため、import に失敗した 1 ファイルが、プロジェクトの残り全体がまだ見せられるはずのものまで空にしてしまうことはありません。
`nuka check` はその失敗を `step-file-import-failed` として名指しします。
原因が相対パスの `.js`、`.mjs`、`.cjs` の import で、それが指す `.ts`、`.mts`、`.cts` ファイルが存在しない場合は、Node 自身の文の後ろに、そのファイルと import を直すべきファイルを、どちらもプロジェクトのルートからの相対パスで付け足します。
`nuka steps`/`nuka describe` は同じ所見を(前述のとおり)運びます。
`nuka run`、`nuka do`、`nuka init` はこれから step を実行しよう、あるいはこれから実行するプロジェクトを立ち上げようとしている道具なので、fail-fast のままです。
同じ壊れたファイルは呼び出し全体をそのまま拒否します。
なぜなら、その先へ進むことはこれから実行しようとしている何かにとって危険であり、報告するだけとは違うからです。
その拒否は、そのファイルをプロジェクトのルートからの相対パスで、投げられたエラー自身の文より前に名指しします。
移行中のスイートにとって、glue の一部がまだ壊れているのは通常の状態です。
その状態でまったく動かなくなる報告の道具は、移行のダッシュボードとして役に立ちません。
そのまま押し進んでしまう実行の道具は、実際には一度も読めていない glue に対して実行することになります。

## Out of scope(正直な限界)

- step の実装の意味的な真偽は PR レビューに委ねられます。
  ツールが保証するのは入出力の形と、実行された事実だけです。
- nukadoko は、shell アクセスを持つ agent が `.env` を直接読むことを止められません。
  nukadoko がなくすのは、secret が agent の context を通過する構造的な必要性です。
- green の run サマリは、ソフトウェアが正しいことの証明ではありません。
  それは、合意された scenario が名指しされた 1 つの commit で green だったことを記録するものであり、今日について何も語りません。
  それは、同じ commit が今なら green になるだろうということさえ主張しません。
  run が行われた場所やタイミングに依存する欠陥(あるタイムゾーンで計算され別のタイムゾーンで読まれる日付、時計がまたぐ境界)は、それが run の system から欠けていたのとまったく同じようにサマリからも欠けています。
  プロジェクトは、それを示すはずの system を宣言することで、その欠陥を手の届くところに置けます。
  `conditions` でタイムゾーンや固定した時計を名指す environment を作り、その値を `{condition.<name>}` でプログラムに渡し、受け入れ基準には tag を付けずにすべてのセルを必須にします(同梱の skill の `references/perturbed-systems.md`)。
  そのうえでセルが食い違う行は `failed` になり、その理由は通った場所も名指します(「断定」を参照)。
  `--base` のもとでは、そうした欠陥の修正は、欠陥を示す system の base のセルによって `proven` に届きます。
  1 つのタイムゾーンだけの run では、同じ修正は `unproven` のままです。
  手の届かないまま残るのは、どの environment も宣言しない値のすべてです。
  どの時計も固定しない時刻(夏時間の切り替え、うるう日)、どの environment も名指さないタイムゾーン、そしてプログラム自身の継ぎ目を迂回する時計の読み取りです。
  nukadoko はプログラムの時計を動かせません。
  nukadoko はそうした値を選ばず、それを見つけるために別の時刻に scenario を再実行することもありません。
  正直さとは、サマリが語るのは常にそれが走らせた system についてだけだということです。
  限界とは、そのどの system も示さない欠陥は、そのすべてから見えないということです。
- **このパッケージは ESM だけを出荷します。
  意図してそうしています。**
  `package.json` の `exports` は `import` の条件だけを持ち、`require` の条件はありません。
  ESM のビルドの隣に CommonJS のビルドは無く、増やす予定もありません。
  自分の `package.json` に `"type": "module"` が無いプロジェクトでも nukadoko は使えます。
  そのフィールドが何であっても曖昧さなく ESM として読まれるファイルを通して使います。
  設定は `nukadoko.config.mts`、step ファイルは `.mts` で、そのようなプロジェクトを見たときに `nuka init` と `nuka scaffold` が書くのはこの形です。
  したがって、どちらの場合も nukadoko を import するのは ESM の側であり、CommonJS のプロジェクトが得るのは入口であって、保守し続ける 2 つ目のビルドではありません。
  代償は実在し、それを払うのは既存のスイートです。
  そこで既に `.ts` として書かれている glue は、発見される前にリネームが要ります。
  これは compat の扉が本来求める「import 指定子 1 つ」より重く、リネームが要るファイルは `nuka check` が 1 つずつ名指しします。
  読み込みに失敗した設定は、そのファイルと原因を名指しします。
  CommonJS の `.ts` 設定は、同じリネームの文を受けます。
- **step を `defineStep` に昇格させることは一方通行です。**
  compat の扉が約束するのは compat の資産についてだけです: import を元に戻せば、ただの cucumber-js スイートが残ります。
  `defineStep` には、切り替えて戻す import がありません。
  昇格させた step の body は移ります(`run` は Playwright 自身のオブジェクトに対して書かれており、それは下で述べているのと同じ選択によるものです)。
  けれどもそのスキーマ、step record の `result`、`from` とそれを読む束縛順序のチェック、そしてそれらの上に組まれたあらゆる契約チェックは移らず、ここには元に戻す手段は何もありません。
  埋めるべき欠落としてではなく、限界として述べます: 変換は step ごとの機械的な作業であり、import の可逆性があるのは採用の最初の一歩を安くするためであって、型付き側を選択制にするためではありません。
- **意図的に driver-agnostic ではない。**
  `page` と `request` の fixture は Playwright 自身の `Page` と `APIRequestContext` を返し、compat の扉は移行中の glue に、それがすでに使っていたのと同じオブジェクトを渡します。
  それらを nukadoko 自身のインターフェースの背後にラップすれば、そのラッパーが公開し忘れたあらゆる能力を犠牲にし、ユーザーがすでに知っている語彙を、このツールだけが話す語彙に置き換えることになります。
  それは公式の SDK を通して書くことの正反対です。
  引き換えに、別の driver へ後から差し替えるときは public API と compat の扉が同時に壊れます。
  これは見落としではなく、承知のうえで受け入れています。
  step の本体をある driver の API から別の API へ書き換えることは、agent が得意とする作業です。
  portability のために先にコストを払うことは、driver の差し替えでないあらゆる変更を遅くしてしまいます。
  見直すのは、その差し替えの確率が上昇したと計測されたときであり、それより前ではありません。
- CI レポーティングはありません。
  前の試行の記録を消す retry もありません。
  nukadoko 自身による outbound のネットワーク I/O もありません。
  HTML のレンダリングもありません。
  それは Allure の仕事です。
  scenario は並列に実行されます(`nuka run --concurrency <n>`、「Scenario」を参照)が、それは 1 つの invocation の中の worker プロセスをまたぐ並列だけです。
  1 つのスイートを複数の invocation に分割するフラグはありません。
  record が複数の run id にまたがって散らばったスイートは、どの run サマリも 1 つの run として記述できないからです。

## ロードマップ

- **M1(engine core)**: `defineStep`、`do`、pickle に対する `run`、step record、environment、`check`、`init`。
  secret のオンボーディングは再設計されました。
- **M2(compat API)**: `nukadoko/compat`(Given/When/Then/World/hooks のサブセット)、cucumber-js + Playwright のスイート向け移行ガイド。
- **M3(reporting interop)**: scenario 実行のための cucumber messages(NDJSON)ストリーム(移行チームの既存 formatter、JUnit ベースの CI、HTML レポートを動き続けさせる互換面)と、旗艦ダッシュボードとしての allure-results。
  どちらも最初は run の間に書かれていましたが、いまは `nuka report` が終わった run から描き出します。
- **M4(sign-off)**: green の run を feature の隣にコミットする記録として凍結するコマンドとして実装され、その後削除されました。
  その記録を残し続けたプロジェクトは無かったからです。
  記録が述べていた主張はいま run サマリが、コミットと run id に結び付いた証跡として運び、承認そのものはチームが承認を記録する場所に記録されます(「レビュー」を参照)。
- **M5(skills)**: nukadoko が同梱する skill と、`nuka skill path` です。
  CLI は意図的に小さな動詞の集まりです。
  skill は、それらを agent が指示なしに従えるワークフローに変えるものであり、そのどれもエンジンを変えません。
  skill は Agent Skills specification に従うため、`gh skill install` と Claude Code の plugin marketplace の両方が複数ホストへの配布を担います。
  nukadoko 自身はどのホストのディレクトリにもファイルをコピーしません。
  `nuka skill path` が残るのは、その 2 つには出せないものを答えるためです(インストール済みの nukadoko と同じバージョンの skill の在り処)。
  skill は CLI を説明したものなので、両者のバージョンがずれると記述が虚構になります。
  2 つとも出荷されました。
  **acceptance skill** は受け入れループを最初から最後まで動かします(基準を入力に、`steps` と `describe` で語彙を読み、欠けている操作を scaffold して実装し、scenario を書き、green になるまで `run` し、人がレビューする pull request へ渡す)。
  **migration skill** は compat の監査が計測したことを運びます(実際の cucumber-js のスイートが実際にぶつかる gap を、ドキュメントの順序ではなくつまずく順序で)。
  その最初の段階は `nuka check` がそれらの gap を報告することに依存しており、`nuka check` は今それを行っています(docs/typescript/doors.ja.md の「Compat steps(移行の扉)」を参照)。
  どちらの skill も、CLI がすでに答えられる事実(語彙、契約、拒否の根拠)を書き写しません。
  それらを書き写した skill は、コマンドが変わった瞬間から嘘をつき始めるからです。
  migration skill は、のちに削除されました。
  移行はスイートごとに一度しか起きないので、その決まりは docs/typescript/migration.ja.md(「進め方の決まり」)に移り、エージェントはそこを案内されたときに読みます。
- **M6(chained arguments)**: `from`、`nuka check` と `nuka run` が共有する scenario 順序チェック、`do` の `--use`、そして引用する step record の隣に step 名を記す `used` のエントリです。
  step の入力がどこから来るかは、`run` の本体の中の散文であることをやめ、ツールが読む宣言になります(「step の連鎖」を参照)。
- **M7(tending)**: 壊れることではなく腐ることについての所見を出す `tend` コマンドです。
  `check` が立ち止まる価値を保てるよう、`nuka check` からは外していました。
  のちに `nuka check` に統合されました。
  2 つの code でゲートを掛ける 1 つのテストのほかにそれを実行するプロジェクトはなく、同じプロジェクトを読み込んで同じ所見を出力するコマンドが 2 つあると、ツールを読むすべての agent に負担がかかったからです。
  その所見は `nuka check` の注記になり、どれでゲートを掛けるかは `--fail-on` で選びます(「check と注記」を参照)。
- **M8(fixtures)**: `nukadoko.config.ts` 自身の `fixtures` の下に宣言するユーザー定義の資源です(「Fixtures」を参照)。
  完全な型付けのための `defineFixtures`、scope、step や scenario 自身の成否を運ぶ `use()` ベースの teardown、fixture ごとのタイムアウト、そしてそれらに付随する `check` の所見です。
  typed 側にあった、compat の After hook にはなかった 1 つの gap を塞ぎます。
  受け入れ条件そのものではない片付けを置く場所です。
- **M9(parts)**: `defineStep` の `parts`、`call` fixture、step record が新たに持つ `calls` エントリ、そしてそれに伴う check です(「Parts」を参照)。
  feature ファイルを書き換えずに step を分割できるようになり、scenario の行より小さい粒度での再利用がそもそも可能になります。
- **M10(harvesting)**: 名指しされた `do` の一連の呼び出しから 1 つの feature の下書きを組み立てる `harvest` コマンドです。
  これはのちに削除されました。
  一連の呼び出しを実行した agent はその step をすでに知っており、下書きは scenario が述べるべき主張を空欄のまま残していたからです。
  探索によって見つかった経路は、今も探索した者が書くことで、1 つの文に固定された経路になります。
- **M11(live sessions)**: `session` コマンドの下の `start` と `stop`、プロセス内で開いたまま保持する 1 つの `ctx` でした。
  これにより、`nuka do` はすでに途中まで進んだ system に降り立てました。
  のちに削除されました。
  agent のホストがすでに動かしている Playwright MCP サーバが、nukadoko 自身のプロセスも socket もアイドルタイムアウトもなしに、同じように呼び出しをまたいでブラウザを開いたまま保つからです(「繰り返せない状態」を参照)。
  session の残り、`session list` と `session clear` のコマンドと `do` の `--session` フラグも、その後に削除されました。
  ログイン状態は fixture から得るので、呼び出しをまたいで持ち運ばれる状態はありません。
- **M12(concurrency)**: `nuka run --concurrency <n>`、feature ファイルをまるごと持つ worker プロセス、単独で実行しなければならないファイルのための `@nukadoko:serial`、そしてそれらが動く間 run の identity を保つ親プロセスです(「Scenario」を参照)。
  すべての scenario は依然として同じ直列エンジンの下で実行されます。
  変わるのは、それらが一度に何個実行されるかだけです。
  worker プロセスにしたことが、この高速化をスイートが何に時間を使っているかから独立させ、fixture の teardown 規則をそのまま保たせています。
- **M13(Markdown oaths)**: `.feature` ファイルと同じ pickle にコンパイルされる Markdown ファイルでした。
  のちに削除されました。
  2 つ目の表側には 2 つ目のパーサーと 2 つ目の所見の組が要り、`.feature` ファイルで同じことが言えるからです。
- **M14(exploring、実験的)**: `experimental explore` コマンドでした。
  request だけを使う step に対してモデルまたは関係を実行し、縮小した scenario を貼り付け用に表示しました。
  のちに `defineModel` と `defineRelation` とともに削除されました。
  feature ファイルは人が残すと決めた列の集まりであり、探索で見つかった列はそこに scenario として書かれるからです。
- **Later**: AI 支援の glue コンバータ(既存の正規表現ベースの glue → 型付き step)、tag-expression によるフィルタリング、移行ではなくその場での共存が必要な実際のスイートのための cucumber-js アダプタ。

## 実装ノート

- ランタイム依存: `@cucumber/gherkin`、`@cucumber/cucumber-expressions`、`@cucumber/messages`、`allure-js-commons`、`playwright`、`zod`、`yargs`(CLI)。
  TypeScript はローダーのパッケージを使わず、Node 自身の型の除去で読み込みます。
  Node は `^22.18.0 || >=23.6.0`。
- 形式やプロトコルに公式の SDK があるときは、nukadoko は形式を再実装せず、その SDK を通して書きます(allure-results は allure-js-commons の reporter 機構を、cucumber messages は `@cucumber/messages` を通して)。
  nukadoko 自身はその上の薄い写像層に留まります。
  公式機構の一部を上書きするのは、具体的な必要が現れたときに行う計測された判断であって、既定の選択ではありません。
- id の形式: `<kind>-<timestamp>-<short random>`。
- `nuka steps` と `nuka describe` は step モジュールをインポートします(compat の登録と pattern を集めるにはそれが必要だからです)。
  インポートはファイルのトップレベルのコードを実行するため、実行時と同じ注意が必要です。
  CLI は shell の補完を出荷していません。
- 最初の実世界での検証ゲート(M2 が詳細に設計される前)。
  約 10 個の実際の feature ファイルを結び付け、AI が下書きした型付き step をレビューすることが、手で glue を書くことより実際に優れているかを測ります。
  公開されている 7 プロジェクトの 11 個の feature ファイルに対して実行し、答えは 7 プロジェクト中 6 つで yes でした。
  第二のゲートは typed の方ではなく compat の扉を測るもので、docs/typescript/doors.ja.md の Compat steps の節で報告しています。
