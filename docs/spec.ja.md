# nukadoko 仕様

> nukadoko は Gherkin を育てる生きたぬか床です。
> 型付き step、step record、agent が使いやすいよう設計した CLI を提供します。

> 原文は spec.md。
> 相違があれば原文が正。

Status: M1(engine core)は実装済みです(`steps`/`describe`/`do`/`run`/`check`/`init`/`scaffold`、environment、secret)。
M2(compat、後述)も実装済みです(`nukadoko/compat`、typed World の計測、移行ガイド)。
実際のプロジェクトを使った 2 つのゲートも完了しました。
実際の feature ファイルをもとに型付き step の下書きを作成し、既存の cucumber-js の glue に対して compat の扉を監査しました(後述)。
まだ 0.x で、M3 以降のうち Allure の result と messages ストリームはどちらも実装済み(`nuka report` が出力します)で、M5 の両方の skill も実装済みです。
`nuka check` における compat gap 検出(migration skill の前提条件)も実装済みで(docs/typescript/doors.ja.md の「Compat steps(移行の扉)」と docs/typescript/migration.ja.md の「ダッシュボードは `nuka check`」を参照)、M1-M5 を締めくくります。

## nukadoko とは

nukadoko は Gherkin を実行する agent-first のエンジンです。
人は継続して使う feature ファイルと型付き step 定義を作成し、CI が投稿する run サマリとともに pull request でレビューします。
agent はそれらの成果物を実行します。
実行系は agent の試行錯誤のループを支えます。
すべての step には型付きの契約があり、CLI から単独で実行できます。
実行するたびに、agent ではなくツールが生成した step record が残ります。
shell にアクセスできる agent はどんなファイルでも作成できるため、この record も偽造できます。
ここでの違いは、誰も agent に record の作成を頼む必要がなかったことです(詳しくは「Out of scope」を参照)。

Agent-first は設計上の制約であり、スローガンではありません。
agent が人の手を借りずに一連の作業を完了できることが要件です。
agent は語彙を発見し(`nuka steps --json`)、契約を読みます(`nuka describe`、schema は JSON Schema です)。
次に、1 つの step を実行します(`nuka do`、step record は stdout に出力され、意味のある exit code を返します)。
その後、バリデーション済みの結果を読み、次の呼び出しを決めます。
語彙に操作が欠けているときは、agent が新しい step を scaffold して実装し、人がその pull request をレビューします。
あらゆるインターフェースには機械可読な形式(`--json`)があり、Allure が人間向けのリッチなレポートを提供します。

この制約から生じる帰結の 1 つが、このツールの方向性を決めます。
E2E 実行には、ブラウザ、実物のターゲット、分単位の時間が必要です。
unit test には、このようなコストがありません。
実際の反復速度は、scenario のどれだけを**実行せずに**誤りだと判定できるかに左右されます。
agent の場合、これは安価なコマンドによるループで自分の作業を正せる速さに直結します。
この仕様が求める各宣言は、そのコストを下げるためのものです。
`pattern` と `args` により、`check` はブラウザを開く前に行を拒否できます。
`claims` により、コードで判定する Then を拒否できます。
`from` により、step の順序では失敗するしかない scenario を拒否できます。
したがって、`nuka check` が判定できる範囲を広げることは、便宜ではなく一級の目標です。
失敗した run の後には、check がその失敗を先に検出できたかを常に問います。
誠実さがその境界を決めます。
`check` が主張するのは、起こり得る結果が一つしかない場合だけです。
推測で判定する check は、信頼できる check まで無視するよう人を慣らしてしまうからです。
Examples の行が無い scenario outline は、その一つです。
`compile()` はプレースホルダを残すか、scenario 自体を実行から外します。
どちらも、境界が実行された結果ではありません。
`nuka check` はこれを `outline-does-not-run` として報告します。
Examples の行は feature ファイルに置きます。
nukadoko はその行を生成せず、property test も実行しません。
判定そのものの property test は、テスト対象のプロジェクト側で、判定を行う関数に対して置きます。
nukadoko が実行するのは、feature の Examples に書いた境界の行です。
2 つの形はエラーではなく警告です。
どちらも作者の意図どおりであることがあるからです。
どの claim も判定しない scenario は `scenario-without-then` です。
その scenario は step がエラーなく動けば必ず通るので、どの step も結果を確かめていません。
独自の step があって Then がない scenario や、すべての Then の行が claim step 以外の step に結び付く scenario がこれに当たります。
claim step でない step には、throw するかどうかで判定する compat step も含まれます。
Background の Then は、その scenario の Then に数えます。
`*` の行には位置がないため、`*` の行だけの scenario には Then がなく、これも報告されます。
Examples の行が 2 つ以上あり、名前に `<column>` を 1 つも含まない outline は `outline-rows-share-name` です。
どの行も同じ名前で動くので、run の要約には見分けのつかない行が並びます。

ぬか床とは、きゅうりを漬物に変える米ぬかの発酵床のことです。
ぬか床は生きています。
毎日手入れをすれば熟成し、放っておけば死にます。
nukadoko は step 定義についても同じ主張をします。
step 定義は書いて終わりのテスト資産ではなく、生きた培養菌であり、agent が手入れします。

nukadoko は意図的に、自身が担う範囲を最小限にとどめています。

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
重複した step が積み重なり、未定義の step は実行時になって初めて表面化します。
step が何を受け取り、何を返すかを定める型はありません。
何を送信し、何を受信したかの記録がないため、レポートには「passed」としか表示できません。
キーワードは装飾に過ぎません。
Cucumber は Then を Given とまったく同じように実行するため、assertion の step が状態を mutate することを防げません。

**agent の腐敗。**
AI の agent が受け入れ確認のためにブラウザ操作を即興で行うと、その agent は実行者と結果の報告者を兼ねます。
その構造では、agent が何も実行せずにもっともらしい結果を報告することを防げません。
即興で行った操作は、レビュー可能な成果物も残しません。

nukadoko は両方の欠落を塞ぎます。
操作の語彙はコミットされ、型付けされ、レビューされます。
ツールが実行を担い、人の説明を信じる代わりに実際に起きたことを計測します。

## 成果物

nukadoko が扱うものはすべて、4 つの種類のどれかに属します。
誰が書くか、リポジトリに属するか、どれだけの期間を想定するかによって種類が決まります。

| 目的 | 成果物 | 書く | コミット | 寿命 | 読む |
|---|---|---|---|---|---|
| Contract | `.feature`、step 定義、`nukadoko.config.ts` | 人 | する | 永続 | 人、エンジン |
| Measurement | `.nukadoko/runs/<run_id>/`、`nuka run` 1 回につき 1 つのディレクトリ(run の結果である `run.json`、その Markdown のサマリである `summary.md`、evidence を含む各 step record である `steps/<id>/`、scenario 固有の evidence を出力したときだけの `scenarios/<id>/`、run がパースした feature の本文である `sources.json`、`nuka report` がその run について出力した export ファイルの一覧である `exports`、`--step` のときは、各一時停止のビューと待つ間にページが送った内容である `pauses/<n>/` と、`nuka step` が記録した各答えである `answers/<n>.json`)と、`.nukadoko/do/<id>/`(`nuka do` の step record) | ツール | しない | 最新 `retention.runs` 回分の run。`nuka do` の record と終わっていない run は `retention.adHocDays` 日 | run をレビューする人(そのサマリ)、`nuka report`、`nuka do --use` |
| Walk | 最新の walk の状態である `.nukadoko/walk.json`、どの run が walk を保持しているかを示す `.nukadoko/walk.lock/<n>`、`nuka step` が表示した walk の終わりである `.nukadoko/walks-reported/<n>` | ツール: `nuka run --step`、`walks-reported/` は `nuka step` | しない | 次の walk が置き換えるまで。walk の番号を決めるので、`nuka clean` は残します | `nuka step`、次の `nuka run --step` |
| Export | `.nukadoko/export/allure-results/`、および `nuka report --out` が `.nukadoko/export/` 配下に生成するほかのファイル | ツール | しない | 描き出した run と同じ | 他のツール |

この表に記載しているのはファイルです。
各列の区別は、「これを消すと何が起きるか」と「誰がこれを変えてよいか」という 2 つの問いに答えるためのものです。

- **Export が使い捨てなのは、導出されたものだからです。**
  消しても、`nuka report` が run ディレクトリからもう一度描き出します。
  Allure の CLI や CI の formatter など、nukadoko の外側の読み手のために存在します。
  nukadoko 自体は決して読みません。
- **コミットされるのは Contract だけです。**
  Contract は人が書き、レビューした約束です。
  その約束が green で通ったかどうかは、CI が pull request に投稿する run サマリにあります(「レビュー」を参照)。
  そのサマリはリポジトリではなく、forge が pull request とともに保持します。
  Measurement は決してコミットされません。
  `nuka init` は Measurement を置く state ディレクトリを gitignore します。
  1 回の run の作業記録は、次の run について何も語らないからです。
- **Measurement には寿命があり、`nuka run` がそれを適用します。**
  単位は run ディレクトリ 1 つ丸ごとです。
  run は計測内容すべてとともに削除され、残された run の中から一部だけが消えることはありません。
  毎回の run の終わりに、最新 `retention.runs` 回分(既定 20)の run が保持されます。
  完了した run とは、終了時に出力された `run.json` を含む `runs/<run_id>/` のことで(「Scenario(スクリプト化された経路)」を参照)、その `started_at` で日時が決まります。
  `nuka report` が最新の run を選ぶときの規則と同じなので、両者が「どの run か」で食い違うことはありません。
  それより古い run ディレクトリは丸ごと削除され、`runs/<run_id>/exports` に列挙された export ファイルと messages ストリームも一緒に削除されます。
  読み取れない `run.json` や、`started_at` を日時として解釈できない `run.json` は、run の日時としては扱われません。
  まだ書き込み中の可能性がある run は順位付けの対象外です。
  実行中の run や強制終了された run には有効な `run.json` がないため、完了を確認できない run は削除されません。
  そのような run ディレクトリは mtime で日時が決まり、次の日数による規則で扱われます。
  retention を実行する run 自体は、より新しい run が先に完了していても、その処理で削除されることはありません。
  `nuka do` の record(`do/<id>/`)と `run.json` のない run ディレクトリは、`retention.adHocDays` 日(既定 7)より古くなった時点で消えます。
  `nuka do --use` は設計上、日をまたいで `do/` の record を読むため、run の回数ではなく日数で管理します。
  寿命を過ぎた record への `--use` は、現在適用されている方針を示して拒否され、何も返さずに終わることはありません。
  どちらの値にも「無効」を表す設定はなく、履歴を長く残したいプロジェクトは値を大きくします。
  既定値は経験上の判断に基づく値です。
  これまでに測った最も重いスイートは run 1 回あたり約 50 MB なので、20 回で約 1 GB です。
  それより少ないと、数分おきに走るスイートでは 1 時間前に追っていた失敗が消えてしまいます。
  export ファイルは、run 自身の一覧を通してだけ消され、古さで消されることはありません。
  results ディレクトリは他のツールの Allure 出力と共有されることがあり、nukadoko が生成していないファイルは削除すべきではないからです。
  manifest の行は、symlink も含めて解決して `export/` の中のファイルになるときだけたどり、manifest 自体も、symlink ではない run ディレクトリのファイルであるときだけ読みます。
  外部からコピーした run ディレクトリによって、プロジェクトのファイルが削除対象として指定されるのを防ぐためです。
  また、その行が指すのは `nuka report` が出力しうるファイルである必要もあります。
  それは、ディレクトリでも symlink でもない通常のファイルで、大文字小文字やディレクトリの別名を問わず `allure-history.jsonl` という名前ではないものです。
  retention はそれ以外の行を飛ばし、古い run を消し続けます。
  `nuka clean [--dry-run] [--json]` は、カテゴリ丸ごとを消す操作として残ります。
  3 つのカテゴリをまとめて消します。
  `--dry-run` は実際の run と同じ計画を出力しますが、何も消しません。
  `nuka report --out` が state ディレクトリの外に出力したレポートは呼び出し側のファイルであり、`clean` は読み取りも削除も行いません。
  `export/` 配下で `clean` が削除するのは、run の manifest に記載されたファイルと `allure-results/` の中身だけです。
  `export/allure-history.jsonl` は `allure-results/` の中ではなくその隣にあるので、retention も `clean` も消しません。
  ここにある成果物のうち、新しい run から再生成できないのはこのファイルだけです。
- **step record と run.json は同じ 1 行にあります。**
  違うのは粒度だけです。
  `run.json` の中の scenario のエントリと各 step record は、異なる 2 つの問いではなく、同じ問いに 2 つの解像度で答えます。
  `nuka do` には記録対象の scenario も run もないため、step record だけを出力します。
  ファイルの分割が表すのは粒度であり、別の概念ではありません。

## 型付き step

nukadoko は Cucumber のレイアウト規約に従います。
feature ファイルとそれを支えるコードは、`features/` の下に一緒に置きます。
移行するチームは、既存のメンタルモデルとディレクトリ構成をそのまま保てます。
型付き step は `features/steps/` に置き、1 ファイルにつき 1 step を `features/steps/<name>.ts` として定義します。
ファイル名には kebab-case を使い、その名前が step 名になります。

discovery は `featuresDir` 配下を走査し、`.ts`、`.mts`、`.js`、`.mjs` の各ファイルを対象にします。
step 名は、ファイル名から拡張子を取り除いた名前です。
discovery は、どの深さでも `node_modules` と `.git`、`.nukadoko`、`.vscode` などのドットディレクトリをスキップします。
`.d.ts`、`.d.mts`、`.d.cts` は step 定義ではなく型宣言であるため、対象から除外します。

discovery も、`.feature` ファイルを走査する処理も、シンボリックリンクをたどります。
そのため monorepo は、共有の step や feature を `featuresDir` にリンクできます。
どの処理も、各ディレクトリには一度だけ入ります。
そのため、上位ディレクトリを指すリンクがあってもループせず、同じディレクトリを指す 2 つのリンクがあってもファイルを二重に列挙しません。
`featuresDir` と `additionalFeatureDirs` から複数の経路で届く feature は、一度だけ読みます。
ファイルは実パスで区別し、最初に届いた経路の名前で報告します。
リンク先が存在しないリンクも、走査の対象に含まれます。
その import や読み込みが失敗し、エラーにそのリンクのパスが示されます。

discovery は `.cjs` と `.cts` のファイルを特定しますが、インポートしません。
どちらの拡張子も定義上 CommonJS であり、nukadoko は ESM-only です。
同じ CommonJS の go/no-go については、docs/typescript/doors.ja.md の「Compat steps(移行の扉)」を参照してください。
`nuka check` は、そのファイルを `step-file-unsupported-extension` として報告します。
この報告により、そのファイルの定義が説明のつかない `undefined-step` として再び現れることを防ぎます。

config と step ファイルは、Node 自身が型の除去で読み込みます。
Node は型注釈を空白に置き換え、残りを実行します。
Node 24 以降は、これをフラグなしで行います。
ここから 4 つの規則が出てきます。

- step ファイルは、別の step ファイルを `.ts` まで含めたファイル名で import します(`import createProject from "./create-project.ts"`)。
  `nuka scaffold --from` が出力するのはこの形式で、素の `node` が解決できるのもこの形式です。
  ただし `tsconfig.json` が `extends` の連鎖全体でも次の 2 つのオプションのどちらも true にしていないときは、`scaffold --from` は代わりに `.js` 拡張子で記述し、その旨を stderr に 1 行の `note:` として出力します。
  こうして生成されたファイルは、プロジェクト自身の `tsc` をそのまま通ります。
  連鎖の中に読めないファイル(パースできないファイルや、実在しないファイルを指す `extends`)があるときも `.js` 拡張子になり、`note:` にそのファイルと理由が出力されます。
  `tsc` は `rewriteRelativeImportExtensions` か `allowImportingTsExtensions` があれば受け付けます。
  `tsconfig.json` がどちらも指定していないとき、`nuka init` は前者を追加します。
  そのとき `init` は `extends` をたどります。
  継承元のファイルがどちらかのオプションを指定していれば、それをプロジェクトの選択として扱います。
  オプションが `extends` 経由でのみ指定されているとき、`init` は新しい `compilerOptions` を追加しません。
  代わりに、継承の連鎖内のどのファイルもどちらのオプションも設定していないこと、またはどれかのファイルを読めなかったことを stderr に出力します。
  `"module": "nodenext"` のもとで TypeScript が出力する `.js` の綴り(`create-project.ts` に対する `./create-project.js`)も、`nuka` の下では引き続き読み込めます。
  `.js` ファイルが無いときに `nuka` が `.ts` ファイルを試すからです。
  ただし素の `node` で実行するプログラムでは読み込めません。
- 実行時の振る舞いを伴う構文は読み込めません。
  `enum`、`namespace`、コンストラクタのパラメータプロパティです。
  `nuka check` はそのファイルを、Node が示す行で `step-file-import-failed` として報告し、書き換え方を示します。
  `"erasableSyntaxOnly": true` を設定すると、`tsc` が同じ構文を報告します。
  Node 23.x のこの報告はファイルを示しません。
  step ファイル自身の型の除去が失敗するときは、行は Node が示すものです。
  Node はファイルの型を、それが import するファイルより先に除去するからです。
  そうでないとき、finding には行番号が含まれず、エラーは step ファイルが import するモジュール内にあると示されます。
- `type` なしで import した名前は、型の除去の後も import として残ります。
  そのため型をこの形で import すると、Node の "does not provide an export named" エラーで失敗します。
  `import type` を使えば避けられます(`"verbatimModuleSyntax": true` にすると `tsc` がそれを求めます)。
  その名前が `nukadoko`、`nukadoko/compat`、`nukadoko/matching` が export する型(`IWorldOptions` など)のとき、finding は `import type` と書くよう伝えます。
  それ以外のモジュールについては型と書き間違いを区別できないので、何も足しません。
- `"type"` のない `package.json` のもとでは、Node は `.ts` や `.js` のファイルを 2 回解析し、読み込むたびに `MODULE_TYPELESS_PACKAGE_JSON` の警告を出します。
  ファイルは読み込めるので、`nuka check` はこれを注記 `package-type-missing` として報告し、`"type": "module"` を追加すべき `package.json` のパスを示します。

discovery は実行のたびに、それぞれ独立したモジュールグラフでファイルを読み込みます。
そのため 2 回 discovery を行うプロセス(テスト、実行中のプロセスの下で編集された config)では、各ファイルのトップレベルのコードが再び実行され、2 回の discovery がモジュールを共有することはありません。

リポジトリのルートなどを `featuresDir` に設定すると、走査範囲もそれに応じて広がります。
そのディレクトリツリー内にあるビルド成果物も、名前が上記 4 つの拡張子のいずれかで終わる場合は glue になり得ます。
`node_modules` とすべてのドットディレクトリは、`featuresDir` の設定にかかわらず除外されます。

広い設定は、`nuka check` が見つけるものだけでなく、その動作も変えます。
discovery は走査した各ファイルをインポートします。
そのため、本来読み取り専用のコマンド実行中に、モジュールが環境を読み、接続を開き、ファイルを生成する可能性があります。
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
  `args` / `returns` の schema が合成の正しさをチェックし続けます。
- pattern 内のすべてのパラメータには名前が付きます。
  `{key:type}` はそのキャプチャを args のキー `key` に結び付けます。
  マッチング処理は名前を取り除き、素の `{type}` を `@cucumber/cucumber-expressions` に渡します。
  構文の所有者は変わらず、名前はその上に乗る薄い層にすぎません。
  名前は必須です(pattern 内で名前のない `{string}` は `nuka check` のエラーになります)。
  代替案(宣言順にキャプチャを schema のキーに結び付ける方法)では、キーの順序が入れ替わったときに同じ型の値 2 つが黙って入れ替わってしまい、静的チェックではそれを検出できないからです。
  この結び付きは、pattern 自体の中で見えることによってレビューに耐えなければなりません。
  エイリアスはすべて同じキー集合に結び付かなければなりません。
  1 つの pattern の中で同じキーが 2 回キャプチャされるのはエラーです。
  args の 1 つのフィールドに格納できる値は 1 つであり、最後のキャプチャだけを残すと、それより前の値が黙って失われるからです。
  `nuka check` はその pattern を報告し、`nuka run` は step 本体を呼ぶ前にその結び付きを拒否します。
  どちらもそのキー名を示します。
- pattern のリテラル部分も自由な散文ではなく、それ自体が cucumber-expressions の構文です。
  裸の `(` `)` は optional text、裸の `/` は alternation を意味するため、リテラルとして書きたい場合はエスケープしなければなりません。
  `pattern` の文字列リテラルの中では `\\(` `\\)` `\\/` と書きます(パースされた式の中の 1 つのバックスラッシュは、TS のソースでは 2 つになります)。
  schema の不一致と違い、エスケープを忘れてもビルドは成功し、step も登録されます。
  そして pattern は、それが書かれた対象の pickle のテキストに一切マッチしなくなります(実地の確認で 2 つの独立した corpus がこれに突き当たりました)。
  `nuka check` は黙っていません。
  pattern をエスケープすればマッチする feature の行は `undefined-step` として報告され、step の名前とエスケープを示すヒントが付きます。
  中身のない裸の `()` は、それ自体が `pattern-syntax-error` です。
  どの feature の行も使わない pattern は報告されません。
- optional group の中にパラメータを入れることはできません。
  これは cucumber-expressions から継承した制約です。
  ただしこの制約は group の構文に対するものであり、パラメータ自体を縛るものではありません。
  独自の regexp が optional なカスタム parameter type(`( from '…')?` か空にマッチする `{dir:from-dir}` など)は合法で、「末尾の場所句だけが違う同じ step」を 1 つの定義にまとめる正規の方法です(args 側のキーは `.optional()` にします)。
  カスタム型を使わない場合は、変種ごとに別の step 定義が必要になります。
- エイリアスは、args のレベルで真に交換可能な文(キー集合も `run()` の挙動も、どちらの言い回しにマッチしても同じ)のためのものです。
  `run()` がどちらの変種にマッチしたかを知る必要がある場合(挙動が言い回しそのもので分岐する場合)は、キー集合が偶然一致していても、変種ごとに別の step にします。
  1 つのエイリアスにまとめてしまうと、その分岐がレビュアーから見えなくなります。
- 複数形では、純粋な接尾辞の複数形(`message(s)`)に cucumber-expressions 純正の optional text `(s)` を使い、エイリアスは不要です。
  名詞自体の形が変わる場合(末尾に `s` が付くだけではない場合)は、代わりに `patterns` エイリアスを使います。
- 上記のキャプチャ除去とマッチングの仕組みは、`nukadoko/matching` の `resolveStaticPattern` として単体でも export されています。
  pattern を 1 つ渡すと(`kind: "typed"` または `"compat"`、string または RegExp)、テキストに一致するかどうかを返す関数か、追跡可能な理由付きの `ok: false` のどちらかを返し、黙って `false` を返すことはありません。
  これは `nuka run` がすでに構築しているのと同じマッチングの仕組みを呼び出すのであって、2 つ目の実装ではありません。
  そのため、このパッケージの外にある呼び出し元(たとえば、Gherkin の行がどの step に結び付くかを解決するエディタ)と `nuka run` とが、pattern が何に一致するかについて食い違うことは決してありません。
  解決に使う parameter type はビルトインだけです。
  ワークスペース自身の `config.parameterTypes` や compat の `defineParameterType` 呼び出しを解決するにはそのワークスペースのコードを実行する必要があり、純粋に静的な呼び出し元の範囲外です。
- `args` / `returns` は zod の schema で、実行境界でバリデーションされます(args は実行前、returns は実行後)。
  バリデーションの失敗は失敗した実行として扱われ、result は保存されません。
  キャプチャは parameter type によって型強制され(`{int}` → number、カスタム型はそれぞれの transformer による)、そのあと schema が契約になります。
  この対応関係は双方向に静的にチェックできます(`nuka check`)。
  組み込みキャプチャの JS 型と、number・string・boolean・bigint の schema との食い違いは、schema がキャプチャした値を型強制しないときだけ報告されます。
  組み込みキャプチャの JS 型は、`{int}` `{float}` `{double}` `{byte}` `{short}` `{long}` が number、`{word}` `{string}` 無名の `{key:}` `{bigdecimal}` が string、`{biginteger}` が bigint です。
  pipe と transform は入力側で判定します。
  union、`z.any()`、preprocess、カスタム parameter type は報告しません。
  `z.coerce.number()` は `{string}` を受け入れ、`z.coerce.string()` は `{int}` を受け入れます。
  その値がパースできるかどうかは実行が決めることなので、静的チェックはそこでは沈黙します。
  対応する schema キーがないキャプチャはエラーです。
  ある行の何によっても埋まりようのない **required** な schema キーも同様にエラーです(キャプチャも table/docstring も `from` もない)。
  その行は args のバリデーションに失敗する以外にありえないからです。
  この逆方向は、キーが何かツールに見えない方法で埋まっているかもしれないという理屈のもと、しばらく未チェックのままでした。
  `from` によって残りの経路を可視化したことでその隙間が埋まったため、なお残っているキーは単に説明されていないだけでなく、本当に埋まりようのないものです。
  table は `string[][]`、docstring は `string` としてキーに届くため、素の string キーに付けた table、または array、number、boolean、object のキーに付けた docstring は `table-docstring-key-mismatch` として報告されます。
  table を付けた array キー、coerce する schema、pipe、transform、union は沈黙します。
- pattern、table/docstring、`from` のどれも埋めず、しかも schema が宣言していない args キーは、`nuka describe` がその schema について公開する契約に従います。
  `nuka describe` は各オブジェクトの `args` schema を `z.toJSONSchema` で公開します。
  素の `z.object(...)` は `additionalProperties: false` になり、step の `args` をバリデーション済みの値に変える経路はすべて、同じ閉じた形に対してパースします。
  対象は `nuka do`、`nuka run`、part が呼ばれる `call` fixture です(「Parts」を参照)。
  宣言していないキーは、黙って捨てられるのではなく拒否されます。
  `nuka describe` はその閉じた args schema を、呼び出し側が渡さなければならない入力として描きます。
  そのため `required` に載るのは、呼び出し側が省略できないキーだけです。
  `.default(...)` が付いたキーは `required` に入りません。
  `returns` は出力の schema のままです。
  default 付きのキーは `returns` では required のままです。
  step が返した値には、そのキーが必ず含まれるからです。
  余分なキーの扱いをすでに定義している schema(`z.looseObject`、`.passthrough()`、`.catchall(...)`)は、その catchall つきで公開されます。
  `additionalProperties` は `{}` か、catchall 自身の schema です。
  同じ経路はその catchall をそのまま残します。
  閉じた形に強制すると、公開済みの契約が許しているキーを拒否することになります。
  `from`/`--use` が埋めるキーは決して指摘されません。
  どちらも、その step 自身が宣言したキーしか指定できないからです。
  成功した record の `args` はバリデーション済みの値そのものなので、schema 自身の `.default(...)` が埋めたキーは、その行で誰も書いていなくても現れます。
  失敗した record は与えられたものをそのまま保持します。
  読み手が生の値をもっとも必要とするのがそこだからです。
  part 自身の `CallEntry.args`(「Records」を参照)は、どちらの結果でも生のままです。
  ここで変わったのは何を受け入れるかであり、何を書き残すかではありません。
- step に付いた data table や docstring は、名前付きキャプチャも `from` の宣言も引き受けていない唯一の必須 args キーに結び付きます(table は `string[][]` として、docstring は `string` として)。
  だから 1 つの step が、同じ行で 1 つのキーを前の step から、もう 1 つを添付から受け取れます。
  他のものと同様に schema でバリデーションされます。
  これにより、Gherkin の table に初めて型が付きます。
  attachment が存在するのに未消費の必須キーが 0 個または複数ある場合は `check`/`run` のエラーになります。
  予約されたキー名はありません。
- `from` は、pattern がキャプチャしなかった args キーの値がどこから来るかを宣言します。
  `from: { projectId: [createProject, "id"] }` は「`projectId` は、この scenario 内で以前 `createProject` が返した結果の `id` である」という意味になります。
  executor は args のバリデーションより前にこのキーを埋めるので、キーは required のままにでき、schema はその step が実際に何を求めているかを言い続けられます。
  値になれるのはキー名だけで、決して変換ではなく、1 つのキーは互いに排他的な複数の生産者を列挙できます。
  なぜその制限こそが要点なのか、候補がどう解決されるのか、そしてキー名だけでは足りないときにどうすればよいかは「step の連鎖」を参照してください。
- `returns` に何を入れるかが、失敗したときに何を手がかりに診断できるかを決めるので、「後続の step が参照するものを返す」を設計の指針にするのは誤りです。
  その指針は、この step 自身の正しさが依存しているのに下流の何にも読まれない値(計算した日付、選んだ id、送信前に解決した名前)をすべて落としてしまいますが、それらこそまさに run が失敗したあとに step record が問いただされる値です。
  返せば step record 上にバリデーション済みの事実として載り、「実際には何を送ったのか」という問いに答えられます。
  返さなければ、その答えは他人のシステムが書いたエラーメッセージから再構築するしかありません。
  これは `observed` や `sections` と同じ「計測して残す」という考え方を、step 自身が埋める唯一のフィールドに適用したものです。
- `visible: false`、`count: 0`、空文字列のように不在を主張する観測は、存在を主張する側には無い曖昧さを、まさにその形で抱えます。
  対象が本当にそこに無いのか、ページがまだ描画を終えていないだけなのかのどちらかであり、step が別途示さない限り、この 2 つの状況は step record 上で同じ値になります。
  `returns` に不在を表す値が含まれうる step は、あわせて、読み取り自体が妥当だったことを示す値も返す必要があります。
  つまり、不在が早すぎる問い合わせの症状ではなく本物の答えである状態に、ページが達していたことです。
  それが無ければ、レビュアーが step record から立てられるどの仮説も等しくそれと整合してしまい、それが反証不可能ということの実際の意味です。
  存在の主張にはそうした連れ添う証拠は要りません。
  `visible: true` は、その読み取りが描画済みのページに対して行われたことをそれだけで証明します。
  隠れた要素も未描画の要素も `true` を生み出せないからです。
  肯定の主張はそれ単体で裏付けられますが、否定の主張はそうではないという非対称性こそが、両者に同じ規約を当てはめず別々に扱う理由です。
  これが最も効いてくるのは、一見無関係に見える場面です。
  「条件が満たされない限り非表示」と書かれた受け入れ基準は、未描画のページが生み出すのと同じ `false` によって満たされてしまうため、それを主張する scenario は、ページが一度も読み込みを終えないまま green になり得ます。
  間違った理由で green になったのか正しい理由で green になったのかは、step record に readiness の証拠が無い限り見分けが付きません。
  受け入れ基準を、実際に起きたか起きなかったかという実行に結び付けることを目的とするツールにとって、これは些細な隙間ではありません。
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
- `requires`、`gives`、`ends`(デフォルトは `[]`)は、値で受け渡されないときに step が依存し変更する state を宣言します。
  サインインしている人がその例です(「States」を参照)。
- `returns` は省略できます。
  省略すると空のオブジェクトの schema がデフォルトになり、何も返さない `run` は `{}` として記録されます。
  これは、後の step が参照する値も、失敗の診断に使う値もない step に向いています。
  たとえば、フラグを立てるだけの Given です。
  何かを観測する step は、それを返すことに変わりありません(前述)。
  キーを含むオブジェクトを返す `run` は、そのキーを挙げた `result_invalid` で step を失敗させます。
  そうしなければ record には `{}` が残り、step が通る一方で値が失われるからです。
  `returns` を宣言した step の意味は変わりません。
  `run` はその schema でバリデーションが通る値を返し、何も返さなければ step は失敗します。
  そのときのメッセージには、`run` が何も返さなかった旨が表示されます。
  値が Promise であるキーには、`run` の中の呼び出しに `await` が要ることが添えられます。
- `run` の本体は、自分が分割代入した fixture の上で自由に書ける TypeScript です。
  合成とは、別の step モジュールをインポートし、同じ fixture bag でその `run` を呼び出すことです。
  共有ヘルパーは通常のモジュール(例: `features/steps/lib/`)に置きます。
- 意味的な正しさ(実装が description と pattern の主張どおりに動くかどうか)は、ツールではなく PR レビューによって保証されます。
  `steps/` は CODEOWNERS で保護してください。

### Context API

step の `run` は、`run({ page, section }, args)` のような素の分割代入パターンで **fixture bag** を受け取ります。
名前はアルファベット順に並べます。
executor は、step が分割代入した fixture だけを構築します。
step が `page`、`context`、`pageAs` のどれも指定しなければ、その step のためにブラウザを起動しません。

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

指定できる fixture の名前は次のとおりです。

- `page: Page`: `config.browserContext` から作った新しい browser context の Playwright の Page です。
  system の base URL(「テスト対象のプログラム」を参照)は browser context に渡されるため、`page.goto("/path")` はそれを基準に解決されます。
  標準の URL 規則が適用されます。
  先頭のスラッシュは、baseURL のパスに追加されず、そのパスを置き換えます。
  この動作は、Playwright 1.61.1 と `baseURL: "https://demo.playwright.dev/todomvc/"` を使って計測しました。
  `goto("/")` はホストのルートである `https://demo.playwright.dev/` に着地します。
  `/todomvc/` 配下のアプリには着地しません。
  `goto("./")` と絶対パスの `goto("/todomvc/")` は、どちらも `https://demo.playwright.dev/todomvc/#/` に着地します。
  アプリがパスの下にあるスイートは、最初のナビゲーションでこの 2 つの書き方のどちらかを使います。
  そこでは、先頭が裸のスラッシュを使いません。
  ブラウザは、step 自身の bag が構築されるときに起動します。
  ブラウザが起動するのは、`page` または後述の `context` が step の分割代入した名前に含まれるときだけです。
  ブラウザがそれより早く起動することも、どちらの fixture も指定しない step のために起動することもありません。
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
  その context は別の人のものだからです。
  context は scenario の中でその `name` が最初に呼ばれたときに開き、後の呼び出しは同じページを返します。
  後の呼び出しが別の `options` を渡すと `ContextOptionsConflictError` を投げます。
  Playwright は context を作るときにオプションを固定するので、2 つ目のオプションは無視するしかないからです。
  比較には最初の呼び出しのときのオプションを使い、値が `undefined` のキーは無いものとして扱います。
  `name` は英小文字、数字、ハイフンから成る 1〜64 文字で、先頭は英小文字か数字です。
  名前がファイル名の一部になるからです。
  それ以外の名前は `InvalidContextNameError` を投げます。
  context は、返されたページの `page.context()` です。
  `pageAs` を分割代入しても何も起動しません。
  起動するのは最初の呼び出しです。
  後述の「1 つの scenario の複数の人」を参照してください。
- `request: APIRequestContext`: `config.requestContext` から生成され、system の base URL が設定された Playwright の APIRequestContext です。
  上の `page` と同様に、base URL は任意です。
  複数のホストに絶対 URL だけでアクセスするスイートには、指定する単一の base URL がありません。
  nukadoko は、この fixture を満たすためだけにプログラムを強制しません。
  base URL が無い状態で step が相対パスを渡すと、Playwright がエラーを発生させます。
  nukadoko は、そのエラーを先に防ぐために Playwright の URL 解決を再実装しません。
- `env`: 設定された envFiles から得た読み取り専用の環境変数に、config の `program` の system の `env` を重ねたものです(「テスト対象のプログラム」を参照)。
  ファイルの形式は「Environment、secret」にあります。
  この fixture は決定論を強制します。
  プロセス環境は決してマージされません。
  secret の redaction も強制します。
  redact できるのは、nukadoko がロードした値、step が登録した値、`redactFields` のフィールドに含まれていた値だけです(「Environment、secret」を参照)。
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
  エラーはキー名だけを示し、値は決して含みません。
  欠落した値には示す値がありません。
  値を保持しない形式であれば、後から redaction の抜け穴にはなりません。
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
- `services`: system のプログラムの各サービスを名前で引けるもので、それぞれ `url`、`port`、`root`、`dir`、`env` が含まれます(「テスト対象のプログラム」の「サービス」を参照)。
  primary のサービス以外に届く step のためのもので、`services.billing.url` のように使います。
  URL の無いサービスは `url` と `port` が undefined です。
  プログラムで定義されていない名前は `UnknownServiceError` を投げ、定義されているサービスの一覧を示します。
  `undefined` として読まれ、host の無い request で後から失敗することはありません。
  値は system のどの scenario でも同じです。
- `setupResult`: system の `setup` が返したもの(「テスト対象のプログラム」の「Steps reach(step が届く範囲)」を参照)で、テストのテナントやアカウント、その system が用意したものを読む step のためのものです。
  `setupResult.tenant` のように使います。
  system ごとに 1 つの値で、その system のどの scenario でも同じであり、JSON の値です。
  `--concurrency` の worker も system が作ったものを読めます。
  プログラムに `setup` が定義されていない system、または `setup` が何も返さなかった system でこれを読むと `SetupResultMissingError` を投げ、`nuka check` は何も実行する前に `setup-result-missing` を報告します。
- `resultOf(stepModule)`: 現在の scenario で、その step が直近に成功した実行のバリデーション済み result を返します。
  `nuka do` の下、またはその step がまだ成功していない場合は `undefined` を返します。
  これは scenario 経路のデータチャネルです。
  意図的に World にはしていません。
  ここには何も書き込めません。
  読めるのは、`returns` schema を通過した result だけです。
  依存関係は、他の step モジュールへの目に見える `import` です。
  その step 自身の schema が依存関係を型付けし、diff は依存関係をレビュー可能にします。
  「その listing は閉じている」のような feature の一文は、参照先がバリデーション済み result を生成したときだけ実装できます。
  `from` は同じ読み取りの宣言的な形です(「step の連鎖」を参照)。
  まず `from` を使います。
  `resultOf` は、キー名で表せない読み取りのために残ります。
  discovery が登録しなかった `Step` を渡すと、`undefined` を返さずに投げます。
  この規則が捕まえる間違いについては、「step の連鎖」を参照してください。
  claim step の中では throw します。
  claim step が前の step の値を受け取るのは `from` を通してだけなので、値がどこから来たかが record に記録されます(「Claims」を参照)。
- `await call(stepModule, args)`: この step が `parts` で宣言した step のひとつを実行し、バリデーション済み result を返します(「Parts」を参照)。
  part 自身の `args` schema が args をバリデーションします。
  part の `returns` schema が result をバリデーションします。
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
  存在を poll すると、`fn` は step が返すべき結果を返せません。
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
  `attach` は `body`(`string | Uint8Array`)を、この実行自身の evidence ディレクトリに書き込みます。
  このファイルを step record の `evidence.attachments` に記録します(「Records」を参照)。
  同じ `name` で 2 回呼ぶと、最初のファイルを上書きせず、両方のファイルを残します。
  大文字小文字だけが違う `name` も、この目的では同じ名前です。
  2 回目の呼び出しには同じ接尾辞が付き、大文字小文字を区別しないボリューム上で 1 つのファイルに重なりません。
  `path` は Playwright 自身の `testInfo.outputPath()` です。
  何も書き込まずに、同じディレクトリの下へ衝突しない絶対パスを割り当てます。
  step record に載るのは、実行が終わる前に step が書き込んだパスだけです。
  `path()` の呼び出し後に書き込まなければ、何も追加されません。
  両方のメソッドが 1 つのオブジェクトにあるのは、どちらも executor から同じ情報(この step 自身の evidence ディレクトリ)を必要とするからです。
  step が一方のメソッドを必要とする頻度は、もう一方を必要とする頻度とほぼ同じです。
  パス区切りを含む `name` は拒否されます。
  `.`、`..`、空文字列のいずれかと等しい `name` も拒否されます。
  `record.json`、`final.png`、`trace.zip`、`http.jsonl`、`program-log.<service>.txt`、`program-log-late.<service>.txt`、`events.<service>.jsonl`、`events-late.<service>.jsonl`、`events-read.jsonl`、`mcp.jsonl` と等しい `name` も拒否されます。
  claim step の `judged_view` が入るディレクトリの名前 `judged` も拒否されます。
  `nuka do` では、record の隣にある system のディレクトリの名前 `system` も拒否されます。
  `process-<n>.stdout.txt`、`process-<n>.stderr.txt`、`process-<n>.stdin.txt`、`process-<n>.json` という形の `name` も拒否されます。
  大文字小文字だけが違う綴りも同じです。
  それらは harness がそのディレクトリに生成するファイルであり、step の名前が重なると上書きされてしまうからです。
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
これは「契約はその step が何を要求するかを表す」という規則を、後ろ向きではなく前向きに読んだものです。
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
これは他の fixture と同じ規則から生じます。
fixture は executor が注入する必要のあるものだけを扱い、`expect` は executor が所有するものを必要とせず、アサーションの証跡はすでに trace の `actions` を通じて step record に届くため(「Records」を参照)、fixture にすると Playwright が公開済みの export の裏に何もないメンバーを追加するだけになります。

`browser` も fixture ではなく、これは省略ではなく拒否です。
`context` は fixture なので、2 枚目のタブが要る step は、何も新しく起動せず、`page` がすでに属している context の `context.newPage()` を使います。
`browser` そのものを渡すと、step は `browser.newContext()` を呼び、executor が認識しない、計測も trace もされず、その run が書くすべての step record の外にある context を作れます。
この名前を bag から外すことで、その経路を常に到達不能にし、step が破らないよう覚えておく慣習にはしません。

#### 1 つの scenario の複数の人

受け入れ基準には、2 人以上の人が出てくるものがあります。
主催者と参加者、買い手と売り手などです。
それぞれが自分の端末から操作し、アプリは cookie でその人たちを区別します。
`context.newPage()` は同じ cookie の入れ物の中に 2 枚目のタブを開くので、2 人目の人を演じられません。
`pageAs(name)` は、2 つ目の context に至る計測された経路です。
executor はそれを自分が起動したブラウザの中で開き、デフォルトの context と同じ購読をすべて付けるため、同じ step record に以下が記録されます。

- `"as": "<name>"` が付いた http.jsonl の行
- `as` が付いた `page_events` のエントリ
- `pageAs(name)` を呼んだ step または hook ごとに 1 つの trace チャンク
  `trace.zip` の隣に `trace.<name>.zip` として出力され、`evidence.named_traces` に載ります。
  その `actions` はデフォルトの context の `actions` と 1 つのタイムラインに並び、それぞれに `as` が付きます。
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
1 つの context の中で人ごとにホスト名(`aki.localhost`)を与えるプロジェクトの fixture は、cookie をホストごとに分けるアプリでしか働かず、スクリプトを止めるにはタブごとに DevTools Protocol の呼び出しが要り、どの step も指定する前にアプリを操作してしまう fixture でもあります。
`pageAs` が名前を実行時に受け取るのは、人が scenario のデータであり、分割代入パターンに列挙できるものではないからです。
それでも `pageAs` を分割代入することが、`check` が読む静的な宣言です(`needs_browser`、`playwright-missing`)。

`check` は `pageAs` そのものについての finding を追加しません。
名前は step の本体の中の引数で、`check` はそこを読まないので、間違った名前を実行前に知ることはできません。
run がその呼び出しで拒否します。

2 つの形、デフォルト値付きの分割代入された fixture(`{ page = ... }`)と rest プロパティで集める fixture(`{ ...rest }`)は、誤って部分的に解析されず、そのまま拒否されます。
どちらもこの節の冒頭で述べた静的な読み取りを損ないます。
デフォルト値は `check` が明確に読める名前を壊し、rest プロパティが束縛する名前は分割代入を実行しなければ分からず、`check` は実行してはいけません。
どちらを拒否しても、fixture が正当に必要とする機能は失われません。
fixture は指定された時点で必ず存在するためデフォルト値が使われることはなく、step が必要とする fixture はすべて明示的に指定できます。
`check` と `nuka run`/`nuka do` はこの判定を共有するため(「step の連鎖」で `from` に使う「一つの判定を 2 つの呼び出し元が共有する」形と同じです)、step が `check` を通過して実行時に拒否されることも、その逆もありません。
未知の fixture 名、デフォルト値、rest プロパティは、いずれも実行開始前に拒否され、未定義の step と同じ「開始しなかった」という結果になり、step の失敗にはなりません。

未知の名前がその step 自身の args のキーであれば、同じメッセージで直し方を示します。
args は `run` の第 2 引数なので、fixture を必要としない step は `run({}, { sum })` と書きます。
args だけを受け取る引数 1 つの `run` はありません。
引数 1 つの `run({ page })` はすでに「`page` を必要とし、args を取らない step」を意味しており、TypeScript は 1 つの引数位置を fixture bag と args のどちらとしても型付けできません。

この読み取りは `check` 以外からも利用できます。
`nuka steps --json` は、各 typed step が分割代入した名前を `needs` としてアルファベット順に報告し(何も必要としないときは `[]`)、`page`、`context`、`pageAs` のどれかを含むかを `needs_browser` で示します。
そのため agent は scenario を選ぶとき、実行前にブラウザを開かない step を識別できますが、ブラウザを使う scenario には API だけの scenario にはない分単位の時間と実物のターゲットが必要です。
同じ静的な読み取りが解析できない `run()`、つまりデフォルト値、rest プロパティ、または分割代入パターンの位置に裸の識別子がある場合、`needs` は `[]` ではなく `null` になり、そのエントリの `needs_error` が理由を示し、導けないブラウザ要否を主張しないため `needs_browser` もありません。
その step 自身の name、patterns、description は引き続き報告されるため、一つの読めない `run()` が残りの一覧を失わせることはありません。
呼び出しのトップレベルは step のベタな配列ではなく、すべての `--json` が出力する envelope で、`steps` は `findings` の隣にあります。
`step-file-import-failed` の所見(`file` と `message` を含みます)は import に失敗したすべての step ファイルを示し、失敗がなければ `findings` は `[]` です(下の「報告は寛容に、実行は速く失敗する」を参照)。

このうち移行前の形である `run(ctx, args)` のように分割代入されていない裸の第一引数については、同じ呼び出しが `needs_inferred` も報告します。
これは step の fixture 要求についての字句上の推測であり、`run` 自身のソーステキストをその引数のメンバアクセス(`ctx.page`)について走査し、既知の fixture 名だけに絞ったものです。
これは独立したフィールドであり、`needs` には混ぜません。
`needs` は分割代入パターンから読み取った、executor が step の実行前に実際に構築する対象ですが、`needs_inferred` はまだ実行できない step についての推測なので、両者をまとめると、この読み取りが裏付けられないものまで確実だと述べることになります。
上の `needs: null` と同じく、`needs_browser` も一緒に推測されません。
この走査は意図的に網羅的ではなく、エイリアス(`const c = ctx; c.page()`)を追わないため、読み手は完成した一覧ではなく、出発点となる一覧として扱う必要があります。
このフィールドが存在するのは、throw されたエラーに走査で使う識別子が含まれる場合だけです。
デフォルト値または rest プロパティによる throw には走査の手掛かりがないため、エラーがなく推測対象もない step と同様に、`needs_inferred` を省略します。

fixture と同じ名前のローカル変数は fixture を覆い、`run` の関数直下で宣言して分割代入されたパラメータ自体と衝突する形だけが実行前に検出され、esbuild がファイルの transform を拒否します(`The symbol "page" has already been declared`)。
代わりに `if`、ループ、コールバックなどのネストしたブロックで宣言すると、衝突があってもそのまま読み込まれます。
`tsc` には独立して型が整合する通常のローカル束縛に見え、`check` は `run` の第一引数の分割代入パターンだけを解析して本体を読まないため、どちらも指摘できません。
問題が表面化するのは実行が覆われた名前へ到達したときだけであり、その時点でも必ず失敗するとは限りません。
Playwright は `click`、`fill`、`hover`、`screenshot` などのメソッド名を `Page` と `Locator` の間で意図的に共通化しているため、`Locator` に覆われた `page` は本物の `page` と同じ呼び出しに応答し、例外を投げずに別の要素を操作する可能性があります。
fixture を分割代入パターンのエイリアス構文で受け取ると衝突を避けられます。
`run({ page: pwPage, section }, args)` のようにすれば衝突対象が残らず、ネストしたスコープ内で `page` を別の対象へ自由に束縛できます。
この方法は契約を変えません。
`fixtureParameterNames` はコロンの左側の名前を読むため、`{ page: pwPage, section }` と `{ page, section }` はどちらも `["page", "section"]` になり、`needs`、`needs_browser`、fixture の解決は同じ一覧から導かれます。
nukadoko は現在この shadowing 自体を検出しないため、上の説明は検出するという主張ではありません。

### Fixtures

「Context API」の fixture bag は閉じています。
含まれるのは、`page`、`context`、`pageAs`、`request`、`env`、`requireEnv`、`baseURL`、`services`、`resultOf`、`call`、`section`、`poll`、`evidence`、`scratch` だけです。
`page`、`context`、`request` は Playwright 自身のオブジェクトで、`pageAs` はそれを返し、`playwright` はこのパッケージの optional な peer dependency です。
プロジェクトがそれをインストールするのは、step か fixture がこの 4 つのどれかを使うときだけです。
パッケージが読み込まれるのはそのどれかが初めて構築されるときで、コマンドの開始時ではないので、`nuka init`、`nuka check`、そうした step の無い run はそれ無しで動きます。
それが無いときは、fixture の構築が step を失敗させ、その step とコマンド `npm install -D -E playwright@<version>` を示す 1 行を出力します。
`nuka check` は同じ行を先に error `playwright-missing` として報告します。
対象は、check する feature の行が束縛する step のうち、fixture が直接か `config.fixtures` を通して `page`、`context`、`pageAs`、`request` を構築するもので、step ごとに 1 回です。
テキスト出力では、そうした step のすべてを 1 つの finding として出し、場所の列に `(<n> steps)` を出力し、その下に各 step の行と構築対象を並べ、インストール行は 1 回だけ表示します。
`--json` では step ごとに 1 つの finding のままです。
check は run が読み込むのと同じ方法で `playwright` を解決し、何も構築しないので、`nuka run` はどの step も実行する前に止まります。
step ファイルに定義されていても、check する行のどれも束縛しない step は報告しません。
`playwright`、`playwright-core`、`@playwright/test` を自分で import する step ファイルは、そのパッケージが無いと import そのものに失敗します。
`nuka check` はそのファイルも `step-file-import-failed` ではなく `playwright-missing` として報告します。
インストール行はそのファイルが import するパッケージのもので、メッセージはどのファイルでも同じなので、テキスト出力ではそれらを 1 つのグループと 1 つのインストール行にまとめて出します。
プロジェクトの別のファイル(ヘルパーや別の step ファイル)を通してそのパッケージに届く step ファイルも、同じインストール行で同じように報告します。
そのメッセージには、パッケージを import しているファイルが示されます。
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
step 内の片付けは、受け入れ基準ではないものを feature ファイルに加えます。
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
feature ファイルには実行されたものをすべて記載する必要があるため、nukadoko は要求されていない fixture を構築できません。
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
プロジェクトは `nukadoko.config.ts` で `StepFixtures` を拡張して、fixture をそこに追加します。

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
fixture は builtin の依存として `page`、`context`、`pageAs`、`request`、`env`、`requireEnv`、`baseURL`、`services` を指定できます。
scenario fixture は、加えて `resultOf`、`section`、`poll`、`evidence`、`scratch` を指定できます。
これらは、その fixture を構築させた step の記録に載り、step の境界が開いている必要はありません。
`call` はこれらに含まれません。
fixture は依存の構築中に実行され、その時点では step の境界はまだ開いていません。
`call` はその境界を読むため、fixture が `call` を指定すると例外を投げるしかありません。
`check` はこれを `fixture-structural-violation` として報告します。
`nuka run` と `nuka do` は、未知の fixture 名と同じく、どの step も始まる前にこれを拒否します。
fixture は別の `config.fixtures` エントリも指定できます。
解決は Playwright の `extend()` モデルに従うため、後の層は前の層に依存できます。
したがって、fixture は別の fixture に依存でき、その fixture は builtin に依存できます。

fixture は builtin を上書きできます。
たとえば、`page` fixture は executor が起動するページを包めます(`page: async ({ page }, use) => { page.setDefaultTimeout(10_000); await use(page); }`)。
この場合、依存の `page` は下層の builtin を指します。
上書きする fixture 自身は指さないため、この依存は循環ではありません。
`page`、`context`、`pageAs` のどれも分割代入しない上書きは、executor が引き続き所有して計測するページを返せません。
したがって、`check` は `page-override-unowned` で拒否します。

上書きは依存を足すこともできます。
builtin の `request` とプロジェクトの fixture を分割代入する `request` の上書きは、request を送るすべての step の前にその fixture を作り、builtin をそのまま返します。
テスト対象のプログラムはそうした fixture ではありません。
config の `program` が system ごとに 1 回それを起動するので、どのプログラムが応答したかが run に記録されます(「テスト対象のプログラム」を参照)。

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
`process` スコープは、`nuka run` の実行中に step が最初に指定した時点で fixture を構築します。
step は直接、または別の fixture を通じて指定できます。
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
1 回目では、各 worker が fixture を片付けて終了し、新しい worker は起動せず、親プロセスは記録済みの分の summary を出力して 128 にシグナル番号を足したコードで終了します。
2 回目では、各 worker と親プロセスがすぐに終了します。
各 worker は自分のプロセスグループで動くので、端末のグループへのシグナルは親プロセスを通してだけ届きます。
親プロセスが転送せずに終了したとき(SIGKILL や、プロセスグループごとの kill)は、各 worker がそれを 1 回目のシグナルとして扱い、fixture を片付けます。
親プロセスがシグナルを転送したあとに終了したときは、各 worker はそのシグナルで始めた片付けを最後まで続けます。
worker は IPC チャネルが閉じたことで親プロセスの終了を知ります。
worker 内のプロジェクトのコードが `process.disconnect()` を呼んでもこのチャネルは閉じるので、worker はそのことを stderr に出力し、シグナルを受けたときと同じく停止します。
worker の stdin は空なので、stdin を読む step はすぐに終端を受け取ります。
Windows では、コンソール上のすべてのプロセスがすでに Ctrl-C を受け取るので、親プロセスは転送しません。
nukadoko は 1 つのプロセス内で fixture の構築と teardown を**直列に**行うため、この逆順は正しく機能します。
逆順によって、各依存はその依存先より長く生きます。
`nuka run --concurrency <n>` も、この規則を保ちます。
各 worker はプロセスであり、自分の scenario を順番どおりに実行し、他の worker の fixture を決して見ません。
したがって、ある scenario が別の scenario がまだ使っている依存を teardown することはありません。
nukadoko が scenario を 1 つのプロセス内で並行に実行するのではなく worker プロセスで実行するのは、この規則が理由の 1 つです。
1 つのプロセス内での並行実行は、fixture グラフの形ではなくタイミングによってこの規則を破り、`check` はタイミングを見ることができません。

setup は、その fixture を指定した step の成否を知ることができません。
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
片付けのエラーは、受け入れ基準の外にある理由で、本来成功する run を失敗にできません。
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
応答のないリクエストやタイマーを開いたまま残して時間切れになった step があっても、worker は scenario と AfterAll hook を終えたところで終了します。
「制限なし」を意味する値はありません。
返らない step は run 全体を道連れにし、終わらない run は何も報告しないからです。
それを止めるためにあります。
`nuka steps` と `nuka describe` は、step が自分の `timeout` を宣言していればそれを示します。

`defineStep` は、有限でない、0 以下、または 2147483647 より大きい `timeout` を拒否します。
Node のタイマーは、その範囲の外にある遅延を 1ms に切り詰めるため、書いた締め切りとは別の事実として step がタイムアウトしたことになってしまうからです。
同じ呼び出しは、この節が述べる形になっていない定義も拒否します。
`args` と `returns` は zod の schema、`run` は関数、`pattern` は文字列、`patterns` は文字列の配列、`parts` の各要素は step でなければなりません。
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
タイムアウトの報告には fixture と局面の両方が示されます。

setup のタイムアウトは、scenario を失敗させます。
fixture 関数はそのあとにも走り続けます。
そのあとで `use()` を呼ぶと、呼び出しは `"failed"` で解決し、`use()` のあとに書いた teardown は teardown の予算のもとで走ります。
その遅い teardown は、`use()` に到達したときに走ります。
タイムアウトした setup はインスタンスを作っていないので、逆順の teardown に含める対象がありません。
その遅い teardown の失敗は stderr に出力されます。
scenario record はすでに閉じている場合があり、stderr がその失敗を届ける報告です。
正常に終わった teardown は何も出力しません。

`check` は fixture を実行せずに、fixture に関する 4 つの所見を報告します。
`fixture-cycle` は、`config.fixtures` エントリ間の依存循環を特定します。
`fixture-scope-violation` は、`scenario` fixture に依存する `process` fixture を特定します。
`page-override-unowned` は、上で説明した無効な `page` の上書きを特定します。
`fixture-structural-violation` は、分割代入を読めない `config.fixtures` の関数、nukadoko が知らない fixture を指定する関数、または `call` を指定する関数を特定します。
所見にはその fixture が示され、fixture についての文言で報告されます。
既定値の変換後のソースは引用しません。

`nuka check` は 1 つの事実を注記として追加で報告します。
`fixture-unused` は、直接にも別の fixture 経由でも、どの typed step も要求しない `config.fixtures` エントリを特定します。
そのエントリには `nuka do` から引き続き到達できます。
`--json` では、この所見は fixture の名前を `fixture` フィールドに入れ、`step` は設定しません。
同じ名前の fixture と step を区別するためです。
この注記は fixture を特定するだけであり、その fixture がそこに属するかは読み手が判断します。

リストが空でない場合だけ、step record は `fixtures` を含みます。
このリストには、その実行で fixture の解決が触れたすべての `config.fixtures` エントリが入ります。
各エントリには `{ "name", "scope", "setup_ms"?, "at"?, "reused" }` が含まれます。
`setup_ms` と `at` は、この呼び出しが fixture のインスタンスを構築した場合だけ存在します。
`reused: true` のエントリでこれらがないことは、そのインスタンスがすでに存在したことを意味します。
これにより、再利用された場合と、計測された setup 時間が 0 ミリ秒だった場合を区別できます。

「Context API」の説明どおり、`nuka steps --json` の `needs` と `needs_browser` は推移的な fixture 依存を含みます。
たとえば、step が `page` に到達する fixture だけを分割代入する場合があります。
その `needs` 配列にはその fixture だけが入りますが、`needs_browser: true` も設定されます。
`needs: null` の step には、展開する依存リストがありません。
したがって、そのエントリには `needs_browser` もありません。
「Context API」の説明どおり、`needs_inferred` は引き続き含まれる場合があります。
そのフィールドは契約ではなく、字句上の推測です。
nukadoko は `needs_inferred` を fixture グラフ全体へ展開しません。

### step の連鎖

CLI 専用の step には `pattern` がなく、単独で実行されます。
`pattern` を追加すると scenario に束ねられるようになり、新たな課題が生じます。
前の step から値を受け取る方法が必要になるためです。

すべての値を `resultOf` 経由で読むようにすると、コマンドライン引数がなくなります。
その結果、その step は `nuka do` で単独実行できなくなるおそれがあります。
agent が語彙を活用できるのは、単独実行できるからです。
複合 step にすれば既存の step は残せますが、内部の処理が 1 つの Given の行の背後に隠れてしまいます。
feature ファイルからその処理内容を読み手が追えなくなります。

`from` はキーの供給元をデータとして宣言することで、この 2 つの性質を保ちます。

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

`from` より pattern のキャプチャが優先されます。
`from` が補うのは、その step の出現箇所でキャプチャされなかったキーだけです。
そのため、ある scenario では Gherkin の行に値を直接記述できます。
別の scenario では、前の step から同じ値を受け取れます。
`from` は、現在の scenario でその step が直近に成功した結果を使います。
どちらも同じ連鎖を利用するため、この結果の寿命は `resultOf` と同じです。
nukadoko は `args` をバリデーションする前に値を注入します。
したがって、キーは **required** のまま維持され、`args` は引き続き step が求める要件を表します。
個々の呼び出し側がどのように値を渡すかは表しません。

1 つのキーに複数の生産者候補を指定できます。
たとえば、scenario はプロジェクトを作成するだけでなく、インポートすることもできます。
消費側は、これらの供給元に対応するために 2 つの step を用意する必要はありません。

```ruby
from projectId: [[CreateProject, :id], [ImportProject, :projectId]]
```

```ts
from: { projectId: [[createProject, "id"], [importProject, "projectId"]] }
```

生産者候補のあいだに優先順位はありません。
最初の一致、宣言順、異なる step 間の新しさといった規則は設けられていません。
代わりに、チェックでは scenario 内の消費側より前に、候補の生産者が **正確に 1 つ** あることを求めます。
0 個の場合は、既存の生産者不足エラーになります。
2 個以上ある場合もエラーになります。
nukadoko は、読み手に見えない規則へ依存する scenario を拒否します。
どの生産者を使うかは、出現箇所ごとに feature ファイルで特定します。
step の側に既定の生産者は設定しません。

同じ生産者が繰り返し現れる場合は、別の規則が適用されます。
`Given a project is created` が消費側より前に 2 回現れると、消費側は最新の結果を使います。
どちらの出現も同じ契約に従うため、違いは結果の鮮度だけです。
一方、異なる 2 つの生産者は契約も異なるため、どちらの provenance を選ぶかという選択が生じます。
鮮度であれば直近を既定値にするのが自然ですが、provenance には適しません。

生産者候補は相互排他的であり、実行できるのはそのうち 1 つだけです。
代わりに、scenario で両方の生産者を実行し、1 つの record に至る 2 つの経路を比較したい場合もあります。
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

両方のキーにそれぞれ値が結び付き、競合することなく両方を読めます。
1 つの scenario で 2 つの生産者が実行される場合、消費側の 1 つのキーだけでは両方の値を表せません。
消費側は、2 つの値に対して 2 つのキーを宣言する必要があります。

`from` が selector 関数ではなくキー名を使うのは、名前がデータとして扱えるからです。
`nuka steps --json` と `nuka describe` は、どちらも `{ "projectId": { "step": "create-project", "key": "id" } }` の形式で出力します。
agent はそのデータをもとに、あらかじめ教えられていない実行順序も組み立てられます。
`nuka check` も、そのデータを使って実行前に scenario を評価します。
関数を使えばより柔軟な処理を表せますが、ツールから報告できるのは供給元の step までです。
結果のうちどの部分を選んだかまでは報告できません。
この設計では、キーで参照できる形の `returns` が必要です。
その小さな手間によって、step 自体の見通しもよくなります。

`from` を宣言すると、確実な静的チェックが可能になります。
各 step の出現箇所について、`nuka check` はまず宣言された各キーを Gherkin の行がキャプチャしているか確認します。
行でキャプチャされていないキーについては、同じ pickle 内の先行する生産者を探します。
この pickle には Background の step も含まれます。
`nuka run` も scenario を実行する前に同じチェックを行います。
そのため、`nuka check` を省いてもブラウザセッションを無駄にすることはありません。

先行する生産者がない **required** なキーはエラーになります。
実行しても必ず `args` のバリデーションに失敗するため、このチェックで偽陽性は出ません。
先行する行にどの step とも一致しない行がある場合、その行はタイプミスを含む生産者かもしれないので、この判定は条件付きになります。
そのとき `nuka check` は、そうした所見をその行の `undefined-step` の所見の後ろに保留します。
scenario ごとに 1 つの `from-order-check-suppressed` 警告が出され、保留されたすべての消費側、キー、生産者が列挙されます。
その行が step に一致したあとも依然として当てはまる所見は、次回のチェックで報告されます。
`nuka run --no-check` も同じ所見を保留するため、scenario はその未定義の行で失敗し、以降の step はスキップされます。
生産者がない **optional** なキーは、schema が欠落を許容するため所見を出しません。
そこで警告を出すと、正しい契約を問題として誤報してしまうからです。
先行する生産者が 2 つ以上ある場合は、required と optional のどちらのキーでもエラーになります。
optional な schema は欠落を許容しますが、複数の生産者から 1 つを選ぶわけではありません。
`from` ができる前は、生産者より先に置かれた消費側も、ブラウザで実行してエラーになるまで問題ないかのように見えていました。

`from` と `resultOf` は、上流の step を名前ではなく `Step` オブジェクトで識別します。
`await import()` で読み込んだ step は、discovery が登録したインスタンスとは別物です。
そのため、そのオブジェクトは登録済みの step と一致しません。
以前は、この誤りがあると `resultOf` がずっと `undefined` を返し続けていました。
現在は、未登録の `Step` が見つかった時点でエラーになります。
`from` はオブジェクトを静的に宣言するため、`nuka check` がこれを報告します。
`nuka run` と `nuka do` も、その step の実行を拒否します。
`resultOf` は実行時にオブジェクトを選ぶため、呼び出された時点で例外を投げます。
まだ実行されていない登録済みの step については、現在の状況を表す `undefined` を引き続き返します。

`from` で必要な読み取りを表せない場合は、`resultOf` を使います。
たとえば、値の変換、実行時の条件による読み取り、結果全体の利用などがこれに当たります。
その step を単独でも実行する必要がある場合は、引数を optional にして `run` 内にフォールバックを追加します。
この従来の書き方は、今では例外的なケースです。

`nuka do` には scenario がないため、連鎖もありません。
`from` のキーは、他の引数と同様に `--args` から渡せます。
「単体 step」で説明するとおり、`--use` を使って以前の実行の step record から受け取ることもできます。
どちらの方法も同じ step 契約を使い、違いは値の供給元だけです。

`from` が上流の step を自動的に実行することはありません。
scenario に生産者が足りなければ、feature ファイルを修正します。
feature には実行された内容をすべて記載する必要があるため、nukadoko が生産者を勝手に挿入することはできません。
挿入してしまうと、feature が必要な実行記録として機能しなくなります。

この規則に従うと、識別子を受け渡すだけの行が scenario に生じることがあります。
たとえば、`And the project's billing page is fetched` は feature の読み手にとって意味がない場合があります。
読み手にとって価値のない操作は、step にすべきではありません。
契約が不要なら `features/steps/lib/` の下に通常の関数として置きます。
次の節で説明するとおり、契約があるなら part にします。
record の細かさと feature の読みやすさのバランスは、step の書き手が場合ごとに判断します。

step の連鎖では、`mutates` とは異なる形で宣言と計測が結び付きます(「キーワードの意味論」を参照)。
`mutates` の場合、HTTP メソッドは書き込みの意味論を近似する代理指標にすぎません。
そのため、ツールは宣言と計測結果を突き合わせずにそのまま記録します。
一方、step の連鎖では、どの step record が値を供給したかを nukadoko が正確に把握しています。
`from` が実行を制御するため、宣言内容と実際に実行された供給元 step が食い違うことはありません。
したがって、突き合わせ自体が不要です。
step record の `used` フィールドは、宣言をチェックするものではありません(「Records」を参照)。
宣言は、書き手がファイルを作成する時点で供給元 step を特定します。
`used` は、実行時にどの実行が値を供給したかを特定します。

`from` は値を渡します。
ユーザーをサインインさせる操作のように、前の行で何らかの処理が済んでいることだけを step が必要とする場合は、代わりに `requires` で state を宣言し、その処理を行う step で `gives` を宣言します(「States」を参照)。

### Parts

step は、読み手が scenario を理解しやすい粒度で定義します。
ただ、他のコードが再利用したい粒度がそれと一致することはほとんどありません。
このずれは通常、2 つ目の scenario を追加するときに次のいずれかの形で現れます。
1 つは、step 自体は正しくても具体的すぎる場合です。
この場合は pattern でキャプチャする `args` キーを追加して一般化すればよく、既存の契約チェックがそのまま機能します。
もう 1 つは、1 つの step が 2 つの操作を行っているのに、新しい scenario では片方しか必要ない場合です。
必要な操作だけを切り出そうとしても、そこには名前も契約も呼び出し可能なインターフェースもありません。

step を分割して最初の scenario を書き換えると、合意済みの record が変わってしまいます。
ソフトウェアの目的を決める人たちがその feature に合意しており、レビュアーの承認もすでに終わっているかもしれません。
実装をリファクタリングするときは、合意済みの文を保つ必要があります。

そこで、step から別の step を呼び出せるようにしています。
`parts` で呼び出す step を宣言し、`call` fixture を使って実行します。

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

part は独立した別の単位ではありません。
同じ `defineStep` で定義する通常の `Step` であり、別の step が宣言することで part として扱われます。
呼び出し専用の part では `pattern` を省略します。
その場合も既存の CLI 専用の語彙に含まれます。
`nuka do create-project` で単独実行でき、`nuka steps` の一覧にも表示されます。
そのため、part は scenario から参照される前から実行も内容の確認もできます。
あとから `pattern` を追加すれば、既存の呼び出しを保ったまま scenario の行に束ねられます。
2 つ目の scenario では、最初の feature ファイルを変えずに細かい粒度の step を使えます。
こうして 2 つの粒度が共存できます。

`parts` を宣言しなければならないのは、executor が `run()` を呼ぶ前に fixture bag を組み立てるからです。
executor は、第 1 引数で分割代入される名前を静的に読み取ります。
part も同じ bag から必要な名前を分割代入します。
そのため、いずれかの part が `page` を使うなら、呼び出し元の bag にも `page` を含める必要があります。
executor はどちらの関数も実行する前にこの判断を下します。
`call` の呼び出し箇所を調べるパーサでは、制御フローを推測するしかありません。
分岐内の呼び出しを見落とすおそれがあります。
宣言にすることで、この情報をデータとして扱えます。
step が必要とするのは、自身で使う fixture 名と、宣言されたすべての part が推移的に必要とする fixture 名です。
ユーザー定義の fixture でも、同じ方法ですでに依存先を確定させています(「Fixtures」を参照)。
この規則には目に見えるコストもあります。
いずれかの part が `page` を使う場合、たとえその実行でその part を呼ぶ分岐を通らなくても、複合 step はブラウザを開きます。
その代わり、実行前にはわからない判断によって step の途中で突然ブラウザが開く事態を防げます。

`from` と同様に、名前はデータとして扱われます。
`nuka steps --json` と `nuka describe` の出力にも `parts` が含まれます。
agent はファイルを開かなくても、ある step が他の 2 つの step で構成されていると把握できます。
`nuka check` も実行前に同じ宣言を調べられます。
`call` は、`parts` に宣言されていない step の呼び出しを拒否します。
discovery に登録されていない step も拒否します。
後者の誤りは `resultOf` でもすでに拒否しています。
別の `await import()` で読み込むと、登録済みの語彙と一致しないオブジェクトが作られるためです。
これらのチェックによって、宣言の正確さが保たれます。

呼び出し元の step は、各呼び出しを自身の step record の `calls` に記録します。
part の呼び出しで別の step record が作られることはありません。
scenario record では、feature の各行に対して `steps[]` のエントリが 1 つだけ維持されます。
feature には実行された内容がすべて記載され続け、part はその行の下に詳細な記録を加えます。
各 call エントリには、part 名、args、result、開始時刻、終了時刻が含まれます。
失敗したエントリには、step record の `error` と同じ分類のエラー情報も含まれます。
executor は、他の step とまったく同じ方法で part の `args` と `returns` をチェックします。
part から別の part を呼び出す場合も、同じ入れ子構造で記録されます。

step は、`await Promise.all([call(a, {}), call(b, {})])` のように複数の呼び出しを同時に開始できます。
各呼び出しは呼び出し元の step の `parts` と照合されるため、並行して動く別の part が呼び出し元と誤認されることはありません。
1 つの step が同時に開始した呼び出しは、終了順ではなく開始順で、その step の下に並列に並びます。
part が開始した呼び出しは、その part の下に入れ子になります。

step 境界での計測結果は分割されません。
`observed`、`sections`、`used`、`required_env`、evidence directory、trace chunk は、すべて呼び出し元の step に属します。
それらの合計には、すべての part で行われた処理が含まれます。
part は呼び出し元の `ctx` も共有します。
record が表しているのは、1 回の実行をより詳しく記録したものです。
1 つにまとめることで重複集計を防ぎつつ、part 内で実行された処理も漏れなく計測に含められます。

`call` は `from` を参照しません。
呼び出し元は、`nuka do` と同じくすべてのキーを渡します。
連鎖は scenario に属するものであり、part の呼び出しには属しません。
part が scenario の行としても実行される場合は、その出現箇所で `from` が使われます。
ある呼び出し元の入力が、他の呼び出し元に影響することはありません。

`nuka check` は、確実に特定できる 2 種類のエラーを報告します。
1 つ目は、step が自身に到達してしまう `parts` の循環です。
このような循環があると、fixture bag を閉じられず、実行も終了しません。
2 つ目は、宣言した part に `mutates: true` があるのに、step 側が `mutates: false` を宣言している矛盾です。
`mutates` は、part を含めてその step から到達できるすべての場所での状態変更を表します。
このチェックがあるおかげで、フラグの判定を局所的に保てます。
読み取り専用 environment での拒否処理も、すべての part がすでに考慮済みのフラグを 1 つの step から読むだけで済みます。
claim step には part を呼び出す `run` がないため、part を宣言しません。
`defineStep` は step とともに `parts` も凍結します。
そのため、呼び出しのあとで循環を作ろうとする step ファイルは import 時に例外を投げ、`nuka check` はそのファイルを `step-file-import-failed` として報告します。
循環のチェックは二重の守りとして残されています。

宣言されているのに本体から一度も呼ばれない part を報告するチェックはありません。
呼び出しは `run` の中にありますが、宣言が指すのは `Step` オブジェクトそのものです。
本体でそのオブジェクトに割り当てた識別子までは宣言に含まれません。
そのため、チェックしようとしても名前同士が対応しているかを推測するしかありません。
また、特定の分岐の中だけで part を呼ぶこともあります。
一方、使われていない `from` キーは feature ファイルに十分な情報があるため判定でき、`nuka check` が注記として報告します。
利用できる静的データだけでは、part が未使用かどうかを確定できません。

この矛盾チェック自体は、読み取り専用ポリシーを強制するものではありません。
読み取り専用 environment では、`call` が `mutates: true` の part を実行前に拒否します。
呼び出し元が何を宣言していても、この拒否は変わりません。
静的チェックはより早い段階で低コストに矛盾を見つけます。
実行時の拒否は、静的チェックが実行されなかった場合に実行を保護します。
どちらの制御も、part 側の宣言を信頼しています。

ヘルパー、part、step のどれを選ぶかは、「step の連鎖」の判断軸をそのまま広げて考えます。
操作が scenario の読み手にとって意味のある場合は、step にします。
そうすれば、scenario record からその step record を参照できます。
そうでない場合は、失敗時の record に何を残すべきかで決めます。
意味のある契約、入力、result がある操作には part を使います。
いずれも当てはまらない場合は、`features/steps/lib/` の下に通常の関数として置きます。
ヘルパーには独立した record エントリが作られません。
ただし、ヘルパーが行った HTTP 呼び出しも呼び出し元の step の http.jsonl に記録され、`section` で処理の進行状況を示せます。
コマンドラインのプログラムを実行するヘルパーでは `runCommand` を使います(「Records」を参照してください)。
そうすると、ヘルパーが起動した各プロセスも呼び出し元の step の `observed.processes` に並びます。
たとえば、payload を整形する関数や fixture ファイルを選ぶ関数には、通常、記録を残す価値のある契約や result はありません。
そのような関数を part にすると、保守する schema だけが増えてしまいます。

1 つ却下した代替案があります。
step ファイルの named export を使って複数の step を export する方法です。
この設計なら、分割した操作を複合 step の隣に置けます。
しかし、型付き step の名前はファイルの basename です。
CLI はファイルを import しなければ named export を認識できません。
part ごとにファイルを分けると、ファイルが 1 つ増える代わりに、step 名とファイル名の一致を保てます。

### States

step の中には、前の line が返した値ではなく、前の line が行った操作に依存するものがあります。
設定ページを開く前にユーザーがサインインしている必要がある、あるいは読み方を選ぶ前に本が開いている必要がある、といった場合です。
`from` は値を渡すための仕組みなので、こうした前提は表せません。
state には値がなく、あとの line で終わらせることができ、複数の step から与えることもできます。
さらに、あるユーザーには成り立ち、別のユーザーには成り立たないこともあります。
宣言がなければ、サインインを忘れた scenario も、ブラウザが別のページを表示するまで正しいように見えてしまいます。

step では、依存する state と変更する state を宣言します。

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

- `requires` には、step の実行前に成り立っている必要がある state を列挙します。
  claim step でも宣言できます。
- `gives` には、step が通ったあとに成り立つ state を列挙します。
  その step が part を通じて行う操作と、組み立てる fixture も含まれます。
  範囲は `mutates` と同じです。
- `ends` には、step が通ったあとには成り立たなくなる state を列挙します。

各エントリには、`"book-open"` のような state 名だけを指定するか、`["signed-in", "person"]` のように state 名と持ち主を区別する値が入る `args` のキーの組を指定します。
この組は `from` のエントリと同じ形なので、`tsc` がキーを `args` と照合します。
Ruby ではキーをシンボルで記述し、`args` に宣言されていないキーの場合は読み込み時に step が拒否されます。
state 名はただのテキストであり、同じテキストを指定した step は同じ state を指します。
`defineStep` は、どちらの形にも当てはまらないエントリ、空の名前や前後に空白を含む名前、`args` に宣言されていないキー、重複したエントリ、`gives` と `ends` の両方に含まれる state を拒否します。
また、何かを変更する action がない claim step での `gives` と `ends` も拒否します。
`nuka check` は、他の不正な定義と同様に、それぞれの拒否を `step-file-import-failed` として報告します。

何を宣言するかは、次の 3 つの規則で決まります。

- `requires` には、プログラムの挙動にかかわらず、それがなければ step の `run` や `observe` が処理を進められない state を指定します。
  クリックする要素がない、タブが存在しない、といった場合です。
  プログラムが拒否することを確認するために scenario がわざと破る業務規則は、`requires` にしてはいけません。
  そうした scenario では、"aki tries to open the settings page" のように、その state を必要としない step を使います。
- `from` と `requires` の使い分けは、値を受け取るかどうかで判断します。
  `run` が前の step の返した値を読むなら `from` を使います。
  前の line で何らかの処理が済んでいることだけが必要なら `requires` を使います。
- シードされたアカウントや、サインイン済みの storage state を読み込む context fixture のように、すべての scenario で開始時点から既に成り立っている state は、step が必要とする対象にはしません。
  どの line もその state を与えないからです。

`nuka check` は各 scenario を Background から順にたどり、各 state について持ち主ごとに、成り立つ、成り立たない、わからない、のいずれかを記録します。
line の `requires` は、その line の `ends` と `gives` が適用される前に判定されます。
キーの schema がキャプチャされたテキストを変更せずにそのまま step に渡す場合、そのテキストが持ち主になります。
`z.coerce` や transform などによって値が書き換わるキーは、実行時にしかわからない持ち主を指します。
どのリストにもその state が含まれない型付き step は、その state をそのまま保ちます。
この走査がたどるのは、line が実際に実行される唯一の経路です。
失敗した line があると scenario の残りはスキップされるため、手前の line がすべて通った経路だけを追います。

`state-missing` は、手前の line をどのようにたどってもその state がないまま到達してしまう、state を必要とする line でのエラーです。

- どの step もその state を与えないため、どの line でも与えられません。
- その line が指定する持ち主に対し、手前のどの line もその state を与えていません。
- 手前の line がその state を終わらせており、そのあいだのどの line も再び与えていません。
- その line が持ち主を指定しておらず、手前の line の宣言上、どの持ち主もその state を持っていません。

```text
error	state-missing	features/settings.feature:11	Step "open-settings" requires "signed-in" for person "aki", and line 10 "aki signs out" (step "sign-out") ends it, with no line between them giving it again; line 12 requires it too. nuka run refuses this scenario before any of its steps runs
  fix: Put a line that runs step "sign-in" ("aki signs in") between line 10 and line 11, or move line 10 below line 12. If the scenario means to show what happens without "signed-in", the line needs a step that does not require it.
```

同じ持ち主に対して同じ state を必要とし、同じ原因に当たるあとの line は、"line 12 requires it too" として最初の finding にまとめられます。
1 つの fix でどちらも解消できるからです。
すべての scenario が同じように到達する Background の line は、全 scenario のまとめられた line を含む 1 つの finding になります。
fix には、その state を与える各 step が、持ち主を埋めてそのまま貼り付けられる line として示されます。
手前の line で、その state をどこにも指定していない型付き step が実行される場合、fix はその step の `gives` に state を追加することも勧めます。
その step が宣言せずに state を与えている可能性があり、finding が scenario ではなく宣言の漏れである唯一の場合だからです。
必要な state 名をどの step も与えていない場合はタイプミスのことが多いため、その fix では step が与える名前が列挙されます。

state がわからないと判定されても、エラーとしては報告されません。
nukadoko が読み取れる宣言がない次のような箇所では、state はわからなくなります。

- compat step のあと、およびどの step にも一致しない line や複数の step に一致する line のあとです。
  後の 2 つにはそれぞれのエラーがあります。
- compat の Before hook のタグが適用される場合、または step ファイルが `setWorldConstructor` を呼んでいる場合は、scenario の開始時点からわからなくなります。
- compat の AfterStep hook のタグが適用される場合は、各 line のあとでわからなくなります。
- 複合 step 自体が指定していない state をその part が与えるか終わらせる場合は、その複合 step のあとでわからなくなります。

check は state が成り立つとは断定せず、成り立ち得ないことだけを報告します。
state については実行時に計測するものがないため、誤った `gives` は、そのあとで失敗する line を通じてしか表面化しません。

`state-shape-mismatch` は、ある step が state をキー付きで指定し、別の step がキーなしで指定しているときのエラーです。
その state を必要とする line はどれも判定されなくなるため、check は黙って見過ごさずにその旨を報告します。

`nuka run` は、`state-missing` の finding がある scenario を、どの step も実行される前に拒否します。
既定では `check-errors` を通じて、`--no-check` 指定時は `from` の順序違反を拒否するのと同じ実行前のガードを通じて拒否します。
state を必要とする line は上のメッセージで失敗し、他の line はすべてスキップされ、どの line にも step record は作られません。
`nuka do` には scenario がないため、state は判定しません。

`nuka steps`、`nuka steps --json`、`nuka describe` では、この 3 つのリストが表示されます。
必要な state にはそれぞれ `given_by` が付きます。
`given_by` には、`pattern` が定義されていて `gives` にその state を指定する step の一覧が入ります。
そのため、scenario を組み立てる agent は最初に置くべき line を把握できます。
step が宣言していないリストは、`from` や `parts` と同じく出力されません。

```json
{
  "name": "sign-out",
  "requires": [{ "state": "signed-in", "key": "person", "given_by": ["sign-in"] }],
  "ends": [{ "state": "signed-in", "key": "person" }]
}
```

### Claims

Then は scenario が判定を行う場所であり、型付きの Then はコードで判定しません。
Then は自身の claim を宣言します。
claim には、どの値を読むか、その値をどう比較するか、比較対象の値がどこから来るかを記述します。
実際に比較を行うのは nukadoko であり、claim を 1 つずつ記録するので、何を確かめたかが record に残ります。

0.21.0 までは、Then は何らかの値を読み取って `expect` を呼ぶコードでした。
feature と record だけを読む人には、次の 3 つの失敗が見えないままでした。

1. 期待値が文ではなく step のコード側にありました。
   nukadoko を使う小さなプロジェクト 10 個では、35 個の Then のうち 32 個が期待値をコードに置いていました。
   たとえば `Then the command succeeds` の下に `expect(code).toBe(0)` と書いてありました。
   feature を読むだけでは受け入れ基準が見えませんでした。
2. step は何も計測せずに通ることができました。
   同じ値同士を比べる、定数と比べる、前の読み取りで残った変数と比べる、のどれでも通ります。
   record だけを読むレビュアーは、そのように仕込んだ 10 件をすべて見逃しました。
3. Given や When も、終了コードが不正なときに throw することで判定できました。
   そのため、失敗した受け入れ基準と壊れた準備処理が見分けられませんでした。

以下の規則は、最初の 2 つに対する対策です。
3 つ目はいまも起こり得ます。
Given や When は、終了コードが不正なときにいまも throw できます。
変わったのは記録のされ方です。
Given や When の throw はその step のエラーとして扱われ、成り立たなかった claim には決してなりません。
そのため、record を読むツールや人が、それを受け入れ基準の失敗として数えることはありません。

どの規則も、成り立った claim をそのまま「振る舞いが起きたことの証明」にするわけではありません。
規則が約束する範囲はもっと狭く、以下の各規則はこの約束に従います。

- record には嘘を記録しません。
  各ラベルはその値の本当の取得元を示し、record に記載される各値は実際に比較された値そのものです。
- 振る舞いがなくても claim を成り立たせる方法のうち、record を読むだけでは気づけないものは塞ぎます。
  実行前に検出できるものは import 時か `nuka check` で拒否し、それ以外は実行時に成り立たないようにします。
- record を読む人に見える方法は残したうえで、record にそのまま表示します。
  run サマリは各 claim を文の隣に、比較方法、各値の取得元、計測したチャネルとともに出力します。
  claim が文の内容を正しく計測しているかどうかは、読み手が判断します。

振る舞いの有無にかかわらず成り立つ claim は、record から見える抜け道の 1 つです。
定数を返す `observe` や、step 自身が値を決めたものを読む `observe` がこれに当たります。
意図的にコードのつじつまを合わせようとする step の作者を、静的な規則だけで止めることはできません。
それを見抜くために必要な情報は record にあります。
具体的には、値の隣の `measured: none`、前の step が返した期待値の隣の `expected measured: none`、poll の読み取り履歴、どの claim にも判定されなかった scenario です。
最も確かな確認方法は、対象の振る舞いがない状態で受け入れ基準を動かし、そこで Then が失敗することを確かめることです。

これらの約束が成り立つのは、nukadoko の API と通常のライブラリを使う step のコードに対してです。
nukadoko 自身のモジュールや、どのモジュールも共有する JavaScript の組み込み(どの呼び出しを記録から外すかをチャネルに伝える store、`defineStep` が返した step の集合、`Array.prototype`、`JSON` など)を差し替えるコードに対しては成り立ちません。
その集合は `globalThis[Symbol.for("nukadoko.step.defined")]` にあり、discovery はバリデーション済みの step だけを実行するためにこれを読みます。
store と集合はいずれも内部状態であり、step ファイルは触れてはなりません。
こうしたコードは記録を行うのと同じプロセス内で動くため、そのプロセス内の記録処理からは止められないからです。
store と集合のキーは、1 つのプロセス内に 2 つの nukadoko コピーが存在してもそれらを共有できるように、意図して `Symbol.for` のキーにしてあります。
nukadoko はこれを隠しません。
run サマリは承認された基点から変更されたすべての step ファイルを一覧表示するため、nukadoko が依存する対象を差し替えるコードがあれば、変更をレビューする人がそこで見つけられます。

#### 形

型付き step は、処理を実行するもの(`run`)か、claim を宣言するもの(`claims`)かのどちらかであり、両方を兼ねることはありません。
`defineStep` の 2 つのオーバーロードによって、この 2 つは排他になります。
`defineStep` は、`run`、`returns`、`mutates`、`parts` のいずれかを同時に宣言する claim step を拒否します。
同様に、`observe` や `poll` を宣言する実行用の step も拒否します。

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

claim は `{ actual, view?, at?, count?, compare, expected, expected_view? }` か、`{ actual, view?, at?, each }`(後述)の形をとります。
`claims: []` は import 時に拒否されます。
claim が 1 つもない claim step は、何も判定せずに通ってしまうからです。
claim step では `description` を省略できます。
`nuka steps` と `nuka describe` が claim を表示するため、その step が何を確かめるかが claim から正確にわかるからです。
claim、`each`、1 つの項目に対する claim に未知のキーが含まれるときは、import 時にそのキーを示して拒否されます。
そうでなければ、たとえば綴りを誤った `at` が無視され、claim が意図とは別の場所を読んでしまうからです。

`defineStep` は定義を 1 度だけ読みます。
`pattern`、`patterns`、claim、`from`、`parts`、`poll` をすべての階層で凍結した新しいオブジェクトにコピーし、そのコピーをバリデーションして、コピーだけを参照する凍結済みの step を返します。
したがって、step ファイルから実行時のデータへの参照は残りません。
これらのフィールドのどこかに getter や setter、Proxy、クラスのインスタンスがあると、呼び出し時にパスを示して拒否されます(`defineStep claims[0].compare is a getter or a setter`)。
バリデーションと実行で別々の結果を返せてしまうからです。
配列の穴(スパース配列)も拒否されます(`defineStep claims[0] is a hole`)。
バリデーションはそれを飛ばし、実行時はそれを `undefined` の claim として読んでしまうからです。
関数はそのまま保持されます。
定義内で別の step を参照する箇所、つまり `from` のタプルと `parts` に置かれた、`defineStep` の戻り値である step もそのまま保持されます。
それ以外のオブジェクトは、どこにあってもコピーされます。
step の印が付いているだけのオブジェクトもコピー対象です。
この印はどのファイルからでも設定できる `Symbol.for` のキーであり、そのまま保持すると step ファイルがあとから中身を変更できてしまうからです。
step ファイル側が渡したオブジェクトも、すでに凍結されたオブジェクトの配下を含めて凍結されます。
そのため、呼び出し後に claim や pattern を書き換える step ファイルは、誰からも参照されないオブジェクトを変更するのではなく、import 時に throw します。
discovery は、`defineStep` が返したオブジェクトそのものである default export だけを実行するため、コピー(`{ ...step, claims }`)を export するファイルも拒否されます。
`nuka check` はこれらをいずれも `step-file-import-failed` として報告します。
そうでなければ、バリデーションを経ていない claim が実行されてしまうからです。

#### 期待値の出所

`expected` は次の 4 つの出所のいずれかであり、record の `expected_from` にその出所が記録されます。

- **文が埋めるキー**: キャプチャ、docstring、table のいずれかで、キー名を文字列としてそのまま指定します(`expected: "code"`)。
  record には `sentence:code` と記録されます。
  このキーは `args` で必須(required)でなければなりません。
  デフォルト値や省略可能なキーを許すと、行に値が書かれていないときに step のコード側のスキーマが値を補えてしまうからです。
  また、そのスキーマで値を書き換えることもできません。
  そのキーのスキーマのどこかに `z.coerce`、transform、preprocess、その他の pipe、値を上書きするチェック(`trim`、`toLowerCase` など)、`catch`、デフォルト値や prefault、オブジェクトや配列に対する refine、superRefine、check があると、import 時に拒否されます。
  claim が比較する値を step のコード側で決められることになるからです。
  zod は refine にパース済みの値そのものを渡すため、オブジェクトに対する refine は値を書き換えたうえで通ることができます。
  args オブジェクトそのものに付いた refine、superRefine、check、上書き、デフォルト値も、すべてのキーがそこを通るため同じ理由で拒否されます。
  実行時にももう一度チェックされます(「claim が判定する値」を参照)。
  transformer を備える parameter type(`config.parameterTypes` に定義したものや、compat の `defineParameterType`)も同様です。
  transformer は、claim が読む前に行のテキストを書き換えてしまいます。
  期待値のキーをそのような型で埋める pattern は `nuka check` がエラー `claim-expected-transformed` として報告し、解消されるまで `nuka run` は開始されません。
  `--no-check` の run では、各行が一致した pattern に同じ規則を適用します。
  そのようなキーと比較する claim は、check と同じ文言の理由付きで `unjudged` になり、step 内のほかの claim は通常どおり判定されます。
  行のテキストを JSON や行、リストとして読む必要がある claim では、素の `z.string()` のキーに `expected_view`(`text`、`lines`、`json`、`comma-list` で、`view` と同じように適用されます)を指定します。
  record には `sentence:<key> as <view>` と記録されます。
- **前の step の結果**: `{ from: "<key>.<path>" }` の形式で指定し、先頭の要素はこの step の `from` のキーです(「凍結した件数が変わらない」など)。
  record には `from:<step>@<line>.<path>` と記録されます。
  `<line>` は値を返した step の feature 行で、`nuka do` ではその step record の id になります。
  `from` のキーを素の文字列で指定することは拒否されます。
  前の step の値を、record 上で文の値と誤記しないためです。
- **リテラル**: `{ literal: v }` は、文そのものにその値が書かれている場合にだけ使えます。
  そのテキストが、pattern の固定語の並びを 1 つの空白でつないだものとちょうど等しいこと(pattern `the command exits 0` なら `0` を claim できます)、または短い対応表にある語の固定値であることが条件です。
  0 から 12 までの整数は、それを綴る固定の英単語でも指定でき、数字で書いた場合と同じくどの比較でも使えます。
  `at least three routed points` なら `3` を `at-least` で、`one relation line` なら `1` を claim できます。
  固定語の `once` と `twice` も同様に `1` と `2` を表すため、"the score row was inserted once" は `1` を claim できます。
  数えられるのは固定語だけです。
  キャプチャのテキストは parameter type を通って claim に届き、`{int}` は数字しか読まないため、行の中で数を表す英単語は固定語として記述するしかありません。
  端の句読点を除去するのは pattern の語だけなので、空白や句読点が異なるリテラルは、文が指定していないテキストとして扱われます。
  対応表では、`no`、`none`、`nothing`、`neither` が `0`、`""`、`[]` を、`never` が `0` を、`empty` が `""` と `[]` を固定します。
  表から取る値に使える比較は `equal` だけです。
  "no item is unpaid" を `at-least 0` と読んだり、"the cart is empty" を `not-equal []` と読んだりすると、ほとんどの場合に成り立ってしまい、語の意味と食い違うからです。
  唯一の例外は、表の語の直前に固定語の `not` がある場合です。
  "the list is not empty" は `not-equal []` を claim し、この場合は `not-equal` だけが許可されます。
  `equal []` では行と正反対の内容を claim してしまうからです。
  表の語の直前にある固定語の `neither` と `nor` も同じように否定を表します。
  "the reply is neither empty nor blank" は `not-equal ""` を claim します。
  `neither` 自体が空の値を表すのは、pattern 内でそのあとに固定語の `nor` が続かないときだけです。
  そのため "the reply is neither blank nor whitespace" は値を何も表さず、そこへのリテラル指定は拒否されます。
  `not` と表の語のあいだにキャプチャがある場合や、`not` が省略可能なグループの中にある場合は否定として数えません。
  キャプチャ、省略可能なグループ、選択肢の中にある語は固定ではなく、行に含まれないことがあるためです。
  pattern が複数ある step では、すべての pattern にそのリテラルが含まれている必要があります。
  満たさない場合は import 時に拒否され、該当する pattern が示されます。
  したがって `Then the command succeeds` は `0` を claim できず、文に `exits 0` と書く必要があります。
  このようにして、誰も step ファイルを開かなくても、機械的に値を受け入れ基準の中に取り込めます。
  record には `literal:<その語>` と記録されます。
  ただし、この規則が値を結び付けるのは文中の語句であり、意味ではありません。
  "fewer than 3 items" から `3` を取り出せても、`at-most 3` が文意に合っていないと気づけるのは読み手だけです。
  そのため run サマリは、各 claim の比較方法とラベルを文の下に出力し、両者が同じ意味を表しているかを読み手が判断できるようにしています。
- **2 つ目の読み取り**: `{ observe: "<path>" }` は、`observe` が実際の値と並べて返した値です(「A は B の左にある」など)。
  record には `observe:<path>` と記録されます。
  system の 2 つの読み取りを比べる claim は期待値を文に持たないため、許可したうえでラベルを付けて明示します。

`observe` がない claim step は、その行が指定するすべての値を判定します。
どの claim からも読まれない(期待値としても `where` の claim の中でも使われない)pattern のキャプチャがあると、step の判定範囲より多くの値が行に書かれていることになるため、import 時にそのキーを示して拒否されます。
docstring や表がキーを埋めるかどうかは行ごとにしかわからないため、どの claim も読まないキーは `nuka check` がエラー `claim-sentence-unread` として報告します。
実行時も同じ理由で step のすべての claim を成り立たないものにします(`the docstring of the line fills args.note, which no claim reads, and the step has no observe to receive it, so nothing checks the value the line states`)。
このとき step は何も読みません(`observation: unobserved`、`attempts: 0`)。
一方で `observe` がある step は、そのような値を入力として受け取れます。

実際の値が `observe` から来る場合、真偽値のリテラルは拒否されます。
また、`{ observe }` が読んだ期待値が真偽値であれば、実行時に claim は成り立ちません。
`observe` が計算した真偽値は、コードの中で下した判定だからです。
`observe` は計測した値(テキスト、数値、リスト)を返し、claim がそれを判定します。
リストの要素数を確かめるときは、`count: true` の claim で数えます。

どの claim の record にも `expected_text` が残ります。
これは行が期待値として記述したテキスト(キャプチャのテキスト、docstring、table)か、リテラルを表す pattern の語であり、前の step や `observe` から来た値では `null` になります。
record を読む人は、値と行の文言を見比べられます。

#### 実際の値

`actual` はパスです。
先頭の要素は `from` のキーであり、`from` にない場合は `observe` が返すオブジェクトのキーです。
step の `events` のキーを単独で指定すると、代わりに前の step の実行イベントの数を読みます。
その数は、プログラムが出力した行から nukadoko が集計します(「実行イベントの数についての claim」を参照)。
step の `files` のキーを単独で指定すると、前の step のコマンドが変更したパスを読みます。
nukadoko はその一覧を、前の step の record から読みます(「前の step が変えたファイル」を参照)。
先頭の要素が文で埋められるキーであるパスは拒否されます。
claim が計測する値が、feature の行から来ることはないからです。
`observe` が `from` のキーと同じ名前で返したキーは、`from` のキーが優先されるため claim に届きません。
どちらのケースも、黙って見過ごされることはありません。
`observe` を定義しているのに、その戻り値をどの claim も読まない step(すべての `actual` が `from` のキーであり、期待値にも `{ observe }` がないもの)は、import 時に拒否されます。
claim の `actual` が `from` から読むキーを `observe` も返したときは、その claim は成り立たず、キーを示して報告されます(`observe returned "sections", and from has a key of the same name, so actual "sections" reads the from value and never what observe returned`)。
そのあと、次の順に処理が適用されます。

- `view` が値を正規化します。
  `text` は末尾の空白類を取り除き、`lines` は末尾を取り除いて行に分け(空のテキストは 0 行になります)、`json` は JSON としてパースします。
  `comma-list` は前後を取り除いてからカンマごとに分け、各要素の前後を取り除きます(空のテキストは 0 要素になります)。
  そのため文に書かれたテキスト `CFP, Schedule, Registration` を 3 つの名前として読めます。
  `view` は文字列にだけ適用でき、それ以外の値では claim は成り立たず、その旨が記録されます。
  実際の側で特定の 1 つの型だけを受け付ける比較もあります。
  `contains-text`、`starts-with-text`、`ends-with-text`、`matches`、`fits-text` は文字列を、`has-item` と `has-same-items` は配列を、`has-fields` と `lacks-field` はオブジェクトを、4 つの大小比較は数値を読みます。
  `text` は必ず文字列を、`lines` と `comma-list` は必ず配列を作ります。
  そのため、`at` を続けずに、必ず別の型を作る `view` を通してそのような比較を行う claim は、import 時に拒否されます。
  拒否メッセージには `view` の名前、2 つの型、および代わりにどう読めばよいかが示されます。
  どの行でも必ず成り立たないからです。
  `equal` と `not-equal` はどの型でも読めます。
  `is-a` には独自の規則があります(「比較」を参照)。
- `at` は `view` を通した値の中のパスを指定します(`actual: "result.stdout", view: "json", at: "sections.git.0.dirty_count"`)。
  これにより、パースをコードではなく宣言データとして記述できます。
  配列に対するパス要素は 10 進数のインデックスです。
- `count: true` は、`view` と `at` が残した配列を、その要素の数に置き換えます。
  これにより、数を述べる文(「一覧に注文が 3 件ある」、「少なくとも 1 行返った」、「要素がひとつも残っていない」)を、step のコードが求めた長さではなくリストそのものについて判定できます(`{ actual: "orders", count: true, compare: "at-least", expected: { literal: 1 } }`)。
  配列でない値では claim は成り立たず、実際の型が示されます(`count reads an array, and the value is an object`)。
  `length` キーのあるオブジェクトやテキストは数えられません。
  `nuka check` は、`view` なしで読む `from` の値を数える claim について、値を返す step の `returns` を確認します。
  そのスキーマが該当箇所の値を決して配列にならないもの(文字列、数値、真偽値、オブジェクト、またはそれらだけからなる union、literal、enum)としてパースする場合、`claim-not-an-array` を報告します。
  報告メッセージは `Step "the-output-has-items"'s claims[0] counts the items of out, and step "a-user-signs-up" on line 12 returns a string there, never an array, so the claim never holds, whatever the behaviour is` のようになります。
  チェックが中身まで見るのは `optional`、`nullable`、`readonly` だけです。
  配列にパースされうるスキーマ(`z.unknown`、transform、`default`、`catch`)は、配列になりうるものとして扱います。
  要素の数は `equal`、`not-equal`、`greater-than`、`at-least`、`less-than`、`at-most` で比較し、期待値には文が指定する数を使います。
  つまり `{n:int}` のようなキャプチャか、「期待値の出所」の規則に従うリテラルです。
  それ以外の比較は import 時に拒否されます。
  `at` のない `view: "text"` で読んだ値(常に文字列です)を数える claim、数値でないリテラル、文字列や配列を作る `expected_view` も拒否されます。
  いずれも、どの行でも成り立たないか、どの行でも必ず成り立ってしまうからです。

パスがたどるのは自身のデータプロパティだけです。
`constructor` のような継承したメンバーを指す要素や getter は何も見つけません。
claim が計測する `from` のキーの args スキーマも、期待値のキーと同じ理由で値を書き換えてはいけません。
record のラベルには、`view`、`at`、`count` を含めた場所全体が記録されます(`from:run-tally@16.stdout as json at sections.git.0.dirty_count`、数える claim では `count of from:list-orders@3.orders`)。

`fits-aria-snapshot` の claim はパス上の値を読みません。
実際の値は、`observe` がそこに返すページかロケーターについて nukadoko が取る ARIA スナップショットです。
そのため `view`、`at`、`count` は指定できず、ラベルもその形になります(`ARIA snapshot of observe:page`、「比較」を参照)。

実際の値が `undefined` に解決される場合、claim は必ず成り立たず、record にその場所が記録されます。
パスの最後の要素より手前で見つからなかった場合は、その場所が理由に含まれるため、親がないのかフィールドがないのかを読み分けられます。
たとえば `from:a@3.body.profile.name is undefined, since from:a@3.body has nothing at profile` のようになり、`from` の値そのものがないときは `, since from:a@3.body is undefined` で終わります。
期待値の側や各要素の claim も同様です。
`nuka check` は、各 `from` のパスを値を返す step の `returns` スキーマと照らし合わせ、スキーマに宣言されていないパスを `claim-path-unknown` として報告します。
そのような claim は必ず失敗するためです。
この検査では `at` で指定したパスをたどり、配列の要素や `each` で取り出した各項目の中まで調べます。
`view` で値を変換したあとのパスは実行時に検査します。
`from` の項目のキーは、値を返す step の結果を 1 段だけ読みます。
そのため `nested.list` のようにドットを含むキーは、パスではなく 1 つのキーを指します。
`from` には `nested` を書き、その下の `list` は claim のパスで読んでください。

#### 前の step が変えたファイル

Then は、前の step のコマンドがディスクに与えた変化を claim にできます。
"the build writes nothing"、"wrote the migration file migrations/0002_add_note.sql"、"wrote exactly these files"、"changed no file under src/" のような文です。
claim step はその一覧を `files` で定義し、claim はそのキーを実際の値として読みます。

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

nukadoko はその一覧を前の step の record から作成します。
対象は、その step の `runCommand`(Ruby では `Nukadoko.run_command`)のプロセスが、作業ディレクトリ配下で追加、変更、削除したパスです(`observed.processes[].files`、「Records」を参照)。
step のコードが返した値から作ることはありません。
そのため、コマンドを実行する step はコマンドの出力を返し、claim は nukadoko が計測した変化を読みます。

- `of` は、一覧の対象とするコマンドを実行した step、または候補の step のリストです。
  選び方は `events` のキーと同じです(「実行イベントの数についての claim」を参照)。
  scenario の前の行でちょうど 1 つの候補が実行されていれば、それを最後に実行した行が読まれます。
  1 つも実行されていないときも、2 つ以上が実行されたときも、claim は `unjudged` です。
  `nuka check` は system が起動する前に、それぞれをエラー `files-producer-missing` と `files-producer-ambiguous` として報告します。
  `nuka do` では、読む record を `--use` で指定します。
- `change` は `added`、`changed`、`removed` のいずれか、またはそのリストで対象の変化を選びます。
  省略時はすべての変化が対象です。
- `under` は、1 つのディレクトリ配下のパスだけを残します。
  コマンドの作業ディレクトリからの相対パスで、区切り文字には `/` を使います(`"src"` または `"src/"`)。
  絶対パス、バックスラッシュや `.` や `..` の要素を含むパス、走査の対象外の `node_modules` や `.git` の配下のパスは、import 時に拒否されます。

一覧はソートされ、各パスが重複なく 1 度だけ含まれます。
パスは作業ディレクトリからの相対パスで、区切りは `/`、ディレクトリは末尾に `/` が付きます。
そのため、新しいディレクトリに `migrations/0002_add_note.sql` を作成するコマンドでは、`migrations/` も一覧に加わります。

このキーに対する claim では、一覧の全体を比べるか、要素の数を数えます。
使える比較は `equal`、`not-equal`、`has-item`、`has-same-items`、または `count: true` と数値の比較の組み合わせです。
`view`、`at`、`each`、一覧内の要素へのパスは指定できません。
期待値は文から来る値を使います。
つまり `has-item` での `{path:string}` のようなキャプチャ、`expected_view: "lines"` で読む docstring、pattern の語が表すリテラル(`equal` での `nothing` や `no` は `[]` を決めます)です。
`{ from }` と `{ observe }` は拒否されます。
これらを許すと、計測した一覧と比べる相手を step のコードが選べることになるからです。
`files` のキーは `from` のキー、`args` のキー、`events` のキーと同じ名前にできません。
また、定義したキーはいずれかの claim が読む必要があります。
これらの違反はいずれも import 時に拒否されます。

一覧は、step のすべてのプロセスで作業ディレクトリをまるごとたどれた場合にだけ作られます。
そのため、claim が読む「不在」は nukadoko が実際に確認した不在です。
たどれなかった場合、claim は `unjudged` になり、`reason` に理由が記録されます。

- step が `runCommand` のプロセスを 1 つも実行せず、何も計測しなかった場合。
  nukadoko が計測しなかった一覧は、空の一覧ではありません。
- プロセスの作業ディレクトリをたどらなかった場合(`{ "unmeasured": "<理由>" }`: エントリ数が 20000 を超えた、またはディレクトリを読めなかった場合)。
- プロセスが終了した時点で、そのプロセスグループの別プロセスがまだ動いていた場合(`"group": "running"`)。
  たどったあとにそのプロセスが書き込んだファイルは一覧に含まれないためです。
- 複数のプロセスが 2 つ以上の異なる作業ディレクトリで実行された場合。
  それぞれのパスを 1 つの一覧にまとめられないためです。
- `under` が、たどらなかったディレクトリ配下を指定している場合。

```text
claim unjudged: files:build-in-process@4 added, changed, or removed equal [] (literal:nothing): build-in-process@4 ran no runCommand process, so nukadoko measured no file for it, and a list it never measured is not an empty list
```

record の `actual_from` には、変化の種類とディレクトリを添えた `files:<step>@<line>` が記録されます(`files:run-build@9 added or changed` など)。
`measured` には producer の record と `observed.processes[0].files` が記録されます(複数のプロセスを実行した step では `observed.processes`)。
producer の record を作成した時点でまだ動いていたプロセスは `observed.processes` に含まれないため、一覧からも確認できません。

#### claim が判定する値

claim の各辺は、1 つのスナップショットとして判定されます。
スナップショットとは、値の取得元で nukadoko が取る素のコピーです。
そこから先、claim はそのコピーだけを読み、record にもそのコピーがそのまま記録されます。
step のコード側が参照し続けている値は、読んだあとで変化したり、1 回目と 2 回目の読み取りで別の値を返したりする可能性があるため、2 回読んでも同じ値とは限りません。

- `observe` が返す値は、`observe` が戻った瞬間か、その promise が settle した瞬間にコピーします。
  タイマーやコールバックの中、または次の呼び出しで `observe` があとから変更する値は、判定対象になりません。
- `from` の値は、値を返す step が戻った瞬間に、結果のキーごとにコピーします。
  それを受け取る後続の step には、いずれもそのコピーの新しいコピーが渡されます。
  値を返す step があとから変更する値も、途中の step が自身の `args` 内で変更する値も、判定対象になりません。
  素の JSON でない結果のキーは、返されたままの形で実行する step に届きます。
  その一部でも読む claim は、該当する場所を示して `unjudged` になります。
- 文の値は、parameter type が行を読んだあと、`args` スキーマが実行される前にコピーします。
  `expected_view` はそのコピーを読みます。
- poll の各読み取りは、読んだ時点で取る、それぞれのコピーです。
- `fits-aria-snapshot` の claim は、実際の側でコピーを取りません。
  そこにある値はページかロケーターであり、コピーに収まらないからです。
  nukadoko は同じ読み取りのコピーを取った直後にその ARIA スナップショットを取得し、そのテキストが判定対象となり record にも記録されます(「比較」を参照)。

コピーを取るのは claim が読む場所だけで、その隣の値は含めません。
その場所とは、`view` が間に挟まらないときは `at` をつないだ `actual` のパス、期待値のパス、`each` では配列そのものです。
`actual: "users.0.name"` と `actual: "users", at: "0.name"` は同じ場所を読んで同じ値を記録し、同じユーザーの別のキーに `Date` が入っていても、どちらの claim も止まりません。
値が `undefined` のオブジェクトキーは、JSON が record から落とすのと同じくコピーからも落とします。
そのため、任意のフィールドが未設定の行は、record に表示される行と一致します。
一方、値が `undefined` の配列要素は拒否されます。
JSON はそれを `null` という別の値として出力してしまうからです。

`observe` には、呼び出しごとに作り直す structured clone として入力が渡されます。
そのため `observe` が入力に変更を加えても、claim が読む値、前の step の結果、次の読み取りには影響しません。
structured clone でコピーできない入力(`Proxy`、関数、関数を含むクラスのインスタンス)があると、`observe` は実行されず、どの claim も `unjudged` になります(`observe would receive args.client, which holds a function at send, and observe receives only copies of its inputs, so observe did not run and no claim was judged`)。
エラーの種類は `claim_unjudged` です。

`args` スキーマはいまも実行され、`observe` が受け取るのはその出力のコピーです。
スキーマの実行後、nukadoko は claim が読む場所に限って、スキーマの出力を事前のコピーと比較します。
対象となる場所は、各辺の場所と、`each` では要素の数、および各要素内で `where` と要素の claim が読む場所です。
どの claim も読まないキーをスキーマが落としても、何も変わりません。
そのため、claim が読むフィールドだけを定義する `args` スキーマでも、データのとおりに判定されます。
両者が食い違う場所では受け入れ基準について何も判断できないため、claim は `unjudged` になり、理由にその場所が示されます(`the args schema changed args.cart at count from the value nukadoko read before it ran, so the claim was not judged`)。
import 時の拒否によって、よくある書き換えは事前に検出できます。
ただし record の正しさを実際に守っているのはこの実行時比較であり、`defineStep` が返ったあとに step ファイルがスキーマを書き換えていた場合もこの比較で見つけられます。

そのため、step 自身の `args` スキーマが取り除く `from` のパスを読む claim は、決して成り立ちません。
値を返す step がそのキーを返していれば `unjudged` になり、返していなければ成り立ちません。
`nuka check` は、次の条件がそろったときにそのパスを `claim-args-dropped` として報告します。
`args` スキーマがそのパス上で、次のキーを宣言せず未宣言のキーも残さないオブジェクトを宣言しており(`z.object` はそのキーを落とし、`z.strictObject` は拒否します)、値を返す step の `returns` にそのキーが含まれうる場合です。
そのような `args` のオブジェクトが落とすフィールドに対する `lacks-field` の claim や、それで選ぶ `where` も同様に報告されます。
その claim が成り立たなくなることはなく、その `where` はどの要素も除外しないからです。
キーを残しうる `args` スキーマ(`z.looseObject`、catchall、union、transform、パス上の `default` や `catch`)は、キーを残すものとして扱います。
値を返す step 自身のスキーマを使って値を読めば(`user: signUp.returns.shape.user`)、その step が返すキーはすべて残ります。

`from` の値は、値を返す step の `returns` でパースしたあとにコピーします。
そこにある `z.object` は、宣言していないキーをそれぞれ落とします。
値を返す step の record には落としたキーが記録され(`returns_dropped`、「Records」を参照)、run はそれを読みます。
コピー上で成り立った claim のうち、step がそこで返したキーが存在すれば結果が変わりうるものは、`unjudged` になります。
それらのキーに何が入っていても成り立つ claim は、これまでどおり判定されます。
理由には step、場所、キーが示されます(`step "a-user-signs-up" returned password at from:a-user-signs-up@3.user, and its returns dropped it, so the password field was there, and the claim was not judged`)。
エラーの種類は `claim_unjudged` です。
落としたキーはテキスト、数値、種類、配列の長さを変えないため、それによって結果が変わりうるのは次の比較だけです。

- オブジェクトが落としたフィールドに対する `lacks-field`。
- 落としたキーのせいで返却時の 2 つの値が違っていたかもしれない `equal` と、2 つの値がある辺で落としたキー(または落としたかもしれないキー)だけで異なる `not-equal`。
- 期待値と等しく、かつどちらもキーを落としていない要素が存在しない `has-item` と、どちらかの配列にキーを落としたオブジェクトが含まれる `has-same-items`。
- 期待値の側でキーが落とされた `has-fields`。
  実際の値はそのキーを持たないかもしれないからです。

コピー上で成り立たなかった claim は、成り立たないままです。
コピーこそが、値を返す step が後続に渡した結果だからです。
`where` の claim は、`each` がどの要素を判定するかを決めます。
そのため、落としたキーによってどちら向きにも結果が変わりうる `where` の claim は、その要素で `each` を止め、`each` はその要素を示して `unjudged` になります(`where could not judge item 0: ...`)。
この規則で `unjudged` になった要素の claim は、別の要素が成り立たない場合を除き、`each` 全体を `unjudged` にします。
`view` や `count` は新しい値を作り、その値はどの `returns` もパースしていないため、この規則はそれより先で落とされたキーを読みません。
record で `unmeasured` と示されている場所では、どのキーも落とされた可能性があります。
`returns_dropped` がない record(以前の nukadoko が生成し、`nuka do --use` が読むもの)からは、どのキーが落とされたかわかりません。
そのため run は、値を返す step の `returns` を `claim-field-stripped` と同様に読み(「比較」を参照)、そこにある `z.object` が宣言していないキーを「落としたかもしれないキー」として扱います(`the record of step "a-user-signs-up" does not say which keys its returns dropped, and its returns parses from:a-user-signs-up@3.user with an object schema that declares name and drops any key it does not declare, so a password field may have been there, and the claim was not judged`)。
`z.strictObject` は未宣言のキーを含む結果を拒否するため、何も落としません。
オブジェクト全体を比較したいときは、すべてのキーを残す `z.looseObject` で宣言するか、`returns` にフィールドを任意のものとして宣言してください(`password: z.unknown().optional()`)。

値が素の JSON でないとき(「比較」を参照)、どの深さであれ `Proxy` が含まれるとき、配列とオブジェクトの入れ子が 256 段を超えるときは、コピーを取らずに claim を `unjudged` にし、理由にその場所を示します。
`Proxy` は、どのトラップも実行される前に拒否します。
トラップが、比較時と record 出力時で別々の値を返せてしまうからです。
record を出力する関数は、1 回の呼び出しで値を 1 段ずつたどります。
Node 22 では、1650 段の深さの値で、step record の出力途中にスタックオーバーフローが起きました。
上限を 256 にすることで 6 倍の余裕を残しており、理由にもその上限が示されます(`observe:v nests deeper than 256 levels`)。

#### 比較

使用できる比較は次のとおりです。
`equal`、`not-equal`、`contains-text`(期待するテキストが部分文字列である)、`starts-with-text` と `ends-with-text`(テキストが期待するテキストで始まる、または終わる)、`has-item`(配列に期待値と等しい要素が含まれる)、`has-same-items`(2 つの配列が順序を問わず同じ要素からなる)、`has-fields`(実際のオブジェクトに期待するオブジェクトのすべてのフィールドが含まれる)、`lacks-field`(実際のオブジェクトに期待する名前のフィールドがない)、`fits-text`(実際のテキストが、変わる部分を代わりの記号で表した期待するテキストに行ごとに合う)、`is-a`(実際の値が、期待するテキストが指定する種類である)、`fits-aria-snapshot`(nukadoko がページかロケーターから取得した ARIA スナップショットが、docstring に書かれた一部を含む)、`judged-as`(何も比較せず、値が文のとおりに読めるかを run のあとで判断する人が決める、「判断」を参照)、`matches`(期待するテキストを正規表現として一致する)、`greater-than`、`at-least`、`less-than`、`at-most` です。
等しさは JSON の値の構造で判断します。
オブジェクトのキーの順序は問わず、`0` と `-0` は等しいとみなします。
そのため、2 つのオブジェクトに対する `equal` は両方のフィールドが過不足なく一致することを求め、ほかのフィールドは許しません。
一方にしか存在しないフィールドがあれば成り立たず、`null` が設定されたフィールドも対象に含まれます。
成り立たなかった行にはそのフィールドが示されます(`; first difference at password: actual null, expected nothing`)。
レスポンス全体を述べる文は、docstring を JSON として読み(`expected_view: "json"`)、`equal` で claim します。
そのうち一部のフィールドだけを述べる文では `has-fields` を使います。
`has-same-items` は各要素を、もう一方の側の等しい要素 1 つと組にします。
そのため重複も数えられ、`["a", "a"]` と `["a"]` では成り立たず、もう一方で 1 度だけ現れる名前を繰り返すリストも成り立ちません。
4 つの大小比較は 2 つの数値を比較します。

`has-fields` は 2 つのオブジェクトを比べ、大きな値のうち文が指定する少数のフィールドだけを記述できるようにします。
「the order reads」の docstring に状態と合計だけが書かれていて、レスポンスにはどの文も知り得ない id と時刻も含まれる、といった場合です。
期待するオブジェクトは、そこにある各フィールドの値がそれぞれ合うオブジェクトに合います。
ほかのどんなフィールドが含まれていてもかまわず、この規則はどの深さでも同じです。
期待する配列は、長さが同じで要素が 1 つずつ合う配列に合います。
余分な要素は省略された細部ではなく、別のリストになるからです。
それ以外の期待値は、等しい値にだけ合います。
docstring は `expected_view` を通して JSON として claim に渡されます。

```ruby
claims [{ actual: "body", compare: "has-fields", expected: "fields", expected_view: "json" }]
```

```ts
claims: [{ actual: "body", compare: "has-fields", expected: "fields", expected_view: "json" }],
```

期待値がリテラルの `has-fields` の claim と、`expected_view: "json"` なしで文のキーを読む `has-fields` の claim は、`defineStep` が拒否します。
リテラルは語か数値であり、行がキーを埋めるのはキャプチャの値、docstring のテキスト、表のセルです。
いずれもオブジェクトにはならないため、どの行でも成り立たなくなるからです。

`lacks-field` は、フィールドがないことを文で表現できるようにします(「the response has no password field」)。
期待値はフィールド名なので、pattern 内の語をリテラルにすることも(`expected: { literal: "password" }`)、`{field:word}` のようなキャプチャで埋めることもできます。
実際のオブジェクトにその名前の自身のキーがないとき、claim は成り立ちます。
`null` が入ったフィールドは存在するものとして扱うため、`{ "password": null }` では claim は成り立たず、成り立たなかった行にはそのフィールド名と値が示されます。
行の長さに収めるために切り詰められた値からは、それが見えない場合があるからです。
値が `undefined` のキーは、JSON に出力されないのと同じくスナップショットにも含まれないため、ないものとして扱います(「claim が判定する値」を参照)。
実際の値がオブジェクトでない場合は claim は成り立たず、その型が示されます。
実際の値がない場合も、`undefined` の実際の値と同様に成り立ちません。
そのため `user` のない `body` に対する `actual: "body.user"` が、探してもいないフィールドについて成り立つことはありません。
期待値が文字列でない場合や、ほとんどどのオブジェクトにもない空白の名前である場合も、claim は成り立ちません。

```ruby
claims [{ actual: "body", compare: "lacks-field", expected: { literal: "password" } }]
```

```ts
claims: [{ actual: "body", compare: "lacks-field", expected: { literal: "password" } }],
```

リテラルが文字列でない `lacks-field` の claim、リストを作る `expected_view: "lines"` や `"comma-list"` で期待値を読む claim、オブジェクトを作らない `view: "text"`、`"lines"`、`"comma-list"` で `at` なしに実際の値を読む claim は、`defineStep` が拒否します。
いずれもどの行でも成り立たなくなるからです。
`where` の claim を使えば、あるフィールドがない要素だけを選び、その要素の別フィールドについての claim をデータに任せられます(「each」を参照)。

前の step が返した値は、その step の `returns` を通過しています。
`z.object` は宣言していないキーを落とし(`z.strictObject` は代わりに結果を拒否します)、スキーマに宣言されていないフィールドは step が何を返しても存在しません。
そのため、そのフィールドに対する `lacks-field` の claim は、振る舞いがどうであっても成り立たなくなることはありません。
`nuka check` はそのような claim と、そのフィールドがない要素を選ぶ `where` の claim を `claim-field-stripped` として報告します。
そのような `where` は、どの要素も除外しないからです。
検査の対象は、claim がリテラルで指定するフィールドか、行の `{word}`、`{string}`、無名のキャプチャが埋めるテキストです。
キーを残しうるスキーマ(`z.looseObject`、catchall、union、transform、パス上のどこかにあり自身の値を配下のどの深さでもパースせずに返す `default` や `catch`)は、キーを残すものとして扱います。
`--no-check` のもとでは、run はそのような claim を、step が返した内容をもとに判定します。
step がそのフィールドを返していたら `unjudged` になり、返していなければ成り立ちます(「claim が判定する値」を参照)。
`returns` にフィールドを任意のものとして宣言しておけば(`password: z.unknown().optional()`)、step が返したときにフィールドが残ります。

`fits-text` は 2 つのテキストを比べ、実行ごとに時刻、サイズ、パスが変わるプログラムの出力を、変わる部分ごとに claim を分けずに docstring で書けるようにします。
両方のテキストを `\n` か `\r\n` ごとに行に分割し、それぞれの末尾の空行を 1 行だけ取り除きます。
そのため、プログラムが最後に出力する改行は数えません。
また、行を `\r\n` で終える Windows のプログラムの出力も、どの環境で書いた docstring にも合います。
それ以外の位置にある `\r` は、通常の 1 文字として扱います。
`...` だけの期待する行は、0 行を含む任意の数の実際の行を表します。
3 つのドットだけの行をそのまま表すエスケープはありません。
それ以外の期待する行の中では、`[..]` がその 1 行内の任意の文字の並びを表し、ほかの文字はそのまま一致します。
期待する行が実際のテキスト全体を使い切って合うとき、claim は成り立ちます。

```gherkin
Then the build prints
  """
  built [..] files in [..]ms
  ...
  done
  """
```

期待するテキストはひな形なので、文から取ります(docstring、キャプチャ、リテラル)。
期待値が `{ from }` か `{ observe }` の `fits-text` の claim は、`defineStep` が拒否します。
プログラムが出力した値に含まれる代わりの記号まで解釈されてしまうからです。
1 回目の実行が `step 1`、`...`、`step 3` と出力すると、2 回目の実行はそのあいだにどんな行を出力しても合ってしまいます。

判定は期待する行を 1 度だけたどり、各行を、その行が始まりうる実際の行に対してだけ試します。
`...` の行はそれよりあとのすべての行を開き、それ以外の行は合った位置をそれぞれ 1 行先へ進めます。
そのため、`...` を含まない期待するテキストの計算量は行数に比例します。
`...` が多くても、期待する行数と実際の行数の積までに収まり、`...` の数に応じて試行回数が爆発することはありません。

名前付きの代わりの記号 `[..:name]` は、値を具体的に書かずに、変化する 2 箇所が同じ値であることを表します。
たとえば、前の行で作成した run と、あとの行で完了した run が同一であることなどです。
名前には 1 文字以上の英字、数字、`_`、`-` を使えます。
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

名前によって行の対応位置が変わることはありません。
nukadoko は、名前付きの代わりの記号をすべて `[..]` とみなしてテキストを合わせ、最初に合う合わせ方を採用して、そこから各名前が読んだテキストを取り出します。
残りの行がまだ合うかぎり、各 `...` は上からできるだけ少ない実際の行を取り、各代わりの記号は左からできるだけ少ない文字を取ります。
そのため、`created run` で始まる実際の行が 2 行あるときは、上の行が読むのは最初の行です。
また、`x-y-x-y` に対する `[..:a]-[..:a]` は、最初の `[..:a]` で `x` を、次で `y-x-y` を読みます。
1 度しか使わない名前であっても、そのテキストがほかのどの名前のテキストとも異なることを意味します。
単に変わるだけの部分には `[..]` を使ってください。
`...` の行がテキストを分けうるすべての合わせ方から名前が一致するものを探索すると、2 つの名前が読みうる行の組ごとに状態を保持することになります。
実際、各名前が 200 行を読みうる 20,400 行の出力では 5 秒かかりました。
そのため、名前の判定では期待する行を末尾からもう 1 度たどるだけにして、探索は行いません。
`]` や、名前と `]` が続かない `[..` は通常のテキストとして扱われ、`[..:name]` をそのまま表すエスケープはありません。
コロンがあるのは、コンパイラがソース行から引用する範囲(Rust の `&buf[..n]` など)と区別するためであり、そうした範囲は通常のテキストのままになります。

`is-a` は、システムが生成した id や時刻のように、文に値そのものを書けない値の種類を指定できるようにします(「the order id is a UUID」)。
期待値は種類を表す文字列で、前後の空白を除き、大文字と小文字を区別せずに読みます。
そのため pattern 内の語をリテラルにすることも(`expected: { literal: "UUID" }`)、`{kind:word}` のようなキャプチャで埋めることもできます。
使用できる種類は次のとおりです。
`string` と `text`(JSON の文字列)、`number`、`integer`(小数部のない数値)、`boolean`、`list` と `array`、`object`(配列でも `null` でもないオブジェクト)、`null` です。
`uuid` は、8、4、4、4、12 桁の 16 進数をハイフンでつないだもので、大文字と小文字を問いません。
`date` は、暦の上にある日を表す `YYYY-MM-DD` です。
`timestamp` は、秒と省略可能な小数部を備えた日付と時刻を `T`、`t`、空白のいずれかでつなぎ、`Z`、`z`、またはオフセットを続けたもので、実在する日と時刻を表します。
オフセットは `+` か `-` に `hh:mm`、`hhmm`、`hh` のいずれかを続けた形式です。
小文字と空白は RFC 3339 が、3 種類のオフセットは ISO 8601 が認めています。
うるう秒は拒否します。
`url` は、WHATWG の URL パーサが受け付ける `http` か `https` の絶対 URL で、スキームのあとに `//` があるものです。
空白、C0 および C1 の制御文字、ゼロ幅スペースのような書式文字はいずれも含められません。
読む人には見えないからです。
期待値が文字列でない場合や、どの種類にも当てはまらない名前の場合は、claim は成り立たず、理由に使用可能な種類の一覧が示されます。
`is-a` と `lacks-field` は、両辺の JSON の型が意図的に異なる 2 つの比較であるため、型の違いだけで成り立たなくなることはありません。

リテラルが種類を表す文字列でない `is-a` の claim は、どの行でも成り立たないため `defineStep` が拒否します。
また、`at` がなく、`view` が常に作る種類をリテラルで指定する claim も拒否されます。
`view: "text"` での `string` と `text`、`view: "lines"` や `view: "comma-list"` での `list` と `array` が該当します。
そのような claim は `view` が適用できた時点で必ず成り立ち、何も検査していないからです。
キャプチャの値は行ごとにしかわからないため、`{word}`、`{string}`、無名のキャプチャが、`is-a` の claim が読む素の文字列キーを未知の種類名で埋める行は、`nuka check` が `claim-kind-unknown` として報告します。

`fits-aria-snapshot` は、ページに表示される内容を役割と名前で記述できるようにし、文に書いていない要素は問わない比較です(「the room page shows the heading Room 7, and a Score button inside the form」)。
期待値は行が埋める文のキー(docstring か、1 行のツリーならキャプチャ)であり、ARIA スナップショット、つまり Playwright の `ariaSnapshot()` がページのアクセシビリティツリーについて出力する YAML として書きます。
実際の値は claim のパス上の値ではありません。
`observe` がそのキーにページかロケーターを返し、nukadoko は `observe` が戻った直後に、その値のクラスの `ariaSnapshot()` を通して ARIA スナップショットを取得します。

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

期待する ARIA スナップショットは、記述したものだけを問います。
その各ノードは、同じ役割で同じ名前の実際のノードに、どの深さにあっても合います。
名前のないノード(`- button`)は、どの名前にも合います。
ノードの子は、実際のノードの直接の子の中から、記述した順に(あいだにほかの子があってもかまわずに)探します。
ただし `/children: equal` の行がある場合はちょうどその子だけを求め、`/children: deep-equal` の行がある場合はノード配下のすべてがちょうどそのとおりであることを求めます。
テキストは、空白の連続をそれぞれ 1 つの空白に正規化したうえで等しいテキストに合います。
角括弧の状態(`[disabled]`、`[checked=mixed]`、`[expanded]`、`[invalid]`、`[level=2]`、`[pressed]`、`[selected]`)は、実際の行が出力する状態と同じでなければなりません。
`false` にした状態は、その状態を出力しない行で成り立ちます。
プロパティの行(`- /url: /help`)は、実際のプロパティと等しくなければなりません。
最上位に 2 つ以上の行がある場合は、それらをその順で子として含むどれか 1 つのノードに合います。
期待する ARIA スナップショットが合えば、claim は成り立ちます。
合わなければ、成り立たなかった claim の行には、何にも合わない最初の期待する行、それを探した実際のノード、およびもっとも近い実際のノード(異なる状態かプロパティを添えて)が示されます。

```text
... broken; expected line 2 (button "Submit") fits no child of form "Scores" (actual line 3); nearest: button "Skip" [disabled] (actual line 7)
```

期待する行の役割を持つノードがそこにないときは、期待する行が入るはずの位置にある実際の子が示されます。
前の兄弟が合った子と、次の兄弟が合った子(なければ親の末尾)のあいだにある子であり、修正すべき行はそのどれかだからです。
該当する子が 1 つならその行番号で(`; the child at that place is slider "Points": "50" (actual line 7)`)、複数あればその行の範囲で示されます。

```text
... broken; expected line 2 (spinbutton) fits no child of main (actual line 5), and no node there is a spinbutton; the 3 children at that place are actual lines 7 to 9
```

その行では、実際の側をページの先頭からではなく、合わなかった箇所が指す ARIA スナップショットの行として行番号付きで示します。
範囲は、前の兄弟が合った子(最初の子なら、期待する行を探した親ノード)から、もっとも近いノードまで、またはその位置にある子の末尾までの最大 12 行です(`"  - heading \"Alpha\" [level=2]\n ..." (lines 6 to 9 of ARIA snapshot of observe:page)`)。
record には ARIA スナップショット全体が `actual` として残るため、読み手はページ上にほかに何が表示されていたかも確認できます。
このテキストは nukadoko が取得したものであり、step のコードが生成したものではありません。
文字列や、同名の関数を備えただけの素のオブジェクトのように、クラスに `ariaSnapshot()` がない値では claim は成り立たず、その値の型が示されます(`observe:page is a string, and fits-aria-snapshot takes the ARIA snapshot of a locator or page that observe returns`)。
ブラウザが ARIA スナップショットを取得できなかったときは、claim は `unjudged` になり、ブラウザのメッセージの先頭行が示されます。
ページ自身のタイムアウト(step が別の値を設定しなければ 30 秒)までにどの要素にも一致しなかったロケーターや、2 つ以上の要素に一致したロケーターがこれに当たります。
step の締め切りは、`observe` と同様に ARIA スナップショットの取得にも適用されます。
poll の終了時刻に合わせたタイムアウトにはしませんでした。
終了間際では読み取りに数ミリ秒しか残らず、Playwright 1.61.1 では実際に存在する要素の ARIA スナップショットが 5 ms のタイムアウトで失敗したからです。

この形式で記述できても nukadoko が正確に判定できない記法は、該当する行と正しい書き方を示して拒否します。
スラッシュで囲んだ名前やテキスト(正規表現 pattern)、nukadoko が取得する ARIA スナップショットに出力されない `[active]` の状態、最上位で 1 つのノードの隣にありどのノードも表さないプロパティ、YAML が別の値として解釈するただのテキスト(`3.50` を 3.5 と読むもの、`null`、`true`)が該当します。
最後のものは、書いたとおりの文字列として示すには引用符で囲みます。
何も指定していない期待する ARIA スナップショット(コメントだけ、`- text: ""`、`/children` の行)はどのページにも合うため、claim は成り立ちません。
判定は両方の ARIA スナップショットを 1 度ずつ読みます。
3 つのページから切り出した 420 個の期待する ARIA スナップショットの判定には、およそ 100 ms かかりました。

実際の値が前の step の返した値(素の JSON であり、ページにはなり得ません)である `fits-aria-snapshot` の claim、`each` の中の claim、`view`、`at`、`count` を含む claim は、`defineStep` が拒否します。
リテラル、`{ from }`、`{ observe }` の期待値、`expected_view` を通して読む期待値、素の `z.string()` でない `args` のキーも拒否されます。
期待する ARIA スナップショットは行に書かれたテキストであり、プログラムが出力したものは実際の値をそのまま写したものかもしれないからです。
docstring とキャプチャは行ごとにしかわからないため、期待する ARIA スナップショットが読めない行(`claim-aria-snapshot-unreadable`)と何も指定しない行(`claim-aria-snapshot-names-nothing`)は `nuka check` が報告し、`--no-check` の run でも同じ理由でそれらの claim を成り立たないものにします。

どの比較の前でも、両辺は素の JSON でなければなりません。
素の JSON とは、`null`、真偽値、文字列、有限の数値(整数なら `Number.MAX_SAFE_INTEGER` 以下)、穴もほかのキーもない配列、プロトタイプが `Object.prototype` か `null` で自身のプロパティがすべて文字列キーの列挙可能なデータプロパティであるオブジェクトです。
それ以外(`Date`、`Map`、bigint、`NaN`、`undefined` の要素、getter、クラスのインスタンス、`Proxy`)では claim は `unjudged` になり、理由に値の種類と場所が示されます(`observe:when is a Date, which is not plain JSON, so the claim was not judged`)。
そのような値は、record 上の見た目と比較時の扱い(たとえば 2 つの `Date` は構造上つねに等しくなります)が異なるため、record が実際に比較した内容を示せず、受け入れ基準について何も判断できないからです。

JSON の型が異なる 2 つの値を比較すると claim は成り立たず、両方の型が示されます。
文字列が数値と等しくなることは、claim が意図する理由では起こり得ないからです。
期待する側が種類を指定する `is-a` と、フィールド名を指定する `lacks-field` は例外です。
ほとんどどの文字列も満たしてしまう期待するテキストでは、それがどこから来たかにかかわらず claim は成り立ちません。
`contains-text`、`starts-with-text`、`ends-with-text` では空白だけか空のテキスト、`matches` では空文字列に一致する pattern が該当します。
`has-fields` では、フィールドを 1 つも含まない期待するオブジェクトも、最上位でもどの深さでもすべてのオブジェクトに合うため同様に成り立ちません。
理由にはその場所が示されます(`has-fields has an expected object with no field at items.0, which every object holds`)。
`fits-text` では、`...` の行、`[..]`、名前付きの代わりの記号の外側に空白しかない期待するテキストも成り立ちません。

`matches` は正規表現を worker スレッドで評価します。
nukadoko はこのスレッドを、step の記録される操作の外で起動します。
正規表現の評価は実行中のスレッド上では中断できないため、worker がなければ、短いテキストに対して何分もバックトラックする pattern が締め切りや SIGTERM を越えて実行を止めていました。

判定全体は、claim ごとではなく step の締め切りで区切られます(締め切りのない step では、判定 1 回につき 10 秒)。
各 claim、`each` の各要素、各 pattern は、残りの時間からそれぞれ実行時間を使います。
pattern には残り時間をそのまま渡し、残り時間がないときに実行することはありません。
時間切れになってもまだ走っている pattern は止められ、その claim か要素はその理由付きで `unjudged` になります。
そのあと nukadoko は判定を中止し、たどり着かなかった各 claim と各要素も `unjudged` になります。
理由には、締め切りを過ぎたことと判定しなかった数が示されます(`the step's deadline passed, so nukadoko stopped judging: 400 of 400 items were not judged`)。
すでに判定した要素の中に成り立たないものがある `each` は、同じ理由付きで `broken` になります。
締め切りが過ぎたあとに worker を起動することはないため、400 要素の `each` 配下の遅い pattern で停止させる worker は、400 個ではなく 1 個だけです。

#### each

`{ actual, each: { where?, claims } }` は、配列のすべての要素に要素ごとの claim を適用します。
中のパスは要素からの相対パスであり、`actual` がない要素の claim は要素そのものを読みます。
`where` は claim を適用する要素を選びます。
配列が空のとき、または `where` が何も選ばないとき、claim は成り立ちません。
空集合に対する「すべての要素」は計測ではないからです。
配列でない値でも成り立ちません(`each reads an array, and the value is a string`)。
`nuka check` は、`view` なしで読む `from` の値に対する `each` について、数える claim と同じく、値を返す step の `returns` がそれを決して配列にならないものとしてパースする場合に `claim-not-an-array` を報告します。

`where` の claim と要素の claim は、一方が読むパスが、もう一方が読むパスの先頭になっているときに重なります。
読むパスは `actual` に `at` を続けたものです。
したがって、`{ actual: "a.b" }`、`{ actual: "a", at: "b" }`、`{ at: "a.b" }` は同じパスを読みます。
どちらかの側の `view` や `count` は同じ値を別の形で読むだけなので、両者を区別しません。
フィールド名がリテラルの `lacks-field` の claim は、そのパス配下の該当フィールドを読みます。
そのため `deleted_at` フィールドのない要素を選ぶ `where` の claim(`{ compare: "lacks-field", expected: { literal: "deleted_at" } }`)は、`deleted_at` や要素そのものに対する claim とは重なりますが、`status` に対する claim とは重なりません。
行が埋めるフィールド名は行に結び付くまでわからないため、そのような claim の場所はパスだけになります。
要素の claim と重なり、`equal`、`has-same-items`、`has-fields`、`lacks-field`、`fits-text`、`is-a`、`contains-text`、`starts-with-text`、`ends-with-text`、`matches`、`has-item` で比較する `where` の claim は、import 時に拒否されます。
要素の claim がこれから判定する値、またはその claim から区別できない一部で要素を選んでしまうため、「すべての要素」が「成り立つすべての要素」と読まれてしまうからです。

重なる `where` の claim が `greater-than`、`at-least`、`less-than`、`at-most`、`not-equal` で比較する場合は、手元の期待値をもとに実行時に判定します。
2 つが同じ値(同じパスと `view` で、両方とも数えるかどちらも数えず、`view` のあとでは `at` も同じ)を読み、`where` の claim が要素の claim を含意するときは、claim は成り立たず、両方が示されます。
「含意する」とは、同じ大小の向きで境界が同じかより厳しいこと、または同じ値に対する `not-equal` であることを指します。
大小比較は数値でだけ成り立ち、`not-equal` は期待値の JSON の型の値でだけ成り立ちます。
また、要素を比較できない `where` は claim を成り立たなくします。
そのため、その型だけを表す種類(`number`、`string` または `text`、`boolean`、`list` または `array`、`object`、`null`)に対する `is-a` の要素の claim も含意されます。
たとえば「10 を超える要素はどれも価格が数値である」は、価格が何であっても成り立ちます。
`defineStep` は、種類がリテラルのとき(`not-equal` ではその期待値もリテラルのとき)にそのような組を拒否し、残りは実行時に成り立たなくします。
「10 を超える要素はどれも 5 より高い」は、`each.where[0] selects the items whose price is greater-than 10, and every such item holds each.claims[0], greater-than 5, whatever the data, so the claim measures nothing` として成り立ちません。
それ以外の組はデータのとおりに判定します。
たとえば「10 を超える要素はどれも 100 以下である」は、要素の価格に応じて成り立つか成り立たないかが決まります。
ある要素をまったく比較できない `where` の claim(`undefined` の値、異なる 2 つの JSON の型)があると、claim 全体が成り立たず、その要素が示されます。
その要素を除外すると、「すべての要素」の対象が黙って狭まってしまうからです。

record には、宣言された `where` の claim と要素の claim(期待値を含む)、要素の総数、選ばれた要素数、および最大 20 件の要素の結果が保存されます。
結果は成り立たなかった要素から先に並びます。
各要素の結果には、`where` がその要素を選んだかどうか(`selected`)と、それを決めた `where` の claim の record が記録されます。
選ばれた要素には、要素の claim の record も含まれます。
成り立たなかった要素がオブジェクトなら `identity` も記録されます。
これは `id`、`name`、`key` のフィールドのうち、値が文字列か数値である最初のものを `{ "field", "value" }` の形で表したものです。
run サマリの行には、`where` の claim と要素の claim が比較方法と期待値とともに表示されます。
成り立たなかった `each` では、行の末尾に最初に成り立たなかった要素とその値が続きます(`; item 1 (name "caller"): "#2" (observe:calls.1.counter) equal "#1" (sentence:counter)`)。
nukadoko が判定できなかった `each` では、行の末尾に、選ばれた要素のうち最初に判定できなかったものと、その値、および理由が続きます。

#### observe

`observe(fixtures, args)` は省略できます。
前の step が値を返していないときに system を読み、claim が読むキーを含むオブジェクトを返します。
`fixture` の袋は step のものと同じなので(「Context API」を参照)、`request`、`page`、プロジェクトの fixture を使えます。
また、claim が期待値として指定するキー(文から来るものと `from` から来るもの)と、期待値を `observe` から取る claim の `actual` の先頭になっている `from` のキーを除き、すべての `args` キーのコピーを受け取ります。
後者の例は "the strict gate exits 4 when a section did not answer" であり、前の step が返した終了コードを、`observe` がレポートから導いた値と比べます。
前の step が返したパスなど `observe` に渡されるキーは入力です。
`observe` に渡されないキーは比較の相手です。
渡されないキーを読もうとすると throw し、型の効かない JavaScript の step ファイルにも同じ規則が働きます。
キーを渡さないことで、もう一方の辺の値が `observe` に漏れないようにします。
それでも `observe` が定数や自分で計算した値を返すことは止められず、record はそのような値を `measured: none` として示します(「record」を参照)。

`resultOf` は claim step の中では throw し、claim step の実行中にそれを呼ぶプロジェクトの fixture も throw します。
`observe` は system を読む関数です。
前の step の値が claim step に届くのは `from` を通したときだけであり、その場合は record に値の取得元の行が記録されます。
同じ値を `resultOf` で読むと、`observe:` というラベルが付いてしまいます。
claim step が始まる前に前の step の値を保持していたプロジェクトの fixture は nukadoko から見えず、その場合もラベルは `observe:` になります。

`observe` が受け取る `from` の値を、同じ step の期待値の `{ from }` も読んでいる claim step は、`nuka check` が `claim-compares-itself` として拒否します。
その値を含む親の値や、その値の中にある子の値を受け取る場合も同様です。
`observe` が入力をそのまま返せば、同じ値同士を比べることになるからです。
逆向きの形も同じように拒否されます。
つまり、実際の値が `from` の値で期待値が `{ observe }` の claim で、`observe` がその値を含む値か、その中にある値を含む別のキーを受け取る場合です。
実際の値のキー自体は `observe` に渡されないため、その値を受け渡せるのは 2 つ目の `from` のキーだけであり、この指摘を直すにはそのキーを `from` から外します。
実行時も同じ規則を適用するため、`--no-check` の run と `nuka do --use` も check と食い違いません。
`observe` が受け取った `args` のキーが、もう一方の辺の読む値、それを含む値、またはその中にある値のいずれかを読むとき、claim は成り立たず、理由にそのキーが示されます。
要素の claim が `observe` の値と比べ、かつ `observe` が配列そのものの場所を受け取っていた `each` は、各要素を判定する前に成り立たなくなります。

throw した `observe` は、その step をエラー付きで `unobserved` として記録し、claim を 1 つも判定しません。
これは成り立たなかった claim とは別の結果です。
`observe` 内で throw するガードは、成り立った claim や成り立たなかった claim ではなく、「計測しなかった」結果として見えます。
`unobserved` は、`observe` が throw したことだけを意味します。
`observe` の実行中、または poll の読み取りの途中で step の締め切りが過ぎた場合は `timeout` になり、各 claim は理由付きで `unjudged` になります。
締め切りは nukadoko の上限であって system の読み取りではないため、受け入れ基準について何も判断できないからです。
poll の record には締め切りまでに読んだ読み取りが残り、そのいずれかが値を読んでいれば `observation` は `observed` になります。
fixture の準備に失敗した場合はどの step とも同じく step 自身のエラーとなり、`observe` がない step が `unobserved` になることはありません。
`observe` が戻ったあとで nukadoko が claim を判定できない場合、その claim の `outcome` は理由付きで `unjudged` になり、step は `claim_broken` や claim のない step のエラーではなく `claim_unjudged` で失敗します。
受け入れ基準について何も判断できないからです。
これには、`matches` を評価する worker が停止したか起動できなかった場合(`--allow-worker` のない `node --permission` 環境など)、スナップショットを取れない値、判定途中で step の締め切りが過ぎた場合、および claim の判定中のその他の失敗が含まれます。

#### poll

`poll: { timeout_ms }` は、すべての claim が連続する 2 回の読み取りで成り立つか、タイムアウトを過ぎるまで、100 ミリ秒間隔で `observe` を再実行します。
そのあと最後の読み取りを 1 度だけ判定し、読み取りの回数とともに記録します。
成り立つ読み取りが 1 回だけでは足りません。
2 回の描画のあいだにあるページは、1 フレームだけ期待どおりの状態を見せることがあるからです。
`poll: false` の場合、または `poll` を省略した場合は 1 度だけ読みます。
前の step の値は読み取りのあいだに変わらないため、`poll` には `observe` が必要です。
タイムアウトは step の締め切りを超えられません。
step の締め切りは step が読み始めた時点で開始され、タイムアウトがそれを超える poll は、代わりに締め切りの 100 ミリ秒前で止まります。
そうすれば最後の読み取りを間に合わせて開始し、判定できます。
締め切りにぶつかった poll は、どの読み取りも判定されないまま終わります。
また、poll は自身のタイムアウトを越えて読むこともありません。
最後の読み取りはタイムアウトの 100 ミリ秒後ではなくタイムアウトの時点で来るため、締め切りの手前で空けた 100 ミリ秒は、その読み取りを判定するために残ります。

成り立つ claim の poll は 2 回の読み取りで止まりますが、成り立たない claim の poll はタイムアウトまで読み続けます。
そのため、成り立たない Then はタイムアウトの時間をまるごと費やします。
多くの Then は、一度到達すると変わらない状態を読みます。
読み込みを終えた画面がスライダーかスピンボタンを表示し、そのあとも表示し続けるような場合です。
`timeout_ms` の隣に `settled` を書くと、その状態を宣言して、その状態で成り立たなかった claim を待ち続けないよう poll に指示できます。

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
指定できる項目は `actual`、`view`、`at`、`count`、`compare`、`expected: { literal }` です。
`actual` は `observe` が返すキーであり、`from`、`events`、`files`、`args` のキーにはできません。
読み取りのあいだに変わりうるのは、読み直す値だけだからです。
`compare` は `equal`、`not-equal`、`contains-text`、`starts-with-text`、`ends-with-text`、`has-item`、`fits-aria-snapshot`、`is-a`、`greater-than`、`at-least`、`less-than`、`at-most` のいずれかです。
リテラルは step 自身の宣言であり、文に書かれている必要はありません。
落ち着きの条件は受け入れ基準ではなく、読み取りが最終状態になったタイミングを表すものだからです。
すべての落ち着きの条件がその読み取りで成り立つとき、読み取りは「落ち着いた」状態になります。
poll は、結果が一致する連続した 2 回の読み取りで止まります。
「一致する」とは、これまでどおり両方ですべての claim が成り立ったか、または両方が落ち着いていて claim が成り立たなかったかのどちらかです。
落ち着いた読み取りが 1 回だけでは足りません。
成り立つ読み取りが 1 回では足りないのと同じく、2 回の描画のあいだにあるページが 1 フレームだけある状態を見せることがあるからです。
そのあと最後の読み取りをいつもどおり 1 度だけ判定するため、claim は成り立ちません。
落ち着いた読み取りによって claim が成り立つことはありません。
すべての claim が成り立つ読み取りは、落ち着いていてもいなくてもこれまでどおり確認されます。
一度も成り立たない落ち着きの条件や、claim が成り立つ読み取りでだけ成り立つ落ち着きの条件は、poll の動きを変えません。
すべての claim が成り立つか、タイムアウトを過ぎるまで読み続けます。
`settled` を宣言しない step は、これまでとまったく同じように poll します。

失敗メッセージでは、`nuka run` が表示する最初の行の末尾に、poll が止まった理由が記載されます。
そのため、落ち着いた読み取りによる停止をタイムアウトと読み違えることはありません。

```text
claim broken: "spinbutton" (observe:control) equal "slider" (literal:slider); the poll stopped on reading 4, before its 5000 ms timeout, since readings 3 and 4 settled (screen equal "scoring")
claim broken: "spinbutton" (observe:control) equal "slider" (literal:slider); the poll read until its 5000 ms timeout, and no two consecutive readings settled (screen equal "scoring")
```

record には `settled` が残ります。
`conditions` には各条件が `nuka steps` と同じ形式で入り、読み取りが落ち着いたために poll が止まったときだけ `stop` が含まれます。
`stop` には、停止した読み取りの番号と、その時点で各条件が読んだ値(`actuals`、読み取りと同じ形式)が記録されます。
各読み取りには `settled` が含まれ、すべての落ち着きの条件がその読み取りで成り立ったかどうかを表します。
`nuka steps` は、各条件を claim の下に `settled: <condition>` として表示します。

`defineStep` は、どの読み取りでも常に同じ判定になる落ち着きの条件を拒否します。
具体的には、真偽値のリテラル(claim と同じく、コード内で下した判断になります)、数値以外のリテラルとの count や大小比較、中身のあるテキスト以外のリテラルとのテキスト比較、種類を表さない `is-a` のリテラルや `view` が常に作る種類、読めないかノードを 1 つも指定しない `fits-aria-snapshot` のリテラル、および `view`、`at`、`count` を付けた `fits-aria-snapshot` です。
そのような条件は一度も成り立たないため、poll を止めることがなく、そのことも通知されないからです。
step のすべての claim を同じ `actual`、`compare`、リテラルで並べた `settled` も拒否されます。
その場合、読み取りはすべての claim が成り立つときにしか落ち着かないため、poll を早める役に立たないからです。

`poll` は、直前の読み取りが成り立ったかどうかを `observe` に伝えます。
claim が成り立たないあいだだけ再実行するからです。
成り立つまで読み直す仕組みはどれもこの性質があり、呼び出し回数を数える `observe` はそれを利用して期待値へ近づく値を返せます。
そのため step record には読み取りの履歴(`readings`)が残ります。
各読み取りには、試行番号、時刻、すべての claim が成り立ったかどうか、各 claim の実際の値(`actuals`)または `observe` が throw した内容の先頭行が記録されます。
`settled` を宣言する step では、読み取りが落ち着いたかどうかも記録されます。
ページを読む step では、各ページが受け取っていたもの(`pages`、「ページが受け取っていたもの」を参照)も記録されます。
期待値も `observe` から来る場合は、各読み取りに各 claim の期待値(`expecteds`)も残ります。
`each` の claim では、宣言ごとの期待値がラベル付きで残ります。
変化していく値が期待値側にあることもあるからです。
各読み取りの値は、読んだ時点で取得したそれぞれのスナップショットです。
40 回までの poll は、すべての読み取りを残します。
それより長い poll では、最初の読み取り、最後の読み取り、そして内容(成り立ったかどうか、長い値を切り詰める前の完全な形で各 claim が読んだ値または `observe` が throw した内容、さらに `settled` と `pages`)が直前の読み取りと異なる読み取りを「変化点」として 38 個まで残します。
残す変化点は、最も早い 19 個と最も遅い 19 個です。
そのとき record には、残さなかった読み取りの数とそのうち変化点だった数(`readings_left_out: { readings, change_points }`)が記録され、試行番号の飛びから抜けた位置がわかります。
最初と最後の数回ではなく変化点を残すのは、候補ごとに同じ読み取りを繰り返して水増しする `observe` が、固定幅の窓から候補を押し出せてしまうからです。
40 という上限により、record が残す値は claim ごとに最大 40 個に収まります。
JSON にして 1024 バイトより長い値は、先頭部分とバイト数だけで残します。
読み手は、step ファイルを開かずに、期待値へ近づいていく値の変化を確認できます。

`observe` が `page`、`context`、`pageAs` の fixture に(直接またはプロジェクトの fixture を通して)届く claim step には、`nuka check` が `poll` の明示を求めます(`claim-poll-unstated`)。
書き方は `poll: { timeout_ms }` か `poll: false` です。
そのような step が 1 度だけ読むのか、ページが落ち着くまで読むのかは、step ファイル上で見える形で選ぶべきだからです。

#### ページが受け取っていたもの

ページを読む Then は自分ではリクエストを送らないため、自身の通信記録からは、ページが system のどの状態を表示していたかわかりません。
ページは system が返した内容を描画し、自分から再度取得しに行くこともよくあります。
たとえば、状態変更の通知を受けて、ページが `GET` のレスポンスを差し込むような場合です。
そのため、system がある run で `observe` が `page`、`context`、`pageAs` に届く claim step の record には、step が読んだ時点で開いていた各ページが system から何を受け取っていたかが記録されます。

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

- `pages` には、読み取りが終わったときにブラウザコンテキストが開いていたページごとに 1 つの要素が含まれます。
  既定のコンテキストが先で、そのあとに各 `pageAs` のコンテキストが開いた順に並びます。
  各要素には `as`(既定のコンテキストでは `null`)、`page`(そのコンテキストで開いているページ内での位置、1 始まり)、`url` が入ります。
  開いているページをすべて載せるのは、step のコードがどのページを読んだかを Playwright が通知せず、ページオブジェクトを包むと step が読むオブジェクトそのものが変わってしまうからです。
  読み手は `as` と `url` でページを突き合わせます。
- `last_response` は、読み取りが始まる前にページがレスポンスを受け取り終えていた、そのページの最新のリクエストです。
  1 つもなければ `null` です。
- `in_flight` は、読み取りのあいだのどこかでレスポンス待ちだった、そのページのすべてのリクエストです。
  読み取り開始時にレスポンスを受け取り終えていなかったものと、読み取り中にページが送信したものが含まれます。
  ここでの「読み取り」とは、`observe` の呼び出しと、そのあとに nukadoko が取得する ARIA スナップショットを指します。
- どちらも `page_requests` の添字であり、`page_requests` には参照された各リクエストが格納されます。
  各リクエストには、`method`、`url`、`trace_id` と `span_id`(リクエストに付いて出た `traceparent` を 1 回読んで得る 2 つの id で、付いていなかったときはどちらも `null`、record 出力時にまだ終わっていなかったときや Playwright が 500 ms 以内にヘッダを返さなかったときはどちらも省略)、`sent_at`、`finished_at`(レスポンスを受け取り終えていなかったとき、またはリクエストが失敗したときは `null`)、レスポンスなしで終わったときの `failed_at`、`sent_during`、`step` が記録されます。
- `sent_during` は、ページがリクエストを送信したときの境界であり、リクエストの行をその step の `http.jsonl` に入れるのと同じ規則で決まります。
  値は `this-step`、`earlier-step`(`step` にその step の `step_record_id`、`step`、`line` が入ります)、`hook`、`pause`(`nuka run --step` の一時停止)です。
  ページは step のためと同じくらい自律的にもリクエストを送るため、`sent_during` が表すのは送信されたタイミングであり、送信の契機ではありません。
- `span_id` は、1 つの step の trace id を共有するページのリクエストを見分けるためのものです。
  3 つのページが 1 つの step 内で同じ `GET` を送ると、プログラム側の 3 つのリクエスト行には 1 つの trace id と 3 つの span id が記録されます。
  ページの `http.jsonl` の行にも同じ `traceparent` が記録され(「Records」を参照)、それを出力するプログラムの行(たとえば実行イベントの `trace` フィールド)にも同じ値が入ります。
- step の `pages` は、claim を判定した読み取りについての記録です。
  1 度だけ読む step ではその読み取り、`poll` では最後の読み取りです。
  `poll` のときは各読み取りにも `pages` が記録され、`pages` が直前の読み取りと異なる読み取りは変化点になります(「poll」を参照)。

これは順序の計測であり、ページが何を描画したかの計測ではありません。
「読み取りが始まる前」とは、読み取り開始時点で、nukadoko がそのリクエストについて Playwright の `requestfinished` イベントを受け取っていたことを意味します。
読み取りがレスポンスの受け取り完了よりあとだったとしても、ページがその内容を反映して描画したとは限りません。
また、レスポンス待ちのリクエストがあったとしても、ページが古かったとは限りません。
Chromium 153.0.8010.12 と Playwright 1.61.1 で測ったところ、レスポンスから差し込まれたテキストを読んだ 300 回の読み取りのうち、そのレスポンスの `requestfinished` イベントより前に来たものは 1 つもありませんでした。
これによって結果が変わることはなく、各 claim はこれまでどおり判定されます。
ただ、レスポンス待ちのリクエストがある読み取りで成り立った claim は、画面が変わる直前のページで成り立った可能性があります。
そのため run サマリは、その Then の項目に、該当するリクエストをすべて記載します。

```text
- `features/room.feature:10` the room shows "ready", read with a request in flight (GET http://localhost:43223/state?hold=1500 on page 1, sent during the step at line 9)
```

集計対象のリクエストは、system のオリジン(`localhost` の system では、同じポートの `localhost` 配下の名前も含む)へのページの document、`fetch` 呼び出し、XMLHttpRequest であり、nukadoko が `traceparent` を付ける種類です。
EventSource は対象外です。
そのレスポンスは開いたままのストリームなので、どの読み取りでも常にレスポンス待ちになってしまうからです。
WebSocket は数えるべきリクエストを送らず、service worker のリクエストはどのページにも属しません。
順序は Playwright の `request`、`requestfinished`、`requestfailed` イベントから取得します。
これらのイベントはどのエンジンでも送られるため、Firefox や WebKit のページにも `pages` が記録されます。
ただしリクエストに `traceparent` が付かずに出るため、`trace_id` と `span_id` は `null` になります。
Chromium なら `traceparent` を付ける DevTools のセッションから同じ順序を得ることもできます。
しかし、2 つ目のセッションで Chromium に Network イベントを求めると、200 枚の画像を読み込み 50 回 fetch するページが、414 ms ではなく 457 ms かかりました(それぞれ 6 回の中央値)。
2 つの id は、リクエスト終了後に取得します。
レスポンス待ちのリクエスト 10 個のうち 4 個では、Playwright が 1 秒以内に応答しませんでした。
system のない run には `pages` は記録されません。

`nuka check` はこれについて何も報告しません。
step が読む時点でリクエストがレスポンス待ちかどうかは実行時のタイミング次第であり、step ファイルの事実から 1 通りに決められることではないからです。

#### ページが見せていたもの

claim が成り立つか成り立たないかは `observe` が返した値で決まり、record にはその値が残ります。
断定をレビューする人は、その値の周辺でページに表示されていた内容も確認したくなります。
画面のほかの部分、バナー、スピナー、数えた項目の隣の項目などです。
これまで scenario に残るスクリーンショットは、scenario 終了時に撮る `final.png` だけでした。
自律的に変化するページでは、終了時点には別の状態になっていることがあります。
実際に測った run では、ある Then はバッジが "Saving..." と読めたことで成り立ちましたが、`final.png` には 400 ms 後に "Saved" に変わった同じバッジが写っていました。
画像が、隣に並ぶ断定と食い違ってしまっていたのです。

そのため、`observe` が `page`、`context`、`pageAs` に届く claim step では、claim を判定した読み取り(`poll` では最後の読み取り)の直後かつ claim を判定する前に、開いている各ページのビューを取得し、`judged_view` として残します。

```json
"judged_view": {
  "pages": [
    { "as": null, "page": 1, "url": "http://localhost:44935/", "title": "Cart",
      "screenshot": { "file": "judged/page.png", "after_reading_ms": 39 },
      "aria": { "file": "judged/page.aria.yml", "after_reading_ms": 44 } }
  ]
}
```

- `pages` には、ブラウザコンテキストが開いているすべてのページを、`pages` と同じ順で並べます(「ページが受け取っていたもの」を参照)。
  各要素には `as`、`page`、`url`、`title`(ページが時間内に返さなかったときは `null`)が入ります。
  URL、`title`、ARIA スナップショットは redact し、スクリーンショットは secret を表示している部分を覆います。
  この扱いは walk の一時停止時のビューと同じです(「人と一緒の walk」を参照)。
- `screenshot` はビューポートのスクリーンショット、`aria` はページの ARIA スナップショットです。
  どちらも step record のディレクトリ配下の `judged/` に保存するファイルで、名前は `page.png`、`page.aria.yml`、`page-2.png`、`pageAs` のコンテキストでは `page.<name>.png` です。
  取得に失敗したとき、または 5 秒以内に終わらなかったときは `null` になります。
  secret を表示している部分が時間内に見つからなかったときも、スクリーンショットは `null` になります。
- `after_reading_ms` は、読み取りが終わってからブラウザがそのファイルを返すまでのミリ秒です。
  ビューは読み取りの最中ではなくあとに取得するため、変化し続けるページはよりあとの状態を見せることがあります。
  各ファイルには、読み取りからどれだけ経過していたかが記録されます。
  どのページの ARIA スナップショットよりも先に、すべてのページのスクリーンショットを取得します。
  人が最初に開くのはスクリーンショットであり、取得を 1 つ重ねるごとに次の取得が読み取りから遠ざかるからです。
  測った run では、スクリーンショットは読み取りの 39 から 59 ms あと、ARIA スナップショットはさらにその 4 から 9 ms あとでした。
- `aria_in_claims: true` は、step の claim が ARIA スナップショットを比較した(`fits-aria-snapshot`)ことを示します。
  その claim には、読み取りの中で取得し判定に用いた ARIA スナップショットがすでに含まれています。
  そのためビューでは 2 つ目を取得せず、各ページの `aria` は `null` になります。

ビューは claim の隣に並べる証拠であり、claim の判定対象ではありません。
claim はこれまでどおり読み取りで判定され、ビューを取得できなかったときは `judged_view` が省略されるだけで、結果は変わりません。
ビューの取得処理は step の trace のチャンク内で、`nukadoko: view of the judged reading` という名前の trace グループの中で実行されます。
そのため trace viewer では分けて表示され、step record の `actions` からもそのグループが除外されます。
これらは nukadoko 自身の呼び出しであり、step の呼び出しではないからです。
ページを読まない Then や、読み取りが終わらなかった Then にはビューがありません。
ページを読まない Then には、`observe` が読んだレスポンスを記録したその step の `http.jsonl` があり、run サマリは代わりにそちらへリンクします。
`nuka do` も同じようにビューを残します。

ビューの取得には時間と容量がかかります。
ページを読む Then 1 つあたり 50 から 100 ms、単純なページの 1280x720 のスクリーンショットで約 10 KB です。
config の `judgedView: false` でビューの取得を無効にできます(「Environment、secret」を参照)。

`final.png`(「Records」を参照)は scenario の終了時、ブラウザコンテキストを閉じるときに撮るものです。
Then が判定した瞬間の画像ではありません。
レビューする人は、断定を `judged_view` と突き合わせます。

#### 自分自身との比較

`nuka check` は、結び付いた claim の両辺の取得元(文のキー、値を返した行とパス、`observe` のパス)を解決します。
場所とは、その取得元と完全なパスを指します。
`view`、`at`、`count` もパスの一部として数え、配列のインデックスもほかのキーと同じパス要素として扱います。
そのため `actual: "r", at: "count"` と `expected: { from: "r.count" }` は同じ場所を読みます。
`each` 配下の要素の claim は、配列の任意の要素の中の場所を読みます。
両辺が確実に同じ場所になる claim は、`claim-compares-itself` として報告されます。
そのような claim は、振る舞いがどうであっても成り立つからです。
任意の要素と固定の 1 インデックスのように、同じかどうか確実には決まらない場合は何も報告しません。
実行時には値を手にしたうえで、要素ごとに 2 つの場所をもう一度比べ、両辺が同じ場所を読む claim を理由付きで成り立たないものにします。

check が見るのは場所であり、値ではありません。
常に同じ値になる 2 つの別の場所(1 つの対象を 2 回読む `observe` や定数)は check を通過しますが、record にそれが表示されるため、読み手が判断できます。

#### mutates

claim step は、構造上 `mutates: false` です。
操作がないため、`defineStep` は claim step の `mutates` キーを拒否し、record には `false` が記録されます。
これは、置き換えられた `then-mutates` 警告の理由を覆すものではありません。
その警告は、状態を変える文が Then の位置にあると位置とのあいだに緊張関係が生じ、どちらが誤りかを人が決める必要がある、と指摘していました。
その緊張関係はいまもあり、解決方針も同じです。
操作を表す文は、When の位置に置いた実行用の step に属します。
変わったのは、その問いが step ファイルの事実(step が `run` と `claims` のどちらを宣言しているか)になったことです。
そのため `nuka check` は、Then の位置にある実行用の step を、信頼するしかない宣言に対する警告ではなく、確定したエラー `then-without-claims` として報告します。
書き込みを行う `observe` も隠れません。
step record は、ほかの step の書き込みと同じようにそれを計測します(「Records」を参照)。
そのため read-only の environment(`policy: "read-only"`)が claim step を拒否することはありません。
その `observe` は、`mutates: false` を宣言する step と同じくその policy の下で動き、届いたすべての request、プロセス、ファイルが step record に残ります。
`observe` を「書き込みをしていそうに見える」という理由で拒否するには、HTTP メソッドを書き込みの代わりとして使う必要がありますが、このツールではメソッドで宣言を覆すことを認めていません。

#### claim を置ける位置

- `then-without-claims`(エラー): Then の位置(`Then`、および `Then` のあとの `And` と `But`)にある feature 行が、実行用の型付き step に結び付いています。
  値を読むだけ、または記録するだけの step は、Given か When に属します。
- `claims-outside-then`(エラー): claim step が Given か When の位置、または Gherkin が位置を与えない `*` の行に結び付いています。
  判定を行うのは Then だけなので、それ以外の場所で成り立たない claim は、失敗した受け入れ基準ではなく壊れた準備処理として読まれてしまいます。
- `scenario-without-then`(警告): scenario がどの claim も判定しません。
  Then がないか(`*` の行だけの scenario を含みます)、どの Then の行も claim step に結び付いていません。
  流れを動かすだけの scenario が作者の意図どおりのこともあるため警告のままですが、実行時には記録されます。
  `run.json` のその scenario の要素に何で判定したか(`judged_by`)が記録され、run サマリでは「What this run does not show」の `no-claim` の要素として並びます。
  run はそれを行の結び付きではなく、実際に何を判定したかで決めます。
  そのため、Then の claim step が動かなかった、何も観測できなかった、あるいはほかの理由でどの claim も判定しなかった scenario もここに並びます。

compat step は、これら 2 つのエラーコードの対象外です。
compat step は移行の扉であり(docs/typescript/doors.ja.md の「Compat steps(移行の扉)」を参照)、claim を宣言できません。
そのため compat の Then は compat の Then のままであり、これまでどおり `then-compat-step` 警告が報告されます。
それを型付き step へ移すときは、その claim を書くことになります。

#### record

claim step の record には、次の固有のフィールドがあります(「Records」を参照)。

- `claims`: step が宣言した順の各 claim です。
  比較の項目には次のフィールドが記録されます。
  `actual`(`view`、`at`、`count` を適用したあとの値であり、その場所に何もなかったときやスナップショットを取れなかった値のときは省略され、実行イベントの数では 1 つの数のときはその数、範囲のときは代わりに `actual_range` が入り、どちらにも数えた行の `counted` が付きます)、`actual_from`、claim が指定しているときの `view`、`at`、`count`、`compare`、`expected`(同じ条件で省略されます)、`expected_from`、claim が指定しているときの `expected_view`、`expected_text`、`outcome`(`held`、`broken`、`unobserved`、`unjudged`、または値を読んだ `judged-as` の claim では `for-judgment` となり `run.json` に `value_digest` が付きます、「判断」を参照)、`reason`、`measured`、および期待値が `from` か `observe` から来たときの `expected_measured` です。
  `reason` は、比較そのもの以外の理由で成り立たなかったときか、nukadoko が判定できなかったときに記録されます。
  前者の例は `undefined` の値、異なる 2 つの JSON の型、どの文字列も満たす期待するテキスト、適用できなかった `view`、同じ辺同士を比べる指定、どの claim も読まない行内の値です。
  後者の例は素の JSON でない値、`Proxy`、深すぎる入れ子、`observe` がコピーとして受け取れなかった入力、`args` スキーマが変えた値、parameter type の transformer が書き換えた値、読み取りの途中で過ぎた step の締め切りです。
  `each` の claim には、`actual_from`、`each` の宣言(それぞれ同じ条件で `expected_measured` が付きます)、件数(配列を読んだときは、何が claim を終わらせても `items` に配列の長さが入ります)、要素ごとの結果、および同じ `outcome`、`reason`、`measured` が記録されます。
- `observation`: step が値を読めたときは `observed`、読めなかったときは `unobserved` です。
  読めなかったときは、step の `error` に理由が記録されます。
- `attempts`: step が値を読んだ回数です。
  `observe` の呼び出しを 1 回ずつ数え、`observe` がない step は `from` の値を 1 度だけ読みます。
  何も読まなかった step(`observe` が一度も動かなかったか、nukadoko が先に判定を断った step)では `0` が記録されます。
- `readings`: poll するときだけ記録される、step が残した読み取りです(「poll」を参照)。
  すべてを残さなかったときは `readings_left_out` も付きます。
- `settled`: `settled` を宣言する `poll` のときだけ記録される、`conditions` と、読み取りが落ち着いて poll が止まったときの `stop` です(「poll」を参照)。
- `pages` と `page_requests`: system がある run で、`observe` が `page`、`context`、`pageAs` に届く step に記録されます。
  claim を判定した読み取りで、開いていた各ページが system から受け取っていたものです(「ページが受け取っていたもの」を参照)。
- `judged_view`: `observe` が `page`、`context`、`pageAs` に届く step に記録されます。
  その読み取りの直後に開いていた各ページが見せていたもの(スクリーンショットと ARIA スナップショット)と、各ファイルを読み取りのどれだけあとに取得したかが入ります(「ページが見せていたもの」を参照)。
- `events_read`: `events` を指定した step にだけ記録される、各キーにおける前の step の実行イベントの読みです(「実行イベントの数についての claim」を参照)。

`measured` には、生の実際の値と内容が等しい記録済みチャネルが入ります。
ここでいう「生の実際の値」とは、`actual` が読む場所の値のうち、`view` とそのあとの `at` を通す前、かつ `count` の前のものです(`view` のない `at` は場所の一部です)。
そのため数える claim では、リストを保持していたチャネルが記録されます。
形式は `{ "step_record_id", "channel" }` で、`channel` はその step record 内のパスです。
具体的には、プロセスの `observed.processes[0].stdout`、`.stderr`、`.exit_code`、レスポンスの `http.jsonl[1].response_body`、`.status`、変わったファイルの `observed.files[0].content` です。
終了コードとステータスは数値とだけ一致し、ステータス 0(レスポンスのない request)はチャネルになりません。
同じ record の別のチャネルにも同じ数値があるときは、どのチャネルも記録されません。
別のチャネルとは、同じ値の 2 つ目の終了コードやステータス、またはテキスト内に単独で書かれた数値(終了コード 1 の隣の JSON レポートにある `"line":1` など)です。
内容だけではどれが値の取得元かを判別できず、誤っているかもしれない取得元より `null` のほうが嘘をつかないからです。
同じ record のテキストチャネルが切り詰められている、テキストではない、または読まれていないあいだは、どの値にもチャネルは記録されません。
そのチャネルの中身が不明で、そこが取得元の可能性があるからです。
`from` の値を読む claim は値を返した step の record だけを探し、`observe` を読む claim は claim step 自身の record だけを探します。
一致する値が入っているチャネルがないときは `null` です。
これは値の取得元に関する情報であり、claim の合否条件になることはありません。
一致は内容だけで決まります。
`measured` が示すのはあるチャネルに同じ値が入っていることであり、`observe` が実際にそこから読んだことではありません。
`observe` が自身のプロセスに出力させた定数や、そのようなプロセスの出力と偶然等しい定数でも、同じようにそのチャネルが記録されます。
どちらだったかは、step record のコマンドラインから判断できます。
`files` のキーに対する claim は、この一致ルールの例外です。
nukadoko が一覧を producer のプロセスから作ったため、`measured` には一覧を読んだ場所が記録され(「前の step が変えたファイル」を参照)、一覧を作らなかったときは `null` になります。

`measured: null` は定数を表すときの姿です。
step のコードが生成した値や計算した値は、どのチャネルにもありません。
チャネルは丸ごとでしか一致しないため、チャネルの一部だけを使った値も同じ姿になります。
たとえば JSON のレスポンス本文から取り出したタイトルや、プログラム出力の 1 行も `null` になります。
したがって、`null` は claim が空であることを意味しません。
どこを確認すべきかを読み手に伝える情報であり、run サマリでは各 claim の行に `measured: none`、または `measured: <channel>`(別の step のチャネルなら `of <step record id>` 付き)として出力されます。
`fits-aria-snapshot` の claim の実際の値は nukadoko が取得した ARIA スナップショットであり、記録されたどのチャネルにも含まれないため、`measured` は同じく `null` です。
nukadoko が取得したことは、そのラベル `ARIA snapshot of observe:<path>` が示します。

`expected_measured` は、`from`(値を返した step の record)か `observe`(claim step 自身の record)から来た期待値に対して、同じ探索を行った結果です。
文に書かれた値やリテラルは feature 側にあるため、`expected_measured` は省略されます。
この探索では `measured` に記録されたチャネルを除外します。
両辺が 1 つのチャネルを指す claim は、同じチャネル同士を比較することになるからです。
`expected_measured: null` は、期待値側の定数を表す姿です。
計測した終了コードの隣に `wanted: 0` を返す When の step は、プログラムが実際に 0 で終了していても、どのチャネルにもない期待値を Then に渡すことになります。
run サマリでは `measured` のあとに `expected measured: none` または `expected measured: <channel>` として出力され、`each` では宣言が併記されます(`expected measured: claims[0] none`)。

成り立たなかった claim は、`error.kind` が `claim_broken` の失敗として step を落とし、メッセージにその claim が表示されます。

```text
claim broken: "food: 5.5\nrent: 100" (from:run-tally@16.stdout as text) equal "food: 5.5\nrent: 101" (sentence:expected); first difference at line 2: actual "rent: 100", expected "rent: 101"
```

複数行のテキスト、長すぎて全体を示せないテキスト、または 2 つの配列やオブジェクトに対する `equal` が成り立たないときは、行の末尾に 2 つの値が最初に異なる場所が示されます。
テキストなら行や文字の位置、配列やオブジェクトの中ならキーとインデックスのパス、および両辺の値が続きます。
成り立たなかった `has-fields` の行も同じように、合わない最初の期待するフィールドで終わります。
そのパスと両辺の値が続き、実際のオブジェクトにないフィールドは `nothing`、長さの違う配列は両方の要素数で示されます(`; first field that does not fit at tags: actual 2 items, expected 1 item`)。
成り立たなかった `lacks-field` の行は、オブジェクトに含まれるフィールドとその値で終わります(`; field "password" is present and holds null`)。
成り立たなかった `has-same-items` の行は、2 つの配列に共通しない要素で終わり、要素はこの比較と同じ規則で組にされます。
どの実際の要素とも組にならない期待する要素は `missing`、どの期待する要素とも組にならない実際の要素は `extra` です。
それぞれの件数、最初の 3 要素の値と各側での番号、および残りの件数が示されます(`; 1 actual item is extra: ["4","chair","2"] (item 3)`)。
要素が挿入または削除された 2 つの配列に対する `equal` が成り立たない場合は、最初に異なる場所の代わりに、順序を保って共通しない要素が示されます。
挿入された要素のあとの要素は、位置で見るとすべてずれてしまうからです。
行の計算では、等しい要素を順序どおりにできるだけ長く残すため、挿入された要素は 1 つの `extra` として現れます。
残した 2 つの要素のあいだで、両側に同じ数の要素がある区間には、その位置で変わった要素があります。
行にはその件数と、最初の 1 つの番号、期待値側の番号(異なる場合)、最初に異なる場所が続きます。
それ以外の区間には `missing` と `extra` の要素があり、`has-same-items` と同じ形式で示されます(`; 1 actual item is extra: ["4","chair","2"] (item 1); item 4 (expected item 3) changed at 2: actual "2", expected "1"`)。
同じ位置で変わった要素だけが異なる 2 つの配列では、フィールドを示す「最初に異なる場所」がそのまま表示されます。
同じ要素を別の順序で含む 2 つの配列では、最初に異なる場所の前にその旨が記載されます(`; the same items in another order, first difference at 0: actual "b", expected "a"`)。
先頭と末尾で同じ位置どうし等しい要素を除いた部分が、25 万を超える要素の組になる 2 つの配列では、これらを省略して以前と同じ内容を出力します。
`equal` では最初に異なる場所で終わり、`has-same-items` では何も続きません。
成り立たなかった `fits-text` の行は、期待するテキストがどこまで合ったかと、そのあと何にも合わない最初の期待する行で終わり、停止位置の実際の行が続きます。
実際のテキストの末尾を越えたときは `nothing` と表示されます。
期待する行がすべて合ったときは、余った最初の実際の行が示されます(`; expected lines 1 to 2 fit, and expected line 3 fits nothing from actual line 2: actual "wrote dist/a.js", expected "wrote dist/c.js"`)。
あるいは、テキストを成り立たなくさせた最初の 2 つの名前付きの代わりの記号が、それぞれ読んだテキストと実際の行番号とともに示されます(`; every expected line fits, but [..:run] reads "r1" and then "r2" in actual lines 1 and 4: actual "created run r1 at 12:00", then "finished run r2"`、または `[..:old] and [..:new] both read "r1"`)。
成り立たない claim ごとに 1 行出力され、`each` ではその下の行に最初に成り立たなかった要素が続きます。
nukadoko が判定できなかった `each` では、最初に判定できなかった要素が続きます。
その要素は番号と、あれば `identity` で示されます。
nukadoko が判定できなかった claim は、代わりに `claim_unjudged` で step を落とし、その行は `claim unjudged:` で始まります。
run サマリは、すべての Then のすべての claim を「Claims」の下に 1 行ずつ、同じ文言に成否を添えて並べます。

Allure results は、各 claim をその step の子 step として表示します。
名前は同じ行であり、成り立ったときは `passed`、成り立たなかったときは `failed`、step が何も観測しなかったときや nukadoko が判定できなかったときは `broken` です。
値とその取得元はパラメータになります(「Allure results」を参照)。
cucumber-messages のストリームは、claim を `claims.json`(メディアタイプ `application/vnd.nukadoko.claims+json`)として step に添付します。
成り立たない claim がある step の結果には、同じメッセージを備えた、型が `nukadoko.ClaimBroken` の `exception` が含まれます(「Messages stream」を参照)。

`nuka do` も claim step を同じように実行します。
値を読み、すべての claim を判定し、同じ record を出力します。

### キーワードの意味論

Gherkin のキーワードが事実を表せるのは、nukadoko が **`mutates` の宣言**を信頼しているためです。
ツールは実行結果からこの事実を再導出したり、矛盾する宣言を上書きしたりしません。
実際のスイートでは、次の層が必要になります。
同じ文が Action と Outcome の両方の位置に正しく現れることがあります。
スイートでは、`Then` のあとに `And` で操作を連ねることもよくあります。
任意のコマンドをラップする step には、すべての出現箇所に当てはまる 1 つの正確な `mutates` 値を定められません。
したがって、step ごとの boolean では出現箇所ごとの事実を記述できません。

- `mutates` は step の**宣言された意図**を表します。
  デフォルトは `true` であり、読み取り専用の step は `false` を宣言します。
  claim step は構造上 `false` です(「Claims」を参照)。
- **静的解析では**、位置を `mutates` ではなく step の種別で確かめます。
  Then は claim step に結び付き、claim step は Then の位置にだけ置けます(`then-without-claims` と `claims-outside-then`、いずれもエラー)。
  step が実行用か claim 宣言用かは step ファイルに書かれた事実なので、このチェックは信頼を前提とした宣言を必要としません。
  Then の位置で `mutates` を読んでいた `then-mutates` 警告はなくなりました。
  そこにある実行用の step はすべてエラーとして報告されるからです。
  その理由がいまも成り立つ背景は「Claims」で説明しています。
- **読み取り専用の environment は、宣言上 mutate する step を実行前に拒否します。**
  この規則は、`call` を経由して到達した part にも適用されます(「Parts」を参照)。
  宣言が実行をゲートする箇所はここだけです。
- **実行時には**、step record に実行内容が、ツールが正確に計測できる範囲で保存されます(「Records」を参照)。
  書き込みについての断定は保存されません。
  保存された内容は、読み取り専用 environment のポリシーを決めません。
  nukadoko は、step record に何が記録されていても `mutates: false` を信頼します。
- Gherkin は、`And` または `But` の step を、直前の主要キーワード(Given、When、Then)の pickle step type で分類します。
  この挙動は Gherkin の pickle コンパイラが定義しています。
  したがって、`Then` のあとに `And` で書いた操作は Then の位置にあり、そこに実行用の step を置くと `then-without-claims` になります。
  claim のあとに続く操作は、新しい `When` の下に書いてください。
  `*` の行には位置がまったくないため、そこに claim step を置くと `claims-outside-then` になります。
- 計測では、この事実を決められません。
  HTTP メソッドは、書き込みの意味論そのものではなく、そのプロキシにすぎません。
  GraphQL、RPC-over-POST、多くのベンダー query API は、意味的に純粋な読み取りに POST を使いますし、サーバは GET で状態を変えることもあります。
  呼び出しがサーバの状態を変えるかどうかは、外部システムが定義します。
  nukadoko が観測するのは、その下にある HTTP レイヤだけです。
  各プロトコルは、読み取りと書き込みを区別するために異なるデータを使います。
  たとえば、GraphQL body の `query` や `mutation`、RPC のメソッド名、ベンダーの path 規約などです。
  汎用の機械的な規則では、この区別を判断できません。
  そのため設計規則は、「正確に計測できるものを計測し、計測できないものにはそうと印を付け、メソッドから書き込みを推測しない」というものです。
  step record に残るのは、step が送ったものと受け取ったものだけです。
  サーバの状態が変わったかどうかは記録されません。
- 読み手は実行後に step record を使って、誤った宣言を反証できます。
  この境界が、mutation の意味論に対するツールの権限の終わりです。
- nukadoko は、リクエストについて計測した内容からこの比較を行いません。
  `nuka run`、`nuka check`、run サマリは、リクエストのメソッドと宣言が矛盾すると主張しません。
  もし主張すれば、HTTP メソッドのプロキシを確定した事実として扱うことになってしまいます。
  そうなると、GraphQL の読み取り、RPC-over-POST の読み取り、ベンダー API の POST による読み取りが、すべて偽陽性として報告されます。
  同じ理由で、nukadoko は実行時に mutation の意味論を強制しません。
  pull request をレビューする人が、宣言と step record を並べて読みます。
- nukadoko が行う唯一の比較は、プログラム自身が報告した内容との比較です。
  状態を持つテーブル(「一覧」を参照)に対する変更が永続化した `db` の実行イベントは、プロキシではなくプログラム自身による書き込みの記録です。
  そのため `nuka run` は、それを `mutates: false` を宣言した step と並べ、注記 `undeclared-write` として出力します。
  注記は何も決定しません。
  step はそのまま実行され、そのセルは成否を保ち、読み取り専用の environment は引き続き宣言を信頼します。
  宣言とプログラムのどちらが誤っているかは、人が判断します。
- Compat(型のない)step には `mutates` の宣言がなく(docs/typescript/doors.ja.md の「Compat steps(移行の扉)」を参照)、claim も宣言できません。
  `nuka check` の `then-compat-step` 警告は、compat step が Then の位置に結び付けられたときに、このカバレッジの欠落を示します。
  nukadoko には、そのような step が何を判定するのかが見えません。
  実行時の観測では他の step と同じ計測結果が記録されますが、それが何かをゲートすることはありません。

## テスト対象のプログラム

受け入れ基準は `nukadoko.config.ts` に定義します。
feature、step、fixture、parameter type、secret がこれにあたります。
テスト対象のプログラムも、同じファイルに `program` として記述します。
`program` はプログラムの構成を返す関数です。
戻り値には、build 方法、状態の準備方法、起動方法または接続先、プロセスに渡す環境変数を指定します。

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
プログラムは実装コードと連動して変わるのに対し、run は commit をまたいで受け入れ基準を比較するからです(`nuka run --base`、「断定」を参照)。
run が比較する対応づけは、`program` を除いた config です。
プログラムの build 方法を変えても、受け入れ基準が変わることにはなりません。
nukadoko は `program` の定義を build 対象の tree から読み込みます。
run を始めた tree に加え、`--base` 指定時は base の tree からも読み込み、基点のコードは基点の config に記述された `program` で build します。

`program` を記述していない config では、起動するプログラムはありません。
この場合 run は system を起動せず、`run.json` の `systems` は `[]` に、各 step record の `system_name` は `null` になります。
`runCommand` でコマンドを実行する CLI ツールであれば、これが適切な構成です。
step が git の追跡対象ファイルだけを実行する限り、追加の設定は不要です。
ただし `--base` 指定時の base と old の tree には、git が無視するファイルが含まれません。
そのため、`dist/cli.js` のような build 出力や `<root>/node_modules` を組み立てて参照するパスを step が実行すると、ファイルが見つからずにその system で失敗します。
そのセルは製品側の結果のように見えてしまいます。
そのようなプロジェクトでは、`build` で各 tree に出力を生成する `program` を設定してください(`build: ["npm run build"]`、`serve` なし)。
step ファイルがその build 出力を import している場合は、`nuka run` の実行前に head でも build しておく必要があります。
run 前のチェックは、どの build よりも先に head の step ファイルを読み込むためです。
なお、パッケージのコマンドを実行する step は、両方の tree を配下に置く head のルートからそのコマンドを解決します。

### フィールド

| フィールド | 中身 |
| --- | --- |
| `build` | run ごと、tree ごとに 1 回、どの system よりも前に、tree のルートで実行するコマンド(`npm run build`、`bundle install`、`go build ./...`) |
| `prepare` | system ごとに 1 回、tree のルートで、system の env を適用して実行するコマンド(`bin/rails db:prepare`) |
| `serve` | `{ command, port, ready, timeout_ms }`。nukadoko が起動し、待ち、停止するサーバ(下記) |
| `url` | nukadoko が起動しないプログラムの `http:` または `https:` の URL、あるいはそれを返す system の関数(下記) |
| `env` | system のプロセスと step のプロセスが受け取る環境変数。プレースホルダーを使用可能(下記) |
| `lists` | `{ routes, flags }`。プログラムにある箇所の種類ごとに 1 つ指定するコマンドで、箇所ごとに 1 つの JSON オブジェクトを出力する。nukadoko が起動し、イベントのファイルがある system で読み込む(「一覧」を参照) |
| `setup` | `(system) => unknown`。`serve` が応答したあと、最初の scenario の前に system ごとに 1 回実行し、テストのテナント作成、データ準備、フラグ切り替えなどを行う。`system` は `{ name, root, dir, signal, url, port, env, services, conditions }` で、戻り値は `setupResult` fixture としてすべての step に渡される(「Steps reach(step が届く範囲)」を参照)。専用の持ち時間を指定するには `{ run, timeout_ms }` とする(下記) |
| `environments` | 上記のどのフィールドも上書きできる名前付きの設定。加えて `policy`、`envFiles`、`version`、`conditions` を指定可能(下記) |
| `defaultEnvironments` | `--env` を指定しない run が起動する environment の順序付きリスト。`environments` の名前か `default` を指定(下記) |
| `services` | プログラムのサービスを名前で並べた定義。各サービスに独自の `build`、`prepare`、`serve` か `url`、`env`、`lists`、`root`、`external` を設定可能(「サービス」を参照) |
| `primary` | step の接続先になるサービス。`services` に 2 つ以上定義する場合は必須(「サービス」を参照) |
| `stepsReach` | `"url"` か `"any"`。既定は `"any"`。scenario と一緒に走るコードがプログラムのどこまで届いてよいかを宣言(「Steps reach(step が届く範囲)」を参照) |

`serve` と `url` はプログラムへの接続方法の二択なので、両方指定すると拒否されます。
どちらも指定しないプログラムも有効です。
その場合、system は `build` と `prepare` を実行し、URL を割り当てられません。
`build` の生成物を step が実行するツール向けの構成です。

コマンドは argv の配列か、空白区切りの文字列で指定します。
どちらもシェルを介さず、文字列にクォートの規則はありません。
空白を含む引数は配列で指定してください。
シェルを通すと実行内容がホストのシェルに左右され、クォートの規則を設けるとシェル引数を分割するパーサへの依存が生じるためです。
パイプや `&&` が必要な場合は `["sh", "-c", "..."]` と指定します。
どのコマンドも tree のルートで実行されます。
Windows では、`npm` のような拡張子なしのプログラム名は `PATH` と `PATHEXT` から解決され、`.cmd` や `.bat` のファイルは `cmd.exe` を通して実行されます。
これは `runCommand` がプログラムを起動する仕組みと同じです。
`build` か `prepare` のコマンドが 0 以外の終了コードで終わると、system は以降の処理を実行せずに停止します。
`build` と `prepare` の各要素はコマンドそのものか、既定とは異なる持ち時間を指定するための `{ command, timeout_ms }` です(「持ち時間」を参照)。

`program` は config を読み込む際に 1 回だけ呼ばれる関数で、プログラムの構成を返します。
関数にしているのは、プログラムの値を config の対応づけに含めないためです(「断定」を参照)。
関数でない `program`、例外を投げる `program`、Promise を返す `program` は拒否され、定義にないキーも拒否されます。
正当なキーと大文字・小文字だけが異なるキーには、正しいキー名が提示されます。
いずれの拒否も `config-invalid` で、config ファイルを示して読み込みを伴うすべてのコマンドを停止させます。
`nuka check` も例外ではありません。
以前のリリースのプログラムのファイル(`nukadoko.program.ts`、`nukadoko.program.mts`、`nukadoko.program.rb`)がプロジェクトのルートにある場合は、`program-file-moved` で拒否します。
そこに記述されたプログラムが、気づかれないまま起動されなくなるのを防ぐためです。

### サービス

2 つ以上のサービスを動かすプログラムでは、各サービスを `services` の下に名前で定義し、`primary` で step の接続先になるサービスを指定します。
各サービスには、単一プログラムのコード用フィールド(`build`、`prepare`、`serve` か `url`、`env`、`lists`)と、コードのあるディレクトリ `root` を設定できます。
`root` はプロジェクトのルートからの相対パスか絶対パスです。
`setup`、`environments`、`defaultEnvironments` はトップレベルに置き、トップレベルの `env` は各サービス自身の `env` で上書きできる形で、すべてのサービスに適用されます。
`services` を指定しないプログラムは、`main` という名前のサービス 1 つとして扱われます。
そのため、単一サービスのプログラムはこれまでどおりに記述できます。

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

この例では、`nuka run` がリポジトリの隣にあるクローンで shop を build し、互いに接続できる shop と billing を起動して、shop に対して scenario を実行します。
`nuka run --env staging` は同じ scenario と同じ step を、デプロイ済みの 2 つのサービスに対して実行し、何も起動しません。

- `primary` は `services` に 2 つ以上を定義するときに必須で、そのうちの 1 つを指定します。
  step の `page`、`context`、`pageAs`、`request`、`baseURL` はその URL を使い、`setup` もそのサービスに対して実行されます。
  ほかのサービスへは、`services` fixture から名前でアクセスできます(「Context API」を参照)。
- サービスの名前には、英小文字、数字、`_`、`-` を使用します。
- どのサービスのコマンドも実行される前に、全サービスのポートと URL が決まります。
  そのため `env` や、`prepare`、`serve`、`lists` のコマンドの中で、`{service.<名前>.url}` と `{service.<名前>.port}` を使ってほかのサービスの値を参照できます(「プレースホルダー」を参照)。
- 各サービスの `build` と `prepare` のコマンドは、`services` に並べた順に 1 サービスずつ実行します。
  そのあと、すべての `serve` を同時に起動し、それぞれが自身の `ready` を待ちます。
  最初に失敗したサービスがあると system は停止し、残りのサービスも一緒に停止します。
- 各サービスは、状態とログをそれぞれのディレクトリ `systems/<environment>/<サービス>/` に置きます。
  これがそのサービスの `{dir}` であり、`program.log` もここに保存されます。
- 起動に失敗した system では、どのサービスが原因で停止したかが示されます。
  `program-start-failed` のメッセージは `service <名前>:` で始まり、そのサービスのログの末尾の行で終わります。
  `run.json` にある system のエントリと、該当サービスのエントリには、同じ理由が `error` に記録されます。
- environment では、サービスのフィールドをその environment の `services` の下に名前で指定し、トップレベルの定義を上書きできます(「Environment」を参照)。
  単一サービスのプログラムでは、これまでどおりフィールドをトップレベルに記述します。

`nuka run --base` がサービスをどのように build するかは、コードの置き場所を示す `root` で決まります。

| `code` | 条件 | `--base` での扱い |
| --- | --- | --- |
| `tree` | `root` がリポジトリ内にあるか、未指定(プロジェクトのルート) | base の tree の同じ場所から build し直します |
| `checkout` | `root` がリポジトリの外にある(たとえば隣に置いた別サービスのクローン) | head の system でも base の system でも同じディレクトリを使い、build は 1 run につき 1 回です |
| `external` | `external: true` | nukadoko はそのコードを知らないため、同じ `url` に接続します |

サービスの `root` はどの tree でも head のプロジェクトから読みます。
そのため `../shop` は、head の system でも base の system でも同じクローンを指します。
`external: true` のサービスには `url` だけを指定し、nukadoko が実行する設定は記述しません。
`root`、`build`、`prepare`、`serve`、`env`、`lists` を指定すると `config-invalid` で拒否されます。
外部のサービスへのリクエストには `traceparent` を付けません(「trace context とプログラムのログ」を参照)。

ディレクトリを指していない `root` は、`nuka check` のエラー `program-service-root-missing` になります。
`nuka run` と `nuka do` は `--no-check` を指定していても、何かを build する前に同じコードで拒否します。
そのため、別サービスのクローンを用意し忘れた CI の run は、存在しないディレクトリでの build 失敗ではなく、このエラーで停止します。
サービスに `url` で接続する environment では、クローンは不要です。

### serve

nukadoko は `serve.command` を起動し、`ready` が応答するまで待ってから system のリクエストをそこへ送り、system の pass が終わったらプログラムを停止します。

- `port` は `"auto"`(既定)か数値です。
  `"auto"` は system ごとに空きポートを確保します。
  nukadoko はポート 0 で待ち受け、OS が割り当てたポートを読み取ってから、プログラムを起動する前に閉じます。
  数値で指定した場合は、先に空きを確認します。
  そのポートですでに何かが応答していると、すべてのリクエストが nukadoko の起動していないサーバに届き、scenario がそのサーバの状態で通ったり失敗したりするため、system は失敗します。
- プログラムにポートを伝える手段はプレースホルダーだけです。
  コマンド内の `{port}`(`bin/rails server -p {port}`)か、`env` 内(`PORT: "{port}"`)で指定します。
  `PORT` は慣習にすぎず、すべてのプログラムが参照するわけではないため、nukadoko は指定されていない環境変数を設定しません。
- system の URL は `http://localhost:<port>` です。
- `ready` は system のサーバ上のパスで、既定は `/` です。
  先頭の `/` は 1 つだけにしてください。
  `//example.com/up` は別のホストを指し、最初の `/` の直後に `\` を置く指定も URL パーサに 2 つ目の `/` と解釈されて別のホストを指すため、どちらもファイルを読み込んだ時点で拒否されます。
  nukadoko はそこへ 100 ms ごとに `GET` を送り、各リクエストに 2 秒の応答待ち時間を与えて、2xx が返るまで繰り返します。
  準備完了とみなすのは 2xx の応答だけです。
  リダイレクトはたどらず、準備完了ともみなしません。
  ログインページや別のホストへリダイレクトする `ready` のパスが、まだリクエストを受けられないプログラムの代わりに応答してしまうのを防ぐためです。
  ほかのステータスコードが返った場合や応答がなかった場合は、次の確認タイミングで再び送信します。
  `ready` が時間内に応答しなかった場合、メッセージには最後の応答が含まれ、リダイレクトであればその遷移先も示されます。
  ポートが接続を受け付けているだけでは不十分です。
  Rails をはじめ多くのサーバは、リクエストに応答できるようになる前に待ち受けを開始するため、その時点で scenario を始めると受け入れ基準とは無関係な理由で失敗してしまいます。
- `timeout_ms` はプログラムが `ready` に応答するまでの持ち時間で、既定は 60,000 です。

POSIX では、system のほかのコマンドと同様に、プログラムは独自のプロセスグループで動作します。
停止時はグループ全体に SIGTERM を送り、グループ内のプロセスがなくなるまで最大 5 秒待ってから、残ったプロセスに SIGKILL を送ります。
そのため、`npm start` が起動したサーバのような子プロセスも、nukadoko が直接起動した親の終了後に最終行を出力でき、ポートを占有したまま残りません。
終了したものの親がまだ回収していないプロセス(多くのコンテナのように、孤児プロセスを回収しない PID 1 の下で生じるゾンビ)は、Linux では終了済みとして数え、それ以外の OS ではまだ存在するものとして扱います。
Linux では、終了処理を開始したプロセスも終了済みとして数えます。
そのプロセスはゾンビになる前にファイルを閉じ、以降は自らのコードを実行しないためです。
Linux 以外の OS でゾンビが残っている場合は、5 秒間待ち切ります。
`build` か `prepare` のコマンドのプロセスグループには、コマンド終了と同時に SIGKILL を送ります。
コマンドが残した子プロセスが親より長く生き残り、出力ストリームを開いたままにしてその段階を終わらせない事態を防ぐためです。
データベースサーバのように `prepare` のコマンドより長く動作させる必要があるサービスは、daemon と同様に独立したセッション(`setsid`)で起動してください。
nukadoko はそのようなサービスを停止しません。
Windows ではシグナルが指定したプロセスしか終了させないため、プロセスツリー全体を `taskkill /t /f` で終了させます。
`taskkill /t` は nukadoko が起動したプロセスを通じてプロセスツリーをたどり、Windows にはほかにまとまりを識別するプロセスグループがないため、起動したプロセスが終了したあとに残った子プロセスには手が届きません。
したがって Windows では、`serve.command` にはサーバ自身か、`npm start` のようにサーバが動いているあいだ動き続けるランチャーを指定してください。
サーバを起動してすぐ終了するランチャーは使えません。
そのようなランチャーが残したサーバを、nukadoko は見つけることも停止することもできないためです。
ランチャーの終了はプログラムの終了として扱われます。
`ready` が応答する前なら system を失敗させ、応答後なら system の停止時に `program-exited` を報告します。
Windows で `build` や `prepare` のコマンドが残した子プロセスにも、同様に手が届きません。
どのプラットフォームでも、`serve.command` はフォアグラウンドで動き続ける必要があります。
`rails server -d` のように daemon 化するコマンドは `ready` が応答する前に終了して system を失敗させます。
その際に起動された daemon は独立したセッションで動作して停止処理が届かず、nukadoko の終了後もポートを占有したまま残ってしまいます。
サーバは daemon 化のフラグを付けずに起動してください。
nukadoko が起動したプログラムは nukadoko より長く生き残りません。
シグナルやクラッシュを含め、プロセスがハンドリングできる経路で終了するときは、実行中のすべての system のプロセスグループを kill します。
例外は SIGKILL です。
どのプロセスも SIGKILL を捕捉できず、各 system のプロセスグループは独立しているため、nukadoko が SIGKILL で強制終了されたあとも残ります。
その場合は `kill -- -<pgid>` で停止できます。
step、hook、fixture、`setup`、`url` の関数が起動したプロセスはどの system のプロセスグループにも属さないため、nukadoko の終了時に停止しません。

`build` か `prepare` のコマンドが失敗したとき、`ready` が応答する前にプログラムが終了したとき、`ready` が時間内に応答しなかったとき、`setup` が例外を投げたとき、あるいはいずれかの段階が持ち時間を過ぎたときに、system は失敗します。
nukadoko は起動済みのプロセスを停止し、エラーメッセージにコマンド、終了状況、その system の `program.log` の末尾 20 行を含めます。
このメッセージ、警告 `program-exited`、準備完了時に出力する行では、config やプログラムのファイルの拒否も含め nukadoko が出力するプロジェクト内のあらゆるパスと同様に、ログのパスをプロジェクトルートからの相対パスで表示します。
`run.json` では、run ディレクトリからの相対パスで記録します。
pass の途中でプログラムが終了した場合は、system の停止時に警告 `program-exited` を報告します。
それ以降のリクエストは接続先を失い、失敗した step だけでは原因が分からないためです。

### 持ち時間

system の各段階には持ち時間が設定されており、終わらない段階があると自身を示して system を失敗させます。
持ち時間がないと、run は何を待っているのかを端末に出力しないまま待機し続けてしまいます。

| 段階 | 既定の持ち時間 | 別の持ち時間を指定する方法 |
| --- | --- | --- |
| `build` と `prepare` の各コマンド | 600,000 ms | コマンドの代わりに `{ command, timeout_ms }` |
| `serve`、`ready` が応答するまで | 60,000 ms | `serve.timeout_ms` |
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

各 `timeout_ms` は 1 から 2,147,483,647 までの整数のミリ秒で指定します。
これは Node.js のタイマーが扱える最大の遅延時間です。
これを超える値は 1 ms 後に発火してその段階を即座に失敗させるため、config の読み込み時に `config-invalid` で拒否され、該当フィールドと上限が表示されます。

持ち時間を過ぎた段階は `program-start-failed` で system を失敗させます。
メッセージにはほかの起動失敗と同様に、段階、コマンド、持ち時間、system の `program.log` の末尾が含まれます。
持ち時間を過ぎたコマンドは `serve` と同じ手順で停止します。
プロセスグループに SIGTERM を送り、グループ全体が終了するまで最大 5 秒待ってから、残ったプロセスに SIGKILL を送ります。
一方、`setup` と `url` の関数は nukadoko と同じプロセス内で動くため、外部から強制停止できません。
持ち時間を過ぎた関数は見捨てられます。
system は終了を待たずに失敗し、`program.log` の末尾には持ち時間で見捨てられた旨の行が記録されます。
そのときと、関数の実行中に nukadoko へシグナルが届いて起動が中止されたときに、引数の `signal`(`AbortSignal`)が中断されます。
`signal` を参照する関数はそこで止まりますが、参照しない関数は自身の完了か nukadoko の終了まで動き続けます。
そのような関数が起動したプロセスも、nukadoko は停止しません(「serve」を参照)。

### プレースホルダー

`env` の値と、`prepare`、`serve`、`lists` のコマンドの引数には、プレースホルダーを指定できます。

| プレースホルダー | 値 |
| --- | --- |
| `{port}` | サービスのポート。nukadoko が `serve` に割り当てたポート、または `url` のポート(指定があればその値、なければスキームの既定値。`https:` は 443、`http:` は 80) |
| `{url}` | サービスの URL。`http://localhost:{port}`、またはファイルに記述した `url` |
| `{service.<name>.url}`、`{service.<name>.port}` | 同じ system のサービス `<name>` の URL とポート(「サービス」を参照) |
| `{dir}` | サービスのディレクトリ `.nukadoko/runs/<run_id>/systems/<environment>/<service>/` の絶対パス |
| `{root}` | サービスのコマンドを実行するディレクトリの絶対パス。プログラムを build する tree 内のそのサービスの `root`。未指定なら tree のルート |
| `{system}` | system の名前。実行対象の environment 名 |
| `{token}` | その system 用に生成した 32 文字のランダムな 16 進文字列 |
| `{events}` | nukadoko が serve する system が、プログラムの実行イベント用に受け取る空ファイルの絶対パス。run ディレクトリの外に置かれる(「実行イベント」を参照) |
| `{condition.<name>}` | system の environment が `conditions` で宣言する condition の値の文字列。`true`、`false`、または文字列 |

各サービスのプレースホルダーはそのサービス自身の値で展開されるため、billing の `env` に書いた `{port}` は billing のポートになり、billing から shop の URL を参照するには `{service.shop.url}` と書きます。
`build` はどの system よりも前に tree ごとに 1 回実行されるため、`build` のコマンドで使用できるのは `{root}` だけです。
`lists` のコマンドは nukadoko が serve する system でだけ実行されます。
その system では、environment が宣言していない `{condition.<name>}` を除き、すべての値が埋まります。
URL のある system はいずれもポートも定まるため、`serve` を `url` に置き換える environment でも、トップレベルの `PORT: "{port}"` をそのまま使えます。
プログラムに定義されていないサービスや URL のないサービスを参照する `{service.<name>.url}` と `.port` も同様に拒否され、そのサービスで値が存在しないプレースホルダーも拒否されます。
外部のサービスではプレースホルダーを展開しないため、チェック対象外です。
system で値が得られないプレースホルダーは、何かを実行する前に名前を示して拒否されます。
`serve` も `url` もない system の `{port}` や `{url}`、nukadoko が serve しない system の `{events}`、environment がその condition を宣言していない system の `{condition.<name>}` が該当します。
default の system は condition を 1 つも宣言しないため、これに含まれます。
修正案には、その system に不足している設定だけが挙げられます。
`build` のコマンドでは `{root}` だけにするか `prepare` へ移すこと、どちらも未指定の system では `serve` か `url` を追加すること、`{events}` では `serve` を使うこと(`url` を指定している system ではその `url` を置き換えること)、`{condition.<name>}` では environment の `conditions` にその condition を宣言することが示されます。
設定ファイルの environment に当たらない system(`environments` に `default` の項目がないときの default の system)には condition を宣言する `conditions` がないため、修正案には代わりにその condition を宣言している environment 名が表示されます。
その際 `nuka do` は `do:` 行も出力し、同じ呼び出しに `--env` と該当する最初の environment を付けたコマンドを示します。
system でどのプレースホルダーが使えるかは定義だけで決まるため、この拒否は system の起動を待ちません。
`nuka check` は、同じ `--env` フラグの `nuka run` が起動する各 system について、値が不足するプレースホルダーごとにエラー `program-placeholder-unfilled` を報告します。
対象になる system は、`--env` 指定時は指定した各 environment、省略時は `--env` なしの run が選ぶ environment(`conditions` を宣言している各 environment、どれも宣言していなければ default の system)です。
その呼び出しで起動しない system はチェックされないため、別用途の environment のせいでほかの environment の run が拒否されることはありません。
`nuka run` と `nuka do` は、起動する system に対して、`build`、`prepare`、version の probe のいずれよりも前に同じコードで拒否します。
そのため、後続の system と共有する `build` も実行されません。
波括弧で囲まれたそれ以外の文字列は記述したまま残るため、コマンド内の JSON の値やシェルの波括弧をエスケープする必要はありません。
例外は `{world}` だけです。
これは `{system}` の以前の名前なので、記述したフィールドは専用のコード `program-placeholder-renamed` で拒否され、修正案には該当フィールドと `{system}` が示されます。
`nuka check` はこれを報告し、`nuka run` と `nuka do` は値が不足するプレースホルダーのチェックよりも先にこのコードで拒否します。
名前が変わったプレースホルダーは不足ではなくそもそも展開されないため、プログラムがその文字列をそのまま受け取ってしまうからです。

`{condition.<name>}` は、environment が宣言するスイッチをプログラムから読むための手段です。
これにより、プログラム側で動くスイッチと、セルがどちら側として数えられるかが 1 つの値に揃います。
たとえば `env: { BANNER: "{condition.banner}" }` は、`banner: false` を宣言した environment ではプログラムに `false` を渡します。
`build` はどの system よりも前に実行するため、condition はありません。

`{token}` は、用意した管理者のパスワードや署名の鍵など、プログラムと step が共有しつつ外部には見せない値のために使います。
`program.log`、すべての step record、`run.json` など、record に表示されうる場所ではどこでも `{{secret.SYSTEM_TOKEN}}` として redact されます。

`{dir}` は SQLite のファイル、pid ファイル、アップロードディレクトリなど、system ごとの状態の置き場所です。
2 つの system が同じ `{dir}` を共有することはないため、同時に動く 2 つの run や 1 つの run 内の 2 つの environment が同じデータベースへ書き込むことはありません。
retention の処理により、run と一緒に削除されます。

### env

`env` は変数名から値へのマップで、値はプレースホルダー展開後の文字列になります。
system のプロセス(system より前に実行する `build` は除く)は、`nuka` 自身の実行環境の上に `env` を重ねた環境変数を受け取ります。
config の env file は含まれません。
env file に記述するのは step 用の secret であり、プログラム向けではないためです。

step 側にも `env` が適用されるため、step、`runCommand` の子プロセス、サーバがいずれも同じ `DATABASE_PATH` を参照します。
ただし、値に `{events}` を含む変数だけは例外で、プログラムだけに渡されます(「実行イベント」を参照)。
system の pass のあいだは `process.env` に `env` が設定され、pass の終了後に元の値へ戻ります。
`env` fixture には、env file の上に `env` を重ねた値が入ります。
`--concurrency` 指定時は、各 worker プロセスが同じ値を適用します。
step ファイルは、`--concurrency 1` の run でも各 worker プロセスでも、どの system の `env` も設定される前に import されます。
そのため、読み込み時に `process.env` を読むモジュールはどちらの場合も同じ値を見ます。
step が system の `env` を参照するのは、ファイルの読み込み時ではなく実行時です。
実行時は `process.env` からでも `env` fixture からでも取得できます。

### System

system とは、1 つのプログラムに対する run の 1 回の pass のことです。
run は選んだ environment ごとに 1 つの system を、run を始めた tree から起動します。
`--base` 指定時は、base の tree か old の tree に走らせるセルがある environment、または base の system で `paths` のために走らせる行がある environment ごとに、もう 1 つの system を起動します(「断定」を参照)。
1 回の pass 内のすべての scenario は同じプログラムに接続するため、ある scenario が書き込んだ状態は後続の scenario にも残ります。
状態を読む scenario はまず自分でその状態を作り、自分が作ったものだけを claim で確かめてください。

- `nuka run` は environment の BeforeAll hook より前に system を起動します。
  hook がすでにプログラムと通信する可能性があるためです。
  system を停止するのは、AfterAll hook と `"process"` スコープの fixture の teardown がすべて終わったあとです。
  fixture の teardown もプログラムと通信する可能性があるためです。
- `--concurrency` 指定時は、親プロセスが system を起動し、すべての worker プロセスがそこへリクエストを送ります。
- `nuka do` は 1 回の実行のために system を起動し、完了後に停止します。
  system のディレクトリは、step record のディレクトリ配下の `system/` です。
- system が起動しなかった場合、run は前述のメッセージとともに `program-start-failed` を報告し、その environment では scenario も BeforeAll / AfterAll の hook も一切実行せず、終了コード 1 で終わります。
  `nuka do` も同じ所見を報告して終了コード 1 で終わり、`record.json` は出力しません。
  record のディレクトリには、各サービスの `program.log` が `system/<サービス>/` 配下に残ります。
- system の起動中にシグナル(SIGINT、SIGTERM、SIGHUP)が届くと、起動処理は即座に中断されます。
  `nuka run` と `nuka do` はシグナルハンドラ経由で終了し、実行中のプログラムをすべて kill するため、まだ応答していないサーバが取り残されることはありません。
  `--concurrency` 指定時は、system を起動している親プロセスが起動途中のプロセスを kill し、worker プロセスを 1 つも起動せずに、`program-start-failed` ではなく `run-incomplete` を報告します。
  プログラム自体が失敗したわけではないためです。
- system は、`build`、`prepare`、`serve`、`setup`、`lists` の各段階が始まるたびに stderr に 1 行出力します。
  長い待ち時間が発生したときに、何を待っているのかが分かるようにするためです。
  コマンドか `setup` を実行した system は、準備完了時点でもう 1 行出力し、各段階の所要時間、URL、ログのパスを表示します。
  コマンド内の `{dir}` や `{root}` のようにプロジェクト配下にあるパスは、nukadoko が出力するほかのパスと同様に、プロジェクトルートからの相対パスで表示されます。

```text
system default: build started: npm run build
system default: prepare started: node dist/migrate.js
system default: serve started: node dist/server.js, waiting for http://localhost:41873/
system default: build 2.1s, prepare 0.4s, serve 1.9s, http://localhost:41873  (log .nukadoko/runs/run-20261024-101500-a1b2/systems/default/main/program.log)
```

サービスが 2 つ以上ある system では、各段階の行にサービス名が入り、最終行には各サービスの URL と system のディレクトリが表示されます。

```text
system default: shop: build started: npm ci
system default: shop: serve started: npm start, waiting for http://localhost:41874/health
system default: billing: serve started: bin/rails server -p 41875, waiting for http://localhost:41875/up
system default: shop http://localhost:41874, billing http://localhost:41875  (.nukadoko/runs/run-20261024-101500-a1b2/systems/default)
```

`setup` と `url` の関数が `console` や stdout / stderr へ直接出力した内容は、stderr と `program.log` の両方に送られます。
`setup` の出力は primary のサービスの `program.log` に、`url` の関数の出力はそのサービス自身の `program.log` に記録されます。
`setup` の出力は `# setup` の行のあとに続きます。
これらの関数は nukadoko と同じプロセス内で動作し、そのままでは未 redact の出力が端末に表示されてしまうため、`{token}` も含めてすべての行をあらかじめ redact します。
取り込むのは関数自身の処理(仕掛けたタイマーや送ったリクエストを含む)による出力だけです。
step や並行して起動中の別の system、nukadoko 本体の出力は通常どおりの宛先に送られます。
関数の完了後または見捨てられたあとに関数側の処理が出力したものは、同様に redact したうえで本来の出力先に送られ、`program.log` には入りません。

system の URL は primary のサービスの URL です。
これが `page`、`context`、`pageAs`、`request` の base URL であり、`baseURL` fixture の値になります。
`run.json` では `environments[].base_url` に記録されます。

各サービスの `program.log` には、そのサービスのすべてのコマンドが出力した内容(stdout と stderr)が、1 行ずつ redact されながら記録されます。
各コマンドの前には `$ <command>` の行が入ります。
同じディレクトリで、同じ run の先の system がすでに実行済みの `build` については、その system 名を示す 1 行だけが記録されます。

`run.json` には、起動した順ですべての system が `systems` に記録されます。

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

- `tree` はプログラムを build した tree で、run を始めた tree を表す `head`、または `--base` 指定時は `base` か `old` です(「断定」を参照)。
  基点にプログラムの定義がなく、head の定義から build して起動した base の system には `program_from_head: true` が付きます。
- `primary` は step の接続先になったサービス名で、`url` はその URL です。
- `error` はプログラムが起動しなかった理由で、起動に成功したときは `null` です。
  サービスが 2 つ以上ある system では `service <name>:` で始まります。
- `timings` には、system 全体の段階のうち実行されたもののキー(`setup_ms` と `stop_ms`)が入ります。
- `services` には、プログラムの定義順で各サービスが並びます。
  単一サービスのプログラムでは `main` の 1 件だけです(「サービス」を参照)。
  - `code` はコードの置き場所で、`tree`、`checkout`、`external` のいずれかです。
    `root` はコマンドが実行されるディレクトリで、`tree` では tree のルートからの相対パス(ルートなら `.`)、`checkout` ではプログラムに記述されたとおり、`external` では省略されます。
  - `checkout` には、system の起動時にチェックアウトされていたコミット `commit` と、その時点で未コミットの変更(未追跡ファイルを含む)があったかどうかの `dirty` も記録されます。
    ディレクトリが git リポジトリ外にあるか、まだコミットがない場合はどちらも `null` です。
    未コミットの変更があっても失敗にはなりません。
    run サマリには各チェックアウトが 1 行ずつ短いコミット付きで表示され、未コミットの変更があった場合は `with uncommitted changes` が添えられます。
  - `url` はサービスが応答した URL で、URL のないサービスでは `null` です。
  - `commands` には、サービスが実行したコマンドがプレースホルダー展開と redaction を経て並びます。
    `build` は、それを実際に実行した最初の system にだけ現れます。
  - `timings` には、サービスの段階のうち実行されたもののキー(`build_ms`、`prepare_ms`、`serve_ms`、`lists_ms`)が入ります。
  - `log` は run ディレクトリからの相対パスで、サービスがコマンドを 1 つも実行しなかったときは `null` です。
  - `error` は、そのサービスが原因で system が起動しなかった場合の理由で、それ以外は `null` です。
  - `program_log` は system の停止時に集計されます(「trace context とプログラムのログ」を参照)。
    `stamped` は各 step が `traceparent` を付けてサービスへ送ったリクエスト数、`lines` は step の切り出しに入った行数、`late` は step の trace id を含みながら record の出力後に届いた行数、`tagged` は hook の分も含めて system の trace id を含むログの全行数です。
    `url` のサービスでは `null` になり、URL のないサービスと起動しなかった system では省略されます。
  - `events` は system の停止時に、`{events}` が指すファイルを集計した値です(「実行イベント」を参照)。
    全行数、step の trace id を含む行数、そのうち step の record のあとに届いた行数、trace id を含まない行数、読み取れなかった行数、形式に定義のない種類ごとの行数を記録します。
    `url` のサービスでは `null` になり、`{events}` を指定していないサービスと起動しなかった system では省略されます。
    `{events}` を指定したサービスはそれぞれ独自のファイルを受け取り、ここで個別に集計されます。
    step の `observed.events`、実行イベントについての claim、`path` は、該当するすべてのサービスから step の trace id が付いた行を読み込みます。
  - `lists` には、サービスが読み込んだ各一覧が種類ごとに入ります。
    各値は、含まれる項目の数か、読み込まなかった理由です(「一覧」を参照)。

各 step record は、対応する system を `system_name` に記録します。
値は `systems` のエントリの `name` か、system が動かなかったときは `null` です。
compat の step が読み書きする compat の World は `world` であり、別のフィールドです。

### Environment

`environments` には、staging サーバ、pull request ごとのプレビュー、特定機能を有効にしたアプリなど、配備先やプログラムの変種を名前付きで定義します。
各エントリには前述のどのフィールドも設定でき、さらに environment 専用の 4 つのフィールドを指定できます。

- `policy: "read-only"` は、mutate すると宣言した step を拒否します。
- `envFiles` は config の `envFiles` のあとに読み込まれ、あとに指定したファイルが優先されます。
- `version` は probe(`() => string | Promise<string>`)で、run ごとに 10 秒の持ち時間で 1 回呼ばれます。
  各 step record には、その戻り値が `target_version` として記録されます。
- `conditions` は、この environment で動かすプログラムのスイッチを名前で宣言します。
  各値は `true`、`false`、または空白も `@` も含まない文字列で、たとえば `{ banner: true, locale: "ja" }` のように指定します。
  文字列の `"true"` と `"false"` は拒否されます。
  文字列は内容に関わらず `@with:<condition>` に一致するため、`"false"` が有効として読まれてしまい、本来意図しているのは真偽値だからです。
  scenario の `@with:` と `@without:` の tag はこれに照らして解釈され、どの run が scenario を証明するかが決まります(「断定」を参照)。
  `conditions` 自体はプログラムに何も設定しません。
  設定を担うのは environment の `env` と env file です。
  `{condition.<name>}`(「プレースホルダー」を参照)を使えば condition の値をそこへ渡せるため、プログラム側の設定と宣言が食い違いません。

最初の 3 つの規則は「Environment、secret」にあります。
environment に記述したフィールドはトップレベルの値を置き換えます。
例外は `env` で、キー単位でマージされ、environment 側が優先されます。
そのため、変数を 1 つだけ変更する environment で残りの変数を繰り返す必要はありません。
`serve` と `url` は二者択一なので、どちらかを記述した environment はトップレベルの指定を置き換えます。
`url` を記述した environment は、トップレベルの `build`、`prepare`、`root` を一切引き継ぎません。
それらはトップレベルが起動するコード向けの設定であり、`url` は nukadoko が起動しないコードに接続するためです。
そのため、デプロイ済みサーバに対する run では何も build されず、コードのクローンも不要です。
その environment でコマンドを実行したい場合は、独自の `build` か `prepare` を記述します。
サービスのフィールドは、environment の `services` の下にサービス名で指定でき、同じ規則がサービス単位で適用されます。
`staging: { services: { shop: { url: "https://shop.staging.acme.example" } } }` と書けば、その environment では shop にその URL で接続し、ほかのサービスはトップレベルの定義のままになります。
environment の選択には `--env <name>` を使います。
トップレベルに `defaultEnvironments` がある場合、`--env` を指定しない run はそこに列挙された environment を記述順に実行します。
各要素は設定ファイル内の environment 名か `default` でなければならず、未定義の名前、重複した名前、空のリストは読み込み時に拒否されます。
`defaultEnvironments` がない場合、`--env` を指定しない run は、`conditions` を宣言しているすべての environment を定義順に実行し、1 つもなければトップレベルを `default` という名前で実行します。
`defaultEnvironments` を使えば、配備先は自身のスイッチを宣言したまま、ローカルでの既定の run から外しておくことができます。
`--env` は複数回指定でき、environment ごとに個別の system として実行されます(「実行」を参照)。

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

この例では、`nuka run` は `checkout-v1` と `checkout-v2` を実行し、`nuka run --env staging` は配備先を実行します。
配備先は自身が動くスイッチを宣言していますが、`defaultEnvironments` には含まれていません。

### nukadoko が起動しないプログラム

`url` には、デプロイ済みサーバや pull request ごとのプレビューなど、nukadoko が管理しない場所で動いているプログラムを指定します。
関数を指定した場合は、接続前に system の `{ name, root, dir, signal, tree }` を受け取るため、1 つのエントリですべてのプレビューに対応できます。
`signal` は関数が見捨てられたときに中断されます(「持ち時間」を参照)。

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

gem では `signal` を除く同じ項目が渡され、持ち時間を過ぎた関数はその場で停止します。

`tree` は、基点のコードを実行する `nuka run --base` の base の system では `"base"` に、それ以外のどの system でも `"head"` になります。
基点の配備先を知っている関数は、base の system に対してその URL を返します。
知らない場合は何も返しません(`undefined`、`null`、`""`)。
そのとき base の system は何も起動せず、そのセルには接続先の URL がない旨が記録されます。
固定の `url` は head のコードが動いている場所なので、base の system はそこへ接続しません。
そのセルにも同じ内容が記録され、build は一切行われません。
同じ environment の head の system が接続した URL を base にも返してしまう関数は `tree` で分岐していないため、その場合も base の system は何も起動しません。
そのセルには `` the url function returned head's URL for the base tree; branch on `tree` `` と記録されます。
これらは、コードが tree の中にあるサービスに当てはまります。
チェックアウトと外部のサービスは head と基点でコードが同じなので、固定の `url` や head が接続した URL は base の system でもそのまま使えます(「サービス」を参照)。
head で関数が何も返さない場合は、`program-start-failed` で system が失敗します。

`url` には、ユーザー名もパスワードも含まない `http:` または `https:` の URL を指定します。
文字列でこれ以外を指定した場合は、ファイルを読み込んだ時点で `config-invalid` により拒否されます。
別のスキームへのリクエストは system に届かず `traceparent` が付かないうえ、その理由をどの step も示さないためです。
また `fetch` はパスワード付きの URL を拒否し、system の URL を記録するすべての record にパスワードが漏れてしまいます。
関数の戻り値も system 起動時に同じ規則でチェックされ、違反すると `program-start-failed` で system が失敗します。
どちらの拒否メッセージにも URL 自体は引用されません。

こうした system は何も起動しないため、`program.log` には `url` の関数、`setup`、`prepare` のコマンドの出力だけが記録され、プログラム自身のログは含まれません。
nukadoko は自分が起動していないプログラムのログを読めないためです。
それらのどれも出力しなかった場合、system の `log` は `null` になります。
それでもリクエストには `traceparent` を付けますが、各 step の `observed.program_log.services` にある該当エントリは `null` です(「trace context とプログラムのログ」を参照)。
実行イベントのファイルも存在しません。
`{events}` は名前を示して拒否され、各 step の `observed.events` は `null` です(「実行イベント」を参照)。
`env` は変わらず step に適用され、`{token}` も生成されます。
ほかの誰かに必要なデータがサーバにある場合は、その environment に read-only の `policy` を設定してください。

### Steps reach(step が届く範囲)

nukadoko が起動する system ではプログラム自身のコマンドラインが手元にあるため、step は `bin/rails runner` や `bundle exec rake` でデータを用意できます。
一方、URL だけの system にはそれがありません。
scenario を実行するマシン上にプログラム自体が存在しないためです。
前者を前提に書いたスイートは後者では動かず、以前は通っていた scenario の中で、step ごとに 1 つずつ問題が表面化します。

`stepsReach` は、その system がどちらの構成かを表します。
既定の `"any"` では、どのヘルパーも通常どおり動きます。
`"url"` はサービスの URL が唯一の入口であることを示します。
scenario と一緒に走るコードは `baseURL` と `services.<name>.url` を通じてのみプログラムに接続でき、それ以外の経路は使えません。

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

トップレベルの値はすべての system に効き、environment 側で指定するとその値で上書きされます。
そのため、プロジェクト全体で `"url"` を一度宣言しつつ、チーム自身が起動する system だけコマンドラインを残すことができます。

`"url"` を宣言した system では、`runCommand`(gem では `Nukadoko.run_command`)はプロセスを起動せず、`CommandRefusedError` を投げます。
step、プロジェクトの fixture、hook、system 自身の `setup` のどこで呼んでも同じです。
拒否メッセージには、ヘルパー名、呼び出し箇所、その規則を宣言した environment、代わりに送るべきリクエストが示されます。
何も起動されないため、step record には起動しようとしたコマンドが終了コードなしで、`refused: "steps-reach-url"` 付きで記録されます。
走っていないプロセスを計測したことにしてしまうと、記録が嘘になるためです。
そうした実行のセルは結果に関わらず `broke` になります。
拒否を捕捉して処理を続ける step は何も証明しないためです。
そして run は scenario と environment の組ごとに 1 回 `command-refused` を報告し、拒否された箇所をすべて示します。

`nuka check` は同じ間違いを実行前に検出します。
run が起動する system のいずれかが `"url"` を宣言しているときに、本体またはプロジェクトの fixture の本体で `runCommand` を呼ぶ step には、`steps-reach-command` の注記が付きます。
この注記が示すのは呼び出しが記述されていることだけであり、実際に scenario がそこへ到達するかどうかまでは言及しません。
そのため、system に応じて分岐する本体が壊れていると誤報されることはありません。
そのような呼び出しを出荷させたくないジョブでは、`nuka check --fail-on steps-reach-command` を実行します。

拒否されるのはプロセスを起動するヘルパーだけです。
Playwright が起動するブラウザは step が URL に接続する手段そのものであり、`measureMcp` は step がすでに組み立てた transport を包むだけなので、どちらも拒否されません。
言語標準のライブラリでプロセスを起動する step は、意図的に検知対象外としています。
nukadoko が把握していないため拒否も記録もできず、そのような step はすでに `observed.unmeasured` として報告されています。

step がコマンドラインから行えなくなった処理は、プログラムが自前のインタフェースを URL 上に提供して代わりに行います。
テナントの作成、データの準備、フラグの切り替えを担うテスト API であり、test と staging のビルドだけに載せてそれ以外には載せません([web-app.ja.md](web-app.ja.md#テスト-api) の「テスト API」を参照)。
run がそれを呼び出す場所が system の `setup` です。
`setup` は最初の scenario の前に 1 回実行され、戻り値は `setupResult` fixture としてすべての step に渡されます(「Context API」を参照)。
こうして 1 つの system が 1 つのテナントに割り当てられるため、共有環境に対する 2 つの run が互いのデータを読んでしまうことはありません。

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

`system.conditions` は environment が `conditions` に宣言した値です(「Environment」を参照)。
scenario の `@with:` と `@without:` の tag が参照するフラグは、`setup` がこの system 自身のテナント向けに切り替えたフラグです。

`setup` はこれまでどおり何も返さなくても構いませんが、値を返す場合は JSON 値である必要があります。
戻り値は `--concurrency` の worker プロセスや `run.json` へ JSON として渡されるためです。
`Date` やクラスのインスタンスのような JSON でない値を返すと、変換できない箇所のパスを示して(`setup returned a value that is not JSON at .customer.created`)、`program-start-failed` で system を失敗させます。
gem ではシンボルキーのハッシュも受け取り、`setup_result` では文字列キーで読み出します。
これはプロジェクトがエンジンへ渡すほかのすべての値と同じ扱いです。
npm パッケージでは、プロジェクト自身がその型を 1 か所で宣言するため、それを参照するすべての step が同じ型に対してチェックされます。

<!-- engine: typescript -->
```ts
declare module "nukadoko" {
  interface SetupResult {
    tenant: string;
  }
}
```

system が何に対して実行されたかは、`run.json` の該当 system に `systems[].setup_result` として記録され、ほかの記録値と同様に redact されます。
これは、共有環境で失敗した run が何を見ていたかを示せる唯一の事実です。

こうした system で 2 つ目のサービスに接続する場合も、そのサービスの URL を使います。
リクエストのベース URL には `services.<name>.url` を使います。
Playwright は context 作成時に `baseURL` を固定するため、ページの場合は `pageAs` 自身の `options` で渡します。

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

step が system へ送るすべての HTTP リクエストには W3C の `traceparent` ヘッダが付くため、プログラム自身のログからどの step が送ったリクエストかを特定できます。
値は `00-<trace id>-<span id>-01` の形式です。
trace id は step ごとに 1 つ、span id はリクエストごとに 1 つ割り当てます。
1 つの system 内の trace id はすべて、その system 用に生成された同じ 16 進数 8 文字で始まります。
hook には専用の trace id が割り当てられるため、そのログ行が step に混ざることはありません。
Before、AfterStep、After の hook によるリクエストにも、step と同様に以下に挙げるすべてのクライアントを通じてこの trace id が付きます。
BeforeAll と AfterAll はどの scenario にも属さず、step や hook の境界の外で実行されるため、そのリクエストには `traceparent` は付きません。

- このヘッダは、`fetch`、`node:http`、`node:https`、`request` fixture、`page.request`、`context.request` 経由のリクエストと、Chromium の page によるドキュメント、`fetch` 呼び出し、XMLHttpRequest、EventSource に付きます。
- `runCommand` が起動するプロセスには、step の trace context が環境変数 `TRACEPARENT` として渡されます。
  これは trace context を環境変数で受け渡す OpenTelemetry の慣例に沿ったもので、値は `00-<step の trace id>-<プロセス用に生成した span id>-01` です。
  この値を system へのリクエストの `traceparent` ヘッダへコピーする CLI ツールを使えば、そのリクエストに関するプログラムのログ行を step に紐づけられます(「実行イベント」を参照)。
  設定されるのは、run に system があり、かつ step が渡す `env` に `TRACEPARENT` がないか nukadoko 自身のプロセスと同じ値が入っている場合だけです。
  `process.env` を `env` に展開する step は、意図せずその値を引き継いでしまいます。
  また、それ自体がトレースされている CI のランナーも `TRACEPARENT` を設定しています。
  step が独自に設定した `TRACEPARENT` はそのまま維持されます。
  `observed.processes` の各エントリには、nukadoko が設定した値が `traceparent` として記録されます。
- `measureMcp` で包んだ transport を通じて step が送る MCP 呼び出しでは、その呼び出し用に生成した span id を使い、`params._meta.traceparent` に step の trace context を含めます。
  system への HTTP 通信では、同じ値をヘッダとしても付けます(「MCP の呼び出し」を参照)。
- ヘッダが付くのは、system のいずれかのサービスのオリジン(URL のスキーム、ホスト、ポート)宛てのリクエストだけです。
  外部のサービスを除くすべてのサービスが対象です。
  step が接続する全サービスを 1 つの trace が貫くため、shop がヘッダごと billing へ転送したリクエストも、billing のログ上で同じ step に紐づきます。
  ほかのオリジン宛てのリクエストは CDN や決済事業者などの第三者向けであり、予期しないヘッダが挙動を変えてしまう恐れがあるため付けません。
  外部のサービスに付けないのも同じ理由です(「サービス」を参照)。
  `localhost` の system では、同じポートの `localhost` サブドメインも system の一部とみなします。
  そうした名前はループバックアドレスに解決されるため(RFC 6761)、nukadoko がプログラムに割り当てたポートに届きます。
  プロジェクトによっては、scenario 内の人ごとに cookie を分離する目的で、そこに個別ホスト名を割り当てることがあります。
- リクエストに独自の `traceparent` がすでに設定されている場合はそれを維持します。
  `extraHTTPHeaders` で設定した request context(`config.requestContext`、`config.browserContext`)も同様です。
  `node:http` のリクエストでは、ヘッダ送信の瞬間(最初の `write`、`end`、`flushHeaders`)にヘッダを付けます。
  そのため、リクエスト生成後に step が設定した `traceparent` が優先して送信されます。
  ヘッダを配列で渡した `node:http` のリクエストは呼び出しが戻る時点で送信されるため、ヘッダなしで送信されます。
  step の `stamped` には、nukadoko が付けた値で送信されたリクエストだけを数えます。
- 別のオリジンへのリダイレクトには、1 つの例外を除き、ヘッダは引き継がれません。
  `fetch` は自身でリダイレクトをたどるため、nukadoko は undici の `undici:request:create` diagnostics channel を通じて undici が送る各ホップにヘッダを足しますが、対象は system 宛てのホップだけです。
  step 自身の引数はそのまま `fetch` に渡されるため、Request オブジェクトを渡す場合もプレーンオブジェクトでない `init` を渡す場合も同様にヘッダが付きます(「Records」を参照)。
  `node:http` と `node:https` はリダイレクトをたどりません。
  Chromium の page による別オリジンへのリダイレクトも、DevTools Protocol のセッションが system のオリジンにだけ一致するため、ヘッダなしで送信されます。
  例外は Playwright の request context(`request` fixture、`page.request`、`context.request`)です。
  Playwright は自身のプロセス内でリダイレクトをたどり、呼び出し時のヘッダをそのまま転送するため、nukadoko から各ホップを書き換えられません。
  その場合、呼び出しの http.jsonl の行には両方のオリジンが `"traceparent_sent_to": ["http://localhost:41873", "https://sso.example"]` として記録されるため、id の送信先を record で確認できます。
  ただし、最初と最後のホップのあいだに経由したオリジンまでは分かりません。
- http.jsonl の各行には、誰が設定したものかにかかわらず、実際に送信された値が `traceparent` として記録されます。
  nukadoko の値は system の 8 文字で始まり、step 独自の値は送信されたとおりに記録されます。
  `traceparent` を記録した行にはすべて、送信先オリジンを示す `traceparent_sent_to` も付きます。
  `fetch` ではヘッダを付けて送った各ホップのオリジン、`node:http` と `node:https` ではリクエスト自身のオリジン、Playwright の request context では最初のホップのオリジンとレスポンスのオリジンが入ります。
  リダイレクトされたリクエストの `url` はレスポンスの取得元を示すだけであり、それだけでは id の送信先が分からないためです。
  page の行にも両方のフィールドが記録されます。
  レスポンス到着後にリクエストから読み取るため、実際にブラウザが送った値(nukadoko が付けたものかページ自身のもの)になります。
  page のリダイレクトでは各ホップが別々のリクエストとして 1 行ずつ記録されるため、`traceparent_sent_to` はその行の `url` のオリジンです。
  Playwright が 500 ms 以内にヘッダを返さなかった page の行には、どちらも記録されません。
- page のリクエストには Chrome DevTools Protocol 経由でヘッダを付けるため、対象は Chromium だけです。
  Firefox と WebKit には Playwright 経由で同様のプロトコルがないため、それらの page のリクエストはヘッダなしで送信されます。
  ポップアップの最初のリクエストもヘッダなしで送信されます。
  context がポップアップを通知する時点では、すでに読み込みが始まっているためです。
  step が `context.newPage()` で開いた page には、最初のリクエストからヘッダが付きます。
  DevTools セッションが一時停止を要求する対象はドキュメント、`fetch`、XMLHttpRequest です。
  Chromium は EventSource を XMLHttpRequest として一時停止するため、フィルタには EventSource の種類を含めません。
  Chromium 141 はそれを含むフィルタを拒否するため、指定してしまうとその page のどのリクエストにもヘッダが付かなくなります。
  page のセッションを開けない場合やフィルタが拒否された場合は、その page から system へそれらのリクエストを送った step ごとに、理由を記した `page_request` エントリが `observed.unmeasured` に 1 つ追加されます(「Records」を参照)。

Playwright には page のリクエストにヘッダを追加する方法がほかに 2 つありますが、どちらも計測のうえで退けました。
計測には Chromium 149.0.7827.55 と Playwright 1.61.1 を使用しました。
まず `cache-control: max-age=3600` の画像を読み込む page に 2 回遷移し、次に単純な CORS リクエストだけにしか応答しない system へ別オリジンの page から fetch しました。
`context.setExtraHTTPHeaders` は 2 つ目のオリジンにもヘッダを送信し、クロスオリジンの fetch をプリフライトの `OPTIONS` リクエストに変えてしまったため、プリフライトも page の fetch も失敗しました。
`context.route` はブラウザの HTTP キャッシュを無効化してしまい、2 回目の遷移で画像を再読み込みしました。
これでは、実際にユーザーが受け取るページとは異なる page を計測することになってしまいます。
代わりに nukadoko が使っている DevTools Protocol の接続では、画像は 1 回だけ読み込まれ、クロスオリジンの fetch もプリフライトなしで送信され、page の cookie も維持され、step 自身が登録した route もそのまま機能しました。
ヘッダを付けるリクエスト 1 件につき 2 から 3 ms かかるため、画像、スクリプト、スタイルシートには付けません。

nukadoko がプログラムを serve している場合、各 step record には、各サービスの `program.log` からその step の trace id を含む行が取り込まれます。
ログ行は、いつどこに現れたかにかかわらず、その行に含まれる trace id の step に属します。
行に含まれる trace id とは、system の 8 文字を先頭にした 32 桁の 16 進文字列が最初に出現する箇所のことです(大文字・小文字は区別しません)。
そのため、1 つの行が複数の step に属することはありません。
いつ出力されたか、いつ読み取ったかは関係しないため、OpenTelemetry のログブリッジのように trace id を独自の span id と一緒に出力するサーバも、`traceparent` を丸ごと出力するサーバと同様に読み取れます。
前の step のリクエストの行が、後続の step に紛れ込むこともありません。
redact 処理は、system の trace id とそれを含む `traceparent` の値を、`program.log`、切り出し、http.jsonl、record のいずれでもそのまま残します。
nukadoko がランダムに生成した id には secret は含まれておらず、短い secret が偶然その中に一致して id が書き換わるのを防ぐためです。
id と部分的に重なる secret があっても、id の外側の部分は redact されます。
そのため、プログラムが出力したときと同じ trace id で行が読み取られます。
各サービスの該当行は redact されたうえで step record の隣の `program-log.<service>.txt` に保存されます。
単一サービスのプログラムでは `program-log.main.txt` です。
`observed.program_log` にはそれらの集計が記録されます。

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
  step が system へ送るすべてのリクエストにこの値が付きます。
- `stamped` は、step が `traceparent` を付けて system へ送ったリクエストの、全サービス合計件数です。
- `services` には、URL のあるすべてのサービスが名前をキーとして並びます。
  nukadoko が起動していないサービスはログを読めないため `null` になり、それ以外のサービスには切り出しの情報が入ります。
  - `lines` は、step の record を出力した時点でその trace id が含まれていた行数で、なければ 0 です。
    shop が転送したリクエストについて billing が出力した行にも同じ trace id が含まれるため、billing の切り出しに入ります。
  - `file` は、`lines` が 0 のときに `null` になります。
  - `stamped` は、step が `traceparent` を付けてそのサービスへ送ったリクエスト数です。
  - `truncated: true` は、そのサービスの切り出しが 16 MiB を超えたときに付きます。
    ファイルにはその上限サイズまでの行だけが保存されますが、`lines` には全件数が記録されます。

プログラムは応答する前後にログを出力し、それがパイプ経由で届くため、step がレスポンスを受け取ったあとで行がログに届くことがあります。
そのため、`traceparent` を付けたリクエストを送った step は、待機しながらログを読みます。
step の終了時刻と、自身の trace id を含む最後の行が届いた時刻のうち遅いほうから、新たな該当行が 30 ms 間届かなくなるまで待ちます。
この待機時間を step の終了時刻から数えるため、応答に 30 ms 以上かかったリクエストでも、プログラムが応答時に出力した行を受け取る余裕が残ります。
`traceparent` を付けたリクエストを送った step は、いずれも最低 30 ms は待つことになります。
待機時間は合計 300 ms までとし、それを過ぎたらその時点で step の trace id を含んでいる行から切り出しを出力します。
各サービスのログは並行してこのように読むため、複数サービスの system でも待機時間は単一サービスの system と変わりません。
数えるのは step 自身の行だけなので、hook やほかの worker プロセスのリクエスト、バックグラウンドジョブでログが忙しくても、300 ms いっぱいまで待たされることはありません。
前述のとおり `runCommand` のプロセスへ trace context を渡した step も、同じように待機します。
クライアントが切断されたリクエストのログはプログラムが切断を検知した時点で出力されるため、プロセス終了後になることがあるからです。
どちらも行わなかった step は待機しません。
`--concurrency` 指定時は親プロセスがログを出力し、各 worker プロセスが自身の step のためにそのログを読み取ります。

step の trace id を含み、切り出しの出力後に届いた行も、その step に属します。
ボディのストリーミング完了後にリクエストの最終行を出力するサーバや、リクエストから起動したバックグラウンド処理のログなどが該当します。
step の record は確定済みであり書き直しません。
step の終了後に始まったリクエストと同じ規則です(「Records」を参照)。
system の停止時、プログラムの停止後に各サービスの `program.log` 全体を 1 回走査してそれらの行を見つけ、redact したうえで step record の隣の `program-log-late.<service>.txt` に保存します。
`run.json` の該当 step には、サービスごとの `program_log_late` が `"program_log_late": { "billing": { "lines", "file" } }` の形で記録され、16 MiB を超えた場合は `"truncated": true` も付きます。
run サマリでは、「What this run does not show」にあるその step の `after-record` の項目でそれらの行を一度だけ示します(「Records」を参照)。
`nuka do` も同じファイルを出力し、stderr の `program-log-late` の注記でそのファイルを示します。

system の停止時には、`run.json` の `limits` と run サマリの「What this run does not show」に載せる system の `unrecorded-log` の項目も、ログ全体から判定します。
system の trace id を含む行が 1 つもないログは、行にタグを付けていません。
各切り出しが空になる理由が読み手に分かるよう、その項目で一度だけその旨を報告します。

```text
- **The program's log** (`unrecorded-log`, 1): what of it no step's record holds
  - system default: carries no trace ids, so each step's slice of it is empty
```

step の終了後に届いた行は、その step 自身の項目で示されます。
そのため、一部の行が間に合っているあいだは、system 側では独自に件数を出しません。
行が遅れた理由までは nukadoko には分からないため、原因は記載しません。
一方で step の行が 1 つも間に合わなかった場合は、system 側の項目で件数を数え、ありうる原因を 1 つ示します。
パイプ上で出力がバッファリングされていると、そのような挙動になるためです。
Ruby と Python は、標準出力が端末でないときに出力をバッファリングし、ブロック単位またはプログラム停止時にまとめて出力します。

```text
  - system default: 6 lines carrying a step's trace id arrived after that step ended (`program-log-late.main.txt`), and none in time, which is what a program that buffers its output on a pipe looks like; fix: if that is the cause, set `STDOUT.sync = true` in Ruby, or `PYTHONUNBUFFERED=1` for Python
```

独自の項目が付くのは head の step だけなので、base の tree や old の tree の system では、遅れた行も system 側の項目で数えます。
サービスが 2 つ以上ある system では各サービスのログを別々に読むため、各項目には `system default, service billing:` のようにサービス名も記載されます。

`url` のサービスには、nukadoko が読めるログがありません。
各 step の `observed.program_log.services` の該当エントリは `null` に、`run.json` のそのサービスの `program_log` も `null` になります。
その項目は次のように表示されます。

```text
  - system staging: not read, since the program runs at https://staging.acme.example, which nukadoko did not start
```

それでもリクエストには `traceparent` が付いているため、サーバ自身のログやトレーシングから、http.jsonl の行にある id を使って step のリクエストを探せます。
system の URL がない run では何にもヘッダを付けず、`observed.program_log` も省略されます。

プログラム側では、各行が対象とするリクエストのヘッダを読み取ってログ行にタグを付けます。
Rails は既定で test 環境のログをファイルへ出力します。
そのため、ログを nukadoko が読み取る標準出力へ向け、各行にリクエストの `traceparent` のタグを付けます。

<!-- engine: neither -->
```ruby
# config/environments/test.rb
config.logger = ActiveSupport::TaggedLogging.logger($stdout) if ENV["RAILS_LOG_TO_STDOUT"].present?
config.log_tags = [ ->(request) { request.headers["traceparent"] } ]
```

プログラムの `env` では `RAILS_LOG_TO_STDOUT: "1"` を設定します(下記)。
Rails は空のタグを省略するため、nukadoko の `ready` 確認や `bin/rails test` からのリクエストのように `traceparent` がないリクエストにはタグが付きません。
Node のサーバでも、リクエストごとに出力する各行で同様に行います。

```js
const log = (req, text) => console.log(`[${req.headers.traceparent ?? "-"}] ${text}`);
```

OpenTelemetry で計装済みのサーバは、すでに `traceparent` を読み取ります。
id が行のテキスト内に含まれていれば、形式は問いません。

計測は、16 の scenario と 188 の step record が出力される受け入れテストのスイートを備えた Rails アプリケーションで実施しました。
どの step も、`localhost` サブドメインで開いた Chromium の page を通ります。
582 のリクエストに `traceparent` が付き、146 の step が少なくとも 1 つ送信しました。
それらの step の切り出しには、各リクエストの全行が含まれました。
すべての `Started` 行に対応する `Completed` 行があり、合計 8,223 行です。
遅れて届く行の待機にかかった時間は、run 全体で 1.7 s でした。
64 の step では待機が発生せず、中央値は 10 ms、最大は 50 ms です。
交互に続けて実行したところ、所要時間は 77.5 s と 79.3 s でした。
リクエストにヘッダを付けず Rails のログをファイルへ出力した同じスイートでは、73.6 s と 74.4 s でした。

この仕組みが届かない範囲を一覧にまとめます。

- service worker のリクエストには `traceparent` が付きません。
  nukadoko がヘッダを付けるのはページ自身のリクエストであり、service worker はどのページとも独立してリクエストを送るためです。
- Firefox と WebKit のページのリクエストや、Chromium のポップアップの最初のリクエストにも付きません(上記)。
- DevTools セッションが失敗した Chromium の page のリクエストにも付きません。
  その場合、step は `observed.unmeasured` でその旨を記録します(上記)。
- BeforeAll と AfterAll の hook のリクエストにも付きません。
  これらの hook はどの境界の内側でも実行されないためです。
  また、step 本体の外で実行される fixture の setup と teardown が、`fetch`、`node:http`、`node:https` で送るリクエストにも付きません(「Records」を参照)。
- `port: "auto"` の場合、nukadoko は見つけた空きポートをプログラムの起動前に閉じます。
  そのポートで `ready` に応答したサーバが自分で起動したものかどうかまでは確かめません。
  あいだに別のプロセスがそのポートを取得すると、そのプロセスが代わりに応答してしまいます。
  固定の `port` を指定した場合は、プログラムの起動前に空きを確認します(「serve」を参照)。

### 実行イベント

nukadoko が serve するプログラムは、各リクエストの処理中に実行した操作を報告できます。
データベースの文、トランザクション、ジョブ、外部への呼び出し、flag、エラーを、[docs/execution-events.ja.md](execution-events.ja.md) の形式で操作ごとに 1 行ずつ出力します。
これにより、各 step record にはジョブを実行するプロセスも含めたプログラムのすべてのプロセスから、自身のリクエストが引き起こした行が記録され、終了をまだ報告していない処理も示されます。
Then では、それらの件数を claim にできます。
この claim はプログラムが出力した行をもとに判定し、step のコードが返した値は使いません(「実行イベントの数についての claim」を参照)。

プログラムでは `{events}` を使ってイベントファイルのパスを指定します。
例では、本番でも同じ書き手が参照する `EXECUTION_EVENTS` を使います。
環境変数名はプログラム側で決められます。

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

- `{events}` は、nukadoko が system を起動するとき、最初の `prepare` コマンドを実行する前に作成する空のファイル `events.jsonl` の絶対パスです。
  このファイルは OS の一時ディレクトリ配下の専用ディレクトリに配置されます。
  ディレクトリはモード 0700、ファイルはモード 0600 で作成し、run ディレクトリには決して置きません。
  プログラムは secret も含めてこのファイルに直接出力し、run ディレクトリは CI がアップロードするためです。
  run ディレクトリに入るのは、各行を redact した写しだけです。
  このディレクトリは system の停止時に削除されます。
  それより前に nukadoko が終了する場合は、そのときに削除されます。
- `{events}` を指定したサービスには、サービスごとに個別のファイルが用意されます。
  2 つのサービスが 1 つのファイルに追記することはありません。
  各行がどのサービスのものかは読み込んだファイルで決まるため、行自体にサービス名を含める必要はありません(「サービス」を参照)。
  `{events}` を指定しないサービスには、ほかのサービスが何を指定してもファイルは作成されません。
- nukadoko は、プログラムで指定されていない環境変数を設定しません。
  どのサービスも `{events}` を指定しない system にはファイルが作成されず、その step record にも `observed.events` は含まれません。
- nukadoko が serve しない system には、このファイルはありません。
  `url` の system、`serve` も `url` もない system、`build` コマンドの中で `{events}` を指定すると、何かを実行する前にその名前を挙げて拒否されます(「プレースホルダー」を参照)。
- step は `env` のほかの環境変数を受け取りますが(「env」を参照)、値に `{events}` を指定した環境変数は受け取りません。
  step が起動するプロセスは step の環境変数を引き継ぐため、それらのプロセスも同じです。
  step 自身のコードが追記した行はプログラムが出力した行として読まれ、claim が step の選んだ値をプログラムの報告値と取り違えてしまうからです。
- `--concurrency` のもとでは、親プロセスが各サービスのファイルを作成し、各 worker プロセスが自身の step のためにそれらのファイルを読みます。

各行は、`trace` フィールドに含まれる trace id に対応する step のものとして扱います。
`trace` は形式の定義どおりに読み取り、system の 8 文字で始まる `traceparent` か trace id 単体のみを対象にします。
プログラムのログの規則(行のテキスト内で最初に現れる該当 id を使う規則)はここでは使いません。
イベント内の値にも id が含まれうるからです。
この形式の 1 行として読めない行はどの step のものともみなさず、どの step のイベントにもそこからデータは取り込みません。
ただし、そのテキストがプログラムのログの規則で step の trace id を含むとき、その step はこれを `unreadable` に数えます。
その行がその step のどの行でもありえたからです。
よくある原因は、2 つの書き込みが混ざって継ぎ合わされた行です。

step は、プログラムのログと同じように各サービスのファイルを読みます(「trace context とプログラムのログ」を参照)。
待機しながら先へ読み進め、step の終了時点と自身の最後の行の到着時点のうち遅いほうから、どのファイルにも自身の行が 30 ms 届かなくなるまで待ちます。
待機時間の上限は合計 300 ms です。
ファイルはまとめて読みます。
あるサービスへのリクエストが別のサービスに行を出力させることがあり、片方だけを読んでいると、もう一方の行がまだ到着途中なのに待つのをやめてしまうからです。
あるサービスの行は step record の隣の `events.<service>.jsonl` に出力されます。
ここに入る各行は、解析済みの行を step の secret で redact し(trace id はそのまま残します)、JSON として出力し直したものです。
そのため、redact された値も JSON のまま保たれ、ファイルには読み取った内容がそのまま示されます。
`observed.events` には、step に 1 つとサービスごとに 1 つ、その集計が記録されます。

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

- `trace_id` と `stamped` は、`observed.program_log` と同じ値です。
  step の trace id は 1 つで、`stamped` は step が system のどのサービスへ送ったものであっても、`traceparent` を付けたリクエストの総数です。
- `services` には、nukadoko がファイルを読むサービスごとに 1 つの要素が、プログラムでサービスが定義された順に並びます。
  step がリクエストを送ったサービスのうち、イベントを読まないもの(`url` のサービスや `{events}` を指定しないサービス)は `null` です。
  サービスが 1 つだけのプログラムでは、`main` という要素が 1 つだけ含まれます。
- サービスの `stamped` は step がそのサービスへ送ったリクエスト数で、`stamped_spans` はそれらの span id の一覧です。
  送信順に並び、全サービス合わせて最大 1000 個まで記録されます。
  あとで record を読むとき、各リクエストを対応する `request` の行と突き合わせられます。
- `lines` は、step record の作成時点でそのサービスのファイルに記録されていた、該当 trace id を含む読める行の数です。
- `file` は、`lines` が 0 のとき `null` です。
- `kinds` は、それらの行を `kind` ごとに集計します。
  書き手自身の `x_` の種類、形式が定義しない種類、あとの版の行も、すべて行に記された種類で数えます。
- `unreadable` は、そのサービスのファイルのうち、テキストに該当 trace id を含み、1 行として読めなかった行の数です。
- `unowned` は、そのサービスを読む途中で通り過ぎた読める行のうち、どの step の trace にも属さない行の数です。
  `ready` の確認や BeforeAll の hook のリクエストのように nukadoko が `traceparent` を付けなかったリクエストや、プログラムが独自に作成した trace が該当します。
- `process_spans` は、step の `runCommand` のプロセスが受け取った `TRACEPARENT` の値に含まれる span id で(「trace context とプログラムのログ」を参照)、最大 1000 個まで記録されます。
  各サービスの `process_requests` は、そのいずれかを含むそのサービスの `request` の行の数です。
  つまり、プロセスが受け取った値を付けてそのサービスへ送ったリクエストの数です。
  これらは step の行に含まれます。
  プロセスはリクエストをいくつ送ってもよく、1 つも送らなくてもよいため、`whole` ではこれらの行を特定のリクエストと対応付けません。
  上限を決めるのは、プロセスが終了したかどうかです(後述の `processes-unbounded`)。
- `mcp_spans` は、step が `params._meta` に nukadoko の `traceparent` を入れて送った MCP の呼び出しの span id で(「MCP の呼び出し」を参照)、最大 1000 個まで記録されます。
  1 つもなければ省略されます。
  HTTP で system へ送った呼び出しは、同じ span id で `traceparent` を付けたリクエストとして送出されるため、その span は `stamped_spans` にも入り、対応する `request` の行がその呼び出しを閉じます。
  ほかの経路で送った呼び出しには、終わりを示す行がありません(後述の `mcp-unbounded`)。
- `whole` と `open` は、すべてのサービスの行にわたって、step 全体で 1 つの結果として求めます。
  ファイルが複数に分かれていても、trace は 1 本だからです。
  別のサービスが転送したリクエストのためにあるサービスが出力した行も、同じ trace id を含むため、ほかの行と同じようにここで数えます。
- `whole` は、次の条件をすべて満たすとき `true` になります。
  step が `traceparent` を付けたリクエストを少なくとも 1 つ送るか、`runCommand` のプロセスを実行するか、MCP の呼び出しを送っていること。
  送った MCP の呼び出しがすべて `traceparent` を付けたリクエストとして送出されていること。
  実行したプロセスがすべてプロセスグループのプロセスを 1 つも残さずに終了していること(`"group": "ended"`、「Records」を参照)。
  step がリクエストを送ったすべてのサービスのイベントを nukadoko が読んでいること。
  `traceparent` を付けたリクエストのそれぞれに、そのサービスのファイルで対応する `request` の行があること(step が送った span id で対応付け、trace id だけの行は出力したサービスの 1 リクエストとして数えます)。
  trace 内でキューに追加したジョブのそれぞれについて、追加したサービスのファイルに `enqueue` の行以上の数の `perform` の行があること。
  trace に読めない行がないこと。
  各サービスの行がファイルの上限に収まっていること。
  どのファイルも置き換えられていないこと。
- `open` は、`whole` が `false` である理由を、欠けを示す語ごとに次の順で並べます。
  特定のサービスに関わる欠けには `service` が付きます。
  同じ欠けが 2 つのサービスで起きた場合は 2 つの要素になり、サービス名の順に並びます。
  - `no-requests`: step が system へ `traceparent` を付けたリクエストを 1 つも送らず、`runCommand` のプロセスも実行せず、MCP の呼び出しも送りませんでした。
    行が終わりを知らせる処理を引き起こしておらず、何の処理も引き起こさなかったと示せる行もありません。
    ページを読むだけの Then がよくある例です。
  - `processes-unbounded`: step が実行した `runCommand` のプロセスが、まだ system へリクエストを送る可能性があります。
    step record を作成した時点でまだ動いていたか、プロセスグループのプロセスを残したままだったか(`"group": "running"`)、nukadoko がプロセスグループを見られない Windows 上で動いたかのいずれかです。
    プログラムは system へいくつリクエストを送ってもよく、1 つも送らなくてもよいため、すべてが行を出力し終えたと判定できる件数がありません。
    step 自身も `traceparent` を付けたリクエストを送ったかどうかにかかわらず、同じ扱いになります。
  - `calls` を伴う `mcp-unbounded`: step の MCP の呼び出しのうち、指定された件数が、終わりを知らせる行のない経路でサーバに届きました。
    stdio か、system とは別のオリジンへの HTTP が該当します。
    サーバはそうした呼び出しのためにまだ処理中かもしれず、system へいくつリクエストを送るかもわかりません。
  - `service` を伴う `service-unrecorded`: step はそのサービスへリクエストを送りましたが、nukadoko はそのサービスの実行イベントを読みません。
    そのサービスが `{events}` を指定していないか、`url` で動いているためです。
    そのサービスの処理がどこで終わったかを示す行がありません。
  - `service` を伴う `no-lines`: step はそのサービスへのリクエストに `traceparent` を付けましたが、そのサービスのファイルに該当 trace id を含む行がありません。
    書き手がない、環境変数が違う、行の到着が遅れている、のいずれかです。
  - `service` と `requests` を伴う `request-unreported`: step がそのサービスへ `traceparent` を付けて送ったリクエストのうち、指定された件数に `request` の行がありません。
  - `service` と `job_ids` を伴う `jobs-pending`: そのサービスが trace 内でキューに追加したジョブのうち、`perform` の行が `enqueue` の行より少ないものです。
    enqueue と perform は (サービス, `job_id`) ごとに突き合わせるため、あるサービスがキューに追加して別のサービスが perform したジョブは未処理のまま残ります。
    `job_id` はプログラム独自のもので、2 つのサービスが同じ id を使い得るためです。
  - `service` と `lines` を伴う `unreadable`: そのサービスの `unreadable` に記録された件数です。
  - `service` を伴う `truncated`: そのサービスの step の行が 16 MiB を超え、ファイルには先頭部分だけが保存されています。
  - `service` を伴う `file-replaced`: system の稼働中にそのサービスのファイルが置き換えられたか短くなり、それ以降は何も読み込んでいません。

`whole: false` は、それ以上何も起きなかったことを意味しません。
プログラムの処理がまだ続いているか、行が失われた可能性があり、`open` がどちらの理由かを示します。
system へ何も送らず、`runCommand` のプロセスも実行せず、MCP の呼び出しも送らなかった step は、決してそろいません。
その step が何の処理も引き起こさなかったと示せる行がないためです。
`runCommand` のプロセスを実行した step は、実行したプロセスのそれぞれが終了し、そのプロセスグループにプロセスが 1 つも残っていなければそろいます。
そのプロセスが起動した処理は、もう新しいリクエストを送れないためです。
また、step の切り出しは、そのプロセスが送ったリクエストの行も、`traceparent` を付けたリクエストの行と同じように待ってから確定します(「trace context とプログラムのログ」を参照)。
デーモンが `setsid` でするように、自分のプロセスグループを離れたプロセスは見えません。
そうしたプロセスがあとで行った処理によって step の trace に出力された行は、step の `events-late.<service>.jsonl` に入ります。
その行が届く前に step の行を数えた claim は、system の停止時に検出されます(後述の `after_system_stop`)。

record の作成後に届いた step の行も、その step の行です。
ストリームされた本文のあとにプログラムが出力するリクエストの行や、あとで perform するジョブの行がこれに当たります。
record 自体は書き直しません。
system の停止時、プログラムが止まったあとに各サービスのファイル全体を 1 回読み込み、そうした遅れた行を同じように redact して step record の隣の `events-late.<service>.jsonl` に出力します。
`run.json` の step には `"events_late"` が記録され、遅れた行があるサービスごとに `{ "lines", "file" }` の要素(16 MiB を超えた場合は `"truncated": true` も付与)が並びます。
run サマリは「What this run does not show」にあるその step の `after-record` の項目にそれらの行を記載し、`nuka do` は stderr の `events-late` の注記と、system の停止後に出力する自身の record の `events_late` に各ファイルを記載します。

同じ 1 回の読み込みで、各サービスのファイルの写しである `systems/<environment>/<service>/events.jsonl` も、そのサービスの `program.log` の隣に出力されます。
各行は同じように redact し、読めなかった行は redact したテキストのまま残します。
そしてファイルの行数を集計し、`run.json` のそのサービスの要素に記録します。

```json
"events": { "file": "systems/default/main/events.jsonl", "lines": 18, "owned": 15, "late": 1, "unowned": 1, "unreadable": 2, "undefined_kinds": {} }
```

- `lines` はファイルの全行数です。
  `owned` は system の trace id を含む読める行、`late` はそのうち step record のあとに届いた行、`unowned` は trace id を含まない読める行、`unreadable` は読めない行の数です。
  `undefined_kinds` は、形式が定義しない種類の行を種類ごとに集計します。
- `file` は、写しを出力できなかったとき `null` です。

プログラムが 1 行も出力しなかったとき、またはどの step record にも含まれない行がファイルにあるとき、そのサービスについて `run.json` の `limits` と run サマリの「What this run does not show」に `unrecorded-events` の要素が追加されます。
要素はサービスごとに 1 つ作成され、サービスが 2 つ以上ある system では各要素にサービス名が表示されます。
遅れた行は該当 step 自身の要素に記載され、サービスの要素に記載されるのは base や old の tree の system のときだけです。

```text
- **The program's execution events** (`unrecorded-events`, 1): what of them no step's record holds
  - system default, service shop: 2 lines are not one readable line of the format; the whole file is in `systems/default/shop/events.jsonl`
```

```text
  - system default: the program wrote no line to the file `{events}` names, so no step's record has an event
```

`url` の system には、nukadoko が読めるファイルはありません。
各 step の `observed.events` は `null` で、`run.json` の各サービスの `events` も `null` です。
この要素には次のように記載されます。

```text
  - system staging: not read, since the program runs at https://staging.acme.example, which nukadoko did not start
```

同じ 1 回の読み込みで、各 step の実行経路も集計します。
実行経路とは、step の trace の行に記録されたプログラムの処理を、各行の操作単位でそれ以上細かくせずに数えたものです。
step record の作成後に届いた行も、record 内の行と同じように数えます。
`run.json` の step では、`events_late` の隣の `path` に記録されます。
形式の例([docs/execution-events.ja.md](execution-events.ja.md) の「例」)のリクエストの実行経路は次のとおりです。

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

- `requests` には、各 `request` の行を報告した `service` と、その `method`、`route`、`status` が記録されます。
  並び順は step がリクエストを送った順(その span の `stamped_spans` 内での位置)で、そのあとに trace id だけの行と、step の `runCommand` のプロセスのリクエストが到着順に続きます。
- `entries` は、それ以外の行を、出力元のサービスと各種類が残すフィールドごとに集計します。
  種類の順は `error`、`db`、`http`、`job`、`flag` です。
  `error` は `class` と `handled`、`db` は `table` と `op`、`http` は `method`、`origin`、`path`、`status`、`job` は `name` と `phase`、`flag` は `name` と `side` で集計します。
  `flag` には、各行に記された `gate` が `flags` のセルと同じ形式で `gates` に入ります。
  同じ種類の中では、サービス名を先に、続いて値の順に並びます。
  そのため、あるサービスのデータベースへの書き込みは別のサービスへの書き込みとは別の項目になり、あるサービスが転送したリクエストは実際に処理したサービス側で数えます。
  system が複数のサービスを実行できるようになる前に出力された record の項目には `service` がなく、`service` のないキーが `service` を含むキーと同一視されることはありません。
- 実行経路には、データベースの読み取り、`tx` の行、行の id、`actor` は含まれません。
  読み取りは、今のところ対象外です。
  クエリ数はキャッシュの有無で変化するため、ほかに何も変わらなくても、同じ受け入れ基準の 2 回の実行で結果が違ってしまうからです。
  実行経路ではコミットの状態も参照しないため、ロールバックした書き込みも書いたものとして数えます。
- 書き込んだサービスのテーブルの一覧で記帳または基盤を持つとされるテーブルへの書き込みも、実行経路には残ります。
  その `db` の項目には、`{ "kind": "db", "service": "main", "table": "events", "op": "insert", "count": 1, "holds": "bookkeeping" }` のように `holds` が付きます。
  こうした書き込みを扱う文はありませんが、そのテーブルを読む別の読み手が関係する場合があるからです(「テーブルが持つもの」を参照)。
  各サービスの一覧はそのサービス自身の行だけに印を付けるため、同じ名前のテーブルが 2 つのサービスにあって別々のものを持っていても構いません。
- `maybe` は、trace の行のうち、どの行でもありえた行を数えます。
  読めずテキストに trace id を含む行、形式が定義しない種類の行、あとの版の行が対象です。
  書き手自身の `x_` の種類は数えません。
- `open` には、`observed.events.open` の規則で trace の欠けが記録されます。
  system の停止時に各サービスのファイルにあったすべての行で判定するため、step record の作成後に perform したジョブはもう欠けになりません。
- system のどのサービスにも実行イベントのファイルがないとき、また step が実行されなかったとき、step には `path` が記録されません。

head の step の実行経路に含まれる flag の項目から `run.json` の `flags` を作り、サービス、flag、側の組ごとに 1 つの要素を並べます。
flag を全員に有効にするか判断する読み手が、どの受け入れ基準がそれぞれの側で実行され、その結果がどうなったかを確認できるようにするためです。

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

- 側(`side`)には各行に記された値を使い、environment の `conditions` は決して使いません。
  condition は宣言にすぎず、off と宣言された system の中で 1 人だけ flag を有効にする scenario も書けるからです。
  step が両方の側を評価した実行は、上の例のように、その受け入れ基準を両方の要素に入れます。
- head の step の行に現れる `service`、`name`、`side` の組ごとに 1 つの要素が作られ、サービス、名前、側の順に並びます。
  同じ名前の flag を評価する 2 つのサービスは、別々の 2 つの要素になります。
  それぞれのプログラムが独自の切り替えを備えており、有効化を検討している読み手は特定の 1 サービスについて確認するからです。
  `service` はその行を含んでいたサービスの名前で、system が複数のサービスを実行できるようになる前に出力された record から読んだ要素には含まれません。
  どの行にも flag が現れないとき、`flags` は省略されます。
  そのため、flag を報告しないプログラムの run は以前と同じように読めます。
- head の system がプログラムの flag の一覧を読んだ場合(「一覧」を参照)、一覧で宣言されたすべての側も、その一覧に対応する primary のサービス配下の要素として追加されます。
  どの受け入れ基準も評価しなかった側の要素には `criteria` がありません。
  そのため読み手は、どの step も届かなかった側を届いた側と並べて確認できます。
  このとき各要素には `listed_in` が付き、一覧がその側を宣言している各 environment が run の順に並びます。
  行には現れたもののどの一覧でも宣言されていない側では、`listed_in` は空になります。
  flag の一覧を 1 つも読まなかったときは、どの要素にも `listed_in` は付かず、行に現れたものだけが要素になります。
- `only_side_evaluated: true` は、受け入れ基準が flag のもう一方の側を評価しなかったときに、評価された 1 つの側の要素に付きます。
  flag を有効にしようとしている人は、一覧がほかの側を宣言しているかどうかにかかわらず、もう一方の側が一度も実行されなかったことがわかります。
- `criteria` には、head の実行がその側で flag を評価した受け入れ基準が、断定の表の行の順に並びます。
  各要素には行の `verdict` と、その実行が属するセルが表の列の順に並びます。
  各セルには、表と同じ `environment`、`role`、`outcome`、`line` と、`gates` が入ります。
  `gates` にはそのセルの行に記された `gate` が並び、形式の語が先頭に来て、ゲートが記されていなかった行は `null` になります。
  ゲートごとに要素を分けずセル内に並べるのは、1 つの flag と側を 1 つの要素に保つためです。
- `counts` は受け入れ基準を `verdict` ごとに数え、どの受け入れ基準も 1 回だけ数えます。
  その断定で数えるのは、その側のセルのどれかが `required` のときだけです。
  その側で対照のセルにしか現れない受け入れ基準は、`controls` で数えます。
  その断定は、別の側の必須のセルによって決まったものだからです。
  対照のセルは成否とともに並び、表と同じように読めます。
  `broke` の対照は、決して証明になりません。
  ここでの断定はすべてのセルにわたる行の断定です。
  そのため、別の側の必須のセルで失敗した受け入れ基準は、この側でも `failed` になります。
- 各要素は証跡であり、flag に対する断定ではありません。
  nukadoko は、flag を有効にしてよいかを判断しません。
  `name` と `side` は行に記されたそのままの語です。
  そのため読み手は、プログラムの稼働環境で同じ flag について記録されている情報と、この 2 つの値で要素を突き合わせます。
- `url` の system は要素を作りません。
  nukadoko はその行を読まないからです。
  hook のリクエストが引き起こした行も要素を作りません。
  どの step の trace id も含まないからです。
  `--base` のもとでの base や old の system の実行も、要素を作りません。
  それらのセルは、すでに表に示されているからです。
  削除された受け入れ基準も、実行がないため要素を作りません。

run サマリでは、「Flags」の下に各要素を 1 行ずつ並べます。
サービス名を表示するのは要素全体で 2 つ以上のサービスが含まれるときだけなので、サービスが 1 つのプログラムや、1 つのサービスだけが flag を報告した run は以前と同じように読めます。

```text
- `quick_reorder` `on`, 5 criteria: 3 held, 1 proven, 1 failed; gates `boolean`, `actor`
```

```text
- service `shop` `quick_reorder` `on`, 5 criteria: 3 held, 1 proven, 1 failed; gates `boolean`, `actor`
```

run は、各受け入れ基準について 2 つの側の step の実行経路を比較します。
変更を全員に有効にしようとする人が、もう一方の側でプログラムの振る舞いがどう違うかを確認できるようにするためです。
`nuka run --base` のもとでは、各 environment の base の system と head の system が組になり、base の system がそこで実行した行を比較します。
両方のプログラムのサービスが `{events}` を指定していれば、そこで head のセルが必須で実行されたすべての行が対象になります(「断定」を参照)。
組のキーにはサービス名が含まれるため、片側だけでイベントを出力するサービスは自身のキーすべてが差分として現れ、側のあいだで名前が変わったサービスは 1 つ消えて 1 つ増えたものとして表示されます。
また、run 内の 2 つの environment が宣言する `conditions` がちょうど 1 つの condition だけ違うとき、その 2 つも組になります。
`run.json` の `paths` には組ごとに 1 つの要素が並び、基点との組が先に来ます。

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

- `between` は、2 つの側で何が異なるかを示します。
  `{ "kind": "base" }` では、a 側がその environment の base の system で、b 側がその head の system です。
  base の system はほかの行を実行しないため、基点との組では、その environment で head のセルが必須で実行された行を比較します。
  `{ "kind": "condition" }` は、異なる 1 つの condition と、a 側および b 側での値を示します。
  a 側は、もう一方が `true` のときに `false` または未宣言(`null`)になっている environment で、そうでなければ `environments` の中で先に来るほうです。
- どちらの側も、1 つの feature ファイルから作られた head の pickle を実行します。
  base の system の tree には head の features ディレクトリが含まれるためです。
  したがって、step は行番号で揃えます。
  old の system は基点の feature ファイルを実行するため、比較の側にはなりません。
  `--repeat` や証明の実行では実行回数が増えるため、a 側と b 側はそれぞれそのセルの最初の実行を読みます。
  受け入れ基準の `a` と `b` には、その実行と、そのセルの `outcome` および `line` が記録されます。
  base が実行経路のためだけの実行を行った行では、セルの代わりに `for_paths` が記録されます。
- a 側と b 側の件数は、それぞれ範囲で表します。
  実行経路に欠けがない step では `[n, n + maybe]`、欠けがあれば `[n, 上限なし]` です。
  形式の 2 つの性質により、この範囲を狭められます。
  リクエストの行はそのリクエスト自身の処理のあとに出力されるため、欠けが `jobs-pending` だけならリクエストの行はすべてそろっており、リクエスト数には上限があります。
  system に何も送らず行も 1 つもない step の実行経路は、厳密に空です。
  flag は、観測されたかどうかの有無で数えます。
- 2 つの件数は、どちらも厳密な値で等しいときに同じ、範囲が重なり得ないときに `changed`、それ以外のときに `open` になります。
  そのため、欠けた行がまだ届きうる件数は変化として扱われず、欠けた行が届き得ない件数は変化として扱われます。
  `gaps` には、その step での a 側と b 側の欠けが記録されます。
  どちらかの側の項目が印を付けたテーブルでの違いには、その項目の `holds` が付きます。
- 受け入れ基準の `result` は、`holds` の付いた違いを除いたすべての違いから判定します。
  step に変わった項目があるか、片側だけで実行された step があれば `changed`、違いがすべて決まらないものなら `open`、違いが `holds` の付いたものだけなら `marked_only`、それ以外なら `same` です。
  これにより、どの文も扱わない箇所のせいで受け入れ基準が読み手の最初に並ぶことはなく、記帳が違う受け入れ基準が `same` になることもありません。
  決まらない件数がどれも a 側と b 側で同じ範囲で、各 step の欠けを示す語も両側で同じなら、`open` の受け入れ基準は代わりに `same_so_far` になります。
  run で観測したものに違いはありませんが、欠けた行によってまだ違いが生じる可能性があります。
  `counts` は `result` ごとに別々に数えます。
  `ran: "a"` の step は、b 側の実行がその前に止まったため a 側だけで実行されました(`"b"` はその逆です)。
  その step が行った処理は、その step 自身の `path` に記録されています。
  `steps` には違いのある step だけが入り、`same` の受け入れ基準には含まれません。
- 基点と比較するとき、`changed` の受け入れ基準には違いを説明するものとして `explained_by` が付きます。
  `intent` は、変更の意図のいずれかの行がその違いをすべて宣言していることを示します。
  該当する各違いには、その行番号が `intent` に記録されます(「変更の意図」を参照)。
  `criterion_change` は、受け入れ基準が `new` または `changed` であることを示します。
  人は変更とともに新しい文を承認し、その文が変更後の振る舞いを示します。
  `null` は、受け入れ基準が `unchanged` であり、その違いを変更の意図のどの行も宣言していないことを示します。
  つまり、変更で宣言されたもののどれもその違いを求めていません。
  これは、文に書かずに作者が意図した変化か、回帰のどちらかです。
  受け入れ基準がすべて `unchanged` のままのリファクタでは、1 つもあってはなりません。
  このフィールドが付くのは `changed` の受け入れ基準だけです。
  `open` のものはまだ同じと判明するかもしれず、`marked_only` のものはどの文も扱わない箇所だけが違うためです。
  environment の組では 2 つの側のあいだでどの文も変わっていないため、このフィールドは付きません。
- flag の側は environment の組で切り替える対象であり、変化ではありません。
  そのため、そこでは `flag` の項目を比較せず、サマリの見出しに condition を表示します。
  基点と比較するときは flag の側もプログラムの振る舞いなので、側が変わった flag はほかの違いと同じように扱われます。
- `not_compared` には、比較しなかった受け入れ基準が、`did not run in reorder-off` のような理由とともに並びます。
  base の system で実行しなかった行の理由は `did not run at the base` です。
- `unread` には、その組のどの受け入れ基準も比較しなかった理由が入ります。
  nukadoko が実行イベントを読まない `url` の system が片側にある場合などが該当します。
  基点との組では、`the base's program file names no {events}, so the base system wrote no execution events` もこれに当たります。
  レビュー対象の変更が `{events}` を追加する変更であれば、これが通常の理由です。
  どの行も実行されなかったため base の system が起動しなかった environment では、組の各受け入れ基準が `did not run at the base` になります。
  どちらの system も実行イベントを読まなかった組は要素にならず、比較した組が 1 つもないとき `paths` は省略されます。
- 比較結果は証跡であって判定ではないため、変更の意図が宣言されるまでは(後述)、どの finding もこれによって失敗しません。
  `run.json` 自身のフィールドだけを読むため、`run.json` 単体から同じ比較を再現できます。

run サマリは、「Removed criteria」のあとの「Changed paths」の下に、environment の各組の見出しを設け、基点との組はまとめて `base → head` という 1 つの見出しの下に置きます。
各見出しには件数の行が付きます。
件数の行では、受け入れ基準を最も重大な結果にまとめて 1 回だけ数えます。
そして、実行経路が変わったか決まらない受け入れ基準を、見出しごとに最大 20 件まで並べます。
`base → head` の下では、複数の environment で同じ行が出た受け入れ基準を、それらの environment を挙げて 1 回だけ並べます。
側が変わった flag は、``flags `quick_reorder` `off` → `on` `` のように 1 つの違いとして表示されます。
`base → head` の下では、2 つ目の行で、比較した `unchanged` の受け入れ基準を同じように最も重大な結果で 1 回ずつ数えます。
すべてが `same` なら、その行は `Each of the 2 unchanged criteria compared did the same at the base and at head.` のように表示されます。
リファクタのレビューで読み手が探すのはこの一文です。
並べる受け入れ基準は 4 つの群に分かれ、それぞれ専用の 1 行の見出しの下に次の順で並びます。
変わった `unchanged` の受け入れ基準(`explained_by: null`)、違いを意図が宣言している受け入れ基準、変わった `new` か `changed` の受け入れ基準、違うかもしれないもの(`open` と今のところ同じもの)の順です。
意図の行が宣言する違いの末尾には、`(intent row 1)` のように該当行が付きます。
これにより、feature ファイルのどこも説明しない違いを最初に確認でき、人が新しい文を承認する違いはそれと分けて読めます。
受け入れ基準は、変わった項目と片側だけで実行された step の処理のうち最も上位の種類で順位付けします。
種類の順は errors、writes、outgoing calls、jobs、requests、flags、書き手自身の種類で、そのあとは表の順です。
今のところ同じ受け入れ基準は最後に来て、両側に共通の欠けを示す語を挙げた 1 行で表示されます。
読み手が最初にそこへ目を取られないようにするためです。
`holds` の付いた違いは受け入れ基準の行には含めず、順位付けにも使いません。
一覧のあとに、そうした違いのある受け入れ基準を専用の見出しの下に表の順で、見出しごとに最大 20 件まで改めて並べます。
各違いにはそのテーブルが持つものを添え、違いがそこにしかない受け入れ基準は `different only in bookkeeping or infrastructure writes` として数えます。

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

この仕組みがカバーしない範囲は次のとおりです。

- step 自身のコードがファイルに追記した行は、プログラムの行として読まれます。
  step に渡される情報にファイルパスは含まれませんが、ファイルは OS の一時ディレクトリにあるため、そこでファイルを見つけて書き込んだ step は区別できません。
- step が読み込んだページが、その step の終了後に送るリクエストには、次の step の trace id が付きます。
  そのため、その行は次の step のものとして扱われます。
- `url` の system や、`{events}` で指定されたファイル以外の場所に行を出力するプログラムは対象外です。
- system の停止後にプログラムのプロセスが出力した行(停止後も残るジョブ実行プロセスなど)は、どのファイルにも記録されません。
  停止時の読み込みはすでに終わっており、ファイル自体が削除されるためです。
- あるサービスがキューに追加し、別のサービスが perform したジョブは未処理のまま残ります。
  enqueue と perform はサービスごとに突き合わせるためです。
  `job_id` はプログラム独自のもので、2 つのサービスが同じ id を使い得るためです。
- サマリの「Changed paths」の行には、サービス名を付けずにプログラム自身の語で項目が表示されます。
  そのため、同じ名前のテーブルに書き込む 2 つのサービスはそこでは区別がつきません。
  サービス名は `run.json` のキーに記録されます。
- 変更の意図は実行経路が残すフィールドで行を絞り込み、サービスでは絞り込みません。
  そのため、あるサービスのテーブルへの書き込みに関する行は、別のサービスの同じ名前のテーブルへの書き込みも対象にします。
- 実行経路は各行の操作単位で集計し、それより細かくは区別しません。
  読み取り、行の id、actor、書き込みが永続化したか、書き込みの実行場所(リクエスト内かジョブ内か)、件数を超えたリクエストの順序は記録しません。
  書き手自身の種類(`x_decision`)は、変更の意図がそのフィールドを指定しない限り、種類単位でのみ数えます。
  外部への呼び出しのループバックのホストの `origin` は、ポート番号を除いて保持します。
  ポート番号はテストの実行時に動的に選ばれるためです。
  実行経路の比較は、`--repeat` のもとで a 側や b 側の実行結果が食い違っていても、それぞれそのセルの最初の実行を読みます。
- 基点と比較するとき、プログラムが `{events}` を指定しておらず、ある environment でどの行も実行しなかった基点には、それを示す記録が残りません。
  そのため、そこでの受け入れ基準は基点で実行されなかったものとして扱われます。

#### 変更の意図

`unchanged` の受け入れ基準の違いは、文に書かずに作者が意図した変化か、回帰のどちらかであり、比較だけではどちらかを判別できません。
そこで変更では、判定対象の作業より前に、振る舞いをどう変えるつもりかをリポジトリ直下の `INTENT.md` に宣言できます。
形式は「対象 × 観測 × 前 → 後」の Markdown 表 1 つで、各セルは実行イベントの形式の語で記述します。
仕様は [docs/intent.ja.md](intent.ja.md) で定めており、アプリケーション独自の全契約の決定比較ツールなど、nukadoko 以外のツールも同じファイルから自身が生成する行と照合できるよう設計されています。

```markdown
| Target | Observation | Before | After |
| --- | --- | --- | --- |
| x_result.reason=plan:team x_result.seats>=10 | x_decision x_result.features | ["projects","sso"] | ["projects","sso","audit_log"] |
| @overage | http method=POST path=/usage_records | 0 | 1 |
| | x_decision x_result | | |
```

`nuka run --base <ref>` は、head の作業ツリーにあるファイルのテキストが ref のものと異なる場合にこのファイルを読み込みます。
基点に同じテキストのファイルがある場合は、前の変更の意図とみなされるためです。
読み込んだ場合、`run.json` の `intent` に各行の結果が記録されます。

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

- `declared_in` は、ref のあとでこのファイルを追加または変更した最初のコミットです。
  `first` は、それが変更の最初のコミット、つまり判定対象の作業より前のコミットかどうかを示します。
  `changed_after` には、そのあとファイルを変えた各コミットが記録されます。
  意図自体の変更も、レビューする人が承認すべき対象だからです。
  作業ツリーにしかファイルがない場合、`declared_in` は `null` になり、`uncommitted` は作業ツリーのファイルが HEAD のものと異なるかどうかを示します。
- 各行は、対象に挙げた tag がすべて付いた比較済みの受け入れ基準を対象とします。
  対象または値のないフィールドが行の値を読む場合は、どちらかの側の step に該当する行がある受け入れ基準を対象とします。
  基点との組の比較では、行の内容どおりに動いた違いが、その行で宣言されたものとして扱われます。
  件数であれば `before` から `after` への変化であり、値のないフィールドであれば、1 つの step 内で `before` の値を含んでいた行がなくなり、同じ数の `after` の値を含む行が現れた変化を指します。
  前と後がどちらも空の行は違いを宣言せず、観測対象が変わらないことを示します。
- 各行は、対象の受け入れ基準すべてがそのとおりになったとき `as_intended`、そうならなかったものがあるとき `not_happening`、比較済みのどの受け入れ基準も対象にならなかったとき `not_reached` です。
  `not_reached` は scenario がその行をカバーしていないことを示し、ほかの比較で扱われる場合があります。
- step の実行経路では、書き手自身の種類を、行が読むすべてのフィールドについて基点でも head でも同じように集計し、それ以外では種類だけで数えます(「実行イベント」を参照)。
  各値は redact されます。
- 変更の意図がある場合、run は次の問題ごとに受け入れ基準または行を示して失敗します。
  意図のどの行でも宣言されていない違いがある受け入れ基準(`intent-unintended`)、`not_happening` の行(`intent-not-happening`)、ファイル読み込み時の問題(`intent-unread`)です。
  `not_reached` の行では失敗しません。
  そのため、リファクタでは行のない表か変わらないことを示す行を宣言しておけば、どのような違いが生じても失敗します。
- 行の判定には各受け入れ基準の tag とファイルの内容を読みます。
  `run.json` にはそれらの情報が丸ごとは含まれないため、判定を再現できるのは run だけです。

run サマリには、「Changed paths」の前に意図のセクション「Intent」が置かれます。
いつ宣言されたか、その後の各変更、各行とその結果、意図で宣言されていない振る舞いをした受け入れ基準の件数が表示されます。

```text
## Intent

`INTENT.md` was declared in `dbb15c8abd7b` (Declare the intent: team with 10+ seats gets the audit log), the change's first commit.

1 row: 1 intended but not happening.

- row 1 `x_result.reason=plan:team x_result.seats>=10` `x_decision x_result.features`: `["projects","sso"]` → `["projects","sso","audit_log"]`; intended but not happening in `features/entitlements.feature:7`; as intended in `features/entitlements.feature:11`

2 criteria compared with the base did something the change does not declare, listed first under "Changed paths".
```

#### 実行イベントの数についての claim

Then では、前の step の実行中にプログラムが行った処理を claim にできます。
たとえば "nothing was written" や "the score row was inserted once" のような文です。
claim step は `events` でその件数を定義し、claim はそのキーを実際の値として参照します。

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

- `of` は、そのキーが実行イベントを数える対象の step、または候補 step のリストです。
  `from` のキーの生産者と同じく、scenario の前の行でちょうど 1 つが実行され、最後に実行した行が数える対象になります。
  1 つも実行されていないとき、claim は判定できなかった(`unjudged`、`producer-not-run`)になります。
  2 つが実行されたときも `unjudged` になり、その両方を示します。
  `nuka check` は system の起動前に、それぞれをエラー `events-producer-missing` と `events-producer-ambiguous` として報告します。
  前の行にどの step にも一致しない行がある場合、生産者が見つからないエラーは保留されます。
  その行が生産者のタイプミスかもしれず、その行自身の `undefined-step` エラーですでにチェックが失敗するためです。
- `count` は、種類とその種類のフィールドの値で行を選びます。
  種類とフィールドは [docs/execution-events.ja.md](execution-events.ja.md) で定義されたものを使い、`{ kind: "db", table: "scores", op: "insert", committed: true }` のように指定します。
  フィールドには単一の値か値のリストを指定でき、いずれかに一致した行が選ばれます。
  `null` を指定できるのは、形式で `null` が意味のある事実として定義されている箇所だけです。
  値は文から取得することもでき(`{ sentence: "table" }`)、期待値の文のキーと同じ規則に従います(「期待値の出所」を参照)。
  その場合、claim 側でそのキャプチャを参照する必要はありません。
  `op` に書き込みが含まれ得る `db` の選び方では、`committed` を必ず指定します。
  指定しないと、ロールバックした書き込みまで書かれたものとして数えてしまうからです。
  `op: "read"` だけのときは `committed` を指定しません。
  `table` を指定しない `db` の選び方では、プログラムのテーブルの一覧で記帳または基盤を持つとされたテーブルが除かれます(「テーブルが持つもの」を参照)。
  テーブルを指定した選び方では、そのテーブルが何を持っていても数えます。
  書き手自身の `x_` の種類、形式が定義しない種類やフィールド、フィールドの許可値以外の値は、import 時に拒否されます。
  TypeScript の step ファイルでは、先に選び方の型検査で拒否されます。
- `service` にプログラムのサービスを 1 つ指定すると、そのサービスの行だけを集計します(`{ of: PlaceScore, count: { ... }, service: "billing" }`)。
  省略すると、step の trace にあるすべてのサービスの行を集計するため、「何も書き込まれなかった」はどのサービスも書き込まなかったことを意味します。
  run が起動する system のいずれにも存在しない `service` を指定するとエラー `events-service-unknown` になり、`nuka check` が何かを実行する前に報告します。
  メッセージにはプログラム自身のサービス一覧が表示されます。
  存在しないサービスの件数は常に 0 になり、それに対する claim がすべて 0 を読んでしまうためです。
  名前はサービス名の形式(小文字の英字、数字、`_`、`-`)に従います。
- そのキーに対する claim は件数だけを読み、`view`、`at`、`count`、`each`、および内部へのパスは指定できません。
  比較は `equal`、`not-equal`、`greater-than`、`at-least`、`less-than`、`at-most` で、期待値は文が示す数です。
  具体的には `{n:int}` のようなキャプチャか、リテラルの規則で許可されたリテラル(数字、数の語、`once`、`twice` はすべての比較で使用でき、0 を表す `never`、`no`、`none`、`nothing` は `equal` のみで使用できます)です。
  events のキーは `from` のキーや args のキーと重複できません。
  また、すべてのキーがいずれかの claim で参照されている必要があります。
  これらに違反すると import 時に拒否されます。

step が claim を判定するときは、前の step の trace の行を、その step のファイル切り出しの開始位置から読みます。
そこから後ろにある、どの step にも属さない行も合わせて読みます。
前の step の実行イベントがまだそろい得る間、つまり `open` に `no-lines`、`request-unreported`、`jobs-pending` が含まれる間は待機します。
そろったとき、行が増えても閉じられない欠けが生じたとき、または待ち時間が上限に達したときに待機を終えます。
待ち時間の上限は、claim step の `timeout`、10 秒、またはプロジェクトの `stepTimeout` のうち最も短い時間です。
claim が成り立つまで待つことは決してありません。
`poll` が読み直すのは `observe` だけであり、実行イベントではありません。

件数は範囲で表されます。
そろっている読みでは `[yes, yes + maybe]`、そろっていない読みでは下限 `yes` 以上で上限なしです。
`maybe` は、一致する可能性がある行を原因ごとに数えた値です。
読めない行、形式が定義しない種類やバージョンの行、選び方で指定したフィールドが欠けているか不正な行、除外対象のテーブルのものかもしれない `db` の行(`holds_unknown`: テーブルの一覧を読めなかった、または書き手がテーブル名を特定できなかった場合)、コミットの状態が不明な書き込み(docs/execution-events.ja.md の「文の変更が永続したか」を参照)、およびどの step にも属さない行が含まれます。
claim は、範囲内のどの値でも同じ結果になるときにだけ成り立つか成り立たず、そうでなければ判定できなかった(`unjudged`)になります。
その `reason` には最初の欠けを示す語が含まれます。

```text
the events of place-score@4 are not whole (jobs-pending): job 3f2a9c4100000000 was enqueued and has not performed, so the count is at least 1, with no upper bound, and equal 1 is not known
```

system が選んだ種類の行を 1 つも報告していない間は、読みはそろっていません(`kind-unreported`)。
その種類を報告しないプログラムで、不在の主張が誤って成り立ってしまうのを防ぐためです。
`url` の system では `system-unread`、`{events}` を指定しないプログラムでは `inlet-unnamed` になります。
どちらの場合も claim は `unjudged` になり、`reason` には `were not read` が含まれます。
`nuka check` は、同じ `--env` 指定で run が起動する system について、その両方を検出します。
nukadoko が serve する system でプログラムが `{events}` を指定していない場合は、プロジェクト自身のファイルで修正できるため、エラー `events-inlet-missing` になります。
ただし、`nuka run --base` の base と old の tree ではこのエラーで停止しません。
それらの tree のプログラムは基点のコードと組み合わせて実行されるため、`{events}` を指定する変更より前の基点ではこれが通常の状態だからです。
そこでは実行イベントの数についての claim だけがそれぞれ `inlet-unnamed` で `unjudged` になり、tree のほかの claim は通常どおり実行されます。
`url` の system とプログラム設定のないプロジェクトでは警告 `events-unread` になります。
そうした system は共有の staging サーバのようにプロジェクトが直接動かしていないことが多く、ほかの scenario はそのまま実行できるからです。

claim step の record には、各読みの結果がキーごとに `events_read` に記録されます。
読みで数えたすべての行は redact され、record の隣の `events-read.jsonl` に保存されます。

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

- `of` は実行イベントを読んだ step、`trace_id` はその trace id です。
  前のどの行も実行されていなかったとき、どちらも `null` です。
- `count` は文から取得した値を埋めたあとの選び方です。
  `service` にはキーで指定したサービス名が入り、全サービスの行を数えるときは省略されます。
- `range` は `{ "at_least", "at_most" }` で、読みがそろっていないとき `at_most` は `null` です。
- `counted` は、`at_least` が数えた行を報告内容ごとにグループ化し、行数の多い順に並べたものです(`{ "kind": "db", "fields": { "op": "insert", "table": "events" }, "lines": 1 }` など)。
  各グループのフィールドは下の表に示します。
- `left_out` は、除いた行がある場合にのみ含まれます。
  テーブルの一覧で印が付けられたテーブルの行を `counted` と同じくグループ化し、`{ "kind": "db", "fields": { "op": "insert", "table": "events" }, "lines": 1, "holds": "bookkeeping" }` のように各テーブルが持つものを添えます。
  除かれるのは `at_least` で数えるはずだった行だけなので、ロールバックした書き込みはどちらにも入りません。
- `whole` と `open` は `observed.events` と同じ規則で決まり、そこに読みの欠けである `producer-not-run`、`system-unread`、`inlet-unnamed`、`kind-unreported` が加わります。
  1 つのサービスだけを指定したキーであっても、これらは全サービスにわたる trace 全体の状態です。
  別のサービスで起きている欠けは、そのサービスがこれから送る処理かもしれず、trace 全体がそろっていない間は特定サービスの件数もそろったとみなせないためです。
- `lines` は読みが数えた trace の読める行、`unreadable` はテキストに trace id を含み読めなかった行、`unowned` は読んだ範囲内でどの step にも属さない読める行の数です。
- 読みが 1 行も数えなかったとき `file` は `null` です。
  行の合計が 16 MiB を超えたときは `"truncated": true` が付きます。
- `waited_ms` は読みで待機した時間です。

グループのフィールドには行が報告する操作を表す値が入り、id や外部への呼び出しの path のように 1 行ごとに固有の値は含まれません。
そのためグループ数はプログラムの語彙に従い、record にはすべてのグループが並びます。
どのフィールドも形式で必須とされているため、数えたすべての行に含まれます。

| 種類 | グループのフィールド |
| --- | --- |
| `request` | `method`、`route`、`status` |
| `db` | `op`、`table` |
| `tx` | `phase` |
| `job` | `name`、`phase` |
| `http` | `method`、`origin`、`status` |
| `flag` | `name`、`side` |
| `error` | `class`、`handled` |

`db` のグループにはコミットの状態は含まれません。
選び方の `committed` によって、数えるすべての行のコミットの状態がすでに確定しているためです。

claim の record では、範囲が単一の数値なら `actual` に、そうでなければ `actual_range` に件数が記録されます。
両方が同時に含まれることはありません。
読みの `counted` と `left_out` も record に保持されます。
`actual_from` は `events:<step>@<line> count <selection>` になり、サービスを指定したキーでは末尾に ` in service <name>` が付きます。
`measured` は、claim step 自身の `events_read.<key>` を指します。

```text
0 (events:open-room@4 count db where op in [insert, update, delete, other], committed true) equal 0 (literal:nothing) held; measured: events_read.writes
```

結果と reason のあとに、数えた行が表示されます。
claim が成り立ったか、成り立たなかったか、`unjudged` かを問いません。
成り立った場合であっても、claim が意図しない行まで数えていた可能性があるためです。
たとえば GET で feature flag を確認し、その履歴を記録するページでは、claim が想定していないテーブルによって "nothing was written" が成り立たなくなります。

```text
1 (events:open-room@4 count db where op in [insert, update, delete, other], committed true) equal 0 (literal:nothing) broken; counted 1 line: db insert into events; measured: events_read.writes
```

プログラムのテーブルの一覧で `events` が記帳を持つとされている場合、その行は除かれます。
行の末尾には、数えた行に続いて、除いた行がそのテーブルが持つものとともに表示されます。

```text
0 (events:open-room@4 count db where op in [insert, update, delete, other], committed true) equal 0 (literal:nothing) held; left out 1 line: db insert into events (bookkeeping); measured: events_read.writes
```

グループが複数ある場合は、`counted 3 lines: 2 db insert into scores, 1 db update rankings` のように各グループの行数が示されます。
4 つ目以降のグループは、`..., and 4 more lines in 2 groups` のように残りの行数とグループ数でまとめられます。
1 行も数えなかった場合は何も追加されず、1 行も除かなかった場合は `left out` も追加されません。

単一の数値に定まらない場合は、その箇所に範囲が表示されます。

```text
at least 1, with no upper bound (events:place-score@8 count db where table scores, op insert, committed true) equal 1 (literal:once) unjudged: the events of place-score@8 are not whole (jobs-pending): ...
```

claim を判定したあとに、trace の行が遅れて届くこともあります。
リクエストの行を内部の処理より先に出力する書き手を使っていた場合や、待機が先に終わった場合などです。
system が停止すると、nukadoko は trace のすべての行で各読みを数え直します。
数え直した件数による判定が claim の判定と異なった場合、`run.json` の該当 claim に `after_system_stop` が記録されます。

```json
"after_system_stop": { "lines": 2, "range": { "at_least": 1, "at_most": 1 }, "outcome": "broken", "reason": "1 line of the trace of step \"open-room\" arrived after this claim was judged on 1 line, and the stop counted 1 more line: db insert into events; over all 2 lines, the count is exactly 1, so the claim breaks" }
```

`reason` には、system が止まったときの数え直しで数えられ、claim の判定時には数えられなかった行が、claim の行と同じ表現で記載されます。

step record は書き直しません。
その実行のセルは `broke` になり、`reason` には `a claim at line 6 was judged before every execution event it counts had arrived` が記録されます(「断定」を参照)。
まだ行が届き切らないうちに判定されたため、セルはどちらの結果も証明しません。
scenario 自体は通っていた可能性があるため、`nuka run` はこの実行を所見 `claim-judged-early` として報告し、run サマリの該当 claim の行に `after the system stopped, <reason>, and the cell is broke` が付記されます。

この仕組みがカバーしない範囲は次のとおりです。

- system にリクエストを送らず、`runCommand` のプロセスも実行せず、MCP の呼び出しも送らなかった step の実行イベントは、そろうことがありません(`no-requests`)。
  record の作成時点でプロセスがまだ動いていた step、プロセスグループのプロセスを残したままだった step、Windows でプロセスを実行した step の実行イベントもそろいません(`processes-unbounded`)。
  stdio やほかのオリジンへ MCP の呼び出しを送った step も同様です(`mcp-unbounded`)。
  そのため、こうした件数についての claim は、`at-least` のように下限以上のどの数でも成り立つ比較でのみ成り立ちます。
- どの step にも属さない行は数える対象の step のものかもしれず、範囲を広げます。
  リクエストの trace を付けずに行を出力するプログラムでは、不在を示せないままになります。
- デーモンが `setsid` でするように、自分のプロセスグループを離れたプロセスは見えません。
  グループの残りが終了すれば step はそろったと判定され、claim の判定後にデーモンが引き起こした行は system の停止時にしか見つかりません。
- system の停止後に出力された行は、どの件数にも含まれません。
- テーブルを指定しない選び方では、受け入れ基準が対象としている場合でも、印の付いたテーブルへの書き込みが除かれます。
  そうしたテーブルを扱う step では、テーブル名を明示します。

### MCP の呼び出し

プログラムは、Model Context Protocol(MCP)を通じて agent に機能を提供できます。
呼び出す tool、読む resource、取得する prompt などです。
agent と同じようにそれらを呼び出す step ではプロトコル公式 SDK の `Client` をそのまま使い、nukadoko は独自のクライアントを追加しません。
`nukadoko` の `measureMcp`(gem では `Nukadoko.measure_mcp`)でクライアントの transport を包むと、step がその transport を通して送る各呼び出しが step record に記録されます。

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
  参照するのは、どの MCP の transport にもあるメンバ(`start`、`send`、`close`、`onmessage`、`onclose`)だけです。
  そのため、stdio でも streamable HTTP でも、どの版の SDK の transport にも対応でき、nukadoko 自体は SDK を import しません。
  それ以外のメンバはすべて transport 自身のものがそのまま残ります。
  stdio の transport の `pid`、HTTP の transport の `sessionId`、`instanceof` の結果も変わりません。
- `Nukadoko.measure_mcp(transport)` は、mcp gem のクライアントが transport に対して呼ぶ 2 つのメソッド、`send_request` と `send_notification` を計測し、ほかのメソッドはそのまま transport に渡します。
  `send_request` が応答を返すため、呼び出しは step が次へ進む前に応答を受け取るか、例外を発生させます。
  そのため、Ruby の行には `unanswered` も `after_step_end` もありません。
  クライアントが独自のスレッドから送るリクエスト(`cancellation:` を渡した呼び出し)は step の外で実行され、どこにも記録されません。
- この関数は `ctx` のメンバではなく import で提供されます。
  理由は `runCommand` と同じです。
  クライアントは通常、scenario の fixture 内(どの step の外でも)で接続し、複数の step から呼び出すため、`send` のたびにその時点で実行中の step を特定します。
  step の外で送ったメッセージ(上の fixture でのクライアントの `initialize`)は、渡されたとおりに送信され、どこにも記録されません。
- step の呼び出しでは、step の trace context を `params._meta.traceparent` に設定して送信します。
  これは MCP が W3C Trace Context 用に定めているキーで、span id はその呼び出しごとに生成されます(「trace context とプログラムのログ」を参照)。
  すでに値が入っているメッセージはそれを保ち、`params` がオブジェクトでないメッセージはそのまま送信します。
  この値を自身の処理の trace に転記するサーバは、その呼び出しに関するログ行や実行イベントをその step のものとして出力できます。
- system のオリジンへの HTTP では、transport が呼び出しのために送るすべてのリクエストに、同じ値が `traceparent` ヘッダとして付与されます。
  そのリクエストは step が `traceparent` を付けたリクエストになり(`stamped`、`stamped_spans`)、プログラムが出力する `request` の行がその呼び出しを閉じます。
  そのため、その呼び出しが書き込んだ件数は厳密な数値として求められます。
- stdio やほかのオリジンへの HTTP では、この値は `_meta` にだけ入ります。
  そうした呼び出しには終わりを知らせる行がないため、step の実行イベントは `mcp-unbounded` で開いたままになります(「実行イベント」を参照)。
  stdio のサーバの処理が step のものになるのは、その値を `traceparent` ヘッダに入れて system へリクエストを送った場合だけです。
  サーバ自身が実行イベントを出力することはできません。
  nukadoko のプロセスは `{events}` のパスを保持しないため、transport が起動するどのプロセスにも渡らないからです。
- step の呼び出しは、行で終了を報告できる処理として扱われます。
  そのため、MCP の呼び出しだけを行った step には欠け `no-requests` は付きません。
- `measureMcp` は判定を行いません。
  `isError: true` の結果も JSON-RPC のエラーも step が読み取る応答であり、その意味は step のコードで決めます。
- `connect` の呼び出し内に直接 `new StdioClientTransport(...)` と書いて接続したクライアントや、Ruby で `MCP::Client.new(transport: MCP::Client::Stdio.new(...))` と書いて作ったクライアントの transport は包めません。
  `nuka check` はこれを注記 `mcp-transport-unmeasured` として報告します(「check と注記」を参照)。

各呼び出しは、step record の隣の `mcp.jsonl`(`evidence.mcp`)に 1 行ずつ記録され、`observed.mcp` にその行数が記録されます(「Records」を参照)。
system への HTTP で行った呼び出しの行は次のとおりです。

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

- `method` は JSON-RPC のメソッドで、`id` は送信時のリクエスト id です。
  通知には `id` がなく、`"notification": true` が付きます。
- `tool` には `tools/call` の tool、`prompt` には `prompts/get` の prompt、`uri` には `resources/read`、`resources/subscribe`、`resources/unsubscribe` の resource が記録されます。
- `params` と `result` は JSON テキストで、step の secret で redact されたうえで本文と同じように保存されます。
  サイズはそれぞれ最大 16 KiB で、それを超えると `bytes` と `"truncated": true` が付きます(`evidence.http` を参照)。
  `params` には、送信時の `_meta` がそのまま含まれます。
- `traceparent` は `params._meta` に設定されていた値(nukadoko のものか step 自身のもの)です。
  `header_sent_to` には、それをヘッダとして受け取ったオリジンが並び、1 つもなければ省略されます。
- `duration_ms` は送信から応答が返るまでの時間です。
- `is_error: true` は、`isError` が `true` だった結果に付きます。
  tool は実行され、エラーを報告したことを示します。
  `error` は JSON-RPC のエラーで、`code`(数値でない場合は `null`)と `message` の最初の行が入り、`result` は省略されます。
- `unanswered` は、step record の作成時点で応答が届いていなければ `"step"` です(境界ではリクエストの待機と同じく、最大 1 秒間応答を待ちます)。
  run が先に終われば `"run"`、transport が先に閉じれば `"closed"` になります。
  `send_error` には transport の `send` が投げたエラーの最初の行が記録され、包んだ側はそのエラーをそのまま投げ直します。
- step record の作成後に step のコードが開始した呼び出しも、その step のものとして扱われます。
  その行には `"after_step_end": true` が付き、`run.json` の step では `after_step_end.mcp` に数えられます。

サーバがクライアントへ送るリクエスト(sampling、elicitation)、サーバが送る通知、`measureMcp` で包んでいない transport を通して送った呼び出しは計測されません。
これらは transport 自身のやりとりであり、step record には記録されません。

### 一覧

プログラムには、scenario が到達し得る箇所があります。
ルートや flag がその例です。
また、プログラムの各テーブルは、それぞれ異なるものを持ちます。
実行イベントは、step がそのどれに到達したかを示します。
プログラムにどのような箇所があるか、また各テーブルが何を持つかは、プログラム自身にしかわかりません。
プログラムの `lists` では、箇所の種類ごとに 1 つのコマンドを指定します。
各コマンドは、その種類の箇所を 1 行に 1 つの JSON オブジェクトとして出力します。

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
| `routes` | `{"method":"PUT","route":"/rooms/:id","handler":"rooms#update"}` | `method` と `route`。どちらも `request` の行と同じ形式で、メソッドは大文字、ルートはそのテンプレートです。`handler` は任意で、そのルートが実行する処理をプログラム自身の語で記述します |
| `flags` | `{"name":"quick_reorder","sides":["off","on"]}` | `name` と `sides`。`sides` には、`flag` の行がその flag について出力し得るすべての側を列挙します |
| `tables` | `{"table":"events","holds":"bookkeeping"}` | `table` は `db` の行と同じテーブル名です。`holds` は任意で、テーブルが持つものを指定します。`state`(既定)、`bookkeeping`、`infrastructure` のいずれかです(「テーブルが持つもの」を参照) |

- 一覧には、各箇所を実行イベントと同じ語で記述します。
  nukadoko は両者を文字列としてそのまま比較します。
  小文字のメソッドは、メソッドが大文字の `request` の行のどれにも一致しないため、小文字のメソッドを含む一覧は拒否されます。
- プログラムが独自に使うキーは `x_` で始めます。
  nukadoko はそれらのキーを読みません。
  種類ごとに定義されていないそれ以外のキーは拒否されます。
  綴りを誤った `handler` が、指定なしとして扱われてしまうのを防ぐためです。
- 空白だけの行は読み飛ばします。
  行送りの前の CR も同様です。
- 2 回出力された項目は、1 つの項目にまとめられます。
  2 つのハンドラで 2 回出力されたルートでは、両方のハンドラを保持します。
  `request` の行に記されるのはメソッドとルートであり、どのハンドラが動いたかではないためです。
  2 回出力された flag では、どちらかの行で宣言されたすべての側を保持します。
  異なるものを持つとして 2 回出力されたテーブルは、両方の行を示して拒否されます。
  テーブルが何を持つかによって件数の対象が変わるため、どちらの行を優先すべきか決められないからです。

Rails アプリケーションは、追加の依存なしでルート一覧を出力できます。
コマンドは `bin/rails runner` に渡す単一の引数なので、shell を介して解釈されません。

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

複数のメソッドに応答するルートは、メソッドごとに 1 行ずつ出力されます。
mount したアプリケーションには controller がないため、`handler` は省略されます。

各コマンドは、nukadoko が起動し、かつプログラムが `{events}` を指定しているサービスごとに 1 回実行されます。
`lists` はサービスごとのキーです。
`routes` と `flags` のコマンドは run を開始した tree の system で実行し、`tables` のコマンドはどの tree の該当 system でも実行します(「テーブルが持つもの」を参照)。
`run.json` の `routes` と `flags` は step の接続先である primary のサービスのルート一覧と flag 一覧を読み取り、各サービスのテーブル一覧はそのサービス自身の行だけに印を付けます。

- `serve` が `ready` に応答し、`setup` が完了したあとに実行されます。
  そのため、コマンドは API クライアントと同様に、稼働中のプログラムへ問い合わせできます。
- tree のルートディレクトリで、system の env を設定して実行されます。
  コマンドの各要素では、`prepare` コマンドと同じプレースホルダーが展開されます。
  stderr への出力は `program.log` に記録され、stdout への出力が一覧として読み込まれます。
- 完了までの持ち時間は 60,000 ms です(「持ち時間」を参照)。
- `url` のサービス、`serve` も `url` もないサービス、イベントファイルのないサービスでは一覧を読み込みません。
- `nuka run --base` の base と old の system、および `nuka do` では、ルート一覧と flag 一覧を読み込みません。
  どちらも run の step の行と突き合わせるためのものであり、ほかの system には該当する行がないためです。
- environment の `lists` はトップレベルの定義を丸ごと置き換えます。
  そのため `lists: {}` を指定した environment では、どの一覧も読み込みません。

一覧は、全体を読むかまったく読まないかのどちらかです。
コマンドを起動できない、0 以外のコードで終了する、持ち時間を超える、出力が 16 MiB を超える、またはその種類の項目として不正な行を 1 つでも出力する、のいずれかが起きた場合でも、system はそのまま scenario を実行し、表の行は赤になりません。
system の record には一覧を読まなかった理由が記録されます。
run は警告 `program-list-unread` を出し、コマンド名と、行の不正であれば行番号および誤りの内容を示します。
その一覧の内容は一切使われません。
base や old の system の警告には、`system default (base)` のように tree 名が付きます。
`nuka do` でも、その system のテーブル一覧について同じ警告を出します。
一部だけ読み込むと、読めなかった行に記されていた箇所が一覧から抜けてしまいます。
その結果、そのルートへのリクエストが、一覧に存在しないルートとして扱われてしまうためです。

`run.json` の system には、読み込んだ各一覧が種類ごとに記録されます。

```json
"lists": {
  "routes": { "entries": 31, "error": null },
  "flags": { "entries": null, "error": "lists.flags command bin/rails runner script/flags.rb exited with code 1" },
  "tables": { "entries": 14, "error": null }
}
```

- `entries` は、一覧に含まれる箇所の件数で、各箇所を 1 回だけ数えます。
- `error` は一覧を読まなかった理由で、このとき `entries` は `null` になります。
- 一覧を 1 つも読まなかった system には、`lists` は含まれません。

#### どの step もリクエストしなかったルート

head の system がルート一覧を読むと、`run.json` に `routes` が記録されます。
一覧に記載されているか、head の step の `request` の行に現れた、メソッドとルートの組ごとに 1 つの要素が作られます。
これにより、どの step もリクエストしなかったルートが、リクエストされたルートと並べて確認できます。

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

- `requests` は、head の step の `request` の行のうち、そのメソッドとルートに該当する行を、遅れて届いた行も含めて数えます。
  `flags` が flag の項目を読むのと同じく、step の実行経路の `requests` から読み取ります。
  `statuses` には、それらの行に記された各ステータスが重複なく昇順に並びます。
  該当する行は、どれもちょうど 1 つの要素に入ります。
- Given のリクエストも Then のリクエストも同じように数えます。
  `request` の行が示すのは、プログラムがどのルートに一致させて何を返したかであり、step が応答について何かを claim したことではありません。
  そのため、要素が示すのはリクエストの事実だけであり、それ以上のことは示しません。
  受け入れ基準がリクエストしたルートであっても、どの claim もその応答を読んでいない場合があります。
- `listed_in` には、一覧にそのルートが含まれていた各 environment が run の順に並びます。
  `listed_in` が空の要素は、プログラムの行には現れたものの、読み込んだどの一覧にも載っていないルートです。
  `route` が `null` の要素には、プログラムがどのルートにも一致させなかったリクエストが入ります。
- `handlers` は、同じコードを実行するルート同士を結び付けます。
  どの step もリクエストしなかった PATCH のハンドラに PUT が届いていれば、コードに一度もリクエストが届いていないルートとは区別できます。
- `criteria` と `counts` は、側の代わりにルートを使う点を除き、`flags` の規則(「実行イベント」を参照)に従います。
  各セルには、その実行の step の `requests` と `statuses` が入ります。
- 要素は、ルートの順(`null` のものが最後)、次にメソッドの順に並びます。
- head のどの system もルート一覧を読まなかったとき、`routes` は省略されます。
  そのため、読めなかった一覧が「どのルートもリクエストされなかった一覧」として誤読されることはありません。
  読めなかった理由は、system の `lists` と警告 `program-list-unread` に記録されます。

#### テーブルが持つもの

テーブルの一覧は、プログラムの各テーブルが何を持つかを、プログラム自身の宣言で示します。

- `state`(状態): プログラム本来の目的となるデータです。
  部屋、得点、feature flag の設定などがその例です。
  一覧に記載のないテーブルは状態を持ちます。
  プログラムがテーブル一覧を指定していないときは、すべてのテーブルが状態を持ちます。
- `bookkeeping`(記帳): プログラムが自身の処理について残す記録です。
  各ページが書き込むテレメトリーのテーブルや監査記録がその例です。
- `infrastructure`(基盤): プログラムのフレームワークがプログラムを動かすために保持するものです。
  適用済みのマイグレーション、ジョブのキュー、キャッシュ、pub/sub のチャンネルがその例です。

"nothing was written" のような文が対象とするのは状態です。
GET で訪問履歴を記録するページや、キャッシュミス時にキャッシュを埋めるページは、どの文も対象にしていないテーブルに書き込みます。
一覧がなければ、書き込みを数える Then のたびに対象テーブルを手作業で列挙することになります。
そのため、テーブルが何を持つかによって、次の 3 つが決まります。

- 実行イベントの数で、`table` を指定しない `db` の選び方では、記帳または基盤を持つテーブルの行が除かれます。
  その record と出力行には、除いた行がそれぞれ記載されます(「実行イベントの数についての claim」を参照)。
  テーブルを指定した選び方では、そのテーブルが何を持っていても数えます。
- `nuka run` の注記 `undeclared-write` は、`mutates: false` を宣言しながら、その trace に状態を持つテーブルへのコミット済み書き込みが含まれる step を報告します(「check と注記」を参照)。
- step の実行経路にはすべての書き込みが記録され、記帳または基盤を持つテーブルの項目にはその旨が添えられます。
  これにより、実行経路の比較では、そうしたテーブルでの違いがほかの違いより下に並びます(「実行イベント」を参照)。

記帳と基盤は件数の集計と注記では同じように扱いますが、読み手が両者を分けて確認できるように 2 つの値に分かれています。
テレメトリーの行は、集計結果を見て flag を off にするガードのように、プログラムの別の箇所が参照する可能性があります。
一方で、適用済みのマイグレーションの行を読むのは、受け入れ基準とは無関係な処理だけです。

一覧にはすべてのテーブルを出力しても、状態以外を持つテーブルだけを出力しても構いません。
テーブルが何を持つかを決めるのはプログラム側です。
そのため、コマンドは config に書いた一覧ではなく、プログラム内で定義済みの情報源から出力します。
テレメトリーを `Event` モデルに記録する Rails アプリケーションでは、次のように出力します。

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

テーブルの一覧は、実行イベントの数を判定するすべての箇所で読み込みます。
具体的には、nukadoko が起動し、かつプログラムが `{events}` を指定しているどの tree の system でも読み込みます。
`nuka run --base` の base と old の system も含まれます。
`nuka do` の system でも、その step が実行イベントを数えるときに読み込みます。
base で判定する claim は base の tree の一覧を読み、head の claim は head の一覧を読みます。
`--concurrency` の worker プロセスは、担当する system の一覧を読みます。

- プログラムで指定したテーブル一覧を system が読み込めなかった場合、各テーブルが何を持つかは不明のままとなり、状態を持つとはみなしません。
  テーブルを指定しない選び方で数えるはずの `db` の行は、除外対象のテーブルのものかもしれないため、一致する可能性がある行(`holds_unknown`)になります。
  そのため claim はどちらにも数えられず、判定できなかった(`unjudged`)になります。
- 書き手がテーブル名を特定できなかった行(`table: "unknown"`)も、一覧で何らかのテーブルに印が付けられている場合はそのテーブルのものかもしれないため、同じく一致する可能性がある行になります。
- `run.json` の system には、ほかの一覧と同じく `lists` にこの一覧が記録され、`tables` の `entries` には一覧に記載されたテーブル数が記録されます。

### Ruby のプログラム

どちらのエンジンで設定を読む場合も、コマンドはプロジェクトで実行するものであれば何でも指定できます。
Rails アプリケーションの設定例は次のとおりです。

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

`-P {dir}/server.pid` は pid ファイルを system ごとのディレクトリに配置するため、2 つの system が互いの起動を拒否し合うことはありません。
`DATABASE_URL` は、system ごとに専用のデータベースを割り当てます。
`/up` は Rails が生成するヘルスチェックです。
`RAILS_LOG_TO_STDOUT` は、前述の `config/environments/test.rb` の 2 行とともにログを標準出力へ送るため、各 step record に自身のリクエストの Rails ログ行が記録されます。

## 実行

### Scenario(スクリプト化された経路)

```sh
nuka run [<feature[:line]|dir>...] [--no-check] [--env <name>]... [--tag <expression>]... [--concurrency <n>] [--repeat <n>] [--order file|shuffled[:<seed>]] [--proof-runs <n>] [--base <git ref>] [--records] [--json]
```

`@cucumber/gherkin` は、ファイルをフラットで自己完結した pickle にコンパイルします。
コンパイラは Background をマージし、Scenario Outline を展開して、table を結び付けます。
nukadoko は各 pickle の step をコミットされた pattern と照合してから、step を順番に実行します。
開始した各 step ごとに 1 つの step record を生成し、run の終了時にすべての scenario を含む 1 つの `run.json` を出力します。
`run.json` には、各 scenario の feature パス、行番号、名前と、各 step の行番号、テキスト、status、step record が記録されます。

`nuka run` は何かを実行する前に、選んだ scenario について `nuka check` が報告するはずの内容を報告します。
その中に error が 1 つでもあれば、error を stderr に出力し、record を生成せずに `1` で終了します。
報告されるのは、同じ対象について `nuka check` が出力するものです。
すなわち、プロジェクト全体に関わる所見(config、binding、各 step の宣言、fixture の定義、import に失敗する step ファイル)と、この run が実行する scenario に関する所見です。
`:line` による指定が絞り込むのは scenario 単位の所見だけなので、1 つの scenario を実行したときに、実行対象外の同じファイル内の別 scenario が原因で拒否されることはありません。
警告は run を止めず、出力もされません。
`--no-check` はこの check をスキップし、`check` が拒否する scenario を意図して実行するときに使います。
その場合も、以下で述べる実行時の拒否は変わらず働きます。
数秒で終わらせたいゲートや `additionalFeatureDirs` のチェックには、別コマンドの `nuka check` を使います。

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
選ばれたすべての pickle は 1 つの呼び出しに属します。
run_id、サマリ、終了コード、messages ストリーム、Allure results ツリーのいずれも 1 つだけです。
ファイルはリポジトリ相対パスをロケールではなくバイトごとに比較した、決まった順序で処理されます。
そのため、各 scenario の実行順は run をまたいで安定し、record やレポートを別の run と比較できます。
後述の `--concurrency` を指定してもこの走査順序は保たれますが、完了順は固定されません。
ファイルは同じ順序で割り当てられますが、record は worker が完了した順に並びます。
`--order shuffled` を指定すると、ファイルと各ファイル内の scenario が、seed で決まる順序に並び替わります(「順序」を参照)。
ディレクトリに `:line` を付けると拒否されます。
`:line` は 1 つのファイルの中から 1 つの scenario を選ぶ指定であり、ディレクトリでは対象の単一ファイルを特定できないからです。
走査で見つかる `.feature` ファイルが無いディレクトリも拒否され、`nuka check` の `no-step-files-found` と同じ形式で、実際に走査した対象が報告されます。
何も実行しなかった run が終了コード 0 で成功したように振る舞うのを避け、明示的にエラーとするためです。

`--tag <expression>` は、tag が式を満たす scenario だけを残します。
式は `@name` か `not @name` です。
scenario の tag には、Gherkin のコンパイル規則どおり、scenario 自体、`Feature:` 行、`Examples:` ブロックに付けた tag が含まれます。
複数指定した場合は、すべての式を満たす scenario だけが残ります。
それ以外の式(`and`、`or`、括弧)は実行前に拒否されるため、意図しない解釈で scenario が選ばれることはありません。
tag による絞り込みは静的チェックの前に行われるため、チェックも実行対象の scenario だけを対象にします。
tag によって scenario が除外された run は `partial` になり、`run.json` の `tag_selection` とサマリの冒頭に除外した scenario 数が記録されます。
tag によってすべての scenario が除外された run は、チェック対象が無い run と同じく `nothing-selected` で失敗します。
`:line` による指定と `--tag` の併用は拒否されます。
行番号ですでに scenario を指定しており、それ以外の scenario を除外したのがどちらの指定かをサマリに示せないからです。
このフラグは、scenario ごとに必要なマシンが違うスイートのためのものです。
たとえば、特定の OS でしか動かないシミュレータを使う場合です。
ディレクトリ構成はドメインに沿ったまま、実行マシンごとの分割は tag で行えます。
`--base` を指定した場合、断定の表の行は tag で残った scenario になり、すべての scenario が tag で除外された対象ファイルも比較対象に残るため、その受け入れ基準が消えた(`removed`)と扱われることはありません。

`--concurrency <n>` は、複数の feature ファイルを同時に実行します。
既定値は 1 で、1 のときはこの節の他のすべての段落が説明するとおりに動きます。

nukadoko は、作業を worker プロセスに分散します。
親プロセスが pickle を選び、feature ファイルをまるごと各 worker に渡し、各 worker は `--concurrency 1` の run と同じ直列エンジンで、渡されたファイルを実行します。
親プロセスは、run の同一性を最後まで保ちます。
run_id、stdout ストリーム、messages ストリーム、Allure results ツリー、サマリ、終了コードはいずれも 1 つだけです。
そのため `run.json` の scenario のエントリは、worker が生成したものでも直列の run が生成したものでも同じように読めます。
run サマリも、feature のすべての行をカバーする 1 つの run として記述します。

この仕様で worker プロセスと明記しているのは、その方式によってこのフラグで保証できる内容が決まるからです。
将来スレッドや promise に差し替えれば、保証できる内容も変わってしまいます。
scenario が時間を費やすのは、ブラウザ処理、HTTP 呼び出し、プロジェクトの JavaScript 実行の 3 箇所であり、単一のイベントループを塞ぐのは最後の 1 つだけです。
単一プロセス内での並行実行は最初の 2 つには有効ですが、3 つ目は速くなりません。
しかも、nukadoko からは渡されたスイートが主にどれで時間を費やしているかを計測できません。
スイートによっては速くなるのに別のスイートでは何も変わらないフラグでは、ツールの保証が成り立ちません。
プロセスを分ければ、この 3 つすべてを並列に処理できます。

割り当ての単位は feature ファイルです。
1 つのファイルの中のすべての scenario は、1 つの worker の中で run の順序(`--order shuffled` でなければファイル順、「順序」を参照)で実行されるため、Background とその後の scenario は、並行度 1 のときと同じ関係を保ちます。
ファイルも run の順序で割り当てられるため、同じ順序の run であれば、どの worker がどのファイルを受け取るかは変わりません。
したがって、1 つのファイルだけを指定した run では `--concurrency` が 1 を超えても効果がなく、`nuka run` は遊休 worker を起動せずにその旨を出力します。

`Feature:` 行に付けた `@nukadoko:serial` タグは、そのファイルを他のどのファイルも実行していない間に実行します。
これは、nukadoko からは見えないリソース(1 つのテストアカウント、1 つのデータベース行、1 つのキューなど)をファイル同士で共有するスイートのための宣言です。
fixture のスコープでは、この問題に対処できません。
スコープが管理できるのは nukadoko が構築するものだけであり、この指定は feature ファイルの側で、そのファイルが扱うほかの前提条件と並べて記述すべきものだからです。
タグが読まれるのは `Feature:` 行の上だけです。
`Scenario:` の上では何もしません。
1 つのファイルの中の scenario はすでに 1 つの worker の中で実行されるため、`nuka check` はそれを有効な規則であるかのように誤解させないよう `serial-tag-on-scenario` として報告します。
Gherkin のタグは自由記述なので、名前空間を付けて、スイートですでに使われている短いタグ名との衝突を防ぎます。

`--repeat <n>` は、選ばれたすべての scenario をこの 1 回の呼び出しの中で `n` 回実行します。
選択全体を 1 回、それからもう 1 回、という順です。
前の実行結果に依存する失敗が、毎回同じ前後の scenario の並びで実行されるようにするためです。
各実行は `run.json` の `scenarios` に個別のエントリとして記録されます。
`table` のセルは実行の回数を `runs` として数え、実行が食い違えば `flaky@<line>` になります(「断定」を参照)。
1 回でも失敗した scenario には、失敗一覧の後に `repeat` の行が 1 行追加されます。
`<passed> of <n> passed` の形です。
毎回失敗する scenario は flaky ではなく、読み手が必要とするのは回数だからです。
このフラグは、数回に 1 回だけ再現する失敗のためにあります。
このフラグが無ければシェルで `nuka run` をループ実行することになり、証跡が実行回数分の run id に分散してしまいます。
run サマリが読むのは 1 つの run です。
messages ストリームでは、各実行は 1 つのテストのリトライではなく、それぞれ独立した `testCase` になります。
test case を列挙する formatter は、すべての実行を列挙します。
Allure では、同じ environment 内の各実行に同じ scenario の同一性が与えられるため、レポート上では 1 つのテストとして表示され、ほかの実行はそのリトライとして並びます。
ときどき失敗する scenario の状況が最も把握しやすい表示です。
run サマリのセルは `pass (3 runs)` や `flaky@12 (3 runs)` と表示されます。
3 回連続の成功は 1 回の成功とは意味が異なるため、レビュアーにもその回数が示されます。
`repeated-scenario-prefix` の注記では、何回実行されたかにかかわらず各 scenario を 1 回と数えます。
`--concurrency` を併用した場合、各 worker が担当ファイルを繰り返すため、割り当て単位はファイルのまま変わりません。
1 つのファイルだけを指定した実行は、引き続き並行度 1 で動きます。
1 つの scenario を複数の worker で同時に実行することは、このフラグの役割ではありません。

すべての run の最後に、もう 1 つ計測を行います。
同じ step で始まる scenario と、その繰り返しにかかったコストの計測です(`repeated-scenario-prefix`、注記)。
導入部分が共通することはよくあります。
同じページを扱う複数の scenario が、どれもそのページへ移動するところから始まるのは自然です。
その共通部分に時間がかかるのに切り出されていないと次第に劣化し、scenario が増えるたびにコストも増えていきます。
この注記は feature ファイルの静的解析ではなく、実行時間の計測から得られます。
`run.json` を出力する前に、run は scenario を先頭の step でグループ化し、各 step record から所要時間を読み取って、対象のグループ、step、合計時間を報告します。
冒頭の共通部分は最初の When または Then の手前までで、docstring や table まで含めて一致する step だけを同じ step とみなします。
同じ冒頭を共有するグループごとに注記を 1 件だけ出すため、入れ子になったグループが深さ違いで重複して数えられることはありません。
どの深さを報告するかは所要時間に左右されません。
共有する step の実行回数(scenario 数と共有 step 数の積)が最も多い冒頭を選び、同じなら長いほうを、それも同じなら feature ファイル内で先に現れるほうを選びます。
所要時間で順位を付けていたときは、速いスイートで run ごとに違う冒頭が選ばれていました。
そうしたスイートでは所要時間の差が誤差にすぎなかったためです。
注記を出す条件は 2 つあり、scenario が 2 つ以上あることと、その run の scenario の合計時間の 2% 以上を占めることです。
この下限は実際のスイートを 1 つ計測して決めました。
そのスイートでは、丸めるとゼロになるグループだけが除外され、本来報告される 101.5 秒のうち対象外となったのは 0.2 秒だけでした。
分母には経過時間ではなく scenario の合計時間を使うため、`--concurrency` の値にかかわらず同じ結果になります。
その run で 2 回以上走った scenario(`--repeat`、または 2 つ以上の `--env`)は、最後の実行として 1 回だけ数えます。
この注記が報告するのは数値までです。
共通部分の切り出し方は、その step が後の scenario で読む状態を変更するかどうかに左右されます。
step record には、各 step の `mutates` の宣言が記録されています。
共有する step がすべて `mutates: false` を宣言しているときは、切り出し先として `process` スコープの fixture を挙げます(「Fixtures」を参照)。
そうでない step(`mutates: true` を宣言している step、宣言が無い compat step、step record が無い step)があるときは、その step を示したうえで、`process` スコープの fixture にするとその step が変更する状態が scenario 間で共有されてしまう旨を伝えます。
計測した HTTP API プロジェクトでは、状態を変更する冒頭部分にこの助言を当てはめたところ、7 つの scenario のうち 2 つが失敗しました。
削減できる時間を提示すれば切り出しが可能だと示すことになりますが、ここでの計測からはそこまで確認できないためです。
共有する step がすべて Background に含まれているときは、その step がすでに Background にあると伝え、Background への移動は勧めません。
scenario の status も終了コードも変えません。

system が実行イベントを出力する run では、これと並べて宣言も 1 つ確認します。
`mutates: false` を宣言しているにもかかわらず、状態が格納されるテーブルへプログラムがコミットした書き込みがその trace に含まれている step は、注記 `undeclared-write` として報告されます。
読み取り専用の environment や `repeated-scenario-prefix` の助言はこの宣言を前提とするため、宣言が誤っていると、それを参照する各箇所で問題が生じます。
注記では、scenario、step の行番号、step、プログラムが書き込んだ各テーブルと op を示します。

```text
note	undeclared-write	features/rooms.feature:4	a room page reads the room: the step at line 4, get-room, declares mutates: false, and its trace holds writes the program committed to tables that hold state, 1 line: db insert into scores
```

注記の対象は、system のテーブルの一覧に基づく、プログラムの行だけです(「テーブルが持つもの」を参照)。
つまり、その行の `committed` かトランザクションの `commit` によって変更が永続化した `db` の行のうち、一覧で記帳や基盤のテーブルとされていないものです。
ロールバックした書き込み、どの行によってもコミットの状態が決まらない書き込み、一覧がいずれかのテーブルに印を付けているときに書き手がテーブルを特定できなかった書き込み、テーブルの一覧を読まなかったときのすべての書き込みは報告されません。
リクエストのメソッドを書き込みとして読むこともありません。
step record の作成後に届いた行も、step の実行経路と同じように数えます。
注記を出すのは head の実行だけで、`--repeat` が何回走らせても、scenario と environment の step の行ごとに 1 回です。
base や old の system が実行するのはほかの tree の step であり、その宣言はレビュー対象の変更ではないからです。
宣言とプログラムのどちらが誤っているかは判断せず、scenario の status も終了コードも変えません。

`--base <git ref>` は、pull request のマージ先など、ref が指すコミットと run を比較します。
新しい、または変わった受け入れ基準は基点のコードに対しても実行され、そこで Then が失敗しなければ証明されません。
対応づけが変わったときは、変わっていない受け入れ基準も基点の受け入れ基準と対応づけのもとで走り、そこで通らなければなりません。
system、それが走る tree、導かれる断定については「断定」に記載しています。

`--env` は複数回指定できます。
`nuka run --env a --env b` は 1 回の run(1 つの `run_id`、`run.json`、サマリ、終了コード)として、選ばれたすべての scenario を各 environment で 1 回ずつ実行します。
`--env` は、config が定義していてもいなくても `default` という名前を受け付けます。
`default` は、プログラムが `defaultEnvironments` を指定せず、どの environment も `conditions` を宣言していないときに `--env` なしの `nuka run` が使う environment です。
`--env` なしの `nuka do` でも使われるもの(トップレベルの設定、またはプログラムで定義されていれば `environments.default`)であり、`run.json` にもこの名前で記録されるため、`--env default --env staging` で両方を実行できます。
environment は指定した順に 1 つずつ実行されます。
`a` で選択したすべての scenario を実行してから `b` で実行するため、2 つの environment が同時に同じ対象を共有することはありません。
各回は、それだけを走らせたときと同じ run です。
それぞれ独立した env file、secret、version の probe、system、policy、BeforeAll と AfterAll、`"process"` スコープの fixture が使われます。
その fixture は次の environment が始まる前に teardown され、system も停止されます(「テスト対象のプログラム」を参照)。
environment は汎用の設定のままです。
2 つの environment の違いは、各フィールドで設定された内容だけです。
nukadoko が実行以外で読み取るのは `conditions` だけで、これは各セルに役割を与えるものであり、設定は一切変更しません(「断定」を参照)。
各 scenario のエントリには `environment` が記録されます。
`table` には受け入れ基準と environment の組ごとに 1 つのセルが入ります。
どれか 1 つの行が赤なら終了コードも赤です。
同じ environment を 2 回指定すると、実行前に拒否されます。
そのセルを互いに区別できないからです。
他のフラグとは次のように組み合わさります。
`--repeat <n>` は各 environment 内で繰り返すため、1 つのセルに `n` 回の実行が入ります。
`:line` の対象は scenario を選び、選ばれた各 scenario がすべての environment で走ります。
`--concurrency` の下では、各 environment は、それぞれ独立した 1 回の実行です。
並列実行の段階と `@nukadoko:serial` のファイルを終えてから、次の environment の worker が起動します。
シグナルは、次の environment が始まる前に run を止めます。
retention は run を数え、2 つの environment にまたがる run も 1 つの run ディレクトリです。
`repeated-scenario-prefix` の注記では、scenario がいくつの environment で実行されても 1 回と数えます。
messages ストリームでは、`--repeat` のときと同じく各実行が個別の `testCase` になります。
Allure では environment が result の同一性の一部なので、ある environment で通り別の environment で失敗した scenario は、リトライではなく 2 つのテストになります。
environment が 2 つ以上あるとき、所見と `repeat` の行には scenario の後に environment 名が示され、進捗ログは各回の先頭を `environment <name>` の行で始めます。

worker はプロセスであるため、`"process"` スコープの fixture は worker ごとに 1 回構築され、compat の `BeforeAll`/`AfterAll` も worker ごとに 1 回実行されます。
証明の実行(「断定」を参照)も worker を起動するので、`BeforeAll` と `AfterAll` がもう一度実行されることがあります。
「Fixtures」節で定義されているとおり、`process` スコープは 1 つのアドレス空間ごとに 1 回です。
このフラグを指定すると、その定義の違いが実際に現れます。
データベースのシードやポートを占有するモックサーバのように、system 全体で正確に 1 回だけ実行する必要がある処理は、並行度にかかわらず、このどちらにも置くべきではありません。

並行度が 1 を超えると、意図的に変わる点が 2 つあります。
親プロセスは worker から報告が届いた時点で各 record を出力するため、stdout はファイル順ではなく完了順に並びます。
stderr の step ごとの進捗行は、その scenario が終わるまでバッファに保持され、終了後にまとめて出力されます。
複数の scenario の行が入り交じっていては誰も読めないからです。
どちらも record の中身は変えません。

どの scenario もブラウザの状態がクリアされた状態から始まるため、前の scenario が残した状態に依存することはなく、並行度にかかわらず同じ結果になります。
ログイン状態が必要な scenario は、その feature に記載した fixture か Given step から取得します。

`--concurrency` はフラグであり、config のキーには決してなりません。
1 台のマシンが同時に実行できる scenario の数はそのマシンの特性であり、コミットされた config ファイルに置くべき設定ではないからです。

各 run は、2 種類の読み手に 2 つの出力チャネルを使います。
stdout はスクリプト向けで、指定された内容だけを出力します。
`--records` のときは、scenario が終わるたびに、1 行 1 件の scenario を NDJSON として出力します。
各行は、その scenario の `run.json` のエントリです。
`--records` の行には、どの step の `program_log_late` や `events_late` も含まれません。
遅れた行は system が止まるとき、scenario の行が出たあとに見つかるので、どちらも `run.json` にだけ現れます。
`--json` のときは、下で述べる `run.json` の文書を出力します。
どちらのフラグもなければ、端末かどうかにかかわらず stdout には何も出力しません。
`run.json` はフラグにかかわらずディスクに保存され、`run` の行にそのパスが示されます。
人も agent も stderr を読みます。
agent のシェルは端末ではなく、stdout と stderr を合わせて読みます。
そのため、既定で scenario ごとの JSON の行を stdout に出すと、進捗の行が埋もれてしまいます。
`--concurrency` でも同じ規則です。
プロジェクトのコードが `console.log` や `process.stdout.write` で出力したテキストは、stderr に送られます。
これは step、Before と After の hook、BeforeAll と AfterAll、fixture の setup と teardown、World のコンストラクタ、読み込み中の step ファイル、timeout の後も動き続ける step に当てはまります。
プロジェクトのコードが `stdio: "inherit"` で起動した子プロセスは file descriptor 1 に直接出力するため、その出力は stdout に残ります。
`nuka do` でも同じであり、その stdout は 1 件の step record です。
`--concurrency` の worker プロセスでも同じです。
worker の stdout は、親プロセスが読む envelope の列です。
プロジェクトのコードは `process.exit` で `nuka run` や `nuka do` を終わらせられません。
`nuka run` と `nuka do` では、`process.exit` の呼び出しは呼び出し元と終了コードを示すエラーを投げるため、呼び出した step、hook、fixture、World のコンストラクタが失敗し、run は最後まで進んで断定と終了コードを出します。
timer や誰も await していない promise からの呼び出しではエラーが捕捉されず、次に完了する step か hook がそのエラーで失敗します。
エラーを自分で捕捉した step はそのまま進みます。
`--concurrency` の worker は呼び出しを止めません。
worker は終わり、run は `run-incomplete` で失敗します。
run の経過を追う人向けの出力は stderr に出ます。
各 pickle の前の境界、各 step の後の 1 行、run が出力したファイルのパス、1 行のサマリです。
step の行では、その成否を step record と同じ語(`passed`、`failed`、`skipped` のいずれか)で示します。
失敗した step の行の後には、字下げした 2 行が続きます。
1 行目はエラーメッセージの最初の行で、端末の色コードを除いたものです。
2 行目はその step record のパス(`<stateDir>/runs/<run_id>/steps/<id>`)です。
メッセージに Playwright の `expect(...)` の行が含まれるときは、何を比較したかを示す後続行も 1 行目に続きます。
`expect(...)` の行は 1 行目の場合もあれば、`expect(value, message)` に渡したメッセージの次の行の場合もあります。
対象は `Locator:`、`Expected:`、`Received:`、および `element(s) not found` のような `Error:` で、最大 4 行までを各行 200 文字で切り詰めて表示します(`Call log:` 配下の行は取りません)。
matcher の名前だけでは、ページが間違っているのか期待が間違っているのかを区別できませんが、期待値と実際の値を見れば区別できます。
始まらなかった step には step record がないため、エラーの行だけが付きます。
この 2 行の間には、`result` が 0 以外で終わったプロセスである `used` のエントリごとに、もう 1 行が入ります。
そのような `result` とは、0 以外の数値の `exitCode` と文字列の `stderr` を含むオブジェクトで、`runCommand` が返す形式です。
その行は `used    <step>  exit <code>  <stderr の最初の行>` です。
`--json` で拒否を出すプログラムのように stderr が空のときは、代わりに `stdout: ` と stdout の目に見える最初の行を載せます。
JSON の stdout は 1 行に詰めて 200 文字で切ります。
整形された JSON の最初の行は `{` だけだからです。
どちらにも目に見える文字が無いときは `(no output)` です。
並びは `used` の順です。
エラー行とこの行では、Node が uncaught error の前に出力するヘッダ(投げられた場所、そのソース行、キャレットの行)を読み飛ばし、その後の目に見える最初の行を使います。
たとえば `Error: Cannot find module '../dist/cli.js'` です。
そのため、クラッシュした Node のプログラムはそのエラーで示されます。
場所の前にある文字列と `: ` は残ります。
それ以外の文字列では、その最初の行を取ります。
`init exited 1:` のようにコロンで終わる最初の行は後に続くものの前置きにすぎないので、次の目に見える行と一度だけつなぎます(`init exited 1: Error: ...`)。
つなぐ行でも同じヘッダを飛ばします。
この行は、Then が空の stdout に対して claim した理由を示します。
実行したプログラムが起動しなかったか失敗したのに、それを実行した step は passed のままです。
終了コードは結果であって、失敗ではないからです。
成り立たなかった claim のエラー行は claim の行そのもので(「Claims」を参照)、両方の値とそれぞれの出所がすでに含まれています。
文字列は step record から取るので、そこに含まれる secret はすでに redact されています。
サマリ行の後では、失敗した各 scenario を所見 `failed\tscenario-failed\t<feature>:<line>\t<name>: <エラーの 1 行目>` として stderr に表示します。
その各所見に `  do:` 行が続きます。
`do:` 行は `nuka run <feature>:<line>` で、run で environment を選択していたときは、その scenario が実行された environment を示す `--env <name>` も付きます。
`--env`、`defaultEnvironments`、`conditions` を宣言する environment のいずれで選択した場合も同じで、暗黙の `default` だけを実行した run では `--env` は付きません。
必要な単語は POSIX シェル向けに引用符で囲みます。
シャッフルした run では、この行はその scenario の前に走ったものも再現します(「順序」を参照)。
この行は直列実行と並行実行の両方で表示されます。
`--json` のとき、stderr は空です。
この段落と直前の 2 段落で挙げた行はいずれも出力されず、retention の行も出ません。
stdout の文書に結果が含まれており、agent のシェルは 2 つのストリームを 1 つとして読むからです。
異常を知らせる警告(出力できなかったファイル、失敗した hook や fixture の teardown、拒否の前の `nuka check` のエラー)は、コード付きの所見です。
テキストでは stderr に出て、`--json` では envelope の `findings` に入ります。

機械と監査者向けの run の結果は `runs/<run_id>/run.json` です。
直列実行でも並行実行でも、run の終了時に最後の step record と run サマリの後で出力されます。
これは `nuka run --json` の envelope(「envelope」を参照)なので、`schema_version` は envelope のものです。
読み手が別のファイルを開かずに run の結果へ対処するために必要な情報が、すべて含まれています。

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
  environment が `conditions` を宣言していれば、各要素にそれが含まれます。
  各要素の `target_version` は、その environment のバージョン probe が返した値です(probe がなければ `null`)。
  各要素の `base_url` は、その system の URL です(なければ `null`)。
  これにより run には、コミットだけでなく判定対象のインスタンスも記録されます。
  `base_url` は `target_version` と同じく redact され、サマリの environment の行にも出ます。
- `systems` には、run が起動した各 system が起動順に並び、実行した内容、各段階の所要時間、ログが記録されます。
  tree にプログラムが無ければ空です。
  フィールドは「テスト対象のプログラム」にあります。
- `run_dir` は run ディレクトリを、プロジェクトのルートからの相対パスで `/` 区切りで示します。
  スクリプトは state ディレクトリの構成を知らずに、これを `nuka report` に渡せます。
  `run.json` 内のパスは、これまでどおりこのディレクトリからの相対パスです。
- `selection` は、`:line` の対象か `--tag` がそのファイルの scenario を 1 つでも外したとき `partial` で、それ以外は `full` です。
  部分実行はデバッグの結果であり、レビュアーが feature が通ったと読むべきものではありません(「レビュー」を参照)。
- `tag_selection` は `--tag` のときだけあり、`expressions` は与えた順の式、`left_out` は対象のファイルの scenario のうち式が外した数です。
- `order` は `{ "kind": "file" }`、または `--order shuffled` の run では自動生成もしくは指定された seed を含む `{ "kind": "shuffled", "seed": <n> }` です(「順序」を参照)。
- `headed` は `--headed` を指定したときだけ設定され、値は `true` です。
  run が `ctx.page()` 用に起動したブラウザにウィンドウが表示されていたことを示します(「人と一緒の walk」を参照)。
- `scenarios` には、scenario の実行ごとに 1 件のエントリが完了順に並び、それぞれ実行された `environment` とセルの役割を表す `role`(`required` か `control`、「断定」を参照)が含まれます。
  `--base` を指定した場合、base または old の system の実行には、`system`(`base` か `old`)と、対応する head の行の `feature` と `line` を格納した `row` が含まれます。
  base が `paths` のためだけに走らせた実行はセルではなく、`for_paths` も含まれます(「断定」を参照)。
  old の実行の `feature` と `line` は基点のもので、その各 step には `step` が記録されません。
  head の語彙がそれを結び付けたのではないからです。
  `counts`、Allure の result、messages ストリーム、表を除くサマリのどの節も、head の実行だけを読みます。
  各 step には、feature ファイル上の `line`、`text`、一致した `step`(一致がないか複数あれば `null`)、`status` が記録されます。
  開始した step には、`step_record_id`(`nuka do --use` が受け取る値)、step record のディレクトリである `record`、`mutates` の宣言、`observed` の計測結果が含まれます。
  step record を読み戻せなかった step には、これらの代わりに `record_unreadable: true` が記録され、`step-record-unreadable` の警告で対象ファイルが示されます。
  失敗した step、または理由があって開始しなかった step(`undefined`、`ambiguous`)には、`error` が記録されます。
  `error` には step record の `kind`(記載がなければ `null`)と最初のメッセージが含まれます。
  `from` で前の結果を読んで失敗した step には `used` が含まれ、各 producer の step、record、読み取った結果が記録されます。
  claim step には step record と同じ `claims`、`observation`、`attempts` が含まれ、poll する step には `settled` も含まれます(「Claims」を参照)。
  そのため、成り立たなかった claim は step record を開かずに読めます。
  `events_read` も記録され、system が止まったときの数え直しで別の判定になった claim には `after_system_stop` が付きます(「実行イベントの数についての claim」を参照)。
  プログラムの失敗を検出した step と、そのすべてを観測できなかった step には、`underneath` が記録されます(「下で起きた失敗」を参照)。
  `statuses` は、http.jsonl の行にある 500 から 599 の status ごとに昇順で 1 件ずつ並ぶエントリで、それぞれ `count` と最初のリクエストを表す `first`(`method`、`url`、`via`、http.jsonl 内の位置を示す `http_line`)を含みます。
  `page_errors` は、page が投げたエラーの `name` ごとに 1 件ずつ(名前が無いものは `null`)、各種類の初回発生順に並ぶエントリで、`count` と初回メッセージの先頭行である `first` を含みます。
  `unseen` は判定できなかったものをまとめたもので、`http_lines` は読める行の無いリクエスト数(http.jsonl を読めなかったときは `null`)、`http_omitted` は http.jsonl から省かれた page のリクエスト数(record の `http_omitted` の合計)、`page_errors` は record の上限を超えた数です。
  処理されなかったエラーは step の `path` から読み、写しはしません。
  `@expects:` の tag が付いた実行では、`expects` にその tag が記録されます。
  record を生成したあとにプログラムのログ行が届いた step には `program_log_late` が、実行イベントの行が届いた step には `events_late` が付きます(「テスト対象のプログラム」を参照)。
  JSON が 4096 バイトを超える結果は代わりにプレビューになり、`truncated: true` と値全体のサイズを示す `result_bytes` が付きます。
  オブジェクトのプレビューでは、収まる範囲で最上位の数値、真偽値、null と、最上位の各文字列の先頭 1024 文字が残るため、プロセスの `exitCode` や `stderr` の冒頭を確認できます。
  値全体は producer の `record` にあります。
  args と step の結果は step record 側に残ります。
  データが大きくなりうるうえ、次の判断には不要だからです。
- すべての scenario には `claims` が含まれます。
  その scenario の step record の claim を結果ごとに数えたもので、`held` と `broken` は常にあり、`unobserved`、`unjudged`、`for_judgment` は 1 つでもあるときにあります。
  Then の行のどの claim も判定されなかった(成り立つ、成り立たない、判定できなかったのいずれでもない)scenario には `judged_by` が付きます。
  Then の claim がすべて `for-judgment` のときは `judgment`(「判断」を参照)、Then の位置に compat step が結び付いていて、それが throw するかどうかで判定したかもしれないときは `compat`、それ以外は `nothing` です。
  これは行が何に結び付くかではなく step record から読みます。
  そのため、前の step の失敗で Then の claim step が動かなかった scenario、何も観測できなかった scenario、判定する claim がなかった scenario に加え、どの step にも結び付かない Then の行がある scenario も対象になります。
  Given、When、`*` の行にある claim は数えません。
  `scenario-without-then` と同じ規則なので、そのような claim step を動かす `--no-check` の run でも、その scenario を対象に含めます。
- `check` は、scenario の前に `nuka check` が動いて run を止めるエラーを見つけなかったときは `ran`、`nuka run --no-check` のときは `skipped` です。
  そのため check をスキップして開始した run では、その旨が明記されます。
- 失敗した scenario には、それだけを実行するコマンドである `do` が含まれます。
  `scenario-failed` の所見の `do:` 行が出すのと同じコマンドです。
  対照には `do` が付きません。
  その失敗は、表で証明として扱われるものだからです。
  独自の evidence(最終スクリーンショット、hook の trace や添付)を出力した scenario には、run の `scenarios/` 配下のそのディレクトリが `evidence` に記録されます。
  何も出力しなかった scenario には `evidence` が付かず、空のディレクトリは run の終了時に削除されます。
- `findings` には、run が出したすべての所見が入ります。
  失敗した各 scenario、各注記、各警告(出力できなかったファイル、失敗した hook や fixture の teardown、例外を投げたバージョン probe)であり、テキスト出力時に stderr に出るのと同じ内容です。
- `table` は断定の表です(「断定」を参照)。
  `base` は `--base` が無ければ `null`、指定時は与えられたままの `ref` とそれが指す `commit` の組です。
  `mapping_changed` は `--base` が無ければ `null` で、あれば対応づけが変わったかどうかです。
  `mapping_changes` には、何が変わったかが記録されます。
  features ディレクトリ配下の `files`(プロジェクトのルートからのパス)、config の対応づけ部分の変更有無を示す `config`、`conditions` が変わった environment、`default_environments` の変更有無です。
  `unseen` には対応づけ全体を比較できなかった理由が入り、全体を比較できたときは空になります(「断定」を参照)。
  `systems` は表の列 `{ system, environment }` の一覧です。
  run の各 environment に対する `head` が run の順に並び、その後に、いずれかの行にセルがある各 environment の `base` と `old` が続きます。
  `rows` には選んだ受け入れ基準ごとに 1 行が feature のパス順かつ scenario の行順に並び、その後に消えた受け入れ基準が 1 行ずつ続きます。
  各行には、`feature`、`line`、`name`、`change`(`--base` が無ければ `null`、あれば `unchanged`、`changed`、`new`、`removed`)、基点では別の同一性になっていた変わっていない行の `renamed_from`(基点での `{ feature, name }`)、tag が基点と異なる変わっていない行の `retagged`(`true`)が入ります。
  あわせて、付与された condition の tag と `@held` を並べた `conditions`、`@expects:` の tag がある場合に並べた `expects`、実行した system と environment ごとのセル、`verdict`(`held`、`proven`、`removed`、`failed`、`unproven`、`moved`)、1 文の `reason` が含まれます。
  消えた行にはセルが無く、`line` は基点の行番号で、`lines` には基点での文が入ります。
  セルには、`system`、`environment`、`role`、その役割の根拠となった `conditions`(行の tag が指定する各 condition と head の environment で宣言された値、宣言が無ければ `null`)、`outcome`(`pass`、`fail`、`broke`、`stopped`、`flaky`、`not-run`)、`pass` と `not-run` 以外で記録される `line`、含まれる実行数の `runs` が入ります。
  `fail` のときは、すべての実行で成り立たなかった `claim`(step の claim 内の位置で 0 から開始)と、各実行で観測された実際の値を実行順に並べた `actuals`(`{ value }`、`run.json` が切り詰めた値では `{ json_start, json_bytes }`、値が無ければ `{ reason }`)も入ります。
  さらに、`not-run` のときと、証明の実行が完了せず `broke` になった対照のときは `reason` が付きます。
  `left_out` は、condition を満たす environment が `--env` で指定されなかったために除外された受け入れ基準の数で、`--env` が無ければ 0 です。
  `proof_runs` は `--proof-runs` で、対照と base のセルの `runs` はこれと比べて読みます。
  run サマリが描く表はこれです。
- `flags` は、プログラムの実行イベントのうち head の step の行に flag が含まれるとき、または head の system の flag の一覧で flag が宣言されているときだけ設定され、flag と側の組ごとに 1 つの要素が入ります。
  各要素には、その側で flag を評価した受け入れ基準が断定とセルとともに記録され、その件数も集計されます。
  一覧がある場合は、その側を宣言している environment も記録されます(「実行イベント」を参照)。
- `routes` は、head の system がルートの一覧を読み込んだときだけ設定され、一覧または head の step の `request` の行に現れるメソッドとルートの組ごとに 1 つの要素が入ります。
  各要素には、ハンドラ、一覧にそのルートを含む environment、head の step が送ったリクエストとそのステータス、それを送った受け入れ基準が記録されます(「一覧」を参照)。
- `limits` は、run が示さないことがあるときだけ設定され、それらを一覧にします。
  緑の断定では覆われない事項をそれぞれ上記のフィールドから言い直し、1 つの一覧にまとめたものです。
  各要素には `kind` と `detail`(Markdown の 1 文で、プログラムと step の語句はコードスパンで記載します)が含まれます。
  種類に応じて、`feature` と `line`(受け入れ基準か step の行)、`text`(受け入れ基準の名前か step のテキスト)、`environment`、`system`(system の要素の tree)、`record`(開くべき step record)も含まれます。
  `do` はそのギャップを埋めるコマンドで、有効なコマンドがわかっているときだけ付きます。
  `fix` は、対応するコマンドが無いときに取るべき編集内容です。
  種類は、サマリが並べる順に次のとおりです。
  - `left-out`: `--env` が外した `table.left_out` 件の受け入れ基準(「断定」を参照)。
  - `check-skipped`: run が `--no-check` で始まったこと。
    `do` は `nuka check` です。
  - `control-not-proving`: head の対照があるのに、そのどれも Then で失敗しなかった `held` の行。
    通った対照は、スイッチが Then の確認対象に届いていないか、Then がスイッチによる変化を確認していないことを示します。
    `broke@<line>` の対照は Then の前で止まっており、これまでは行の `reason` でしか示されていませんでした。
    `record` は、そうした最初の対照が止まった場所です。
  - `no-claim`: 必須の実行に `judged_by` が付いた scenario で、environment や繰り返しの数にかかわらず 1 件だけ入ります。
    ただし行が赤いときは付けません。
    その理由で、claim を判定する前に止まったことがすでに示されるからです。
    Then の前で壊れた対照もどの claim も判定していませんが、それはその行の `control-not-proving` の要素です。
    `no-claim` の要素がある行には `control-not-proving` の要素は付きません。
    その対照は、プログラムが何をしても通るからです。
  - `unmeasured`: `observed.unmeasured` を含む head の step で、最大 3 件を挙げて残りを件数で示し、`child_process` が含まれるときは `fix` を付けます。
  - `after-record`: `after_step_end`、`program_log_late`、`events_late` のいずれかがある head の step で、record の作成後にそのファイルへ届いた行を示します。
  - `unrecorded-log`: ログを読まなかったサービス、ログに trace id が含まれなかったサービス、どの step の行も時間内にタグ付けしなかったサービス(「テスト対象のプログラム」を参照)。
  - `unrecorded-events`: 実行イベントを読まなかったサービス、1 行も受け取らなかったサービス、どの step record にも含まれない行があるサービス(「実行イベント」を参照)。
  - `judgment`: 判断の上に成り立った行(「判断」を参照)。
    行ごとに 1 件で、判断した人を示します。
    nukadoko が確かめたのは値が判断した値であることで、判断そのものではありません。

  step の要素は、step、environment、示さないことの組ごとに 1 件で、`--repeat` のもとでは最初の record を指します。
  head の step の遅れた行は、その step の要素だけに含めます。
  基点の tree や old の tree の system は、それぞれ独自に数えます。
  `limits` に赤い行は含まれません。
  その理由と終了コードが、失敗の原因をすでに示しているからです。
  対照でも基点でも証明し得なかった `held` の行の要素も含まれません。
  それが `held` の意味そのものであり、行ごとに要素を作っても同じ語を繰り返すだけだからです。
  コミット、選択、順序、walk の要素も含まれません。
  サマリの条件行とタイトルに、それぞれの帰結とあわせて記載されているからです。
  どの step もリクエストしなかったルートと、どの受け入れ基準も評価しなかった flag の側は、それぞれの件数を含む「Routes」と「Flags」に残ります。
  `open` のままの実行経路の比較は「Changed paths」に残ります。
  `--base` のもとで実行経路が変わった、変わっていない受け入れ基準は、その変更についての所見であって、run が計測しなかったことではないので、要素にしません。
  `limits` は読み戻されません。
  run サマリは同じ一覧をほかのフィールドから計算し直すため、以前のビルドが生成した `run.json` も、`limits` を書き換えた `run.json` も同じように描画されます。
  読み手は種類を run をまたいで数えるので、種類の名前を変えるのは破壊的な変更としてだけです。
- `counts` には、必須の head のセルの実行を数える `scenarios`、`passed`、`failed`、`stopped`(walk が中止したもので、`--step` の外では 0)、`not-run` の必須の head のセルを数える `not_run`、証明の実行を含めて head の対照の実行を数える `controls`、`not-run` の head の対照のセルを数える `controls_not_run` が含まれます。
  対照はゲートとなるテストではなく証跡なので、分けて数えます。
  base と old の実行は、表が読むものです。
- BeforeAll や AfterAll の失敗は、その environment を示す `hook-failed` の所見になり、`do` には同じ対象をその environment で実行するコマンドが入ります。
- `verdict` は終了コードに対応する断定です。
  どの scenario にも属さない BeforeAll や AfterAll の失敗、必須のセルが無い行、`unproven` や `moved` の行も数えるため、`counts.failed` が 0 でも `failed` になることがあります。

`run.json` 内のパス(step の `record`、`used` のエントリの `record`、scenario の `evidence.dir`)はすべて、`run.json` が置かれた run ディレクトリからの相対パスです。
CI からアップロードした run ディレクトリを別の場所にダウンロードしても、同じように読めるからです。
stderr に出るパス一覧の行では、このファイルを `run` としてプロジェクトのルートからの相対パスで示します。
scenario を 1 つも選ばなかった run は record も `run.json` も生成しません。
何も確認していないため合格ではなく、`nothing-selected` で失敗します(終了コード 1)。
強制終了された run にもありません。
retention は、その有無で完了した run と見分けます。
scenario record のファイルはありません。
`run.json` の中の scenario のエントリが、その record です。

`--json` を指定すると、`--records` が出力する scenario の行の代わりに、`run.json` とバイト単位で同一の JSON 文書が 1 つだけ stdout に出力されます。
スクリプトは 1 回の解析で結果全体を読めます。
scenario を 1 つも選ばなかった run では、代わりに verdict が `failed` で `nothing-selected` の所見を含む envelope が出力されます。
何かが実行される前の拒否では、`--json` なしのときと同じく stdout に何も出力しません。
stderr は変わりません。

パス一覧の行には、その run が出力したもの(step record と run サマリ)が表示されます。
`nuka report` も、run の後に出力したファイルのパスを同じ形式で示します(「Allure results」と「Messages stream」を参照)。

`run.json` の各 scenario にある `browser` フィールド(`{ "type": "firefox", "version": "133.0" }`)には、その run が実際に起動したエンジンとバージョンが記録されます。
これは Playwright が返す実際の `Browser` オブジェクトから読んだ値であり、`config.browserType` から読んだ値ではありません。
両者は食い違うことがあります(step が `page` fixture を、この run の `ctx` が起動していない別のブラウザで上書きできるためです)。
記録に足るだけの信頼性があるのは計測された側だけです。
run の pickle が一度もブラウザを起動しなかった場合、このフィールドは何らかの既定値になるのではなく、存在しません。
`page`、`context`、`pageAs` を分割代入しない step だけの pickle はブラウザを起動しないため、このフィールドに起動していないブラウザが記録されることはありません。

`:12` は 1 つの scenario だけを選び、これが反復のための経路です。
feature のフル実行は全 scenario 分の時間を消費しますが、次の数回の実行で直したいのはたいていその中の 1 つだからです。
これはフル実行の縮小版ではありません。
部分実行の run サマリは選んだ scenario しか扱わないため、成功してもそれはデバッグの結果にすぎず、レビュアーが feature の通過と解釈すべきではないからです(「レビュー」を参照)。
行番号を指定してファイル内の scenario の一部だけを実行したときは、`run.json` と run サマリに `selection: partial` と記録されます。
行番号がファイルのすべての scenario を選ぶ場合(scenario が 1 つの feature など)、それはすでにフル実行なので、`selection` は `full` です。

1 つの pickle 内の step は 1 つの context を共有します(Cucumber ユーザーが期待する World の意味論です)。
ログインする Background は、以降のすべての step にブラウザと cookie を引き継ぎます。
失敗した step があると scenario の残りはスキップされ、スキップされた step には step record が作られません(始まっていない実行を引用可能にはせず、「skipped」と記録するのは `run.json` の scenario エントリの役目です)。
evidence は自然なスコープに従います。
各 step record には、その step の http.jsonl と Playwright trace の両方が含まれます。
かつて trace は、共有された context 全体にまたがる 1 本のファイルとして scenario のディレクトリに置かれ、fixture bag に `page` を指定した最初の step で一度だけ開かれ、最後に一度だけ閉じられていました。
現在は step の境界ごとに分割され、ブラウザに触れない step には trace の chunk が作られず、触れた step にはその step の操作だけが入った chunk が作られます(step の fixture bag と同じく、必要なものだけを構築する仕組みです)。
失敗した step の trace を直接開けるほうが、scenario 全体の録画をたどって原因箇所を探すより速く、それがこの変更の理由です。
scenario 全体の 1 本の trace に付随していた、全 step をまたぐネットワークの通しビューは、step ごとの trace には含まれません。
各 step の trace にはその step の通信がそのまま入っているため、単一 step の通信情報は失われません。
失われるのは、scenario 全体のリクエストを 1 つのファイルだけでまとめて確認できる点だけです。
`request` fixture の通信と page 自体の通信は、同じ step ごとのビューを共有します。
どちらも同じ http.jsonl に載り、各エントリには `via: "request"` か `via: "page"` の印が付くため、読み手はどちらの経路が通ったかを推測せずに済みます。
`page.request` と `context.request` の呼び出しも `via: "request"` です。
それらは page とその browser context に Playwright がぶら下げる APIRequestContext であり、`request` fixture と同じ種類の呼び出しで、page の `request` イベントは発火しません。
`via: "page"` として載る page 由来のリクエストは `document`/XHR/`fetch` の 3 種類だけです(1 回のページ読み込みは画像やスタイルシート、スクリプトの束を何十件も引き込みうるため、すべて保持するとファイルが大きくなりすぎて開けなくなってしまいます)。
落とされた分は、リソースタイプ別に `http_omitted` として step record に記録されます(「Records」を参照)。

pickle を実行する前に、含まれる step の `from` 宣言がその scenario の step 順序と照合されます。
必須の連鎖キーを生成する step が欠けているか、より後ろに束ねられている場合、その scenario は何も起動しないうちに失敗します。
実行しても、数分後に同じ失敗に終わるだけだからです(「step の連鎖」を参照)。
ファイル内の他の scenario はそのまま実行されます。
これは 1 つの scenario の性質であって、ファイル全体の性質ではないからです。

未定義の step は、マッチに失敗したテキストを示して scenario を失敗させ、`nuka scaffold` を提案します。
同梱の skill に従う agent が、欠けている型付き step を作成して PR として提出します。
feature のバックログが語彙の拡充を促します。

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
`shuffled` は、feature ファイルを並べ、次に各ファイル内の scenario を並べます。
並べる鍵は、seed と、各ファイルのパスまたは各 scenario の行番号から作ります。
`shuffled` は seed を自動で引き、`shuffled:<seed>` はその seed で決まる順序を再現します。
ファイルは分かれません。
`--concurrency` はシャッフルした順序でファイル全体を割り当て、worker は各ファイルの scenario をその順序で走らせるため、1 つの seed はどの並行度でも同じ順序を表します。
複数のファイルの scenario を混ぜるシャッフルは、worker の数ごとに別の順序を与えてしまいます。
`@nukadoko:serial` を付けたファイルは、これまでどおり他のどのファイルも走っていない間に走ります。
run のすべての pass は、各 environment でも `--repeat` の各回でも、同じ順序で走ります。
environment は `--env` が与える順序を保ちます。
それぞれが独自の system を使うからです。
`--base` のもとでは、base と old の system は、head が行を走らせた順序でセルを走らせます。
base や old のセルはある行の head のセルとの比較であり、head と違う scenario の後に走ったセルは、比べる変更ではなくその違いのせいで結果が変わりうるからです。

scenario の鍵は、他に何が選ばれたかに依りません。
そのため、選択のどの部分も、選択全体が与えた順序で走ります。
同じ seed は、それを読むどの nukadoko でも同じ順序を表します。
鍵は形式の一部であり、変更する場合は docs/typescript/upgrading.md に移行手順を記載する破壊的な変更となります。

シャッフルした run では、自動で引いた seed も指定された seed も、次の 4 箇所に記録されます。
1 つ目は stderr で、最初の scenario の前に `order shuffled:<seed>` と出力します。
そのため、シグナルで停止して `run.json` を生成しない run でも seed を確認できます。
2 つ目は `run.json` の `order`、3 つ目はサマリの `order` の行です。
4 つ目は、run が表示する、scenario をもう一度走らせるすべてのコマンドです。
順序がいちばん効くのは、失敗した scenario の `do:` 行です。
他の scenario の後で失敗し、単独では通る scenario は、それを単独で走らせる行では通ります。
そのためシャッフルした run では、この行に、その pass で失敗した scenario より前に走った scenario とその scenario 自体を並べ、順序と run の `--env` フラグを付けます。
その `--env` フラグが、その pass と同じ scenario を選びます。

```text
failed	scenario-failed	features/accounts.feature:3	nobody has signed up yet: claim broken: 1 (count of observe:names) equal 0 (sentence:count)
  do: nuka run features/accounts.feature --order shuffled:1
```

そこまでにすべての scenario が走ったファイルは、対象にファイル全体が指定されていて `--tag` で除外された scenario もなければファイル全体で、そうでなければ行番号で指定します。
そのため、この行に `--tag` は要りません。
行から対象を消しても、残りは同じ順序で走ります。
読み手はこうして、失敗した scenario が必要とする scenario や、それを損なう scenario を見つけます。
`--repeat` が 1 を超えるときや `--concurrency` が 1 を超えるときは、scenario の前に走ったものは順序の一部分ではありません。
前の回がすべての scenario を走らせたか、別の worker が同時に走らせたからです。
そのときの行は、run の対象に `--tag`、`--order`、`--repeat`、`--concurrency`、`--env` フラグを付けたものです。
`hook-failed` の所見の `do` は run の対象に `--tag` を付けたもので、`hook-failed` と `--base` の行の所見の `do` はどちらも、従来の内容に順序を追加します。
ファイル順では、`do:` 行はこれまでどおり scenario を単独で走らせます。

run は、scenario がシャッフルした順序で失敗した原因を示しません。
ある順序で失敗し別の順序で通るのは、順序への依存の姿であり、flaky な scenario の姿でもあります。
`do:` 行は両者を見分けます。
順序への依存なら、その行でもう一度失敗するからです。
nukadoko は、計測していない原因ではなく、何が走ったかを報告します。
`--repeat` はどの回でも 1 つの順序を保つので、最初の回より後の回は、前の回が残したものにも出会います。
前の scenario が損なう scenario は、ファイル順でも 2 回目から失敗し、そのセルは `flaky` と表示されます。

### 断定

run は 1 つの断定の表で終わります。
各行は 1 つの受け入れ基準を表し、1 つの scenario、または outline の Examples の 1 行に対応します。
各列は、system と environment の組を 1 つ表します。
system の `head` は run を開始した tree です。
どの run でも、`head` には各 environment の列が含まれます。
`nuka run --base <ref>` を指定すると、system に `base` と `old` が加わります(後述)。
行と列が交わる箇所がセルです。
各行には 1 つの断定が付き、終了コードはその断定に従います。

すべての environment で通る scenario は、記述どおりにコードが動くことを示します。
しかし、コードがそのとおりに動かなかったときに scenario が異常を検知できるかまでは示しません。
それを確かめる方法は 2 つあります。
1 つは、スイッチで切り替えられる機能です。
スイッチが無効な状態で scenario を実行し、Then が失敗すれば、scenario が有効と無効を見分けられることがわかります。
もう 1 つは、変更前のコードです。
追加または変更した scenario を基点のコードに対して実行し、Then が失敗すれば、同じことがわかります。

そのため、environment ではプログラムのスイッチを `conditions` として宣言します(「テスト対象のプログラム」を参照)。
scenario 側では、必要な condition を `Feature:`、`Rule:`、`Scenario:`、`Examples:` の行に付けた tag で指定します。
tag は Gherkin の tag と同じように積み重なります。

- `@with:<condition>` は condition が有効であること、つまり `true` または何らかの値であることを要求します。
- `@with:<condition>=<value>` は condition がその値であることを要求します。
  `@with:x=true` と `@with:x=false` は不正な形式です。
  テキストで指定した値は、プログラムのファイルで宣言する真偽値とは異なるためです。
  代わりに `@with:x` または `@without:x` と記述します。
- `@without:<condition>` は condition が無効であること、つまり `false` または未宣言であることを要求します。

condition の名前は英字、数字、`_`、`.`、`-` で構成され、値には空白と `@` を含められません。
Gherkin では、そこで tag が終わるためです。
セルの役割は、その environment が行の condition の tag をすべて満たす場合は必須(`required`)、それ以外は対照(`control`)になります。
condition の tag がない行は、すべての environment で必須です。
対照のセルはほかのセルと同じように実行されますが、run を赤にすることはありません。
対照のセルでは condition が満たされていないため、Then が失敗すれば scenario の証拠になり、Then が通っても何の証拠にもなりません。
`@held` は、基点の時点ですでにその振る舞いが実装されていることを表します。
すでに動いているコードに対して書いた scenario など、振る舞いが変わらないまま追加または変更された受け入れ基準に使います。
`@held` は行の `conditions` に記録され、`--base` を指定したときだけ参照されます。

```gherkin
@with:banner
Scenario: the sale banner is shown
  When the visitor opens the home page
  Then the banner reads "Sale"
```

`banner-on`(`conditions: { banner: true }`)と `banner-off`(`{ banner: false }`)で run を実行すると、`banner-on` のセルが必須、`banner-off` のセルが対照になります。

`conditions` は nukadoko がそのまま信じる宣言です。
どのセルを集計するかを決めますが、nukadoko は実際のプログラムと照合しません。
プログラムの実態と一致しない宣言があると、必須にすべきセルが対照に、対照にすべきセルが必須になり、行の断定もその誤った区分から決まります。
プログラムのファイルで condition から設定値を導出しておけば、両者を一致させられます。
`env: { BANNER: "{condition.banner}" }` のように記述すれば(「プレースホルダー」を参照)、編集する値は 1 つで済みます。
`run.json` の表の各セルには役割の根拠となった condition が記録され、run サマリの列見出しにはその environment の condition が表示されます。
これにより、読み手は各列の宣言内容をそのまま確認できます。

`--env` を省略した run では、`defaultEnvironments` で指定された environment が選ばれます。
`defaultEnvironments` がなければ、`conditions` を宣言しているすべての environment をプログラムに定義された順に選びます。
どの environment も `conditions` を宣言していなければ `default` を選びます(「Environment」を参照)。
デプロイ先のように既定の選択から外れている environment は、`--env` で指定したときに実行されます。
`--env` を指定した場合、指定されたどの environment でも condition を満たさない scenario は実行されません。
該当する行は断定の表から除外され、件数が `run.json` の `table.left_out` に記録されます。
stderr でも件数の行のあとに 1 行で次のように表示されます。
`<n> criteria not run: their conditions hold in no selected environment` です。
run サマリでは、同じ内容が「What this run does not show」の `left-out` の要素として記載されます。
environment を 1 つ指定すればそこに該当する scenario だけが実行されるため、単一の environment を指定する hook 失敗時の `do:` 行はそのまま実行できます。
`--env` によって選択された scenario がすべて除外された場合は何も実行されず、run は `nothing-selected` で失敗します。
その fix には、このプロジェクトで `--env` を省略した場合に選ばれる environment が記載されます。
それらの environment ですべての対象 scenario の condition が満たされる場合、`do:` 行には `--env` を除いた同じコマンドが出力されます。
そうでない場合は、プログラムのファイルに定義された environment のうち、すべてを満たす最初のもの(なければ一部を満たすもの)を `--env` で指定します。
どの environment でも 1 つも満たせない場合は、`do:` 行は出力されません。
`nuka check` は、run で選ばれる environment(`nuka check --env` で指定したもの、または `--env` 省略時に選ばれるもの)に照らして tag を検査し、次の 3 つのエラーを報告します。

- `condition-tag-malformed`: `@with:` または `@without:` で始まり、上記 3 つのいずれの形式にも一致しない tag。
- `condition-unknown`: どの environment でも宣言されていない condition を指定する tag。
  スイッチを削除したときは、残した側のコードに応じて対処します。
  `@with:` 側のコードを残したなら tag を削除し、もう一方のコードを残したなら scenario を削除します。
- `condition-unmet`: 選択されたどの environment でも condition を満たさない scenario。
  そのセルはすべて対照になります。
  このエラーは既定の選択に対してだけ報告されます。
  既定の選択はプログラムが定めたものであり、tag が指定するすべての condition を網羅する想定だからです。
  `--env` を指定した場合は、エラーにならず run から除外されます。

**受け入れ基準とその変化。**
`nuka run --base <ref>` は、選択した各受け入れ基準を、pull request のベースブランチなど ref が指すコミットと比較します。
受け入れ基準の同一性は、feature ファイルと名前の組で決まります。
中身とは、人が承認した対象全体を指します。
具体的には、step の並び(Background の step が先頭に入り、各 step には実効の keyword、本文、docstring、表が含まれ、`And` と `But` は直前から引き継ぐ keyword になります)、Examples の行、どこで成り立つ必要があるかを決める condition の tag と `@held`、そして下で起きたどの失敗を認めるかを決める `@expects:` の tag です(「下で起きた失敗」を参照)。
その他の tag、名前、ファイル内の位置は中身に含まれません。
そのため、名前を変えたり、別のファイルへ移したり、`@smoke` を付けたりした scenario でも、中身の意味は同じままです。
ただし、tag で選ばれる hook や tag を参照する World のように、tag が実行内容を変えることはあります。
そのため、tag が基点と異なる `unchanged` の受け入れ基準は `retagged` として扱われます。
同一性と変化の種類はそのまま維持され、行には `retagged: true` が記録され、対応づけが変わった行と同様に old の system で実行されます。
scenario の名前やドキュメントを読む hook や World があるため、名前やファイル名が変わった場合にも実行内容が変わりえます。
そのため、`renamed_from` が付いた `unchanged` の受け入れ基準も同様に old の system で実行されます。
基点と比べると、各受け入れ基準は次のいずれかに分類されます。

- `unchanged`: 同一性と中身が同じもの、または別の同一性のもとで中身が同じもの。
  後者の場合、変更前の同一性は行の `renamed_from` に記録されます。
  名前の変更として扱うのは、対応先が一意に決まるときだけです。
  まず同じ feature ファイル内での一致を優先し、なければ全ファイルを対象に探しますが、head 側の受け入れ基準に対して一致が 1 つだけで、かつほかの受け入れ基準と競合しない場合に限ります。
  それ以外の場合、head 側の受け入れ基準は `new` になります。
  そのため、判定結果はファイルを読み込む順序に左右されません。
- `changed`: 同一性は同じで、中身が異なるもの。
- `new`: head にあり、`unchanged` にも `changed` にも当たらないもの。
- `removed`: 基点にあり、head から消えたもの。

両側で中身が異なる同名の受け入れ基準が複数ある場合は、出現位置で対応づけず、`new` と `removed` のままにします。
run の対象指定にかかわらず、受け入れ基準は両側とも、各側の features ディレクトリ配下にあるすべての feature ファイルと対象指定の各ファイルから全体を読み込みます。
そのため、受け入れ基準の同一性、名前変更の判定、`removed` の有無は選択範囲に依存しません。
1 行だけを対象にする `do:` 行を実行しても、run 全体と同じ比較が行われます。
対象指定で選べるのは head 側の行だけです。
対象を指定した run で `removed` になるのは、その対象が指す基点側の feature ファイルにあった受け入れ基準に限られます。
head 側の別ファイルに残っている受け入れ基準を `removed` と判定することはありません。
対象外の head の feature ファイルが parse できない場合、比較用の受け入れ基準はそこから抽出されません。
基点側の feature ファイルが parse できない場合は `base-feature-unparsed` の警告が出て、そのファイルに対応する head 側の受け入れ基準は `new` として数えられます。

**対応づけ。**
対応づけとは、受け入れ基準の文を実際に実行する処理へ変換する層です。
features ディレクトリ配下で `.feature` を除くすべてのファイル(step ファイル、補助コード、support コード、データ)、`stateDir`・`retention`・`program` を除いた config 全体、およびプログラムの各 environment にある `conditions` と `defaultEnvironments` が含まれます。
最後の 2 項目は、受け入れ基準のどのセルが必須になるかを決めます。
除外する config の最初の 2 フィールドは、step が送受信する内容や観測する内容に影響しません。
1 つは record の出力先で、もう 1 つは過去何回分の run を残すかの設定です。
`program` はコードと一緒に管理され、その `conditions` と既定の選択だけが対応づけに属します。
ブラウザ、タイムアウト、env file などのほかはすべて実行内容を変えうるため、今後 config に追加されるフィールドも対応づけとして扱われます。
config は、利用者が記述したファイルそのものが対応づけの一部です。
比較では、読み込んだ値(関数はソース文字列で比較)と、`program` のソースを除いた config ファイルのバイト列の両方を調べます。
`program` のソースを除くのは、ファイル内にそのソースがちょうど 1 回だけ現れるときに限ります。
それ以外の場合はファイル全体を比較するため、変更ありと判定されやすくなることはあっても、見落とすことはありません。
同じファイル内の定数やファクトリ引数など、関数がクロージャで参照する値は、関数のソース文字列にも読み込んだ値にも現れないためです。
step ファイルが features ディレクトリの外を import する場合と同様、config ファイルから import されるモジュールまでは追跡しません。
そのため、`stateDir` や `retention` だけを編集しても対応づけの変更として扱われます。
その結果、old の system で変更のない行を実行するためのコストが 1 回分かかりますが、最悪でも実行できない行が `moved` になるだけで、誤って `held` と判定されることはありません。
対応づけは 1 つの単位として比較します。
run が判定できるのは対応づけ全体が変わったかどうかだけで、変更された補助コードがどの受け入れ基準に影響するかまでは特定しません。
基点側で読み込めない config やプログラムは、変更ありとして扱います。
features ディレクトリの外にあるコードはプログラム側とみなし、base の system で計測します。
`featuresDir` をプロジェクトのルートに設定していると、コードから分離された対応づけが存在しないため、`--base` は `base-features-at-root` で拒否されます。

**system。**
`--base` を指定すると、2 つの system が追加されます。
それぞれ run ディレクトリ配下の独立した tree(`trees/base` と `trees/old`)で実行され、run の終了時に削除されます。

- `base` は、head の受け入れ基準と対応づけを使って基点のコードを実行します。
  tree には基点の git worktree を使い、基点の features ディレクトリと config を head のもので上書きします。
  プログラムはコードと対で管理されます。
  base の tree は基点の config(以前のリリースの基点であればそのプログラムのファイル)から読み込んだ基点のプログラムを使用します。
  基点にプログラムがないときだけ head のものを使用します(この場合、system には `program_from_head: true` が記録されます)。
  base の system は、environment とその condition をこのプログラムから読み込みます。
- `old` は、基点の受け入れ基準と対応づけを使って head のコードを実行します。
  tree には head の作業ツリー(追跡中のファイルと、git の無視対象でない未追跡ファイル)のコピーを使い、head の features ディレクトリと config を基点のもので上書きしたうえで、head のプログラムの手順で起動します。
  承認時の step で解釈したときに、承認済みの文が今も同じ意味を保っているかを確かめるための system です。

どちらの tree にも `node_modules` など git が無視するファイルは含まれず、パッケージのインストールも行いません。
各 tree はそれぞれの `build` コマンドでプログラムをビルドします。
どちらも head のプロジェクト内に配置されるため、tree 内のファイルが import するパッケージは nukadoko も含めて head 側のものに解決されます。
依存関係も変更した場合、基点のビルドには head のバージョンの依存が使われます。
リポジトリ内から `node_modules` へリンクされたワークスペースのパッケージがあると、head 側のコピーを基点のコードとして実行してしまうため、`--base` は base の system を作成しません(後述)。
プロジェクト外の依存(Ruby の gem やシステムツールなど)は実行環境のマシンにあるものが使われます。
コードがリポジトリ外のチェックアウトにあるサービスでは、どの tree でも同じディレクトリを参照します。
その `build` は、最初に必要とする system で run ごとに 1 回だけ実行され、各 system はそれぞれ独自のディレクトリとポートでサービスを起動します。
head と base の各 system が実行したコードは、各 system エントリの `commit` と `dirty`、および run サマリの 1 行で確認できます(「サービス」を参照)。
tree の system のディレクトリは `systems/<environment>@base` または `systems/<environment>@old` になり、`url` 関数はどの tree 用の URL を返すかを知ることができます(「テスト対象のプログラム」を参照)。
tree の scenario は、`--concurrency` の指定にかかわらず、その tree 上で起動した worker プロセスで実行されます。
`--no-check` が指定されていない場合、各 worker は最初に tree 内のファイルに対して `nuka check` を実行します。
ファイルが読み込めない場合や check を通らない場合、その tree のセルは理由付きで未実行のままになります。
worker は environment の env file を head のルートから読み込み、出力内容を tree 側の secret だけでなく head 側の secret でも redact します。
そのため、old の system が読み込む基点の config によって、head 側の秘密値が露出してしまうことはありません。
worker に渡すファイルは run ディレクトリに作成されます。
そのファイルには head の secret の元となるファイルとキーだけが記録され、値は含まれません。
シグナルを受信すると、まず tree の worker を停止します。
SIGTERM を送って system と同じく 5 秒待ち、その後 SIGKILL を送ります。
step を実行中で応答できない worker は、自身のシグナルハンドラを実行できないためです。
その後、head の system と同じ手順で tree の system を停止します。
起動中なら即座に停止し、稼働中の system には SIGTERM を送って 5 秒の猶予を与えます(「テスト対象のプログラム」を参照)。
tree は nukadoko の終了前に削除されます。
head の pass でシグナルを受けたときと同じく、worker がどれだけ早く終了しても、nukadoko は 128 にシグナル番号を足した値で終了し、`run.json` を生成しません。
停止された worker が残したセルはシグナルによる中断であり、worker の失敗ではないためです。

nukadoko が tree に対して実行する git コマンドではリポジトリの hook がすべて無効化(`core.hooksPath=/dev/null`)されるため、`post-checkout` hook が base の tree に作用することはありません。
Git LFS や `.gitattributes` のフィルタなどのチェックアウトフィルタは無効にしません。
リポジトリ内のコードファイルを展開するために必要な仕組みだからです。
base の tree は、run のあいだだけ git に登録される worktree です。
run は正常終了時、失敗時、シグナル受信時のいずれでもこの worktree を削除します。
tree の作成中にシグナルを受けた場合も同様です。
git の checkout 完了を待ってから tree と worktree の登録を削除し、128 にシグナル番号を足した値で終了します。
SIGKILL で強制終了された run は後片付けができないため、次回以降の `nuka run --base` および `nuka clean` が、state ディレクトリの `runs/` 配下にありつつすでに存在しないディレクトリの登録だけを削除し、ほかの登録には触れません。

行が追加の system を必要とするのは、head で通ったあとに断定が変わりうる場合だけです。

- `new` または `changed` の行は、head のセルが必須かつ通過した各 environment について、base の system で実行されます。
  ただし、head の対照のセルですでに証明されている場合は実行されません。
  `@held` が付いた行は、基点にもその振る舞いがあることを基点でしか確認できないため、常に base の system で実行されます。
- `unchanged` の行は、対応づけが変わった場合、または行が `retagged` や名前変更(`renamed_from`)に当たる場合に、基点の feature ファイル上の行を使って old の system で実行されます。
  どの environment で実行するかも基点の対応づけに従います。
  基点のプログラムが選ぶ environment(その `defaultEnvironments`、`conditions` を宣言するすべての environment、または run の `--env` で指定された名前)のうち、基点の condition でその行が必須になるものを選び、head 側の同名 environment の手順で実行します。
  基点で必須だった environment が head のプログラムに存在しない場合、その old のセルは理由付きで `·` になり、行の断定は `moved` になります。
  基点にプログラムがない場合は、old の system でも head の environment を使用します。
- 必須の head のセルが通らなかった行は、どちらの system でも実行されません。

実行経路だけは例外です。
受け入れ基準が変わっていない状態でのコード変更こそ、全体に有効化する前に最も確認すべき点ですが、断定の表のどのセルにも表れないからです。
ある environment で head と基点のプログラムがどちらも `{events}` を指定している場合、base の system は、その environment で必須の head のセルが実行された行のうち、base のセルで実行されないものを(失敗した行も含めて)1 回ずつ実行します。
`run.json` の `paths` で実行経路を比較できるようにするためです(「実行イベント」を参照)。
この実行経路のためだけの実行はセルではありません。
証明の実行は行われず、断定の表や断定には反映されません。
断定の表の内容は、この実行がない場合とバイト単位で同一です。
この実行は `scenarios` に `for_paths` 付きのエントリとして記録されます。
`for_paths` には、セルと同じ形式で実行結果が入ります。
具体的には `outcome` と、通らなかった場合の `line` です。
stderr の scenario の行は末尾に `(for paths)` が付きます。
実行コストは、基点上で head の行をもう 1 回 pass する程度です。
基点のプログラムが `{events}` を指定していない場合は、その system に比較対象の実行経路がないため、この実行は行いません。
この比較のためだけに base の tree を作成することもあります。
選んだ行に `new` も `changed` もなくても、head のプログラムが run の environment で `{events}` を指定していれば、基点を checkout して該当する各 environment で base の system を起動します。
すべての受け入れ基準が `unchanged` のままのリファクタリングでも、実行経路を比較できるようにするためです。
これにより、environment ごとに system のビルドと起動のコストが 1 回分増えます。
`{events}` がなければ head だけで完結する run にかかる追加コストです。
基点のプログラムは tree を作ってからでなければ読めないため、起動するかどうかは head のプログラムで判断します。
その結果、基点のプログラムが `{events}` を指定していない場合は、tree を作成しても中では何も実行されません。

**セル。**
セルには、その実行結果が入ります。

| セル | その実行 |
| --- | --- |
| `pass` | すべての実行が通りました。 |
| `fail@<line>` | すべての実行が、Then の位置にあるその行で成り立たなかった同じ claim で停止しました。 |
| `broke@<line>` | すべての実行が、その行の claim が判定される前に停止しました。throw した Given や When、Then の位置でアサーションが失敗した compat の step や `run` を定義した step、どの step にも一致しない行、nukadoko が判定できなかった claim が該当します。scenario の行で、すべての実行で同じ hook が失敗した場合もここに入ります(After hook は claim の判定後に失敗するためで、どの hook がどの時点で失敗したかが `reason` に記載されます)。実行結果にかかわらず、すべての実行でその行の実行イベントの数についての claim に対し、system が止まったときの数え直しで別の判定になった場合も含まれます。このときの `reason` は `a claim at line <n> was judged before every execution event it counts had arrived` です(「実行イベントの数についての claim」を参照)。また、すべての実行が通ったものの、その行の step の下で、scenario のどの `@expects:` の tag でも認めていない形でプログラムが失敗した場合も含まれ、失敗の内容が `reason` に記載されます(「下で起きた失敗」を参照)。 |
| `stopped@<line>` | 人がその行で walk(`nuka run --step`)を中止したため、後続の step が実行されませんでした。受け入れ基準が成り立つことを示すものがないため、行の断定は `failed` です。 |
| `flaky@<line>` | 実行間で結果が食い違いました(同じ行で別々の 2 つの claim が成り立たなかった場合や、別々の 2 つの hook が失敗した場合も含みます)。行番号は、通らなかった最初の実行のものです。 |
| `·` | 1 つも実行されませんでした。その system でプログラムが起動しなかった、BeforeAll が失敗した、tree のファイルが読み込めなかった、または `--base` がその system を作成しなかった(後述)など、理由は `reason` に記載されます。 |

証明するのは Then だけです。
対象の振る舞いがない環境で When がエラーになっても、Then が違いを見分けられるかどうかはわかりません。
そのため、この場合は `broke` になり、`fail` にはなりません。
また、証明の根拠になるのは claim だけです。
Then の位置に結び付けられた compat の step や `run` を使う step は claim を判定しないため、アサーションが失敗しても `broke` になります。
そのため compat のスイートの受け入れ基準は、Then が claim step になるまで `held` か `failed` のどちらかで、`proven` にはなりません(「Claims」を参照)。
`--base` を指定した場合も、同じ理由で `new` や `changed` の受け入れ基準は `unproven` になります。
ただし、`@held` が付いていて基点で通る場合は除きます。
この場合、基点での結果にかかわらず、Then が claim を判定しない旨が理由に記載されます。
old のセルの行番号は、old の system が実行する基点の feature ファイル上の行を指します。

必須の head のセルは 1 回(または `--repeat` で指定した回数)実行され、base と old のセルは 1 回実行されます。
対象の振る舞いがないセル(head の対照のセル、または base のセル)が Then の行で失敗したときは、同じ pass と同じ system で再実行されます。
同じ行で同じ claim が `--proof-runs` 回(既定は 2)成り立たなくなるか、結果が食い違って `flaky` になるまで繰り返します。
1 回だけの失敗は、一時的な遅延が原因かもしれません。
失敗を肯定的な結果として扱う断定は証明だけなので、複数回の失敗を求めるのも証明だけです。
実行結果が一致したとみなすのは、同じ行で、step 内の位置まで同じ claim が成り立たなかったときです。
1 つの行で別々の 2 つの claim が成り立たなかったなら原因も 2 つあり、スイッチによる違いはそのうち 1 つだけだからです。
一致の判定に同じ値は必要ありません。
生成された id や時刻のように実行ごとに変わって当然の値を厳密に比べると、どの証明も `flaky` になってしまうためです。
セルの `actuals` に各実行の値が残るため、読み手は 503 と 404 を見比べて妥当性を判断できます。
通ったセルや `broke` になったセルは再実行されません。
各証明の実行は、番号付きの scenario の行とは別に、stderr に `proof run <k>/<n>` として出力されます。
対照のセルの scenario の行は末尾に `(control)` が付き、tree の scenario の行は `base <environment>` または `old <environment>` で始まります。
セルを実行できない tree では、その理由が `<system> <environment>  not run: <reason>` の行で出力されます。

`--concurrency` を指定している場合、各証明の実行は個別の worker で走り、その worker が `BeforeAll` と `AfterAll` をあらためて実行します。
その回で起きた問題(これらの hook の失敗や、担当したセルの record を出力せずに worker が終了したこと)は、run 全体ではなくその回のセルに帰属します。
該当する各対照のセルは理由付きで scenario の行で `broke` になり、その environment での証明の実行は打ち切られ、起きた内容が `proof-run-incomplete` の警告として出力されます。
完了しなかった証明の実行は何も証明しないため、該当する行は対照のセルで証明されなかった行として扱われます。
`--base` を指定していなければ `held` になります。
`--base` を指定していれば、対照で証明されなかったほかの行と同じく、`new` または `changed` の行が base の system で実行されます。
この警告自体が run を赤にすることはありません。

**断定。**
各行の断定は、次の 6 つのうちいずれかです。
緑になる断定は次の 3 つです。

- `held`: 必須の head のセルがすべて `pass` で、証明する対照のセルがなく、追加の確認も不要な場合です。
  `--base` を指定している場合は、`unchanged` かつ対応づけが変わっていないとき、old の system でも通ったとき、または `@held` の付いた `new` や `changed` の行が基点で通ったときに `held` になります。
- `proven`: 必須の head のセルがすべて `pass` で、対象の振る舞いがないセルが `--proof-runs` 回以上 `fail` になった場合です。
  対象のセルは対照のセル、または `new` や `changed` の行であれば base のセルです。
  `--base` を指定している場合も、対照で証明された `unchanged` の行は `--base` なしの場合と同じく `proven` になります。
  ただし `moved` のときは除きます。
  基点で確認できるのは意味が動いたかどうかであり、Then が振る舞いを見分けられるかどうかではないためです。
  このように証明された `@held` の行には、その tag が不要である旨が示されます。
- `removed`: 基点には存在し、head からは消えた受け入れ基準です。
  行にセルはなく、基点にあった文が引用されるため、読み手は何が削除されたかを確認できます。

赤になる断定は次の 3 つです。

- `failed`: 必須の head のセルに `pass` でないものがあるか、必須のセルが 1 つもない場合です。
  後者は `nuka check` で `condition-unmet` として報告されるため、`--env` なしで `--no-check` を付けた run でのみ発生します。
  該当する行には `criterion-without-required-cell` の所見が出力されます。
  その `do:` 行には、条件を満たす environment を指定して scenario を実行するコマンドが記載されます。
  該当する environment がなければ、そのファイルに対して `nuka check` を実行するコマンドになります。
  必須の head のセルが `pass` でなかった場合、その理由には、最初の失敗セル、同じ結果になった他の必須の environment、そして最後に通った必須の environment が記載されます。
  たとえば `a claim broke at line 5 in tokyo, and passes in utc, where it is required too` のようになります。
  これらのセルはすべて必須なので、受け入れ基準はどの environment でも成り立つと宣言されています。
  失敗したセルと通ったセルが混在しているのは、タイムゾーンや固定した時刻のように environment に依存する欠陥の典型的な現れです(「Out of scope」を参照)。
  ただし、理由に原因までは記載されません。
  environment は condition 以外の面でも異なる場合があり、計測できたのはセルの結果が違ったという事実だけだからです。
- `unproven`: `new` または `changed` の行が head で通ったものの、対象の振る舞いがないところで Then が失敗したことを示す証拠がない場合です。
  base のセルが通った、`broke` になった、結果が食い違った、`--proof-runs` 回未満しか失敗しなかった、または未実行のままであり、かつ証明する対照のセルもない場合が該当します。
  `@held` の付いた行で base のセルが `pass` にならなかった場合も、振る舞いのないセルで証明されていない限り `unproven` になります。
- `moved`: `unchanged` の行が head で通ったものの、対応づけの変更や `retagged`、名前の変更があり、old の system では通らなかった場合です。
  承認時の step で解釈すると承認済みの文が head のコードで成り立たなくなっており、文の意味がその下で動いたことを示します。
  基点の対応づけが head のコードに対して読み込めないか check を通らないために old のセルが未実行だった場合も、その理由付きで行は `moved` になります。
  文が今も同じ意味を保っていることを示す証拠がないためです。

`unproven` の行には `criterion-unproven`、`moved` の行には `criterion-moved` の所見が出力されます。
どちらも stderr の件数の行のあとと `run.json` の findings に現れ、その行の理由が記載されます。
その `do:` 行は、run で指定した `--env` を付けた `nuka run <file>:<line> --base <commit>` であり、同じ基点に対してその行だけを再判定できます。
ここでは指定された ref 名ではなく、解決先のコミットの完全なハッシュが使用されます。
再実行する前にブランチや `HEAD` が移動すると、別のコミットやその行自身と比較してしまうためです。

**`--base` がまだ扱わないもの。**
いくつかの構成では、system が意図した組み合わせの tree を作れません。
どちらの tree を作るよりも前に両側が調べられ、いずれかに該当する system は作成されません。
その system のセルはすべて理由付きの `·` になります。
これにより赤になった行の所見には、`--base` を付けずにその行を実行する `do:` 行が含まれます。
ファイルの編集で `--base` が system を作成できるようになる場合は、`fix:` 行も出力されます。
これらの構成によって対応づけの一部を比較できなくなる場合は、対応づけに変更ありとして扱われ、理由が `mapping_changes.unseen` に記録されます。
その結果、`unchanged` の行には作成されない old の system が必要になり、断定は `moved` になります。
対応づけを比較できなかった状態で `held` になることはありません。
対象の構成は次のとおりです。

- どちらかの側で、features ディレクトリとその上位・配下、または config ファイルにシンボリックリンクがある場合。
  両方の system が対象になり、対応づけが比較できなくなります。
  fix では、リンクをリンク先のファイルに置き換えます。
- 選択された feature ファイルが features ディレクトリの外にある場合(コマンドラインで対象指定したときのみ該当します)。
  両方の system が対象になり、隣接する step ファイルを比較できないため対応づけが比較できなくなります。
  fix では、そのファイルを features ディレクトリ配下に移動します。
- ワークスペースのパッケージがある場合。
  具体的には、プロジェクトまたはリポジトリ最上位の `node_modules` 配下にあり、パスに `node_modules` を含まないリポジトリ内ディレクトリを指すシンボリックリンクのパッケージです。
  base の system だけが対象になり、head 側のコピーを基点のコードとして実行してしまうのを防ぐため作成されません。
- どちらかの側にサブモジュールがある場合、または head の作業ツリー内に独立したリポジトリ(入れ子のリポジトリ)のディレクトリがある場合。
  両方の system が対象になり、features ディレクトリ配下にある場合は対応づけが比較できなくなります。
  run が tree を作成する state ディレクトリは head の作業ツリーとして扱われないため、`.gitignore` に記載する必要はありません。

`--base` を指定していない場合、変更の有無はわからないため、行の断定は `held`、`proven`、`failed` のいずれかになります。
赤の行がある場合、または scenario 以外の箇所(hook、system、worker)で run が失敗した場合、終了コードは 1 になります。
environment の実行で `BeforeAll` や `AfterAll` が失敗すると `--concurrency` の値にかかわらず run 全体が失敗しますが、証明の実行の worker で失敗した場合は run 全体の失敗にはなりません。
対照のセルが通っている `held` の行は、確認が必要な行です。
スイッチの影響が Then の確認対象に届いていないか、Then がスイッチで変わるはずの箇所を確認できていないかのどちらかです。
stderr の件数の行では、必須の head のセルだけが集計されます。
具体的には、実行された件数と、実行されなかったセルの件数です。
対照のセルがある run では、その後ろに同じ形式の `<n> control runs, <k> not run` の行と、`criteria: <held> held, <proven> proven, <failed> failed` の行が続きます。
`--base` を指定した run では必ずこの `criteria:` の行が出力され、末尾に `unproven`、`moved`、`removed` の件数が続きます。
下で起きた失敗によって通過済みの実行のセルが `broke` になった run でも、この行が出力されます。
示さないことがある run では、これらの行に続く所見のあとに `limits: <n> <kind>, ... (run.json limits)` の行が追加されます。
この行には、`run.json` の `limits` の件数がサマリの並び順に種類ごとに集計されます。

なかには `proven` に到達できない変更もあります。
断続的に起きるバグの修正では、基点でも通ってしまうことがあるため、毎回失敗する Then を用意できません。
基点に存在せずスイッチでも切り替えられない新しい振る舞いに対する最初の受け入れ基準は、base のセルでしか証明できないため、基点の実行が必要になります。
step ファイルをリファクタリングすると対応づけが変わるため、変更のない行はすべて old の system で確認することになります。
基点の step が head のコードに対してすでに読み込めなくなっている場合は、該当する行がすべて `moved` になり、その理由が記載されます。

断定の表は `run.json` の `table` に格納され、run サマリの冒頭に表示されます。
`--base` を指定している場合、比較対象を示す 1 行に続いて、受け入れ基準ごとに 1 行、system と environment ごとに 1 列の表が並びます(head の列見出しには、その environment で宣言された condition が添えられます)。
表の下には、赤になった行ごとに理由と実行の停止位置を示す 1 行が記載されます。
CI などのゲートには `nuka run` の終了コードを使い、対照のセルが終了コードを赤にすることはありません。
Allure の result には、各対照のセルが対照とわかる印付きで実行時のままの結果として残るため、失敗した対照のセルは設計どおり失敗した result として記録されます。
messages ストリームからは対照のセルが除外されます(「Allure results」と「Messages stream」を参照)。
どちらも head の実行だけを含むため、表しているのは scenario の結果であって断定の表ではありません。
`unproven` や `moved` の行は、head での実行がすべて通っていても赤です。
下で起きた失敗があったにもかかわらず実行が通った `failed` の行も同様です。
CI のジョブではこのストリームから生成した JUnit レポートではなく、終了コードをゲートに使ってください。

`--base` には、プロジェクトのリポジトリ内で git がコミットに解決できる指定を渡します。
ブランチ、tag、`origin/main` のようなリモート追跡ブランチ、またはコミット指定が使えます。
プロジェクトが git リポジトリ内にない場合(`base-outside-git`)、ref がコミットを指さない場合(`base-ref-unknown`)、git コマンドが失敗した場合(`base-git-failed`)は、何かを実行する前に拒否されます。
対象のコミットがローカルにない浅いクローンでは `base-shallow` で拒否され、`do` には取得用の `git fetch` コマンドが記載されます。
完全なコミットハッシュが指定されていれば、そのコミットだけを取得します。
`origin/main` の場合は、`main` を `refs/remotes/origin/main` に取得します。
ブランチ名や完全な `refs/` 名の場合は、`origin` から同じ名前で取得します。
サーバから単一のコミットを取得できるのは完全なハッシュ指定のときだけなので、短縮ハッシュや `main~2` のようなリビジョン式では、履歴全体を取得する `git fetch --unshallow origin` を出力します。

### 下で起きた失敗

step は、その下でプログラムが失敗していても通ることがあります。
500 を返したページの上で claim が成り立っても、受け入れ基準を満たしたことにはなりません。
そのため、実行自体は通っていても、いずれかの step の実行中に scenario の `@expects:` tag で認められていない形でプログラムが失敗した場合、セル(「断定」を参照)はその step の行の `broke@<line>` になります。
セルの `reason` には、その失敗の内容が記載されます。
対象となる失敗は次の 3 種類です。
いずれも失敗した側が出した明示的な情報であり、nukadoko は推測せずそのまま記録します。

- step の http.jsonl に記録された、status が 500 から 599 のレスポンス。
  オリジンは問いません。
  失敗を示すためにサーバがその status を返したからです。
  4xx はプログラムが設計どおりにクライアントへ返した応答なので、判定の対象外です。
- ページが送出し、捕捉されなかったエラー(`page_events.page_errors`、「Records」を参照)。
  `TypeError` のように、エラーの `name` で識別します。
  捕捉されたエラー、`console.error`、失敗したリクエストは対象外です。
- プログラムが実行イベントで `handled: false` と報告した `error`。
  step の `path` のエントリです(「実行イベント」を参照)。
  `handled: true` のエラーは、プログラムが処理を継続したことを表します。

意図的にこれらの失敗を起こす scenario では、`Feature:`、`Rule:`、`Scenario:`、`Examples:` の行に付けた tag で対象を指定します。
tag は Gherkin の tag と同じように積み重なります。

- `@expects:status=<500-599>` は、`@expects:status=503` のように、1 つの status を認めます。
  範囲指定や `5xx` のような分類指定はできません。
  run は対象外の status を判定せず、1 つの tag が 1 つの status に対応するからです。
- `@expects:page-error=<name>` は、`@expects:page-error=TypeError` のように、ページが送出したエラーをその名前で認めます。
  `Error` 以外の送出値や名前が空のエラーには名前がないため、どの tag でも認められません。
- `@expects:error=<class>` は、`@expects:error=Payments::CardDeclined` のように、プログラムが `handled: false` で報告したエラーをそのクラスで認めます。

値には、condition の値と同じく空白と `@` を含められません。
これらの tag は受け入れ基準の中身に含まれます。
`--base` を指定した場合、1 つでも追加・削除・変更すると、受け入れ基準は `changed` と判定されます。
失敗を認めるようになった受け入れ基準は、人があらためて承認する必要があるからです。
解析できた tag は行の `expects` に記録され、run サマリでは condition の tag の横に並べて表示されます。

```gherkin
@expects:status=503
Scenario: the maintenance page
  When the visitor opens the home page during maintenance
  Then the page reads "Back soon"
```

この規則で結果が変わるのは pass の場合だけです。
`fail` はそれ自体が最初に数えるべき失敗であり、対象の振る舞いがない環境ではそれが証明になります。
Then で失敗した対照のセルや base のセルは、下で何が起きていても証明として有効なままです。
`broke` や `stopped` の実行結果も変わりません。
規則はどの system でも同じです。
tag で認められていない失敗があったまま通った head の対照のセルは `broke` になり、通った場合と同じく何も証明しません。
`@held` の行では base のセルが通過扱いにならなくなるため、その行は `unproven` になります。
old の実行では基点の tag が使われるため、`broke` になった old のセルがあると行は `moved` になります。
早すぎる時点で判定された claim(「実行イベントの数についての claim」を参照)がある場合はそちらが先に扱われ、セルはその claim の行で `broke` になります。

step と scenario の status 自体は変わりません。
step record には計測した内容がそのまま残り、stderr の scenario の行と `counts.passed` では通過した実行として数えられます。
この失敗が反映されるのは断定の表です。
セルの `reason` には、step の行番号と、tag で指定するのと同じ形式の失敗内容が記載されます。
status の失敗では、リクエストのメソッドとパスも記載されます。
たとえば `the step at line 4 got a 500 response to GET /broken, which no @expects tag of the scenario names` のようになります。
件数、ホスト、ポート、クエリ文字列は一切含めないため、同じ原因で失敗した 2 つの実行は一致と判定されます。
ページがキャッシュ回避のためにクエリ文字列を変えることがあるためです。
run は scenario と environment の組み合わせごとに 1 つの `unexpected-failure` を出力します。
この所見には、失敗が最初に発生した step の下で、どの tag でも認められていないすべての失敗が記載されます(最初のリクエストの URL 全体と http.jsonl の行番号、ページのエラーメッセージの 1 行目、プログラムが出力した該当行の数)。
あわせて該当の step record と、それらの失敗を認めるための tag を示す `fix:` 行も出力されます。
このような run では通過件数だけ見ても失敗に気づけないため、件数の行のあとに `criteria:` の行が続き、run サマリで赤い行の下に付く行にも同じ失敗が記載されます。
各 step で起きた失敗は、`run.json` の各 step の `underneath` に記録されます(「Scenario(スクリプト化された経路)」を参照)。

観測できなかったものは失敗として扱いません。
出力されなかったり読み取れなかったりした http.jsonl の行、読めなかった http.jsonl 自体、そして record の上限である 100 件を超えたページのエラーは、step の `underneath.unseen` に集計され、その step の `unmeasured` として「示さないこと」に並びます。
どの行にも当たりうる trace の行(`maybe`)はエラーとして数えません。
スクリプトや画像など http.jsonl の記録対象外となるページのリクエストは、status なしで `http_omitted` に集計されますが、「示さないこと」には挙げられません。
ほとんどのページがこうしたリソースを読み込むためです。
通過したセルのすべての実行で、その種類のデータを漏れなく観測できたにもかかわらず一度も一致しなかった tag には、`expects-unseen` の注記が付きます。
漏れなく観測できた状態とは、ページのリクエストが 1 件も省かれていない http.jsonl の全行、エラーをすべて保持できたブラウザ、そして `maybe` 行も未完了のジョブなどで開いたままの trace もないプログラムの実行イベントがそろっている状態です。
失敗が起きなくなったあとも tag を残したままにすると、以降のすべての run でその失敗を認めてしまうからです。
`nuka check` は、解釈できない tag をエラー `expects-tag-malformed` として報告します。
また、run が起動するどの system も実行イベントを読まない状況で使われた `@expects:error=` の tag を、警告 `expects-unread` として報告します。
その環境では、この tag が一致することがないためです。

この版では、次のものを判定対象外としています。
ある step の終了から次の step の開始までの間、および hook の実行中に起きたページのエラーは対象外です。
ブラウザのエラーは step ごとに収集しているためです。
hook の trace に含まれるエラーも対象外です。
どの step の `path` にも含まれないためです。
Before や After の hook が `ctx.request()` で送ったリクエストの 5xx も対象外です。
その行は scenario 側の http.jsonl に記録され、各 step の `underneath` では参照しないためです。
http.jsonl に記録されないリクエストの 5xx も対象外です。
ページが読み込むスクリプト、スタイルシート、画像、フォントなどが該当します。
記録対象はページの `document`、XHR、`fetch` のリクエストだけです(「実行」を参照)。
これらの箇所で失敗が起きても、セルの結果には影響しません。

### 判断

どの比較でも決められない受け入れ基準があります。
挨拶が初めての訪問者に親しみやすいか、エラーメッセージが次に何をすればよいかを読み手に伝えるか、ページが仕上がって見えるか、といったものです。
こうした基準を述べる Then では判断を求めます。
`compare: "judged-as"` を指定した claim を使い、実際の値には判断対象の値を、期待値には文が示す性質を指定します。
性質はキャプチャか pattern の固定語から取得します。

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
この claim によって step は通りますが `held` には数えられず、run.json に値が `value_digest` とともに記録されます。
`value_digest` は、step record に格納されている redact 済みの値について、各オブジェクトのキーを並べ替えて JSON 化した文字列の sha256 です。
判断する人は run のあとでその値を受け入れ基準の文に照らして確認し、`nuka judge` で判断を記録します。
記録するのは `meets` または `misses`、判断する人の名前(`--by`)、1 文の理由(`--because`)です。
次回の run では、受け入れ基準をこの判断に照らして確認します。
nukadoko が厳密に確認するのは次の 2 点だけです。
判断が run の record に存在する値をダイジェストで引いていることと、今回の run で読んだ値がその値と一致するかどうかです。
判断自体の妥当性や、誰が下したかは確認しません。
`--by` は単なる名前であり、実際に誰が判断したかは、その判断を追加したコミットとレビューが記録になります。

判断する人は、変更を書いた agent とは別の誰かです。
変更を書いた agent はコードを書きながら文を読んでいるため、値の解釈が、コードが満たすよう書かれた解釈に偏ってしまうからです。
文と値だけを渡された別の agent か人が、読み手に見えるとおりに判断します。

**判断が引ける値。**
対象は nukadoko が計測した値だけです。
step record のいずれかのチャネルに記録された値(レスポンス、プロセスの出力、ファイル)を `view` と `at` で読んだもの、または observe がロケーターかページを返したときに nukadoko が取得する ARIA スナップショットが引けます。
step のコードが計算した値はコード側の自己申告にすぎず、実行結果ではなくコードの計算結果を判断することになるため、その読み取りは `uncitable` になります。
ページの場合は、ARIA スナップショットが値になります。
役割、名前、テキストを保ったまま見た目だけを変更しても、判断は有効なまま残ります。
判断する人は、その値とあわせて判定した読み取りのビューを参照します(「ページが見せていたもの」を参照)。
このビューは、step が読み取りの直後に撮影するスクリーンショットと ARIA スナップショットです。
`poll` のもとでは、続けて 2 回同じ値が得られたときにだけ poll を止めるため、判断対象にはページが落ち着いたあとの値が使われます。

`defineStep` は、`each` の中での `judged-as`、`count` との組み合わせ、`from` や observe から来る期待値、および `expected_view` を拒否します。
判断が引くのは複数要素の 1 つではなく単一の値であり、要素の数は比較で決める数値だからです。
また、期待値は feature の読み手がその場で確認できなければならないためです。

**判断を置く場所。**
判断ファイルは feature ファイルごとに 1 つ、プロジェクトのルートにある `judgments/<feature のパス>.json` に置きます(`features/greeting.feature` なら `judgments/features/greeting.feature.json`)。
features ディレクトリの外に置くため、feature は受け入れ基準だけ、判断ファイルはそのレビュー結果だけと役割が分かれます。
また、state ディレクトリの外にあるため、retention で削除されることもありません。
このファイルはリポジトリにコミットします。
各要素には、受け入れ基準、Then のテキスト、claim の番号、性質、値とそのダイジェスト、断定、理由、判断する人の名前、判断した run とコミット、日時が記録されます。
同じ値をもう一度判断すると、該当する要素が置き換えられます。
同じ claim で別の値を判断すると、新しい要素が追加されます。
そのため、一度変わってから元に戻ったテキストのように同じ値が再び現れたときは、以前の判断がそのまま適用されます。

**判断の列。**
必須の head のセルがすべて通り、判断用の値を読んだ行には `judgment` が付きます。
`judgment` は断定とは別項目として並べて記録し、断定には混ぜません。
`judgment` には `state`、`reason`、`reads` が含まれます。
`reads` は値ごとに 1 つあり、行番号、Then、claim、environment、性質、`value_from`、`value_digest`、`measured`、`record`、自身の state、参照している判断が記録されます。
判断を求める Then は何も比較しないため、対照のセルでも基点でも通ります。
断定に混ぜてしまうと、判断を求める Then しかない受け入れ基準は決して証明できなくなり、比較で裏付けられていない行まで判断によって緑にできてしまいます。
state には次の 5 つがあり、行全体の state はこの優先順で各読み取りから決まります。

- `misses`: この値を引く判断が、文を満たさないとしています。
- `uncitable`: step record のどのチャネルにもこの値が残っていないため、判断で引けません。
  step を修正して、チャネルから値を読み取るようにする必要があります。
- `stale`: この claim のどの判断も今回の run で読んだ値以外を引いており、実行された値を覆う判断がありません。
  理由には、最後に判断した値との違いが記載されます。
  ある environment が読んだ値が、別の environment の判断済みの値と異なって並んでいる場合は、古びたのではなく `pending` になります。
  その値も独立して判断する対象だからです。
- `pending`: この値を引く判断がまだありません(判断待ち)。
- `judged`: すべての値を引く判断があり、いずれも文を満たすとしています。

state が `judged` でない行は `judgment-<state>` の所見(failed)になり、理由が記載されて run は終了コード 1 で終わります。
`uncitable` 以外では、判断対象の値を表示する `do:` 行も出力されます。
読み込めない判断ファイル(`judgments-unread`)がある場合も同様です。
head が通らなかった行には `judgment` が付きません。
その状態で読んだ値は受け入れ基準が成り立った結果ではなく、行の断定自体もすでに赤になっているためです。

**`--base` のもとで。**
Then の claim が `judged-as` だけの scenario には `judged_by: "judgment"` が付きます。
その行は `unproven` になりません。
何も比較しない claim は基点でも対照でも成り立たなくならないため、`new` や `changed` の行は `held` になります。
理由には判断で決まる旨が記載され、base の system では実行されません(`@held` が付いた場合を除きます)。
この行は `no-claim` や `control-not-proving` の「示さないこと」には数えられません。
代わりに `judgment` の「示さないこと」として記録され、判断する人の見立てに依拠していることが示されます。
`--base` を指定している場合、基点と異なる判断ファイルが `table.judgments_changed` に並び、run サマリにも 1 行で表示されます。
これにより、レビュアーは今回の変更でどの判断が加わったり変わったりしたかを確認できます。

自分の出力に対する判断も同時に追加する変更は、自分自身を判断しているのと同じです。
自分の変更を判定する Then を書き換える変更と変わりません。
old の system は、変更のない受け入れ基準を ref の Then で実行し続けます。
しかし、判断については同じことができません。
新しい受け入れ基準には、基点に引き継ぐべき判断がそもそも存在しないためです。
そのため `--base` を指定している場合、各読み取りが参照する判断には `in_base` が付きます。
基点側にあるその feature の判断ファイルに、同一の項目(受け入れ基準、Then、claim、値のダイジェスト、断定、判断する人、理由、日時)がすでに含まれていれば `true`、今回の変更で加わったなら `false` です。
判断をやり直した項目も `false` になります。
変更と同時に判断が追加された行では、`judgment` の「示さないこと」に `stands on a judgment by <name> that this change added` と表示されます。
これにより、レビュアーは今回の変更で作成かつ判断された受け入れ基準を優先して確認できます。
`in_base` はあくまで 2 つのファイルの比較であり、誰が判断したかを確認する仕組みではありません。
`--base` を指定していない場合や、基点側の判断ファイルを読めなかった feature の読み取りには、`in_base` は付きません。
変更の中で移動した feature ファイルも、基点では新しいパスで検索されます。
そのため、一緒に移動した判断も今回の変更で追加されたものとして扱われます。

### 単体 step(agent の経路)

```sh
nuka do create-project --args '{"name":"acme"}' [--env <name>]
nuka do archive-project --use step-20260801-143022-a1b2
```

型付き step を 1 つ実行し、その step record を stdout に出力します(成功時は終了コード 0、失敗時は 1)。
step や fixture、step ファイルが `console.log` や `process.stdout.write` で出力したテキストは stderr に送られるため、stdout に出る record は 1 つの JSON 値のまま保たれます。
これが状況に応じて次を選ぶ適応的なループです。
agent はバリデーション済みの result を読み、次の呼び出しを決めます。
agent が選べるのはどの step をどの args で呼ぶかだけであり、何を記録するかは選べません。
`do` には意図的にグループ化のラベルがありません。
その場限りの一連の呼び出しは作業記録であって、証跡ではありません。
証明する価値のある確認はすべて scenario として記述し、`nuka run` で証明します(Self-healing を参照)。

`--use <step-record-id>`(複数回指定可能)を指定すると、scenario 内の連鎖で渡される値の代わりに、過去の実行の step record から `from` のキーへ値を渡せます(「step の連鎖」を参照)。
コマンドラインに上流の step 名を書かなくて済むのは、step record にその名前がすでに記録されているからです。
nukadoko は record から対象の step を判別し、それを指す `from` のエントリを見つけたうえで、指定されたキーを record 内の `result` から取り出します。
実行対象の step が `from` を宣言していない step の record を渡すと、無視されずエラーになります。
実行が失敗した step record も同様にエラーになります。
失敗した step には、参照できるバリデーション済みの結果が存在しないためです。
scenario 内で pattern の capture が優先されるのと同じように、同じキーでは `--args` が `--use` より優先されます。
id はまず `do/`、次に各 run の `steps/` から検索されるため、`nuka do` で作った step record も `nuka run` のものも同様に解決できます。
実際に参照された record id は今回の実行の `used` に記録されるため、複数回の `do` を手動でつないだ連鎖も、scenario による連鎖と同様に後から追跡できます。

claim step の `events` のキー(「実行イベントの数についての claim」を参照)も、同じように step record を受け取ります。
キーの `of` で指定された step の step record から、実行イベントが供給されます。
claim は、その record に保存された各サービスの `events.<service>.jsonl` と `events-late.<service>.jsonl` の行を数えます。
各サービスのプログラムが報告した種類については、各サービスのファイルの写しを使います。
読みの `of` にはその record が記録され、claim の `actual_from` には producer が `<step>@<step record id>` の形式で記録されます。
1 つのキーに 2 つの step record を渡すと拒否されます。
claim は単一の実行で出たイベントを数えるためです。
どの `--use` からも供給されないキーでは、そのキーの `of` を示して claim が `unjudged` になります。
record からの読みには時間窓がありません。
producer の切り出しが見た、どの step にも属さない行によって各カウントの範囲が広がり、そのあとに到着した行は読まれません。
`nuka do` は system を停止する前に、その step の実行イベントがまだそろいうる間(行が未出力のリクエストや未実行のジョブがある場合)、最大 10 秒待機します。
後続の step のタイミングに影響を与えることがないためです。
record には、その step の切り出しが読んだ行がそのまま残ります。
待機のあいだに届いた行は `events-late.<service>.jsonl` に記録され、サービスごとにすべてそろっているかが record の `events_late` に記されます。
そのため、あとから `--use` で参照するときに、読みが完全になりうるかを確認できます。
プログラムがまだ 1 行も出力していない system では待機しません。

claim step の `files` のキー(「前の step が変えたファイル」を参照)も、同じように step record を受け取ります。
キーの `of` で指定された step の step record から `observed.processes` が供給され、claim の `actual_from` には producer が `<step>@<step record id>` の形式で記録されます。
1 つのキーに 2 つの step record を渡すと拒否されます。
どの `--use` からも供給されないキーでは、そのキーの `of` を示して claim が `unjudged` になります。

`--use` で引き渡されるのは値そのものであり、その値が指すリソースが今も存在するという保証はありません。
上流の step が返したパスが、fixture の管理するリソースを指している場合があります。
`do` では 1 回の実行が fixture のスコープのすべてであるため(「Fixtures」を参照)、あとから別の `--use` 呼び出しがそのパスを読む時点では、fixture がすでに teardown されているかもしれません。
返り値が fixture によって teardown される対象を指しているかどうかは、schema からも step のコードからも判別できません。
そのため、この問題は実行前の `check` では検出できません。

`do` で通った step でも、`run` で通ることまでは保証されません。
`do` では実行ごとに独立したブラウザや各種コンテキストが用意されます。
一方、scenario ではすべての step が 1 つのコンテキストを共有するため、2 番目の step は 1 番目が残した状態(ログイン済み、別ページへの遷移、開いたままのダイアログなど)をそのまま引き継ぎます。
両者が確かめているのは別の事柄であり、一方の結果は他方の代わりにはなりません。
`do` は step 単体が動くかを問い、`run` は scenario のその位置で動くかを問います。
ログイン状態を含め、`do` の呼び出しをまたいで引き継がれる状態はありません。
ログイン状態が必要な step は、fixture から取得する必要があります。
この違いが最も影響するのは、2 回目の実行で setup が何もしなくなる step です。
修正すべきは engine ではなく feature 側であり、状態は step ごとに作り直すのではなく、名前どおりにその状態を用意する step で一度だけセットアップします。

### 繰り返せない状態

ここまではすべて、何もない状態から始まります。
`nuka do` は実行ごとに独立したブラウザや環境を用意するため、1 回の呼び出しを単独で理解しやすい一方、探索のコストは高くなります。
20 番目に試したい操作の前に、19 個の操作を毎回やり直す必要があるためです。
読み取りだけなら時間がかかるだけで済みます。
しかし、一度しか開設できないアカウントや二重発行される請求書のように繰り返せない操作では、やり直し自体ができません。

nukadoko は、こうした用途のために system を起動し続けたままにしません。
agent のホストはすでに Playwright MCP サーバを動かせます。
Playwright MCP サーバは呼び出しをまたいで 1 つのブラウザを保持するため、agent は直前の呼び出しが残したページに対して続けて操作できます。
nukadoko の skill では、状態を繰り返せないブラウザアプリを探索する際に Playwright MCP サーバを使うよう案内しており、サーバへの接続確認方法も記載しています。
nukadoko 独自のプロセスで同じ機能を作ると、管理対象のブラウザが増えるほか、生の認証情報を保持する socket やアイドルタイムアウトの仕組みも必要になります。
それでも、ホスト側のサーバで実現できる以上のことは得られません。

Playwright MCP サーバ上で行った操作は証跡になりません。
step record も `run.json` も生成されないためです。
レビュアーが読む run サマリは `run.json` から生成されます(「レビュー」を参照)。
そのため、探索結果を run サマリにつなげるには、feature を記述して実際に `nuka run` を実行するしかありません。
30 回の操作を重ねて作った状態は、誰にも再現できません。
だからこそ、探索の結果は scenario として記述し、`nuka check` で検査したうえで、最初から実行し直す必要があります。

### 人と一緒の walk

```sh
nuka run features/checkout.feature:12 --step      # バックグラウンドで
nuka step wait
nuka step next 1 --walk 1
nuka step stop 2 --walk 1
```

agent と一緒に scenario をレビューするとき、system が動いている間に各 step の状態を確認したいことがあります。
たとえば、step の直後のページ、やり取りしたプログラム、セットアップされた fixture などです。
`nuka run --step` は 1 つの scenario を実行し、各 step の AfterStep hook が終わり、step record が生成された時点で一時停止します。
system、ブラウザ、fixture は開いたまま保たれ、答えが届くまで一時停止が続きます。
答えるのは別のコマンドです。
`nuka step next <n> --walk <w>` で次の step を実行し、`nuka step stop <n> --walk <w>` で walk をその時点で中止します。
walk が受け付ける入力はこの答えだけであり、タイミングも feature に記載された 2 つの step の間だけです。
そのため、前の節の原則はそのまま保たれます。
scenario の外から nukadoko を通して system を動かすものは何もなく、walk には socket もアイドルタイムアウトもありません。

walk は 1 つの scenario の 1 回の実行です。
1 つの `<file>:<line>`、または scenario が 1 つだけ含まれるファイルを対象に、単一の environment で、`--repeat` を 1 以下にし、`--base` を付けずに実行します。
より広い範囲を指定すると、`step-needs-one-scenario` で拒否されます。
中止の意味を一意に保ち、一時停止の番号を step 番号と一致させるためです。
1 つのプロジェクトで同時に実行できる walk は 1 つだけで、2 つ目の `nuka run --step` は `walk-in-progress` で拒否されます。

ブラウザの画面を見ながら進めたい場合は、walk を始める前に指定します。
`nuka run --step --headed` は、nukadoko が `ctx.page()` のために開くブラウザを、ウィンドウ付きで起動します。
config の `browser` の設定にかかわらず、`headless: false` が優先されます。
headless で起動済みのブラウザを途中で切り替えることはできません。
ウィンドウを表示するために walk をやり直すと、書き込みを伴う step も含め、一時停止までのすべての step が再実行されます。
そのため、開始時点で決める必要があります。
walk が再開始用に出力するコマンドには、どれも `--headed` が引き継がれます。
このフラグは `--step` なしでも使えます。
通常の run 全体を画面付きで実行でき、判定はほかの run と変わりません。
fixture や step が独自に起動したブラウザは対象外であり、このフラグは適用されません。
ウィンドウ表示にディスプレイ指定が必要な環境(Linux やその他の X11 / Wayland 環境)では、`DISPLAY` も `WAYLAND_DISPLAY` も未設定のまま `--headed` を付けると、実行前に `headed-no-display` で拒否されます。
そうしないと、それ以前の step が書き込みを行ったあとに、最初のページを開くところで失敗してしまうためです。
ディスプレイ名が設定されていても開けない場合は、最初にページを開く step で Playwright からエラーが報告されます。

2 つのコマンドは state ディレクトリ内のファイルで連携し、各ファイルの書き手はそれぞれ 1 つに決まっています。
`walk.lock/` には lock を取得した walk ごとに walk 番号の名前のファイルが作られ、最大の番号のファイルが lock を保持します。
ファイルの内容は、walk の実行中は run の pid、終了後は `released` です。
run は、まだ存在しない次の番号のファイルを自身の pid を記して作成することで lock を取得します。
そのため、古い lock の持ち主が終了しているか解放済みであると 2 つの run が同時に判断しても、ファイルを作成できるのは 1 つだけで、もう 1 つは拒否されます。
ファイルの作成後に自分より大きい番号を見つけた run は、lock を譲って引き下がります。
最大番号より古いファイルは、引き継いだ run が削除します。
そのため、どの時点でクラッシュしても最大番号には終了済みの pid が残り、次の run がそれを引き継ぎます。
`walk.json` には walk の状態(`starting`、`running`、`paused`、`ended`)が記録され、run だけがファイル全体を出力して所定の場所へ rename します。
walk が存在しないことを意味するのは、`walk.json` が見つからないときだけです。
`nuka step` は `walk.json` を読み取れなかった場合(Windows では run による rename の最中に読むことがあります)、`--timeout` に達するまで再試行します。
それでも読めなければ、該当ファイルを示して `unexpected-error` で拒否します。
答えは `<run_dir>/answers/<n>.json` です。
`nuka step` はこのファイルを未存在のときにだけ作成して上書きはせず、run は 100 ms ごとに存在を確認します。
ファイル名が一時停止の番号になっているため、答えによって進むのは表示されていた一時停止だけです。
また、答えには `--walk` で対象の walk 番号も指定します。
この番号は各一時停止で表示されます。
そのため、後続の walk が始まってから同じコマンドを再実行すると、現在の walk 番号を示して `walk-not-current` で拒否され、何も進行しません。
同じ呼び出しを 2 回実行しても、2 回目はファイルを作成しません。
同じ答えをもう一度送ると、その後に起きたことを表示します。
同じ一時停止に別の答えを送ると `pause-answered` で拒否されます。
walk が止まっていない一時停止や、終了済みの walk が到達しなかった一時停止への答えは、`pause-not-current` で拒否されます。
これらの拒否メッセージにはいずれも `nuka step wait --walk <n>` が記載されます。
このコマンドは、該当する walk の現在の状態(すでに終了していれば終了結果を含む)を報告します。
`nuka step wait` は walk が一時停止または終了するまで待機しますが、一時停止には答えません。
`--walk` を省略した wait は、いずれかの `nuka step` 呼び出しがその walk の終了結果を表示するまで、最新の walk を対象にします。
そのため、誰も確認しないうちに終了した walk(拒否、シグナル、kill など)も一度は報告されます。
それ以降の wait は次の walk を待ち、1 つも始まらなければ、直前の walk とその終了結果を示して `walk-not-found` で拒否されます。
`nuka step` は報告済みであることを、state ディレクトリの `walks-reported/<n>` で記録します。
`walks-reported/<n>` は `nuka step` だけが一度だけ作成する空ファイルです。
`--walk <n>` を付けた wait は、すでに報告済みかどうかに関係なく walk n を報告します。
`nuka step` の各呼び出しの待機時間は最長 `--timeout` 秒です(既定は 90 秒で、ホストがフォアグラウンドコマンドに与える 2 分より短くしてあります)。
タイムアウトすると、run がまだ scenario を開始していなければ `starting`、開始していれば `running` として表示し、同じコマンドを `do` に記載します。

各一時停止のたびに、run は scenario が起動した各 browser context で開いているすべてのページについて、スクリーンショットと ARIA スナップショットを `<run_dir>/pauses/<n>/` 配下に保存します(`page.png` と `page.aria.yml`、2 つ目のページは `page-2.*`、`pageAs` の context は `page.<name>.*`)。
fixture が独自に起動したブラウザは撮影対象外です。
これらのビューは step record が生成されたあとに取得されるため、record に含まれることはありません。
スクリーンショットではキャレットを隠さずに残します(`caret: "initial"`)。
Playwright の既定動作ではフォーカス中のフィールドの style を書き換えてキャレットを隠すため、次の step がその style を読んでしまうからです。
その人のブラウザ向けに Chrome DevTools Protocol のエンドポイントを開く案は、実測したうえで退けました。
そこに 2 つ目のクライアントが接続すると、認証なしで、fixture のサインイン状態を保ったまま次に run が読むページを操作できてしまうためです。
しかも、そのエンドポイントを備えているのは Chromium だけです。
walk の待機中にページが送信するリクエスト(ポーリングや EventSource など)は、一時停止中の step の処理ではありません。
そのため `pauses/<n>/http.jsonl` に記録され、step の `http.jsonl` にも `after_step_end` にも含まれません。

ARIA スナップショットには、パスワードフィールドを含む各フィールドの値が入ります。
ほかの record と同様、run はロード済みの secret を ARIA スナップショットおよび各ビューの URL とタイトルからすべて redact します。
そのため、step が env file から入力した値は `{{secret.NAME}}` に置き換わります。
ロード済みの secret でない値は、ページ上にあるとおりにそのまま記録されます。
スクリーンショットでは、テキストか input・textarea の値かを問わず、ロード済みの secret を表示している部分がすべての frame で黒い四角で塗りつぶされます。
最終スクリーンショットと同じ扱いです(「Environment、secret」を参照)。
実際のページ自体には変更を加えません。
1 ページあたりの 3 つの取得処理は、5 秒の期限を共有します。
スクリプトが制御を返さないページでは、どの取得にも応答しないためです。
時間内に完了しなかった取得結果はビュー上で `null` になりますが(タイトルも同様です)、walk 自体はそのまま一時停止します。

walk を中止すると、一時停止より後の step はスキップされますが、After hook と teardown は実行されます。
After hook には cucumber の `SKIPPED` が渡ります。
`SKIPPED` は、すべての step が実行されなかったテストケースを表す cucumber の値です。
fixture の `use()` には `"failed"` が渡ります。
scenario が完了していないためです。
scenario のエントリには `status: "stopped"` と `stopped: { after_step, line }` が記録され、中止後の step は `skipped` になります。
セルは `stopped@<line>`、行の断定は `failed` になります。
受け入れ基準が成り立つ証拠が得られないためです。
`counts.stopped` ではこれを `failed` とは別に集計し、所見は `scenario-failed` ではなく `walk-stopped` になります。
Allure の結果は `skipped` になり、中止された旨は status details に記録されます。
messages ストリームでは、中止後の step が `SKIPPED` になります。
最後の step のあとや、失敗した step のあと(失敗後の step はどのみちスキップされます)には、もう中止すべき step が残っていません。
この一時停止では `remaining` が 0 になり、`do` には `next` だけが出力されます。
ここで `stop` を返しても答えとして記録されるだけで、scenario の status は実際の実行結果のまま保たれます。

scenario が失敗した一時停止には `failure` が含まれます。
`by` は、step 自体が失敗していれば `step`、通過した step のあとで AfterStep hook が失敗していれば `hook` になります(一時停止の `status` は step の結果のままです)。
`message` には失敗の内容が入ります。
`nuka step` はこの一時停止を赤で表示します。
所見は失敗内容を示す `walk-failed` になり、終了コードは 1 になります。
それでも walk は `next` を待ち続けます。
そのため、終了コードだけを確認する呼び出し側が、失敗した scenario を通過したと誤解することはありません。

誰も答えない一時停止を終わらせるのはシグナルだけです。
タイムアウトなどの制限を設けると、考えている途中の人の操作を途中で切ってしまうためです。
シグナルを受信すると、通常の run と同じく scenario と fixture を片付けたうえで、walk はシグナルと終了コード付きで `interrupted` として終了します。
`run.json` は生成されません。
拒否や `nothing-selected` など scenario の実行前に終了した run では、出力された所見とともに walk が `not-run` で終了します。
例外を送出した run では、その `unexpected-error` とともに walk が `error` で終了します。
どちらの場合も lock は解放されます。
kill やクラッシュで終わった run では、pid が終了済みの walk が残ります。
`nuka step` はこれを `walk-gone` として報告し、やり直すための `nuka run <file>:<line> --step` を添えて表示します。

`run.json` の `walk` は `--step` を指定したときだけ記録され、各一時停止の情報が並びます。
各項目には、step record、一時停止した時刻と答えが届いた時刻、答え、ビュー、そして待機中にページが何か送信した場合の `http` が含まれます。
run サマリには、この run が walk であったこと、一時停止の回数と最長の一時停止時間、そしてレビュアーが承認対象にすべき run ではないことが記載されます。
step と step の間、system とブラウザがあらゆる操作を受け入れられる状態だったからです。
すべての step を実行した walk でも計測された断定はそのまま残るため、読み手や CI のジョブは `walk` の有無で通常の run と区別します。

## Records

step record には、1 回の step 実行に対するツールの計測結果が記録されます。
step が scenario 内で実行された場合も、`do` で実行された場合も形式は同じです。
scenario record(「実行」を参照)は、次の粒度で同じ問いに答えるものです。
1 つの pickle の実行が、順序付けられた step 全体で何を行ったかを示します。
2 つの record は、同じ概念を異なる粒度で記録したものです。
scenario record は独立したファイルではなく、その run の `run.json` の中にある scenario のエントリです。
`steps` 配列が各 step record を id とパスで示し、step record にも所属する scenario record の id が記録されるので、どちらからでも他方をたどれます。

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

- `schema_version` が先頭にあるため、読み手は残りを読む前に、どの形式のデータかを確認できます(「CLI summary」を参照)。
  `nukadoko` は record を出力したバージョンです。
  `run.json` の envelope にも、この両方のフィールドが含まれます。
- `result` は信頼の基点となる値です。
  returns の schema を通過しており、呼び出し側ではなくツール側が生成します。
  失敗時には `error: { kind, message }` に置き換わります。
  compat の step では `result: null` を記録します。
- `returns_dropped` は、step のコードが返したキーのうち step の `returns` が落とした箇所を、`result` 内の場所ごとに示します。
  `z.object` は宣言していないキーをすべて落とし、それを含む union や intersection も同様に落とすため、該当のキーは `result` のどこにも残りません。
  このフィールドがあれば、読み手は step が返さなかったキーと、`returns` が捨てたキーとを見分けられます。
  `{ "at": ["user"], "keys": ["password"] }` は、step が返した時点で `result.user` のオブジェクトに `password` が含まれていたことを示します。
  `at` は `result` からのパスで、`result` 全体を指す場合は `[]` です。
  配列の添字は文字列で表します。
  返された値のある場所にキーがあり、`result` の同じ場所のオブジェクトからそのキーが失われているとき、どの schema が落としたかによらず、そのキーを数えます。
  catch によって別の値に置き換えられた場合も同様です。
  値が `undefined` のキーは、値をコピーしても残らないため数えません。
  step が何も返さなかった場所に入った default や prefault も数えません。
  `returns` がどのキーを落としたかを nukadoko が確認できない場所では、エントリは `keys` の代わりに理由を示します。
  `{ "at": ["user"], "unmeasured": "the step returned a Proxy at user, which nukadoko does not read" }` がその例です。
  このエントリはその場所と内側のすべての場所を覆い、schema がキーを失いうる場所にだけ現れます。
  nukadoko は返された値側のコードを実行せずに読み取るため、getter を呼ばず、Proxy を通して何も読まず、クラスのインスタンスがプロトタイプから得るキーも読まず、これらはすべて `unmeasured` になります。
  pipe や transform(最初の schema が `z.unknown()` か `z.any()` の pipe を除く)、キーの schema がキーを変更しうる record(`z.string().toLowerCase()`)、およびそれらのいずれかを含む union や intersection は、step が返していない場所に値を置きうるため、これらも `unmeasured` になります。
  `returns` が何も落とさなかった場合、リストは `[]` です。
  実行された型付き step では、`passed` の record にこのフィールドが含まれます。
  claim step と compat の step にはパース対象の `returns` がなく、以前の nukadoko が出力した record にもこのフィールドはありません。
  その step の値についての claim は、このフィールドを参照します(「claim が判定する値」を参照)。
- `args` も同じ分け方に従います(この背後にある拒否については「型付き step」を参照)。
  `passed` の record では、`run` が実際に受け取ったバリデーション済みの値です。
  呼び出し側が省略したキーに schema 自身の `.default(...)` が補われた場合も含みます。
  `failed` の record では、与えられた値をそのまま保持します。
  schema がすでに拒否した値を、バリデーション済みの形式に組み立て直すことはできないからです。
  compat の step にはバリデーション対象の schema がないため、結果にかかわらず `args` はバリデーションされません。
- `args_origin` は、`args` の各キーの出所を示します。
  `"capture"` は pattern の capture です。
  `"docstring"` と `"table"` は feature の行に付いた値です。
  `{ "from": { "step_record_id", "step", "key" } }` は、scenario の `from` か `nuka do` の `--use` を通じて渡された前の step の result です。
  `key` には読み取った result のキーが入ります。
  `"command_line"` は `nuka do --args` です。
  `"schema"` は、バリデーション中に args の schema がそのキーを生成したことを示します(`.default(...)` や transform)。
  誤った値を見つけた読み手は、feature の行、step、上流の record を手で突き合わせずに、どの入力を直すべきか判断できます。
  位置引数で受け取る compat の step や、キーのない args では現れません。
- JSON には bigint がないため、bigint は `args` でも `result` でも record のほかの場所でも、10 進数の文字列として保存されます。
  `{biginteger}` の capture を `z.bigint()` に結び付けると、`"v": "123456789012345678901234567890"` と記録されます。
  1 つの `nuka run` の scenario 内では、`from` の連鎖は次の step に bigint のまま値を渡します。
  `nuka do` は `--use` の値を保存された record から読み、`--args` を JSON として読みます。
  そのため、step の `args` schema が bigint や Date を期待する箇所では、保存された文字列を先にその型へ戻します。
  それ以外の文字列は、文字列のまま schema に届きます。
  このとき見るのは、schema が入力として受け取る側の型です。
  `z.coerce.bigint()` へ pipe した文字列、文字列を decode する codec、`z.preprocess()` の関数には、与えられた文字列がそのまま届きます。
  `z.bigint().transform(...)` には bigint が届きます。
  union のどれかの選択肢が与えられた文字列をそのまま受け付ける場合、選択肢の宣言順にかかわらず、文字列は変換されずに残ります。
- `scenario_record_id` と `run_id` は、この実行の所属先を示します。
  `run` 由来の step(`kind: "run"`)では所属する scenario record の id と `nuka run` 呼び出しの id が入り、`do` 由来の step はどの scenario にも run にも属さないため、どちらも `null` です。
  `run_id` がなかったころは、ある step record がどの run に属するかを知るのに別のファイルを開く必要がありましたが、いまは step record 単体で確認できます。
  1 回の実行が何を行ったかについてのほかの情報と同じ方針です。
- `error.kind` は閉じた集合の値を取り、人が読むメッセージと並んで記録されます。
  値は `args_invalid`、`result_invalid`、`binding_invalid`、`world_invalid`、`timeout`、`unsupported`、`claim_broken`、`unobserved`、`claim_unjudged`、`step_error` です。
  閉じた集合にしているのは、レポートがこの値を使って分類を行うからです。
  step ごとに拡張される開いた集合では、分類が成り立ちません。
  最初の 4 つは、契約があるからこそ発生する失敗を表しており、戻り値を捨てるランナーの上のレポートでは埋められない領域です。
  分類器が確信を持てないときに `step_error` を返すのは、契約違反を誤って報告するほうが、報告しないより悪いからです。
  `claim_broken` は、受け入れ基準が失敗したことを示す唯一の種別です。
  claim step が値を読み取り、ある claim が成り立たなかったことを表します。
  `observe` が throw した claim step は `unobserved`、nukadoko が claim を判定できなかった claim step は `claim_unjudged` になるため、壊れた準備処理、nukadoko 側の失敗、失敗した受け入れ基準が同じ種別に混ざることはありません(「Claims」を参照)。
  scenario record の中の hook record にも、同じフィールドが含まれます。

  | `error.kind` | step が失敗した理由 |
  | --- | --- |
  | `args_invalid` | args が step の `args` schema のバリデーションを通らなかった |
  | `result_invalid` | 返した値が step の `returns` schema のバリデーションを通らなかった |
  | `binding_invalid` | feature の行のテキスト、テーブル、doc string を step の args に結び付けられなかった(`nuka run` のみ) |
  | `world_invalid` | 宣言された World のキーへの書き込みが `defineWorld` の schema のバリデーションを通らなかった |
  | `timeout` | step または hook が決着する前に期限が来た |
  | `unsupported` | nukadoko が実装していない compat の形式(`done` コールバック、または `"pending"` や `"skipped"` の戻り値) |
  | `claim_broken` | claim step が値を読み、少なくとも 1 つの claim が成り立たなかった |
  | `unobserved` | claim step の `observe` が throw し、claim を 1 つも判定しなかった |
  | `claim_unjudged` | claim step が値を読み、nukadoko が claim の判定の途中で失敗したため、その claim について何も分からない |
  | `step_error` | それ以外で、step または hook 自身のコードが throw した |

  `error.kind` が `step_error` の step record には `error.at` も入ります。
  コードが throw した場所で、スタックのうちプロジェクト独自のフレームを、プロジェクトルートからの `path:line` 形式で並べた配列です。
  `node_modules` 内、インストールされた gem 内(bundle を含む `Gem.path` 配下)、プロジェクト外のフレームは除くため、先頭の要素が読み手が開いて直せる行になります。
  最大 5 件までで、メッセージと同じく redact されます。
  プロジェクト独自のフレームがなければ、このフィールドは付きません。

- `mutates` には step 側の宣言が記録されます。
  compat の step には記録すべき宣言がないため、`false` ではなく `null` です。
  step record の計測結果と並べて置かれるため、別の成果物を開かずに宣言値と計測値を比較できます。
  claim step には宣言すべき操作がないため、`false` を記録します。
- `claims`、`observation`、`attempts` は claim step の record にだけ現れます。
  それぞれ、比較した値と各値の出所を含む各 claim、step が値を読めたかどうか、値を何回読み取ったかです。
  poll する claim step には `readings` も含まれ、残した読み取りの実際の値が載ります。
  `settled` を宣言する step には `settled` も含まれます。
  各フィールドの詳細は「Claims」で説明しています。
  claim step は後の step が読める値を何も返さないため、`result` は `{}` です。
- evidence は harness が収集し、step が自己申告することはありません。
  ブラウザを使う場合は Playwright の trace とスクリーンショット、`request` fixture の呼び出し、`page.request` と `context.request` の呼び出し、page 自身の document/XHR/fetch の通信がすべて http.jsonl に記録され、step record 自体が一次記録になります。
- `evidence.screenshots` には browser context ごとに 1 つのエントリが入ります。
  デフォルトの context は `{ "file": "final.png", "at": "..." }`、`pageAs(name)` の context はそれぞれ `{ "file": "final.<name>.png", "at": "...", "as": "<name>" }` で、デフォルトが先頭です(「1 つの scenario の複数の人」を参照)。
  `pageAs` の context がある step で出力された trace チャンクは、`evidence.trace` の隣に `evidence.named_traces` として `{ "as", "file" }` の形式で載ります。
  その context からの `actions`、`page_events` のエントリ、http.jsonl の行には `as` が付きます。
  `showRequests`(「Environment、secret」を参照)を有効にすると、step 自身のリクエストを描画したページの trace が `evidence.requests_trace` に載ります。
  ブラウザを使う実行の evidence は、以前は 2 つのファイルに分かれており、step が失敗するたびに同じバッファを別名でもう 1 つ保存していました。
  出力自体にコストはかからないものの、ツールが実際には計測していないことを暗に主張してしまっていました。
  「失敗時」のスクリーンショットが、最後に撮られたものとは別の事実として存在するという誤解です。
  実際にはそうではありませんでした。
  スクリーンショットは `run` がすでに返るか throw したあとに一度しか撮られないため、その 2 つ目のコピーは、失敗した時点に対してすでに古びている可能性がありました。
  `at` は `started_at`/`finished_at` と同じ ISO 8601 形式で、この 2 つ目のファイルが明言せずに担っていた意味を実測値として明示するフィールドです。
  この実行のタイムライン上で、スクリーンショットが実際にいつ撮られたかを示します。
  `nuka run` では、スクリーンショットは scenario 単位(scenario record の `evidence.screenshots`)で scenario の終了時に撮られ、step record 側の一覧は空です。
  `final.png` は scenario 終了時の画面であり、どの Then が判定した瞬間でもありません。
  ページを読み取った claim step には、その瞬間のための `judged_view` が用意されています(「ページが見せていたもの」を参照)。
- `observed` には、その実行が到達したとツールが確認した対象が、チャネルごとに 1 つのキーで記録されます。
  キーは `processes`、`http`、`files`、`unmeasured` です。
  加えて、step の page が http.jsonl に行を出力したときは `page_http`、step が `measureMcp` を通して MCP の呼び出しを送ったときは `mcp`、run に system の URL があるときは `program_log` も入ります。
  system のプログラムのサービスが `{events}` を指定しているとき、または system が `url` で指定されているときは `events` も入ります。
  どのチャネルも 1 つの原則に従います。
  正確に計測できるものは計測し、計測できないものにはそう印を付け、メソッドから書き込みを推測しません。
  実行が一度も到達しなかったチャネルは `0` ではなく `null` です。
  「何も計測しなかった」と「0 を計測した」は別の事実だからです。
  `unmeasured` は常にリストで、見えたものの計測できなかった操作を並べます。
  リストが空であることは、後述の差し替えが計測できないものを何も見なかったことを表します。
  どの差し替えも届かないもの(この項目の末尾を参照)については、何も示しません。
  step が書き込んだかどうかを示すフィールドはありません(「キーワードの意味論」を参照)。
  POST はリクエストであって書き込みではなく、ファイルが `files` に載るのはディスク上のそのファイルの同一性が変わったからです。
  チャネルを記録するのは、step 自身の `run`、それが呼ぶ part、compat step の関数、そして Before、AfterStep、After の hook の関数の中です。
  hook の行は scenario の record ディレクトリに出力されます。
  executor はこれらの周囲にスコープを開きます。
  nukadoko は `fetch`、`node:http`、`node:https`、`node:child_process`、`net.Socket#connect` と `write` と `end`、`node:fs` の書き込み、`worker_threads.Worker`、`dgram.Socket#send` をプロセスごとに 1 回だけ差し替え、そのスコープに記録します。
  step の外では、差し替えた関数は元の関数を呼ぶだけで、何も記録しません。
  差し替えたどの関数も、元の関数の `name`、`length`、promise の形(`exec` と `execFile` の `util.promisify`)、同期的な throw を保ちます。
  そのため step の外のコードからは、Node が出荷したとおりの組み込み API に見えます。
  step の中でも、記録処理が step のコードへ throw したり run を終わらせたりすることはありません。
  元の関数が拒む引数(ホストを含む file URL や Symbol など)は元の関数に届き、step は外にいるときと同じく元の関数自身のエラーを受け取ります。
  step の中の nukadoko 自身の I/O は、step のものとして記録しません。
  具体的には、`runCommand` の起動、ブラウザの起動、`request` fixture の呼び出しの送信(専用の行に記録済み)、state ディレクトリ配下への書き込みが該当します。
  どのコードがブラウザを起動したかによらず、Playwright のサーバ側のコードが行う書き込みも step のものとして記録しません。
  trace のチャンク、ネットワークのログ、リソース、HAR、動画などが該当します。
  Playwright のサーバは step と同じプロセスと非同期コンテキストで動くため、除外しなければ、context のオプション(ヘッダや資格情報を含む)を記録した trace の書き込みまで step のファイルとして扱われてしまいます。
  `node:fs` の差し替えは、書き込み先のディレクトリではなく呼び出しスタックから呼び出し元のコードを判定し、この 2 つを見分けます。
  Playwright のクライアントからの書き込みと、step が渡したパスでクライアントの呼び出しを実行するサーバ側コードからの書き込みは、step のものです。
  そのため `page.screenshot({ path })`、`context.storageState({ path })`、`download.saveAs(path)`、`tracing.stop({ path })` が作成する zip は記録に載ります。
  Playwright のサーバによるそれ以外の書き込みや、その後始末のために Node が行う処理(再帰的な `rm` が消すエントリなど)は載りません。
  起動時に `tracesDir` を指定しない場合、Playwright は trace の呼び出しスタックを一時ディレクトリに置き、step 内の `tracing.stop` が step の呼び出しの一部としてそれを削除します。
  そのため record には、そのディレクトリが removed として記録されます。
  nukadoko が起動するブラウザは、起動時の `artifactsDir` と `tracesDir` に出力し、動画は context の `recordVideo.dir` に出力します。
  `config.browser` と `config.browserContext` が指定していればそのディレクトリを使い、指定していなければ nukadoko が実行の evidence ディレクトリ内に作成し、ブラウザを閉じるときに削除します。
  これらは state ディレクトリ内にあるため、削除処理を飛ばして終了した場合は、retention と `nuka clean` が後始末します。
  差し替えより前に `fetch` や `http.request` を変数に写していたモジュールは元の関数を参照し続けるため、`nuka run` と `nuka do` は config や step のファイルを読み込む前に差し替えを組み込みます。
  どの差し替えもすべての引数をそのまま渡し、元の関数の戻り値をそのまま返すため、インターセプタはどちらの順で入れても動作します。
  Node 22.22.0 で msw 2.15.0 と nock 14.0.17(どちらも @mswjs/interceptors 0.41.9 の上)を使い、step の中でモックした `node:http` の GET と `fetch` を 1 つずつ送って計測しました。
  差し替えより前に入れた場合は、どちらのリクエストもモックのレスポンスを伴う行として記録されました。
  差し替えより後に入れた場合は、`node:http` のリクエストは記録されましたが、`fetch` は記録されませんでした。
  インターセプタの `fetch` が、置き換えた元の `fetch` を呼ばずに応答するからです。
  Worker 独自のグローバル、ネイティブアドオン、子プロセス自身の通信、差し替えより前に写された関数、差し替えより前に開いた接続、step より前に開いた接続を step が読むだけのときにその接続でやり取りされるデータ、step の非同期コンテキストの外で動く処理(fixture が始めたサーバが呼ぶコールバック、ダウンロードが終わる前に呼んだ `download.saveAs` など)には、どの差し替えも届きません。
  ダウンロードが終わる前に呼んだ `download.saveAs` は、ブラウザが完了を知らせたときに Playwright が実行します。
  これらは `unmeasured` には載りません。
- `observed.processes`(実行が一度も `runCommand` を呼ばなかったときは `null`)は、その実行中に `runCommand` が起動した子プロセスを呼び出し順に並べます。
  各エントリは `{ "command", "cwd", "exit_code", "duration_ms" }` です。
  シグナルでプロセスが終了した場合は `"signal"`、`timeout` オプションでプロセスを止めた場合は `"timed_out": true` が加わります。
  POSIX 上の step の中では、各エントリに `"group"` も加わります。
  プロセスが終了したときにプロセスグループのどのプロセスも残っていなければ `"ended"` で、そのプロセスから起動されたものがもう system へリクエストを送れないことを示します。
  1 つでも動いていれば `"running"` です(「実行イベント」を参照)。
  `command` はプログラムとその引数を順に並べた配列で、ほかのフィールドと同じく redact されます。
  step の中では、各エントリに `"files"` も加わります。
  起動の前と終了の後に `cwd` をたどった結果の差分で、`added`、`changed`、`removed` のパスを `cwd` からの相対パス(区切りは `/`、ディレクトリは末尾に `/`)で並べます。
  サイズ、更新時刻、変更時刻、inode のいずれかが異なれば変更とみなすため、同じバイト列での上書きも検出されます。
  ファイルの中身は読みません。
  `node_modules` と `.git` のディレクトリ、および run 自身が書き込むプロジェクトの state ディレクトリはたどらず、`"skipped"` に名前を載せます。
  エントリが 20000 を超える作業ディレクトリや読めない作業ディレクトリでは、代わりに `{ "unmeasured": "<理由>" }` になります。
  たどっている間に配下のファイルやディレクトリが削除された場合は、その時点の走査には存在しないものとして扱うため、実行中にディレクトリを作成しては削除するプログラムでも一覧が残ります。
  計測対象はプロセスではなくディレクトリなので、同じタイミングでそこへ書き込んだほかの処理の分も差分に含まれます。
  プロセスがその stream に書き込み、実行に evidence ディレクトリがある場合は、各エントリに `"stdout"` と `"stderr"` も加わります。
  値はそのディレクトリ内のファイル名(`process-<n>.stdout.txt` または `process-<n>.stderr.txt`)で、ファイルには stream 全体が保存されます。
  中身は http.jsonl と同じく redact され、step 独自の `redact` の値も置き換えられます。
  出力は大きくなることがあり、`run.json` に複製するエントリを小さく保つため、フィールドではなくファイルに保存します。
  step がプロセスに `input` を渡したときは、`"stdin"` がその内容の `process-<n>.stdin.txt` を指し、同じように redact されます。
  各エントリには `"env"` も加わります。
  ランナーの環境変数に対する子プロセスの環境変数の差分で、`{ "added": {...}, "changed": {...}, "removed": [...] }` になります。
  step が `env` を渡さなかった場合は `{ "inherited": true }` です。
  環境変数の全体ではなく差分だけを残すのは、ランナーの環境変数には step と無関係な変数が何十個も含まれ、その一部に資格情報が含まれるからです。
  変数名はすべて記録され、`removed` は変数名のリストです。
  値をそのまま表示するのは、資格情報ではないと nukadoko が判断できる場合に限られます。
  具体的には、制御文字を含まずプロセス終了時に実在する絶対パス(`/...`、または `C:\...` のような Windows のドライブパス)、10 進の整数、`true` か `false` で、エントリのほかの部分と同じく redact されます。
  それ以外の値は、UTF-8 のバイト長を表す `{ "hidden_bytes": <n> }` に置き換えます。
  step は署名済みトークンのような独自の値を `env` で渡すため、読み込んだ secret を redact するだけでは足りません。
  record が資格情報の漏れる経路にならないようにする必要があります。
  一方で、step を判断する読み手にはパスと数値が必要であり、バイト長があれば値が空かどうかが分かります。
  パスが実在することを確認するのは、形式だけでは判断できないからです。
  base64 は `/` で始まることがあるためトークンがパスに見える場合がありますが、そのようなトークンはどのファイルも指しません。
  その結果、プログラムに作成するよう伝えたのに作られなかったパスも隠されます。
  `"traceparent"` は、nukadoko がプロセスの環境変数に設定した `TRACEPARENT` です(「trace context とプログラムのログ」を参照)。
  run に system がないとき、または step が自分で設定したときは付きません。
  `env` には step が指定した内容だけが入るため、この値は含まれません。
  `n` は実行内のプロセスを 1 から数えた番号です。
  1 つの scenario の複数 hook が同じディレクトリを共有するときは、空いている次の番号を使います。
  step を確認する人にはプログラムの出力が必要ですが、step の result には step が返すと決めた部分しか残りません。
  step が独自に用意した値(step が署名したトークンなど)は読み込んだ secret ではないため、`redact: { NAME: value }` を渡すと `command` 内では `{{secret.NAME}}` と記録され、プログラムには本来の値が渡ります。
  `secret(name, value)` を使うと、ほかのすべての面からもその値を除外できます(「Environment、secret」を参照)。
  `runCommand(command, args, { cwd, env, input, timeout, redact, files })` は fixture ではなく、`nukadoko` から import する関数です。
  0 以外を含むすべての終了で `{ exitCode, signal, stdout, stderr, files }` に resolve し、reject するのはプログラムを起動できなかった場合と `timeout` でプロセスを止めた場合だけです。
  POSIX 上の step の中では、プロセスは自分のプロセスグループとセッションで起動するため制御端末を持たず、端末の Ctrl-C も届きません。
  step を実行するプロセスは、受け取った SIGINT、SIGTERM、SIGHUP のそれぞれを、まだ動いているこれらのプロセスグループへ転送します。
  `timeout` は、そのグループ内のすべてのプロセスに SIGTERM を送ります。
  それ以外の場所から呼んだ場合は、呼び出し元のプロセスグループのまま実行されます。
  `files` はエントリの `"files"` と同じ値で、step の外で参照する呼び出し元のためのものです。
  コマンドが書き込んだ内容についての claim は、step の戻り値からではなく、claim step の `files` を通してエントリを読みます(「前の step が変えたファイル」を参照)。
  `files` は step の中では必ず含まれ、step の外では `files: true` を渡したときだけ含まれます。
  Windows では、`npm` のような拡張子のないプログラム名を `PATH` と `PATHEXT` から探し、`.cmd` と `.bat` のファイルは `cmd.exe` を通して各引数をそのまま渡して実行します。
  そのため step はどのプラットフォームでも同じ名前でプログラムを指定でき、`command` には step が記述した名前が残ります。
  step の `run`、part、compat step の中から呼んだ場合のみエントリが追加されます。
  それ以外の場所での呼び出しも同じように動作しますが、エントリは追加されません。
  step がほかの手段(`node:child_process` の直接利用)で起動したプロセスは計測されず、`observed.unmeasured` に記録されます。
  step の record を生成する時点でまだ動いているプロセスは載りません。
  record を書いたあとに step のコードが起動したプロセス(残したタイマーやタイムアウトのあとなど)は、その時点で動いている別の step ではなく、元の step のものです。
  record は確定しており変更しないため、そのエントリは record の隣に `"after_step_end": true` を付けて `process-<n>.json` として出力され、出力ファイルも通常どおり作成され、run サマリで数えられます(後述の `after_step_end`)。
- `observed.http`(実行が何も送らなかったときは `null`)は、step 自身のプロセスが `fetch`、`node:http`、`node:https`、または Playwright の request context(`request` fixture、`page.request`、`context.request`)を通して送ったリクエストの数です。
  各リクエストは本文を含めて step の http.jsonl(後述の `evidence.http`)に 1 行ずつ記録されます。
  page 自身の通信はブラウザが送ったものであり、`observed.page_http` が数えるため、ここには含めません。
  step のコードが自分で作成した request context(compat の World が作成することがある `playwright` の `request.newContext()` など)は step 自身のプロセスから送信するため、`via: "node:http"` か `"node:https"` の行として記録されます。
  record を書いたあとに step のコードが始めたリクエストはここには数えず、`"after_step_end": true` を付けてその step の http.jsonl に記録します。
- `observed.page_http` は、step の http.jsonl のうち、step の page が記録した行(`via: "page"`、後述の `evidence.http`)の数です。
  record を生成する時点までに届いたレスポンスの行を出力し終えた時点で数えます。
  1 行もなかったときは、このフィールドは現れません。
  page がすべての通信を行ったブラウザの step では、`http: null` で `page_http` が 0 より大きくなります。
  step 自身のコードは何も送っておらず、page のリクエストが計測されたことを表します。
  record を書いたあとに届いたレスポンスもその step の http.jsonl に記録されますが、ここには数えません。
- `observed.program_log` は、プログラムのログのうち step の切り出しで、`{ "trace_id", "lines", "file", "stamped" }` です。
  `url` 形式の system では nukadoko がログを読まないため `null` です。
  run に system の URL がないときは現れません(「テスト対象のプログラム」、「trace context とプログラムのログ」を参照)。
- `observed.events` は、プログラムの実行イベントのうち step の切り出しで、`{ "trace_id", "stamped", "services", "process_spans", "whole", "open" }` です。
  step が MCP の呼び出しを送ったときは `"mcp_spans"` も含まれます。
  `url` 形式の system では `null` です。
  `services` の各要素は `{ "lines", "file", "kinds", "stamped", "stamped_spans", "unreadable", "unowned", "process_requests" }` で、実行イベントを読まないサービスでは `null` です。
  system のプログラムのどのサービスも `{events}` を指定していないときは現れません(「実行イベント」を参照)。
- `observed.mcp` は、`measureMcp` が包んだ transport を通して step が送った MCP の呼び出しと通知の数です。
  それぞれが step の mcp.jsonl の 1 行になります(後述の `evidence.mcp`、「MCP の呼び出し」を参照)。
  1 つも送らなかったときは現れないため、MCP クライアントを使わない step の出力は変わりません。
  record を書いたあとに step のコードが送った呼び出しはここには数えず、`"after_step_end": true` を付けてその step の mcp.jsonl に記録します。
- `observed.websocket` は、step の websocket.jsonl(後述の `evidence.websocket`)の行数です。
  step が走っている間に、グローバルの `WebSocket` で作成した socket の open、close、送受信したフレームのそれぞれが 1 行になります。
  1 つもなかったときは現れません。
  送信したフレームは、送信したコードの step に数えます。
  open、受信したフレーム、close は socket を作成した文脈(多くは fixture)に届くため、届いたときに実行中だった step に数えます。
  record を書いたあと、次の step が始まる前に届いたものはここには数えず、その record の隣に `"after_step_end": true` を付けて出力します。
  この socket の下の接続は記録済みとして扱うため、`unmeasured` の socket にはなりません。
  `node:http` の上のライブラリ(`ws` パッケージ)で作成した socket はこの方法では見えません。
  そのハンドシェイクは http.jsonl の行になり、その接続上でやり取りされる通信は `unmeasured` の socket になります。
- `observed.files`(実行が何も変更しなかったときは `null`)は、step が変更したパスをソートして並べた一覧です。
  各エントリは `{ "path", "change", "bytes", "content" }` で、2 つの出どころを統合します。
  1 つ目は scratch のディレクトリ(「Context API」を参照)に対する、step の `run` 前後の比較です。
  この方法では `runCommand` の子プロセスを含むどのプロセスの書き込みも検出できます。
  step の間に作成された scratch のディレクトリは、空のディレクトリと比較します。
  2 つ目は、step 自身のプロセスが行った `node:fs` の書き込み呼び出し(`writeFile`、`appendFile`、`mkdir`、`rm`、`rename`、`copyFile`、書き込みフラグ付きの `open`、書き込み stream と、それぞれの sync 版・promise 版)です。
  state ディレクトリの外のどのパスでも、system のディレクトリ(「テスト対象のプログラム」を参照)内のパスでも対象となり、最初の呼び出し時点と step 終了時点とでそのパスの同一性(サイズ、更新時刻、変更時刻、inode)が違っていれば数えます。
  そのため、失敗した呼び出し、すでにあるディレクトリの `mkdir`、step の中で作って消したファイルは載りません。
  `lstat` の `ENOENT` と `ENOTDIR` は、そのパスが存在しないことを示します。
  最初の呼び出し時点か step 終了時点で同一性を読めないパス(`lstat` が `EACCES`、`ELOOP` などのエラーで失敗したもの)はどちらの変化にも数えず、kind が `files` の `unmeasured` エントリ `<path> could not be inspected: <code>` として記録し、run は続行します。
  両方の出どころが同じパスを示したときは、scratch の比較を優先します。
  プロジェクトルートは、たどると多くの step の所要時間より長くかかり、dev サーバの書き込みを step のものと誤認するため、たどりません。
  同じ理由で system のディレクトリもたどりません。
  テスト対象のプログラムがそこに作成するファイルは `observed.files` には載らず、プログラムの動作はプログラムのログに現れます。
  step 自身のプロセスがそこに書き込んだものは、ほかと同じように載ります。
  `path` は絶対パスで、ディレクトリは末尾に `/` が付きます。
  `change` は `added`、`changed`、`removed` のいずれかです。
  `bytes` は step 終了後のファイルサイズ、`content` は step 終了後のテキスト(後述)です。
  `content` は 1 ファイルあたり 8 KiB までです。
  step 全体でファイルの中身を読む上限は 64 KiB で、バイナリファイルはテキストを残さないものの読み取るコストは同じであるため、テキストでもバイナリでも読んだバイトはすべてこの上限に数えます。
  step の上限を超えたファイルは開きません。
  `bytes` は `lstat` によるサイズになり、`content` は `{ "text": "", "bytes", "truncated": true }` です。
  ディレクトリと削除されたパスには、`bytes` も `content` も付きません。
  `run.json` には `content` を除いたリストが複製されます。
  20000 を超えるパスに書き込んだ step では、最初の 20000 件が載り、残りについて `unmeasured` のエントリが 1 つ追加されます。
  比較できなかった scratch のディレクトリも `unmeasured` のエントリになります。
- `observed.unmeasured` は、step が行ったもののツールが計測できない操作を、異なる操作ごとに 1 回ずつ `{ "kind", "detail" }` で並べます。
  `child_process` は `runCommand` ではなく `node:child_process` で起動したプロセスです。
  `detail` はその呼び出し、プログラム名(パスの最後の部分をどちらの区切り文字でも切り出したもの、またはシェルのコマンドラインで `NAME=value` の代入ではない最初の語の末尾要素)、および引数の数です(たとえば `execFile git with 2 arguments`)。
  そのプロセスは計測しておらず、step が独自のトークンをコマンドラインへ渡している可能性もある上、これらの呼び出しには対象を指定する `redact` オプションもないため、引数は載せません。
  同じ理由で、`detail` には `=` を含む語を含めません。
  代入は数えず、`=` を含むプログラム名は `(name hidden: it holds an equals sign)` に置き換えます。
  シェルのコマンドラインは POSIX のシェルと同じ規則で語に分割します。
  ただし Windows 上と `cmd.exe` のシェルでは、バックスラッシュはパスの区切り文字であり、語をまとめるのはダブルクォートだけです。
  プロセスが起動していれば、終了結果にかかわらず記録されます。
  プログラムが 0 以外で終了したり時間切れになったりした `execSync` や `execFileSync` も記録し、step にはその呼び出し自身のエラーがそのまま届きます。
  引数エラーで throw した呼び出しやプログラムが見つからなかった呼び出しは、何も起動していないため記録しません。
  コマンドを記録したい step では、`runCommand` で起動します。
  `worker_thread` は `worker_threads.Worker` です。
  そのグローバルにはどの差し替えも届かず、`detail` にはそのスクリプトのパスが入ります。
  `socket` は記録したリクエストのどれにも属さないクライアント通信で、step の record 生成時に判定します。
  step が開いた接続(データベースのクライアントなど)では、`detail` は `connect <host>:<port>` か socket のパスになります。
  step より前に開いた接続に step が書き込んだ場合(fixture が開いたプールや keep-alive のクライアントなど)は、接続ごとに 1 回、`write to <host>:<port>, a connection opened before the step` になります。
  Upgrade した接続や CONNECT のトンネルでハンドシェイクのあとにやり取りされる通信は、`traffic after the upgrade of <url>` か `traffic through the CONNECT tunnel to <host>:<port>` になります。
  そのハンドシェイクのリクエスト自体は、個別の行として記録されます。
  step が `node:dgram` で送った UDP のデータグラムには記録するレスポンスがないため、宛先ごとに 1 回、`send to <host>:<port>` になります。
  接続済みの socket では、宛先には接続先が入ります。
  接続が計測済みと数えられるのは、nukadoko 自身の I/O が開いたとき、または `fetch`、`node:http`、`node:https`、`request` fixture、ブラウザからの記録済みリクエストがその接続を通じて送信されたときです。
  agent がどのタイミングで接続をリクエストに渡しても同じ扱いで、少し遅れて接続する proxy の agent も含みます。
  判定対象は `Socket#connect` を呼ぶ接続だけです。
  そのため、コンソール出力、`process.stdout` と `process.stderr`、`runCommand` が渡す stdin、サーバが受け入れた接続、`--concurrency` の worker プロセスが使う IPC チャネルは対象外です。
  `files` は、比較できなかった scratch のディレクトリ、step が書き込んだパスのうち同一性を読めなかったもの、またはパスの上限を超えた step を表します。
  `page_request` は、page の DevTools セッションを開けなかった、または Fetch のフィルタを拒否されたために `traceparent` なしで system へ送られた Chromium の page のリクエストで、step と理由ごとに 1 回記録されます。
  `detail` はその理由とブラウザ自身のメッセージで、たとえば `requests a page sends to the system go without a traceparent: cdpSession.send: Protocol error (Fetch.enable): Internal error` のようになります。
  run サマリでは、ここにエントリがある step ごとに 1 行を載せ(後述の run サマリを参照)、エントリがない step については何も追加しません。
- `after_step_end` は、step のコードが残したタイマーやタイムアウトのあとなど、record を書いたあとも動き続ける場合のための記録です。
  その間に始めたリクエストや `runCommand` のプロセスは、その時点で動いている別の step ではなく元の step のものです。
  各境界が、開始時の evidence ディレクトリを保持し続けているからです。
  record は確定しており書き直さないため、その操作は record の隣に `"after_step_end": true` を付けて記録されます。
  リクエストはその step の http.jsonl の行、プロセスは `process-<n>.json` のエントリ、MCP の呼び出しはその step の mcp.jsonl の行になります。
  scenario record の step エントリと `run.json` の step には、`"after_step_end": { "requests", "processes" }` が入ります。
  MCP の呼び出しをあとから始めた場合は `"mcp"` も入ります。
  いずれも scenario が終わる前に始まったものの数です。
  リクエストを始めた場合は `"http": "http.jsonl"` も加わります。
  これは該当の行が保存された step record ディレクトリ内のファイルで、すべての行が record を書いたあとのものなら、record の `evidence.http` には含まれません。
  run サマリでは、その数とファイル名が step の行に記載されます。
  数えたリクエストにはすべて対応する行が作られます。
  run(または `nuka do` の呼び出し)が終わるときにまだ開いているリクエストは、`run.json` より前にその時点で記録されます。
  その行には `"status": 0` と `"error": "no response before the run ended, <n> ms after it was sent"` か、届いた分の本文が入ります。
  record を書いたあとのファイル書き込み、socket、`runCommand` を通さずに起動したプロセスは、どこにも記録されません。
- 本文やファイルの中身はテキストとして `{ "text", "bytes" }` で残します。
  `text` に先頭部分だけが入っているときは `"truncated": true` が加わります。
  バイト列が UTF-8 でなければ `"binary": true` が加わり、`text` は付きません。
  nukadoko がまったく読まなかった場合(Playwright が自分でエンコードする multipart の本文や、step が `fetch` の `init` に渡した stream や FormData の本文で、`fetch` が送る内容を変えずに読めないもの)は `{ "unread": "<理由>" }` になります。
  バイト列はデコードし、redact してから切り詰めます。
  そのため、切り詰めの位置で分断されるはずの secret はすでに置き換わっており、読んだ部分の末尾に残った secret の断片も捨てられます。
  `bytes` は、最後まで読んだ本文か、サイズが分かっている本文(文字列、バッファ、Blob)の、redact 前の全体のサイズです。
  nukadoko が自分の複製から読む `fetch` の本文(レスポンス、または Request のアップロード)は、最初の 32 KiB を 1 チャンク超えるところまでしか読まず、そこで読み込みを止めます。
  そのため、どれほど長い本文でも記録のために step のプロセスが消費するのはその分までで、step 側の複製は本来のペースで読み続けられます。
  nukadoko がそこで読むのを止めた本文や、待つのを止めたとき(step の境界または run の終了)にまだ届いていた本文では、`bytes` の代わりに `"bytes_read"` が入ります。
  これは全体のサイズではなく、nukadoko が止める前に読んだバイト数です。
  こうした本文には必ず `"truncated": true` が付き、nukadoko が待つのを止めたときは `"incomplete": true` も付きます。
  nukadoko 以外が原因のエラー、中断、途中での close で終わった本文(サーバの中断、step によるレスポンスの destroy など)には、`"bytes_read"` と、起きたことの最初の 1 行である `"error"` が入ります。
  `incomplete` と `error` はリクエストについて別のことを示すため、このような本文に `incomplete` は付きません。
  event stream は終わらず、step record はそれを待たないため、step の境界ではまだ届いているレスポンス本文を最大 1 秒だけ待ち、その時点で届いた分を残します。
  step が読み始めなかった `node:http` や `node:https` のレスポンス(`data` や `readable` のリスナーがなく、resume も pipe もされていないもの)は待ちません。
  その行は flush 時に `"response_body": { "unread": "the step did not read the body" }` を付けて記録されます。
  各行はリクエスト完了時に追記されるため、step がどれだけ多くリクエストを送っても、終わったリクエストが step のプロセスに残すのは件数だけです。
  step が文字列として求めた本文(`setEncoding` のあと、またはエンコーディングを指定した書き込み)は、まずバイト列に戻してから同じようにデコードし redact します。
- `evidence.http`(少なくとも 1 回の呼び出しが記録されたときだけ現れます)は http.jsonl を指します。
  1 行に 1 つの JSON オブジェクトで、形式は `{ "method", "url", "status", "duration_ms", "via", "request_body", "response_body" }` です。
  `via` は、`request` fixture、または `page.request` か `context.request` を通した呼び出しなら `"request"` です。
  step 自身のコードがその API で送ったもの(`observed` を参照)なら `"fetch"`、`"node:http"`、`"node:https"` です。
  page 自身が行ったもの(`page` のナビゲーションや page 内の `fetch`/XHR)なら `"page"` です。
  どのエントリにも必ず付くため、読み手はその行がどの経路から来たかを形式だけから推測せずに済みます。
  `"page"` 以外のどの行にも、`"request_body"`(リクエストが何も送らなかったときは付きません)と `"response_body"`(レスポンスが届かなかったか、HEAD、204、304、`content-length: 0` のように本文がなかったときはどのクライアントでも付きません)があり、それぞれ 16 KiB までのテキストとして残ります(前述)。
  本文がない行は、ステータスを受け取った時点で記録されます。
  `traceparent` を付けて送信されたリクエストの行には、出ていった値(nukadoko のものか step 自身のもの)が `"traceparent"` として、それを受け取ったオリジンが `"traceparent_sent_to"` として記録されます(「テスト対象のプログラム」を参照)。
  page の行にも、ブラウザが送った値がそのまま記録されます。
  ヘッダには cookie や資格情報が含まれ、page のヘッダはすでに trace に記録されているため、それ以外のヘッダは記録しません。
  page の通信は trace にすでに含まれているため、page の行には本文を入れません。
  step 自身が行った呼び出しは、接続拒否やエラーステータスに対する `failOnStatusCode` のように throw したものも含めて、結果にかかわらず記録されます。
  `url` はレスポンスが返ってきた絶対 URL で、`params` が適用され、リダイレクトもたどられたあとの値です。
  `via: "page"` のエントリと同じ形式です。
  `declared_url` は step が渡した文字列で、`url` と異なるときだけ現れます。
  レスポンスがないときは `status` が `0` になり、`error` に失敗メッセージの最初の 1 行が入ります。
  そのとき判明している URL は渡された文字列だけなので、それが `url` になります。
  `status` が `0` なら、必ず `error` が付きます。
  どのクライアントにも同じ規則が当てはまります。
  step の境界が待つのを止めた時点(最大 1 秒)でレスポンスがないリクエストは、その時点で `"error": "no response before the step ended, <n> ms after it was sent"` を付けて記録され、あとで届いたレスポンスによって書き換わることはありません。
  `<n>` はそのリクエストに与えられた待ち時間で、待機中に step の残ったコードが送ったリクエストでは境界が待った時間より短くなります。
  レスポンスもエラーもなく閉じたリクエストには、`"error": "the request was closed before a response arrived"` が入ります。
  送信前に throw する `fetch`(使用済みの Request、本文付きの GET)は、`fetch` が出すエラーを含む行として記録され、step にはそのエラーがそのまま届きます。
  `init` には Request やプロトタイプ上の getter を定義したオブジェクトが渡されることもあり、複製するとそれらが失われるため、`fetch` には step が渡した引数を複製せずそのまま渡します。
  system へのリクエストの `traceparent` は undici が送る各ホップに付け足し、step の引数には決して加えません(「テスト対象のプログラム」を参照)。
  `node:http` を通る Upgrade(`ws` パッケージの WebSocket)や CONNECT は、ハンドシェイクの実際のステータス(101 またはトンネルのステータス)を含む行として記録され、CONNECT の `url` は宛先の `<host>:<port>` になります。
  グローバルの `WebSocket` は `evidence.websocket` に記録されます。
  その接続上でやり取りされる後続の通信は `unmeasured` の socket になり、step の境界はそれを待ちません。
  追記に失敗しても step が失敗することはなく、失敗件数は `http_log_failed`(後述)に数えられます。
  page のリクエストの行は、そのリクエストを送った step に属します。
  出力先はリクエスト開始時点で決まるため、その step が返ったあとにレスポンスが届いても同じファイルに追記されます。
  page の通信のうち http.jsonl に記録するのは `document`、`xhr`、`fetch`(Playwright 自身の `request.resourceType()`)のリクエストだけです。
  実際のページ読み込みは画像やスタイルシート、スクリプトを何十件も読み込みますが、受け入れ確認の読み手がそれらを 1 件ずつ追うことはなく、すべてを記録しようとするとファイルを開けなくなってしまいます。
- `evidence.mcp`(少なくとも 1 つの MCP の呼び出しが記録されたときだけ現れます)は mcp.jsonl を指します。
  `measureMcp` が包んだ transport を通して step が送った呼び出しと通知が、1 行に 1 つの JSON オブジェクトで記録されます(行の形式は「MCP の呼び出し」にあります)。
  呼び出しの行は、応答が返ったとき、step の境界が応答待ちを止めたとき、または transport が閉じたときに追記されます。
  通知の行は送信時に追記されます。
  追記に失敗しても step は失敗しません。
- `evidence.websocket`(少なくとも 1 つの WebSocket の出来事が記録されたときだけ現れます)は websocket.jsonl を指します。
  nukadoko が観測した順に、1 行につき 1 つの JSON オブジェクトが記録されます。
  形式は `{ "event", "socket", "url", "at" }` で、`event` は `open`、`sent`、`received`、`close` のいずれかです。
  `socket` はプロセス内で socket に振った番号なので、同じ URL への 2 人の socket のフレームも区別できます。
  テキストのフレームには、step の secret を redact して本文と同じように残した `data`(最大 16 KiB で、切り詰めたときは `"truncated": true`)と、UTF-8 でのバイト数 `bytes` が入ります。
  バイナリのフレームには `"binary": true` と `bytes` だけが入ります。
  `open` にはサーバが subprotocol を選んだときに `protocol` が入り、`close` には `code` と、空でないときに `reason` が入ります。
  開いていない socket への送信は socket 側で捨てられるため、フレームにはなりません。
  追記に失敗しても step は失敗しません。
- `evidence.attachments`(空でないときだけ現れます)は、`evidence.attach`/`evidence.path` がこの実行で実際に保存したファイルを、`{ "name", "file", "at" }` の形式で並べた一覧です(「Context API」を参照)。
  `name` は step が指定した名前、`file` は `evidence.dir` からの相対パスで表した、ディスクに実際に出力されたファイル名です。
  この 2 つが異なるのは、同じ `name` がこの実行で 2 回以上使われたときだけです。
  大文字小文字だけが違う `name` も、ここでは同じ名前とみなします。
  2 回目以降は最初のファイルを上書きせず、拡張子の手前に `-2`、`-3`、... を挿入します(`dup.txt` の次は `dup-2.txt`、`Report.txt` の次は `report-2.txt` になり、黙って置き換わることはありません)。
  `at` は step から受け取らず、harness 自身が取得します。
  `attach` では書き込み完了時点、`path()` で払い出したファイルでは実行時に存在を確認した時点のそのファイルの mtime です。
  これは `sections`/`polls`/`evidence.screenshots[].at` と同じ「宣言ではなく計測」の規則であり、attachment を同じ絶対タイムライン上に配置します。
  `path()` を呼んだだけで返されたパスに何も書き込まれなければ、エントリは追加されません。
  `evidence.http`/`evidence.trace` と同じ「証跡は実在するファイルだけを指す」規則により、ディスク上での存在を確認できたファイルだけが載ります。
  `path()` で払い出したファイルが実際に出力されたかどうかは、fixture 側で呼び出しを覚えておくのではなく、harness が実ファイルを確認して決めます。
  パス区切りを含む `name` や、`.`、`..`、空文字列の `name` は、黙って安全な名前に書き換えたりせず、何も出力する前に拒否します。
  `record.json`、`final.png`、`trace.zip`、`http.jsonl`、どのサービス名についても `program-log.<service>.txt`、`program-log-late.<service>.txt`、`events.<service>.jsonl`、`events-late.<service>.jsonl`、`events-read.jsonl`、`mcp.jsonl`、`judged`(claim step の `judged_view` が入るディレクトリ)と同じ `name`、`nuka do` での `system` という `name`、有効な `pageAs` の名前についての `trace.<name>.zip` と `final.<name>.png` という形式の `name`、そして `process-<n>.stdout.txt`、`process-<n>.stderr.txt`、`process-<n>.stdin.txt`、`process-<n>.json` という形式の `name` も同様に拒否します(`ReservedEvidenceNameError`)。
  大文字小文字だけが異なる綴りも拒否します。
  これらはいずれも harness が同じディレクトリ内に出力する予約ファイルです。
  `page_events`/`actions` と同じ規約で、100 件を上限として `at` 順に並べます。
  上限に達したときの実際の総数は、後述の `truncated.evidence` に載ります。
  `truncated.actions` と同じ並列のフィールドです。
  step record の `name` と `file` の文字列は、ほかのフィールドと同じ redact 処理を通ります。
  ただし、任意のバイト列を redact すると保護と同じくらい頻繁に破損を招くため、attachment のファイルの中身自体は redact しません。
  `attach` に渡すデータに secret を含めないようにするのは、step 側の責任です。
- `evidence.scratch`(空でないときだけ現れます)は、`scratch.dir`/`scratch.copy` がこの実行中に作成したディレクトリの絶対パスを、作成順に並べた一覧です(「Context API」を参照)。
  これらのディレクトリは scenario 終了時に削除されるため、ここにあるパスは現在も存在するファイルではなく、step が作業した場所を表します。
- `http_omitted` は、少なくとも 1 件の page 由来のリクエストが省かれたときだけ現れます。
  http.jsonl に含めなかった分をリソースタイプ別に数えることで、省略があったことを可視化します。
  例は `{ "image": 34, "stylesheet": 5, "script": 12 }` です。
- `http_log_failed`(数値)は、step ディレクトリがない、ディスクが満杯、パーミッションがないといった理由で、少なくとも 1 行の http.jsonl への追記に失敗したときだけ現れます。
  失われた行数を数えるため、step が送ったのに http.jsonl にないリクエストが黙って消えることはありません。
  計測が実行を壊してはならないため、追記の失敗で step が失敗することはありません。
- `used`(空でないときだけ現れます)は、`from` による注入、`resultOf` の呼び出し、または `nuka do` での `--use` の step record のいずれかを通して、この実行が値を引き出した以前の実行の一覧です。
  どの経路もライブラリのコードを通るため、読み取りは宣言ではなく計測されます。
  各エントリは `{ "step_record_id": "step-…", "step": "create-project" }` の形式です。
  step 名は引用元の step record と重複していますが、あえてここにも記録します。
  読むたびに別のファイルと突き合わせる必要がある record は単体で読める record より扱いにくく、しかも突き合わせ先のファイルはローカルの作業記録にすぎず、retention で既に削除されている可能性があるからです。
  エントリは record id で重複を除き、最初に読まれた順に並びます。
  これにより依存関係が、静的には `from` や import として、実行時には step record 連鎖の provenance として二重に可視化されます。
  値がどの上流 step から来たかは step ファイル作成時点で決まっていますが、どの実行がその値を供給したかはここでしか分かりません。
- 失敗した step record だけは、各 `used` エントリに `result` を追加します。
  id と step 名のすぐ隣に置かれる、上流 step record のバリデーション済みの result 全体です。
  これにより、step が実際に何を見たかを確認するためだけに 2 つ目の `record.json` を開かず、失敗した step record 単体で状況を読めます。
  `passed` の step の `used` エントリに `result` が入ることはありません。
  重要だった値はすでにその step 自身の `result`(`from` 経由で受け取った場合は `args`)に載っており、上流の値を繰り返すのは冗長だからです。
  `from` の注入や `resultOf` の呼び出しがたまたま読んだ 1 つのキーに絞らず、result 全体を含めます。
  失敗の診断に必要なのは、どのキーが参照されたかではなく、上流の値がなぜそうなったかだからです。
  参照されたキーだけに絞ってしまうと、「後続の step が参照するものを返す」という罠を step record 側で再現してしまいます(「型付き step」で戒めている点です)。
  同時に、このフィールドに記録できるのは上流 step の `returns` schema が保持していた値だけだという意味でもあります。
  値を落とす `returns` では、ここからもその値が落ちます。
- `calls`(空でないときだけ現れます)は、この実行が `call` fixture を通じて実行した part を、呼び出し開始順に列挙した一覧です(「Parts」を参照)。
  各エントリは `{ "step": "create-project", "args": {...}, "result": {...}, "started_at": "...", "finished_at": "..." }` の形式です。
  part が失敗したときは `result` の代わりに `error` が入り、その分類は step record の `error` と同じです。
  step record のトップレベルの `args`(前述)とは違い、ここでの `args` は結果にかかわらず、常に `call()` に渡された生の値です。
  part について変わったのは `call()` が受け付ける値であり、記録する内容ではありません。
  part がさらに別の part を呼んでいる場合は、そのエントリ配下に独自の `calls` が記録されます。
  これらは step record ではないため、`step_record_id` は付きません。
  `--use` が引用するのは step record であり、この実行が後続の実行に差し出すのは自身の `result` だからです。
  各内部境界で args と result を記録することで、複合 step の record が失敗したときに、そうでなければどこにも残らない境界間の値を確認できます。
- `sections`(空でないときだけ現れます)は、この実行中に行われた `section` の呼び出しを、`{ "label": "...", "at": "..." }` の形式で呼び出し順に並べた一覧です。
  `used` とは異なり、重複は除きません。
  ループやリトライで 2 回入ったラベルは実際に 2 回入ったのであり、配列もそのとおりに読めるべきだからです。
  一方で `used` が step record id を 1 回しか挙げないのは、id がシーケンス内の 1 点ではなく、1 回引用すれば足りる同一の識別子だからです。
  当初 `at` は省かれていました。
  `sections` が答える問いは「どこで遅かったか」ではなく「どこで実行が止まったか」だという考えからでしたが、それは半分しか正しくありませんでした。
  ラベル 1 つだけではある段階に到達したことしか分からず、同じ record に記録されたほかの情報に対していつだったかは分からないからです。
  実際の実行でも、まさにその欠落が表面化しました。
  `status: "failed"` の隣に対象がまだ存在することを示す `final.png` がおよそ 8 秒違いで並んでいたにもかかわらず、record には時間差を示す情報が何もありませんでした。
  額面どおりに読めば状態がちらついていたように見え、実際そのように誤診断されました。
  `at` は `section` が呼ばれた時点でコレクタ自身が取得する ISO 8601 の時刻で、step が渡すことはありません。
  これにより、すべてのラベルが `started_at`/`finished_at`、`polls` の `at`、`evidence.screenshots[].at` と同じ絶対タイムライン上に並びます。
  その結果、「状態が実際に変化したのか」「読み取りが状態が落ち着く前に行われたのか」を、step record 単体で見分けられるようになります。
  失敗した step の `sections` にも失敗までに到達したラベルがそのまま残り、配列の末尾要素がどの段階にいたかをすでに示すため、同じ事実を二重に記録する `error.section` フィールドは別に設けません。
  `section` があるのは型付き step の fixture bag だけで、compat step には `this` 上に対応する仕組みがないため、`sections` は省略されます。
  これは、型付き step が連鎖から一度も値を読み取らなかったときに `used` が省略されるのと同じです。
- `polls`(空でないときだけ現れます)は、この実行中に完了したすべての `poll` 呼び出しを記録します。
  含まれるのは、渡されていれば `description`、`at`(その呼び出しが始まった ISO 8601 の時刻)、predicate の実行回数、経過ミリ秒、終了状態(`resolved`、`timed_out`、または predicate が throw した場合は `failed`)です。
  入れ子の poll は外側の poll より先に完了し、完了した poll だけが件数を確定できるため、呼び出し順ではなく完了順に並べます。
  timeout した poll もほかのものと同じように記録されます。
  その timeout で失敗した step の record こそ、まさにその数値が必要な場所だからです。
  `sections` と違い、`polls` はタイミングの問いのために存在するため、最初から単なるラベル以上のタイミング情報を含んでいました。
  0 ms での 1 回の試行は条件がすでに真で待ちが no-op だったことを示し、20 秒かけての 40 回の試行は本当に遅かったことを示します。
  この 2 つは step の外からは同じに見えても、正反対の修正を求めます。
  `at` は長さだけでなく絶対的な開始時刻という欠けていた半分を補い、基準点のない時間長ではなく、`sections` や `evidence.screenshots` と同じタイムライン上に poll を配置できるようにします。
  compat step にはこれを呼び出す fixture bag がないため、`sections` と同じく `polls` も省略されます。
- `required_env`(空でないときだけ現れます)は、この実行中に `requireEnv` が呼ばれた変数名を、最初に読まれた順に重複なく並べた一覧です。
  `requireEnv` はライブラリが制御できる唯一の呼び出し口であるため、`used` や `sections` と同じく宣言ではなく計測の形を取ります。
  キーが見つからず throw する前に記録されるため、`MissingEnvError` で失敗した実行の record にも、その step がどの環境変数を要求したかが残ります。
  値は secret になり得るため、記録されるのは変数名だけで値は記録されません。
  このフィールドが数えるのは `requireEnv` を通した読み取りだけで、ライブラリが関知しない `env[name]` への直接アクセスはここには残りません。
- `page_events`(少なくとも 1 つの種類が空でないときだけ現れます)は、step の実行中に browser context が観測した出来事を記録します。
  対象は 3 種類で、console error、page 自身が投げた捕捉されないエラー、ネットワークレベルで失敗したリクエストです。
  console error は `console.error` の呼び出しだけを対象とし、ほとんどの SPA が日常的に出してノイズになる warning は含めません。
  捕捉されないエラーは `BrowserContext` の `weberror` イベント(`Page` の `pageerror` に相当する context 側のイベント)で取得します。
  service worker は browser context の観測範囲外です。
  `BrowserContext` のイベントが対象とするのは context 内の page だけであり、Playwright の `Worker` 型にも `close` と `console` しかなく、監視できる request や error のイベントがありません。
  そのため、service worker が出す console 出力やその中のバックグラウンド fetch の失敗は記録されません。
  cucumber-js にはこれらを保持する browser context 自体がありません。
  裏で page がエラーを投げ続けていても step が `status: "passed"` で通ることがあり、このフィールドがなかったころは record からその事実を読み取れませんでした。
  各種類は少なくとも 1 件記録されたときだけ現れ、件数によって型が変わることはなく常に素の配列です。
  `console_errors` の各エントリは `{ "text", "location": { "url", "lineNumber", "columnNumber" }, "at" }`、`page_errors` の各エントリは `{ "name", "message", "at" }`、`failed_requests` の各エントリは `{ "method", "url", "failure", "at" }` です。
  `page_errors` の `name` は `TypeError` のように投げられた `Error` の名前で、投げられた値が `Error` でないときや名前が空のときは付きません。
  エラーの stack はすでに trace.zip に全体が含まれており、ここに追加すると redact の対象範囲が広がる割に得られる情報が少ないため、含めません。
  `at`(ISO 8601)は `sections`/`polls` と同じく「宣言ではなく計測」の規則に従ってコレクタ自身が取得します。
  リダイレクトループや出力の多い page は 1 つの step で数千件を出し得るため、そのままでは step record が開けなくなるのを防ぐ目的で、種類ごとに 100 件を上限とします。
  上限に達した種類は素の配列(最大 100 件)のまま変わらず、代わりに `page_events` の兄弟フィールド `truncated` にその種類の名前と本当の総数を記録します。
  `truncated` は少なくとも 1 つの種類が実際に切り詰められたときだけ現れ、`"truncated": { "console_errors": 4213 }` の形式を取ります。
  以前のバージョンでは切り詰められた種類自体を `{ entries, total, truncated: true }` に変えていたため、件数によって型が変わり、読み手が件数を読み取る前に型判定で分岐する必要がありました。
  兄弟フィールドを設けているのは、どの種類も常に同じ形のまま保ち、切り詰めという別の事実を 1 か所で 1 回だけ報告するためです。
  secret はコンソール出力や失敗したリクエストの URL にも容易に入り得るため、専用の redact 経路は設けず、ほかのフィールドと同じく redact されます。
  成功した step の record にも失敗した step の record にも同じように記録されます。
  step record は step が計測した事実を保持するだけなので、page のエラーが step の status を変えることはありません。
  断定の表は捕捉されない page のエラーをその実行の下で起きた失敗として扱うため、scenario の `@expects:page-error=<name>` の tag が指定していない限り、通った実行は `broke` になります(「下で起きた失敗」を参照)。
  console error と失敗したリクエストは、page についての証跡にとどまります。
- `actions`(空でないときだけ現れます)は、この step の trace チャンク(前述の `evidence.trace`)から読み出されます。
  `page` fixture を通してこの step が行った Playwright の呼び出しすべて(`expect` の待ちも含む)を、trace が完了を記録した順に並べます。
  ただし、Playwright 自身がすべての browser context に対して内部で行っている `console`/`weberror`/`requestfailed` イベントの監視は step のコードによる呼び出しではないため、`actions` から除外し、報告しません。
  `expect` も fixture ではありません(「Context API」を参照)。
  step は Playwright のテストファイルと同じやり方(`import { expect } from "playwright/test"`)で呼び出し、trace はそのラッパーの下にある Playwright 自身の層で、`goto` や `click` などの呼び出しと同じ場所に記録します。
  各エントリは `{ "method", "expression"?, "selector"?, "url"?, "is_not"?, "timeout_ms"?, "ms", "outcome", "at" }` です。
  `method` と 5 つの任意フィールドは trace 側の呼び出しからそのまま写され、`ms` は trace 側の時計で測ったその呼び出しの所要時間、`outcome` は trace に error が記録されていれば `"failed"`、そうでなければ `"passed"` です。
  `at`(ISO 8601)は trace 側の monotonic clock から絶対時刻へ変換した値で、`actions` を `sections`/`polls`/`evidence.screenshots[].at` と同じタイムライン上に並べます。
  5 つの任意フィールドは allowlist であり、呼び出しに含まれていたすべての情報ではありません。
  たとえば `setContent` の HTML 本文は数キロバイトに達することがありますが、trace.zip にすでに全体があるため、step record に載せる必要はないからです。
  上限は `page_events` と同じ 100 件で、上限に達したときに実際の総数を報告する兄弟フィールド `truncated` も同じです(`"truncated": { "actions": 214 }`)。
  前述の `evidence.attachments` の切り詰めも同じフィールドの `truncated.evidence` に記録され、同じ実行で両方の上限に達したときは `truncated.actions` と並んで現れ、片方だけのときはそちらだけが現れます。
  secret は `url` や `selector` にも容易に入り得るため、専用の redact 経路は設けず、ほかのフィールドと同じ 1 回の redact 処理で覆われます。
  trace チャンク自体が読めないとき(破損している、または step が `page` を一度も分割代入せず開かれなかったとき)は、`actions` は黙って省略されます。
  このリストにあるほかの evidence 読み取りフィールドと同じ、「計測が実行を壊してはならない」という規則です。
  唯一の例外として声を上げるのは、このビルドが認識しない trace format のバージョンです。
  未確認の形式を推測するよりは報告しないほうがよいため、`actions` はやはり省略されますが、`nuka run`/`nuka do` は stderr に 1 度だけ警告(`warning: trace format version <n> is not readable by this build; step actions were not recorded`)を出力します。
  `evidence.trace` が明らかに存在するのに `actions` だけが黙って空になっていると、「このビルドが読めなかった」のではなく「何も起きなかった」と誤読されてしまうからです。
- Before、After、AfterStep の hook には step record がありません(docs/typescript/doors.ja.md の「Compat steps(移行の扉)」を参照)。
  そのため、各呼び出しの trace 証跡は、代わりに scenario record の `hooks` 配列内の該当エントリに載ります。
  `trace`(hook には step record ディレクトリがないため、scenario のディレクトリからの相対パスです)、`actions`、`truncated` は、上とまったく同じ形式と規則で現れます。
  `sections` と `polls` は型付き step の `section`/`poll` fixture から来るものであり、hook にはそれらを呼ぶ fixture bag がなく World(`this`)しかないため、hook の呼び出しには並びません。
  hook の明示的な呼び出しではなく trace チャンクから読み出す `actions` は、その影響を受けません。
  ブラウザに一度も触れなかった hook の呼び出しはチャンクを開かず、`page` を一度も分割代入しなかった step と同じように、この 3 つのフィールドはいずれも付きません。
- `fixtures`(空でないときだけ現れます)は、この step の fixture bag の解決時に実際に触れた `config.fixtures` のエントリをすべて列挙します。
  形式は `{ "name", "scope", "setup_ms"?, "at"?, "reused" }` です(完全な形式と、`setup_ms`/`at` が新規構築したエントリにしか付かない理由は「Fixtures」を参照)。
  teardown はこの step record が閉じたあとに走るためここには含まれず、`scenario` scope の fixture の teardown 失敗は scenario record の `teardown_errors` に載ります(「Fixtures」を参照)。
- `run.json` の `commit` は `{ "sha", "dirty" }` です。
  `sha` は run 開始時に作業ツリーがあったコミットの 40 文字の完全な sha、`dirty` はそのとき `git status --porcelain=v2 --branch`(未追跡ファイルを含む)が `#` で始まるヘッダ行以外を出力したかどうかです。
  pickle ごとではなく run 開始時に 1 回だけ計測するため、実行中に step が追跡対象ファイルを編集しても値は変わりません。
  git リポジトリの外、最初のコミットより前、git の呼び出しに失敗したときは `null` になり、run 自体が失敗することはありません。
  run サマリがこれを報告するため(後述)、レビュアーはどのコミットで実行されたか、作業ツリーに未コミットの変更があったかを確認できます。
- `commit.working_tree` は、run 開始時の作業ツリーを 1 つの git ツリー id にしたものです。
  追跡しているファイルはディスク上の内容で、未追跡ファイルは `.gitignore` が除外するものを除いてすべて含まれます。
  state ディレクトリは run のたびに出力されるため除外します。
  `dirty: true` は未コミットの編集であれば何でも true になりますが、`working_tree` が同じ 2 つの run は同じパスにある同じバイト列を判定したことになります。
  クリーンな作業ツリーでは `HEAD^{tree}` と同じになるため、run のあとにコミットしても変わりません。
  `sha` と合わせて、一時ディレクトリに置いた index のコピーを通して計測します。
  本物の index にステージしたりロックしたりすることはなく、最後の `git add` 以降に変更されたファイルだけをハッシュします。
  ファイルの中身はオブジェクトデータベースに保存せず、id を `update-index --info-only` で記録します。
  `write-tree` は変更されたディレクトリのツリーオブジェクトを保存しますが、どの ref からもたどれず、`git gc` で削除されます。
  追跡ファイルが 2,000 件のリポジトリで約 20 ms です。
  大きな未追跡ファイルは run のたびにハッシュするため、そのぶん時間がかかります。
  入れ子になった未追跡のリポジトリは含めず、サブモジュールはチェックアウトしているコミットとして数えます。
  `sha` が `null` のとき、git の呼び出しに失敗したとき、以前のリリースが出力した run.json では、このキーは付きません。
- `nuka verdict` は、この値をいまの作業ツリーと比較します。
  終了した最新の run を読み取るだけで、新たに run を起動することはありません。
  その run がちょうどこの作業ツリーを記録しており、ファイル全体を実行していて(`:line`、`--tag`、`--step` なし)、かつ緑であるときだけ通ります。
  出力する red の所見はその run 自身のもので、run.json にあるとおりです。
  それも、この作業ツリーを判定した run のものだけを出します。
  通ったときに保証されるのはそこまでであり、変更に対応する独自の受け入れ基準があることまでは示しません。
  どの scenario も触れない変更は、もとからある受け入れ基準が成り立つ限り通ってしまいます。
  そのため `--base` のもとでは、新しい受け入れ基準も変わった受け入れ基準もないときに注記 `criteria-unchanged` がその旨を示し、新しい受け入れ基準を証明するための基点が run になかったときは `run-without-base` がその旨を示します。
  run がどの feature ファイルを指定したかも示しません。
  git リポジトリの外や最初のコミットより前には比較する作業ツリーの id がないため、注記 `working-tree-unknown` を出し、断定はその run の断定の表に委ねます。
  git が数えるファイルを step やプログラムが更新すると run のたびに作業ツリーが動くため、`.gitignore` でそのファイルを除外するまで断定は `run-stale` のままになります。
- `nuka verdict --trailer` は、処理は止めずに同じ答えを観察してコミットに印を付けます。
  git の trailer 行を 1 行、`Nukadoko-Verdict: <word> run <run_id> tree <tree id>` と出力し、拒否のときも含めて、どの結果であっても終了コード 0 で終わります。
  word は、この作業ツリーを判定した run なら `passed` か `failed`、別の作業ツリーを判定した run なら `stale`、終わった run がないなら `none`(行はそこで終わります)、git が作業ツリーの id を返さなかったなら `unknown` です。
  tree は run が記録した作業ツリーで、記録がなければ出力しません。
  そのため、印はあとから正確に確かめられます。
  コミットの `git rev-parse <commit>^{tree}` がその tree と一致していれば、その印はそのコミットについて述べています。
  作業ツリーの一部だけをコミットすると、別の tree になります。
  `prepare-commit-msg` フックでは `git interpret-trailers --in-place --trailer "$(npx nuka verdict --trailer)" "$1"` で付けます。
  git はフックをリポジトリの最上位で実行し、`$1` もそこからのパスです。
  そのため、プロジェクトがサブディレクトリにある場合は、`$(...)` の中でプロジェクトへ `cd` します。
  この印は何も止めません。
  素の `nuka verdict` でブロックする前に、実際に何回止めたはずかをチームが数えられるようにするための仕組みです。
- run の step record は `run.json` の隣の `.nukadoko/runs/<run_id>/steps/<id>/` 配下に、`nuka do` の step record は `.nukadoko/do/<id>/` 配下に置かれます(「成果物」を参照)。
  どちらもローカルな作業上の計測結果であり、人が手元に残すのは pull request 上の run サマリです(後述)。

**run サマリ。**
record は機械と agent のために出力されます。
pickle を 1 つ以上実行した `nuka run` は、レビューする人のために、run 全体を 1 つにまとめた Markdown のサマリも出力します。
すべての record と run scope の hook が終わったあとに、`run.json` のデータだけから 1 つの純粋な関数で描画されます。
そのため、`--concurrency` の run でも worker ごとではなく親プロセスが 1 つのサマリを出力し、サマリに `run.json` にない情報が載ることはありません。
CI マシンからコピーした `run.json` からサマリを描画し直すこともできます。
中身は次のとおりです。

- 先頭の `<!-- nukadoko:run -->` という行。
  CI の step は、これを目印に以前投稿した pull request のコメントを見つけて更新できます。
- run の断定、受け入れ基準の件数、およびいずれかの行で使われている断定ごとの行数を載せた見出し。
  断定は終了コードに対応します。
  そのため、すべての scenario が green でも AfterAll が失敗すれば `failed` となり、失敗が実行されたどの scenario の外で起きたかを伝える 1 文が付きます。
  その文には、プログラムが起動しなかった system とそのログも記載されます。
- `--step` のもとでは 1 文。
  run が walk だったこと(headed だったときは `nuka run --step --headed`)を一時停止の回数と最長のものとともに示し、レビュアーが承認する run ではないことを伝えます(「人と一緒の walk」を参照)。
- `--base` のもとでは 1 行。
  ref とその短いコミットを示し、`unchanged`、`changed`、`new`、`removed` の受け入れ基準を数えます。
  さらに、対応づけが変わったかどうかを、変わった要素(変更された各ファイル、config の対応づけ部分、condition が変わった environment、`defaultEnvironments`)とともに記載します。
- 断定の表(「断定」を参照)。
  受け入れ基準ごとに 1 行を feature のパスと行番号の順に並べ、そのあとに消えたものを並べて、断定、場所、名前、condition の tag を載せます。
  `--base` のもとでは `change` 列が付き、名前が変わった行には `renamed from` と基点での場所が記載されます。
  system と environment ごとに 1 列が設けられ、列名は `head <environment>`、`base <environment>`、`old <environment>` です。
  セルは `pass`、`fail@<line>`、`broke@<line>`、`stopped@<line>`、`flaky@<line>`、`·` のいずれかになり、対照には `(control)` が、2 回以上走ったときは実行数が付きます。
  いずれかの行に見せる対象があるときは `seen` 列が付きます。
  その列では、受け入れ基準の head の実行(通らなかった最初のもの、なければ最初のもの)の各 Then の行番号から、最初に確認できる場所へリンクを張ります。
  リンク先は `judged_view` の最初のスクリーンショット(「ページが見せていたもの」を参照)で、ページを読まず step がリクエストを送った Then ではその `http.jsonl` です。
- 赤い行ごとに 1 行。
  場所、名前、行の理由を記載します。
  その下には、実行したセルごとに、通らなかった最初の実行が止まった箇所(passed でも skipped でもない最初の step、それがなければ最初に失敗した hook)、そのエラーの 1 行目、その step が読んだ `used` の step のうちプロセスが 0 以外で終わったものとその exit code および stderr の最初の行(stderr が空なら stdout の最初の行を stderr と同じ形式で表示)、その step が `runCommand` で実行して 0 以外で終わった最後のコマンド、record のパスを載せます。
  Then では確認できる各場所を並べた `seen` も載り、base か old の system のセルではその前に `base:` か `old:` が付きます。
- `run.json` に `limits` が含まれるときは「What this run does not show」。
  種類ごとに 1 つの項目で、名前、コードスパンの種類、件数を載せ、続けて各要素に共通する文を載せます。
  2 つ以上の要素があり、すべてが同じ `do:` か `fix:` を共有するときは、それもここに 1 度だけ記載します。
  その下に要素ごとに 1 行で、場所とテキスト(environment が 2 つ以上の run ではその environment)か system、`detail`、record、およびその要素自身の `do:` か `fix:` を載せます。
  run 全体についての要素が 1 つだけの種類(`left-out`、`check-skipped`)は 1 行です。
  この一覧は `run.json` のほかのフィールドから計算し直したもので、`limits` から読み取っているわけではありません。

  ```text
  ## What this run does not show

  Each item below is something the verdicts above do not cover, listed under its kind in run.json's `limits`.

  - **Static check skipped** (`check-skipped`): the run started with `nuka run --no-check`, so no finding of `nuka check` held it back; do: `nuka check`
  - **Held, and no control failed at a Then** (`control-not-proving`, 1): a control of each criterion below ran where its conditions do not hold, and none failed at a Then, so nothing shows its Then notices the behaviour is absent
    - `features/orders.feature:3` criterion 3: no control failed at a Then where its conditions do not hold (reorder-off: broke@4); record `steps/c`; fix: make the steps before the Then run where its conditions do not hold, so the Then is what fails there
  ```
- 条件。
  短いコミット sha と未コミットの変更があったかどうか(`commit` から読み、なければ unknown)、各 environment とその target version、scenario が起動したすべてのブラウザ(`--headed` のときは後ろに headed、なければ none launched)、`selection`(`partial` は、行指定によって同じファイルのほかの scenario が除外されたことを示します)、`--order shuffled` のときの `order: shuffled, seed <n>`(ファイル順では何もなし)、`--proof-runs` が 2 でないときの `proof runs: <n>`、nukadoko のバージョン、run id、開始と終了の時刻です。
- `--base` のもとでは「Removed criteria」。
  消えた各受け入れ基準の場所と名前、そして基点での文を `gherkin` のブロックで載せます。
- `run.json` に `paths` が含まれるときは「Changed paths」。
  組ごとに、切り替える対象を示す見出しと件数の行を付け、実行経路が変わったか `open` の受け入れ基準を 20 件まで、各 step の違いとともに載せます。
  そのあとに、記帳か基盤を持つテーブルでの違いを載せます(「実行イベント」を参照)。
- `run.json` に `flags` が含まれるときは「Flags」。
  flag と側の組ごとに 1 行で、そこで flag を評価した受け入れ基準の数、断定ごとの件数、その側で対照にしか現れなかったものの `only in controls`、行に記録された各ゲート(ゲートがなかった行は何も足しません)を載せます。
  そのあとに、flag の唯一の側には `only this side was evaluated` を、どの一覧にも宣言されていない側には `no flags list that was read declares this side` を続けます。
  一覧で宣言されているもののどの受け入れ基準も評価しなかった側は、代わりにその旨を示します。
  flag の一覧を読まなかった system も、それぞれ記載します(「実行イベント」を参照)。
  名前が途中で改行されてしまわないよう、プログラムのテキスト内の制御文字は `\u` エスケープで出力します。
- `run.json` に `routes` が含まれるとき、または head の system のルートの一覧を読まなかったときは「Routes」。
  一覧のルートのうち head の step がリクエストした数、一度もリクエストしなかったルート(ハンドラに別のルートからリクエストが届いたものは分けて表示)、system の一覧に含まれないルートへのリクエストと、プログラムがどのルートにも一致させなかったリクエスト(それぞれの件数とともに)、ルートの一覧を読まなかった各 system を載せます(「一覧」を参照)。
  1 行に記載するルートは 20 件までで、残りは件数だけを表示します。
- 「Claims」。
  claim を宣言した Then ごとに 1 つの項目を置きます。
  場所と文、複数 environment の run ならその environment、対照なら `control`、読み取りが 2 回以上ならその回数、`settled` を宣言して失敗した step なら落ち着いた読み取り(`settled on reading 4 (screen equal "scoring")`)か `not settled`、claim を判定した読み取りでレスポンス待ちだった各リクエスト(`read with a request in flight (GET <url> on page 1, sent during the step at line 9)`、「ページが受け取っていたもの」を参照)を載せます。
  続けて、`judged_view` の各ファイルへのリンクを並べた `seen:`(読み取りの 100 ms 以上あとに撮ったものには `(taken <n> ms after the reading)` が付きます)、またはページを読まず step がリクエストを送った Then ではその step の `http.jsonl` へのリンクを載せます。
  その下に claim ごとに 1 行で、失敗メッセージと同じ文言に成否と `measured: <channel>` か `measured: none` を続け、`from` か `observe` から来た期待値には `expected measured` も続けて記載します(「Claims」を参照)。
- 「Findings」。
  失敗した scenario 以外の所見(出力できなかったファイルや失敗した teardown などの警告)を run が出したとき、重大度、code、場所、メッセージを 1 件 1 行で載せます。
- 失敗した run では、失敗した各 scenario の `do` として `nuka run <feature>:<line>` コマンドを載せます。
  run に `--env` があれば、その scenario が失敗した environment を指定する `--env` も付きます。
  シャッフルした run では、代わりにその順序を再現するコマンドを載せます(「順序」を参照)。

サマリは毎回 `.nukadoko/runs/<run_id>/summary.md` に出力されます。
`$GITHUB_STEP_SUMMARY` が設定されていれば、そのパスが指すファイルにも追記されます(GitHub Actions はすべての step にこの環境変数を設定するため、設定なしでジョブのサマリページに run が表示されます)。
サマリ内のリンク(`seen`)は `summary.md` のある run ディレクトリからの相対パスです。
そのため、`summary.md` そのもの、run ディレクトリのコピー、および同じディレクトリに出力した `nuka report --format markdown --out` からは開けますが、ジョブのサマリページや pull request のコメント上ではどこにもつながりません(docs/ci.md を参照)。
終わった run であれば、`nuka report --format markdown` で同じ本文を出力でき、`--out <path>` を指定するとファイルへ保存します。
保存先は、たとえば CI の step が pull request のコメントとして投稿するファイルです。
サマリ内のエラー文は `run.json` の内容を使うため、secret はすでに redact されています。
サマリを出力できなくても stderr の警告になるだけで、終了コードは変わりません。
一方で `run.json` を出力できなかった場合は、`run-result-not-written` の所見で run が失敗になり、その所見はサマリにも `--json` の出力にも載ります。
サマリを描画する前に `run.json` を保存するため、`run.json` の保存に失敗した run が passed として扱われることはありません。
以降のコマンドはいずれも `run.json` から run を読み取るため、これがないまま緑で終了すると、存在しない record があると主張することになるからです。
`sources.json` を出力できなかった場合も、`nuka report` が run を描画できなくなるため、`run-sources-not-written` で同様に run が失敗になります。
`sources.json` は最初に保存するため、その所見はサマリにも、`run.json` にも、`--json` の出力にも載ります。
`run` の場所の行は、保存できた `run.json` についてだけ出力されます。
`steps` の場所の行は、そのディレクトリにある step record を数え、`--base` のもとでは tree の system のものも含めます。
record を何も出力しない setup の失敗では、サマリも生成されません。

## Environment、secret

nukadoko は、Cucumber が提供しなかった実行インフラを提供します。

- **呼び出しをまたいで持ち越される状態はありません。**
  `nuka run` の各 scenario も、`nuka do` の各呼び出しも、クリーンな状態で始まります。
  ログイン状態が必要な step は、fixture から取得するか、feature ファイルに記載された Given step を通して用意します。
- **Environment** は、config の `program` 内でデプロイ先に名前を付ける仕組みです(「テスト対象のプログラム」を参照)。
  各 environment ではプログラムへの到達方法を上書きでき、`envFiles`、`policy: "read-only"`、任意の `version` の probe を定義できます。
  read-only policy は mutate する step を拒否します。
  各 step record は probe の結果を `target_version` に保存します。
  run サマリには各 environment と version が記載されるため、レビュアーはどのデプロイ先で run が green になったかを確認できます。
- **Secret**。
  git が分類するのは「出自」です。
  git が追跡していない env file(ignore されているものも untracked なものも区別しません)は secret の源です。
  そこで定義される値は、宣言がなくてもすべて secret として扱います。
  追跡されている env file は、作業ツリーが HEAD と一致しているときだけただの設定ファイルです。
  一致していればコミット済みの値なので、nukadoko も secret 扱いはしません。
  コミットされていない変更(index にステージ済みのものも含む)があるファイルでは、ディスク上の値がコミット済みの値ではないため secret の源になります。
  git リポジトリの外では、すべての envFile を secret の源として扱います。
  ただし、出自と「扱い」は別の問題です。
  `secrets.public` は secret 源にある個別のキーを通常の値に降格し、redact の対象から外します。
  `secrets.redact` はその逆で、追跡済みファイルにある個別のキーを指定して redact させます。
  `redact` は git による出自判定を否定するものではなく、そのキーが secret 源ファイルに含まれるのと同じ意味で「secret である」と主張するものでもありません。
  すでにリポジトリに含まれている値であっても、ターミナル、CI ログ、誰かが貼り付けるバグ報告、agent 自身の会話ログといった新しい面へ広げないよう指示するものです。
  どちらの出自でも同じ token(`{{secret.NAME}}`)を使います。
  別の `{{redacted.NAME}}` マーカーはないため、step record の読み手は 1 種類の redact 形式だけ覚えておけば済みます。
  2 つのリストは 1 つのキーに対して正反対の指示を与えるため、同じキーを `public` と `redact` の両方に指定すると config エラーになります。
  secret の値は、出自にかかわらず、step record が出力されるあらゆる場所(`record.json`、`do` の stdout コピー、http.jsonl)で `{{secret.NAME}}` に置き換えて redact されます。
  `nuka run`(worker を含む)と `nuka do` の間にプロジェクトのコードが stdout や stderr に出力した内容も、env file を読み込んだ時点から同じ値を redact した上で stderr に届きます。
  2 回の書き込みに分かれて出力された値は検出されません。
  そのような出力を引用する `nuka run` の finding(`worker-output-unreadable` など)も、run.json とサマリでは同じように redact された文になります。
  直列の `nuka run` と `nuka do` では、プロジェクトのコードが stdio を継承させて(`stdio: "inherit"`)起動した子プロセスは file descriptor 1 と 2 に直接出力するため、どちらでも redact されません。
  redact したままにしたい場合は、親プロセスが各 worker のストリームをパイプで読む `--concurrency` で実行するか、子プロセスを `stdio: "pipe"` で起動してその出力を step 側から出力します。
  この処理は書き込み時に executor が適用するため、step の `run` から制御することはできません。
  読み込んだ値は、次のどの綴りで現れても、同じ `{{secret.NAME}}` に置き換わります。
  対象となるのは、値そのもの、`encodeURIComponent` が返すパーセントエンコードされた形、その形の `'` を `%27` にしたもの、`URLSearchParams` が返す `application/x-www-form-urlencoded` の形、そして `JSON.stringify` が文字列の中に出力する JSON エスケープされた形です。
  `JSON.stringify` が前後に付ける引用符は、その形に含みません。
  URL の href は `%27` の綴りを使い、空白は `%20` のままにします。
  `URLSearchParams` は空白を `+` にし、`encodeURIComponent` がそのまま残す `!`、`'`、`(`、`)`、`~` もパーセントエンコードします。
  そのため、ログに出力される前にこれらのどれかでエンコードされたクエリ文字列からも、引用符やバックスラッシュがエスケープされた JSON テキストからも secret は消えます。
  その形がいずれかのキーの読み込んだ値そのものでもある場合は、そのキーの名前を使います。
  同じ値を共有するキーが複数ある場合は、名前の辞書順で先のものです。
  どのキーの生の値とも一致しないパーセントエンコードされた形、`application/x-www-form-urlencoded` の形、JSON エスケープされた形には、その形を生成するキーのうち辞書順で先のものの名前を使います。
  長い形から先に置き換えるため、短い secret が長い secret の一部だけを置換して壊すことはありません。
  数値の secret と数値として等しい JSON の数値は、そのまま残します。
  置き換えてしまうと、読み込んだ値とたまたま一致した件数や所要時間まで書き換わり、フィールドの型も変わってしまうからです。
  同じ数字の並びでも、テキストとして現れた場所では従来どおり置き換えられます。
  各 env file の値がそれぞれ対象になります。
  追跡済みファイルに仮の値があり、あとから読み込む未追跡ファイルに実際の値があるキーでは、step がどちらを読んでも両方の値が redact されます。
  もちろん限界もあります。
  4 文字未満の値は、`redact` で指定された値も含めて、どの形でも redact されません。
  system の trace id やそれを含む `traceparent` の値も、中に secret が現れても redact されません(「trace context とプログラムのログ」を参照)。
  redact の対象は、nukadoko が読み込んだ値、step が登録した値、および `redactFields` で指定されたフィールドの値だけです(後述)。
  step の result 内のほかのテキストから token を推測することはしません。
  また、`secrets.redact` で指定されていない、HEAD と一致する追跡済みの値は、これらすべての面に平文のまま届きます。
  agent 自身の会話ログも例外ではありません。
  `.gitignore` によって追跡/未追跡の境界が引かれた時代には会話ログは存在せず、「すでにリポジトリにある」という基準が会話ログを想定して作られたことは一度もありません。
  nukadoko が撮るスクリーンショット(scenario の最終スクリーンショット、一時停止のビュー)では、すべての frame について、ロードした secret をそのままの綴りでテキストに含む要素と、値に含む input や textarea を黒い四角で覆います。
  それらの要素が 5 秒以内に見つからない場合は、スクリーンショットを保存しません。
  複数の要素にまたがる secret、canvas に描かれた secret、画像内の secret、別の綴りの secret は覆われません。
  検索時には大文字と小文字を区別しないため、secret より少し広く覆うことがあります。
  Trace は redact されません。
  その中のスクリーンショットと DOM スナップショットにはページがそのまま残り、step が自分で保存したスクリーンショットも同様です。
  state ディレクトリは機密性の高い情報を含みます。
  **プログラムが実行中に発行する token**(token のレスポンスの OAuth `access_token`、テナント作成のレスポンスに含まれる token など)はどの env file にもないため、ここまでの仕組みでは redact されません。
  次の 2 つの宣言を使うと、nukadoko が値を認識した時点から secret として扱います。
  token を取得した step は、その値を登録します。
  TypeScript では `nukadoko` から import する `secret(name, value)`、Ruby では `Nukadoko.secret(name, value)` を呼び、値はそのまま返されます。
  その呼び出し以降は、どの面でもその値が前述のすべての綴りで `{{secret.NAME}}` に置き換わります。
  executor が 1 つの step に渡すものを何も必要としないため fixture ではなく import として提供されており、fixture、hook、補助関数からも呼べます。
  名前は英字、数字、アンダースコアだけで構成し、数字で始めてはいけません。
  文字列でない値や 4 文字未満の値は決して redact されず、対処済みに見える step が値を全 record に残してしまうことになるため、値を引用しないエラーで拒否します。
  config の `secrets.redactFields` には、`["access_token", "refresh_token"]` のような JSON のキーやフォームのフィールド名を並べます。
  http.jsonl に残るリクエストやレスポンスの本文で、それらのいずれかが文字列の値を含んでいた場合、その値も同様に run の secret に加わり、`{{secret.field:NAME}}` と記録されます。
  コロンはどの env のキーにも登録した名前にも含まれないため、どの config 項目によって作られた token かが一目で分かります。
  対象になるのは解析できたフィールドだけです。
  本文は、どの深さでも配列内でも JSON として読み込みます。
  JSON でなくフォーム形式(空白を含まず、`name=value` の組を `&` でつないだもの)の場合は、フォームのパラメータとして読み込みます。
  名前に触れているだけのテキストはフィールドとはみなしません。
  値が数値やオブジェクトのフィールドは対象外で、32 KiB を超える本文や nukadoko が最後まで読まなかった本文も解析しません。
  `password` のようなフィールドを Then が読むこともあるため、既定のリストは設けません。
  nukadoko が勝手にリストを決めてしまうと、プロジェクトの意図に反して redact してしまうからです。
  最初に設定するなら `access_token`、`refresh_token`、`id_token`、`client_secret`、`password` が推奨です。
  どちらの方法でも、登録された値はその呼び出しの残りの間ずっと secret として扱われます。
  対象は、run の残りのすべての step と scenario、後続の environment の pass、`nuka do` の 1 つの step、そして stderr です。
  値を知った step は record 作成時に自分のファイルをもう一度 redact するため、その token を含んでいたレスポンスの http.jsonl の行も `{{secret.NAME}}` になります。
  それより前の step のファイルは token が存在する前に確定した証跡であるため書き直さず、すでに出力された値はそのまま残ります。
  `--concurrency` では、worker がそれぞれの値を、system の `program.log` を出力する親プロセスへ渡します。
  親プロセスがその値を受け取る前にプログラムが出力した行には、元の値が残ります。
  `redactFields` のフィールドでも、4 文字未満の値は env file と同じく redact されません。
  `nuka check` は、空でない文字列以外の `redactFields` 項目を不正な config として拒否します。
  `nuka check` はキーの値を決して出力しません。
  警告は 2 種類あります。
  1 つ目の `secrets-redact-key-too-short` は、`secrets.redact` が短すぎて実際には redact されないキーを指定している場合です。
  2 つ目の `tracked-secret-looking-key` は、HEAD と一致する追跡済みの env file だけを対象に、キーの名前が secret らしく見えるのに `secrets.redact` に含まれていない場合です。
  名前が secret らしく見えるのは、`SECRET`、`PASSWORD`、`TOKEN`、`CREDENTIAL` のいずれかを含む場合と、`KEY` がアンダースコアで区切られた 1 つの語として現れる場合(`KEY`、`API_KEY`、`KEY_ID`、`PUBLIC_KEY_URL`)です。
  `KEYWORD`、`MAX_KEYS_PER_PAGE`、`APIKEY` のように文字列として含まれているだけの名前は、secret らしいとはみなしません。
  この検査は名前パターンによるヒューリスティックであり、使い道は警告を出すかどうかの判断だけです。
  これによって redact の対象が決まることは決してありません。
  名前が secret らしく見えても redact される範囲は広がらず、決めるのは git の分類(未追跡、ignore、HEAD と異なる追跡済みファイル、HEAD と一致する追跡済みファイル)と `secrets.redact` だけです。
  `nuka check` は、残りの 2 つの指摘も警告として報告します。
  `secrets-public-key-unknown` と `secrets-redact-key-unknown` は、`secrets.public` または `secrets.redact` が、設定されたどの envFile にも定義されていないキーを指定している場合です。

設定は `nukadoko.config.ts` に記述し、`defineConfig` を使います。
次の表は、受け付ける各キーの一覧です。
詳細な説明があるキーは、後続の段落または各機能の節で扱います。
nukadoko が読み取るのは、そのファイルの default export です。
default export がないファイルや default export が Promise のファイルは、そのファイルを示す `ConfigError` で拒否されます。
名前付き export は config として扱いません。
読み込まれるのはオブジェクトそのもので、`export default defineConfig({ ... })` も同じ形式です。
ファイルは `nuka` を実行したディレクトリから読み取り、親ディレクトリからは読み取りません。
`nukadoko.config.ts` も `nukadoko.config.mts` もないディレクトリでは、config を読むすべてのコマンドが、そのディレクトリと適用される既定値を示す 1 行を stderr に出力します。
`.git` のある最も近いディレクトリまでの親ディレクトリに config が存在するときは、そのファイルも現在のディレクトリからの相対パスで表示され、`nuka scaffold` は書き込みを拒否します。
そこに作成した step ファイルは、その config が読み取る対象ではないからです。
`nuka init` はファイルを新規作成するため、この行は出力しません。
`export default {}` は空の config であり、ファイルがないときと同じ既定値が適用されます。

| キー | 内容 |
| --- | --- |
| `featuresDir` | feature ファイルと step のコード。`nuka run` が無人で実行する集合(既定値は `features`。Cucumber と同じ構成) |
| `additionalFeatureDirs` | `nuka check` が語彙の結び付け対象に含める追加のディレクトリ。`featuresDir` 自体は広げない(既定値は `[]`。後述) |
| `envFiles` | すべての environment が読み込む env file。config の `program` 内の各 environment が独自のものを追記する(後述) |
| `stateDir` | nukadoko が実行時にファイルを出力するディレクトリ(既定値は `.nukadoko`。「State directory」を参照) |
| `retention` | Measurement の保持期間。`runs`(既定値 20)は丸ごと残す最新の run 数、`adHocDays`(既定値 7)はどの run にも属さない record の保持日数(「成果物」を参照) |
| `browserType` | `page` fixture が起動する Playwright のエンジン。`chromium`(既定値)、`firefox`、`webkit`(後述) |
| `browser` | Playwright 自身の `LaunchOptions`。選択したエンジンの `launch` にそのまま渡される(後述) |
| `browserContext` | Playwright 自身の `BrowserContextOptions`。`browser.newContext()` に渡される(後述) |
| `requestContext` | `request` fixture に対応する `newContext` のオプション(後述) |
| `showRequests` | 実験的。step が自身のプロセスから送るリクエストを、trace 対象のページに描画する(既定値は `false`。後述) |
| `judgedView` | ページを読む Then が、判定した読み取りの直後に開いている各ページのビューを残すかどうか(既定値は `true`。「ページが見せていたもの」を参照) |
| `secrets` | キーごとの redact の扱いを調整する `public`/`redact` のリストと、プログラムが発行する値を secret にする本文フィールドの `redactFields`(前述) |
| `parameterTypes` | カスタムの cucumber-expressions parameter type(後述) |
| `worldParameters` | compat の World が `parameters` として受け取るオブジェクト(既定値は `{}`。後述) |
| `fixtures` | ユーザー定義の fixture(「Fixtures」を参照) |
| `fixtureTimeout` | fixture インスタンスごとの setup/teardown の既定タイムアウト(ms)(「Fixtures」を参照) |
| `stepTimeout` | 型付き step の `run` に許す時間(ms、既定値 1,200,000。`defineStep({ timeout })` で上書きでき、compat step は対象外) |

`additionalFeatureDirs`(既定値は `[]`)は、`featuresDir` とは別の目的で使います。
`featuresDir` は無人で*実行される*集合です。
引数なしの `nuka run` はちょうどそのディレクトリだけを対象にし、このキーによって広がることはありません。
一方で `featuresDir` と `additionalFeatureDirs` を合わせた集合が、静的チェックで語彙を*結び付ける*対象です。
ある step の pattern が結び付けられているかどうかはプロジェクト全体の性質であり、今日の無人の run が何を実行するかの性質ではないため、引数なしの `nuka check` はこの広い集合を走査します。
そのため、取り込み済みの変更のための feature(「レビュー」を参照)は、`featuresDir` の外に置いておく限り `additionalFeatureDirs` に置きます。
`additionalFeatureDirs` にそのディレクトリを指定すれば、その feature が結び付ける step は `pattern-unbound` として報告されずに結び付け済みと数えられ、しかも無人実行の対象にはなりません。
プロダクトの中核の経路を表す feature は `featuresDir` へ移すため、ここへの追加は不要です。
ディスク上に存在しないエントリは config の誤りであり、空のスキャン結果として素通りさせるべきではないため、`nuka check` はエラー(`additional-feature-dir-missing`)として報告します。

この feature の走査では、`featuresDir` でも各 `additionalFeatureDirs` エントリでも `nuka run` に渡したディレクトリでも、どの深さでも `node_modules` と `.` で始まるディレクトリをスキップします。
step discovery も同じディレクトリをスキップします。
その配下にある `.feature` ファイルは `nuka check` にも `nuka run` にも含まれず、スキップしても通知はありません。

`browserType` は `page` fixture が起動する Playwright のエンジンを選択します。
値は `"chromium"`(既定値)、`"firefox"`、`"webkit"` のいずれかです。
`browser` の型である `LaunchOptions`(後述)にはエンジンを選ぶキー自体がないため、`browser` の中のフィールドではなく別キーとして設けています。
Playwright は渡されたオプションではなく、`chromium`/`firefox`/`webkit` のどの名前空間から `launch` を呼ぶかでエンジンを選びます。
エンジン選択キーを `browser` に混ぜると `LaunchOptions` にないキーを受け入れることになり、「Playwright の型をそのまま渡す」という `browser` の契約が壊れてしまいます。
firefox と webkit はそれぞれ専用のバイナリをインストールする必要があります(`npx playwright install firefox`/`webkit`)。
インストール済みかどうかは実際に起動してみないと分からないため、`nuka check` はこれについて何も報告しません。
バイナリがない場合は、Playwright 自身のエラーを握り潰したり言い換えたりせず、起動時にそのまま出力します。
`run.json` の scenario の `browser` フィールド(「実行」を参照)には、run が実際に起動したエンジンとバージョンが計測結果として記録されます。

`browser` は Playwright 自身の `LaunchOptions` 型をそのまま受け取ります。
zod は「オブジェクトかどうか」以上の再バリデーションは行いません。
型が `defineConfig` から提供されるため、`nukadoko.config.ts` のほかの箇所と同じく `tsc` が typo を検出します。
Playwright のオプションを zod で列挙し直すと、Playwright がオプションを追加するたびに追随が必要になり、追随が追いつくまで本来使えるオプションを config で使えなくなってしまいます。
`browser` は、前述の `browserType` で選ばれたエンジンの `launch` にそのまま渡されます。
省略した場合は、Playwright の既定値(`headless: true`)が適用されます。
`newContext` の `viewport` のようなオプションは別の Playwright 型に属するため、`browser` キーでは受け付けません(後述の `browserContext`/`requestContext` を参照)。

`browserContext` と `requestContext` は、`browser` の `launch` に対応する `newContext` 側のキーです。
`browser.newContext()`(step の bag が `page` を指定すると構築されます)と `playwrightRequest.newContext()`(step の bag が `request` を指定すると構築されます)は別の Playwright 呼び出しでオプションの型も異なるため、1 つの共有キーではなくそれぞれ専用のキーにしています。
`browser` と同じく「Playwright 自身の型に委ねる」方針なので、`ignoreHTTPSErrors` のようなオプションにもそのまま設定できます。
自己署名証明書を使うローカル接続先では、これまでどちらの fixture にも設定手段がありませんでした。
config の `program` の `serve` か `url` から決まる system の URL が base URL の唯一の出所であり、2 つ目の出所があると食い違い得るため、どちらのキーでも `baseURL` を黙って無視せず、理由を示したエラーで拒否します。
`storageState` はそのまま Playwright に渡されるため、ログイン状態のファイルを使うプロジェクトはここで指定します。

`showRequests` は実験的な機能で、既定値は `false` です。
step が自身のプロセスから送るリクエスト(`request` fixture、`fetch`、`node:http`)にはページがないため、trace viewer の画面はその横で空白になり、API を呼ぶだけの step には trace 自体が作られません。
`showRequests: true` にすると、nukadoko はそうしたリクエストを 1 つずつ専用のページに描画し、そのページを trace します。
ページは step から届かない browser context に開きます。
リクエストごとに `POST /notes → 201` のような名前の trace グループが作られ、送信した本文と受信した本文が画面に表示されます。
ページに出力するのは redact 済みの http.jsonl の行そのものなので、http.jsonl にない値が表に出ることはありません。
trace は step の `trace.zip` の隣に `requests.zip`(hook では `<chunk>-requests.zip`)として保存され、`evidence.requests_trace` に載ります。
その操作はページを描画するためのものであり step 自身の操作ではないため、step record の `actions` には入りません。
page のリクエストはすでに画面に描画されているため、ここには描画しません。
ページは scenario のブラウザに開き、まだどの step もブラウザを起動していなければ最初のリクエスト時に起動します。
そのため `browserType` に対応するバイナリのインストールが必要です。
描画できない場合は、run が `show-requests-failed` で 1 回だけ警告し、どの step もこの機能がないときと同じように実行されます。

`parameterTypes` のエントリは、カスタムの cucumber-expressions parameter type を `{ name, regexp, transformer? }` の形式で登録します。
たとえば `{ name: "negation", regexp: /( not)?/, transformer: (s) => s === " not" }` を登録すると、`will{negated:negation} return` という pattern を素の `z.boolean()` の args キーに結び付けられます。
nukadoko には登録用の support ファイルという形式がなく、version probe が関数であるのと同じ理由で、すでに実行可能な TypeScript である config に置きます。
`{int}` の意味をプロジェクトごとに再定義できてしまうと同じ pattern の意味が静かに変わってしまうため、名前は組み込み型と衝突してはいけません。
transformer は型強制を行います。
その `this` は該当 scenario の World で、Promise を返した場合は step 実行前に await されます。
契約であり続けるのはあくまで args の schema です。

`worldParameters` は、compat の World のコンストラクタが `parameters` として受け取り、glue が `this.parameters` として参照するオブジェクトです。
cucumber-js では、同じオブジェクトを設定ファイルか `--world-parameters` から渡していました。
既定値は `{}` です。
キーの横にコマンドラインフラグも置くと 1 つのオブジェクトに 2 つの出所が生まれて食い違い得るため、設定場所は config だけにしています。
値はプレーンなオブジェクトでなければなりません。
配列、文字列、`null` は、step が欠落として読んでしまう空のオブジェクトにはせず、config エラーとして拒否します。

environment は config の `program` 内の `environments` のエントリです(「テスト対象のプログラム」を参照)。
プログラム自身のフィールドに加えて、`envFiles`、`policy: "read-only"`、`version: () => string | Promise<string>` を定義できます。
environment の `envFiles` は config の `envFiles` のあとに追記され、あとのファイルが優先されます(dotenv のユーザーになじみのある、共通設定と上書きの重ね方です)。
ディスク上にないパスは何も寄与しません。
`nuka check` は config 側の欠損を `env-file-missing` で、environment 自身のリストにある欠損を `environment-env-file-missing` で警告します。
存在していても読めないパス、またはディレクトリになっているパスは setup を止めます。
拒否コードは `env-file-unreadable` で、`nuka check`、`nuka run`(`--no-check` の有無を問わず)、`nuka do` のいずれでも exit 2 になり、設定されたパスと errno が示されます。
同じ読み取り処理で `env` fixture と secret の集合の両方を構築するため、ファイルがロードされたかどうかは両者で必ず一致します。
`policy`、`version`、`conditions` は environment ごとにしか定義できません。
`--env` を付けない `nuka do` は `default` という名前の environment を使い、このエントリは定義がなくても構いません。
どの environment も `conditions` を宣言していないときの、`--env` なしの `nuka run` も同様です(「断定」を参照)。
それでも `default` というエントリを定義でき、そこに `policy: "read-only"` を設定すれば、`--env` なしで実行した `nuka do` の書き込みを防げます。
一方で明示的に指定した environment は、存在を主張することになるため、定義されていなければなりません。
`version` の probe を関数にしているのは、URL と jsonPath の DSL より実行可能な TypeScript の config で直接書くほうが自然だからです。
ツールは実行ごとに 1 回、10 秒の上限でこれを呼び出し、throw やタイムアウトが起きても失われるのは `target_version` だけで、実行自体は失敗しません。

env file は `KEY=VALUE` 形式のテキストです。
`env` fixture と secret set の両方が同じパーサで読み取ります。
コメント、引用符、バックスラッシュのエスケープ、複数行にまたがる値は、dotenv の既定のパーサに従います。
区切り文字は `=` だけで、`:` は区切り文字ではありません。
改行コードは LF、CRLF、または単独の CR に対応します。
値が複数行にまたがる場合、元のファイルの改行コードにかかわらず、値の中の改行は LF になります。
空行は無視されます。
空白以外の最初の文字が `#` の行はコメントです。
`export` のあとに空白が続く場合は、省略可能な接頭辞として扱います。
最初の `=` がキーと値を分け、その前後の空白は取り除きます。
キーは `=` より前に残った文字列で、空にすることはできませんが、ASCII の英字に限定されません。
同じキーがあとの行で再び現れると、前の値を置き換えます。
`$NAME` は展開しません。
引用符で囲まない値は、行末か `#` までです。
この `#` は直前に空白がなくてもコメント開始とみなされます。
値の前後の空白は取り除き、値の中に `=` が含まれていても構いません。
二重引用符、一重引用符、バッククォートで囲んだ値は複数行にまたがれます。
閉じ引用符の直前のバックスラッシュは、その引用符を値の中に残します。
閉じ引用符のあと行末までは空白か `#` のコメントしか置けず、それ以外が続く場合は引用符も含めて囲みのないテキストとして読み取ります。
二重引用符の中では `\n` が改行、`\r` が復帰になります。
その直前のバックスラッシュに特別な意味はないため、`\\n` はバックスラッシュと改行になります。
一重引用符とバッククォートの中ではエスケープを展開しません。
閉じない引用符はその行の通常の文字として扱い、引用符自体も値に残して次の行は別の行として読み取ります。
空行でもコメントでもなく、代入の一部でもない行は読み飛ばします。
`nuka check` はそれを警告 `env-file-skipped-line` として報告します。
行のテキストは secret の可能性があるため、報告にはファイル名と行番号だけを示し、テキスト自体は含めません。
実行時には、読み取れた代入がそのまま読み込まれます。

`envFiles` と `fixtures` を設定する例です。
environment は config の `program` に置きます(「テスト対象のプログラム」を参照)。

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

nukadoko が実行時に出力するファイルはすべて `.nukadoko/` 配下に置かれ(`init` によって gitignore されます)、コミット対象ではありません。
データは measurement と export の 2 種類に分かれます(「成果物」を参照)。

- `runs/<run_id>/`(`nuka run` の呼び出しごとに 1 つのディレクトリ)。
  その run で計測した内容がすべて収まります。
  CI は run ごとに 1 つのディレクトリをアップロードし、retention と `clean` も 1 つのディレクトリ単位で削除します(「成果物」を参照)。
  - run の結果である `run.json` と、run サマリである `summary.md`(「Records」を参照)。
    加えて、run が parse したすべての feature ファイルの本文を収めた `sources.json` も置かれるため、`nuka report` はこのディレクトリだけで run を描画できます。
  - `steps/<id>/`。
    step record ごとに 1 つのディレクトリで、record の JSON とその evidence ファイル(`trace.zip`、スクリーンショット、`http.jsonl`)を置きます。
  - `scenarios/<id>/`。
    独自の evidence を出力した scenario の実行ごとに 1 つのディレクトリで、scenario の最終スクリーンショットと、ブラウザに触れた Before/After/AfterStep の hook 呼び出しごとの trace チャンクを置きます。
    個別の `steps/<id>/` を共有することのない step とは異なり、複数の hook が 1 つのディレクトリを共有し得るため、各呼び出しに一意な名前(`hook-before-0.zip`、`hook-after_step-1-2.zip` など)を付けます。
    Playwright のテストごとの `test-results/` という規約を 1 階層上に当てはめた構成です。
    各 step の trace は個々の `steps/<id>/` 配下に置かれるため、scenario 全体をまたぐ `trace.zip` はここにはありません(「実行」を参照)。
    これらのファイルを何も出力しなかった scenario はディレクトリを残さず、`run.json` 内のエントリがそのまま record になります。
  - `exports`。
    `nuka report` がその run について state ディレクトリ配下に出力したすべてのファイル(Allure の result、container、attachment、および `--out` でそこへ出力した messages ストリームやサマリ)を、ルートからの相対パスで 1 行に 1 つ列挙したファイルです。
    この一覧があることで、run の export 出力も run と一緒に削除でき、同じ run を描画し直すときにも置き換えられます。
    状態や時刻は `run.json` 側にあり、このファイルには含めません。
  - `nuka run --step` のときは `pauses/<n>/` と `answers/<n>.json`。
    `pauses/<n>/` には一時停止 n での開いているページのビューと、walk の待機中にページが送信した `http.jsonl` が置かれます。
    `answers/<n>.json` は、`nuka step` が一時停止 n に対して出力した答えです(「人と一緒の walk」を参照)。
- `do/<id>/`。
  `nuka do` の step record ごとに作られる、run の `steps/<id>/` と同じ形式のディレクトリです。
  `nuka do` の呼び出しはどの run にも属さないため、run ディレクトリとは別の場所に置かれます。
- `walk.json`、`walk.lock/<n>`、`walks-reported/<n>`。
  最新の walk の状態、どの run が walk を保持しているか、および `nuka step` の呼び出しが終了を表示した各 walk の記録です(「人と一緒の walk」を参照)。
  これらは measurement でも export でもなく、次の walk で置き換えられ、合わせて walk の番号を決めます。
- `export/allure-results/`。
  `nuka report --format allure` の既定の出力先です。
  run のファイルは run と一緒に削除されるため、ここに残るのは多くても `runs/` にある run の分までです(「成果物」を参照)。
  新しい Allure launch を作りたいときは削除して構いません。
  Allure 自身の CLI は存在しないディレクトリでは起動を拒否しますが、空のディレクトリなら受け付けるため、`init --allure` もこれを空で作成します。
  これにより、最初の描画より前から `allure watch` を起動しておけます。

日常的な削除は retention が担い、`nuka run` が毎回の終了時に自動で適用します(「成果物」を参照)。
`nuka clean [--dry-run] [--json]` は、2 種類のデータを一度に削除するコマンドです。
すべての run ディレクトリ、すべての `do/` の record、run の exports マニフェストに記載された `export/` 配下のファイル、そして `export/allure-results/` の中身を削除します。
実行中の walk の run ディレクトリは、その run がまだそこに出力しており `nuka step` がそこを通じて答えるため残します。
残したことは note の `walk-run-kept`(`--json` の計画では `kept`)で通知されます。
walk の開始処理中は、walk.json に名前が載る前にディレクトリを作成している可能性があるため、`run.json` がない run ディレクトリをすべて残します。
`walk.json`、`walk.lock/`、`walks-reported/` は決して削除しません。
Allure の history ファイル、`allure generate` のレポート、人が置いたファイルなど、`export/` のそれ以外のエントリはそのまま残ります。
nukadoko が削除するのは自分が出力したファイルだけです。
run がファイル一覧を残すようになる前に出力された `allure-results/` を削除するのもこのコマンドの役割で、retention はそこには一切触れません。
以前のリリースが state ディレクトリ配下に出力し、現在はどのコードも読まない `cache/` と `records/` のディレクトリも、一覧に出して削除します。
`cache/sessions/` には、各 session のブラウザの storage state が cookie も含めて保存されていました。
`--json` の計画では、これらを `legacy` に挙げます。
state ディレクトリの外へ `--out` で出力したレポートは呼び出し側のファイルなので、`nuka clean` は読みも削除もしません。
run ディレクトリを削除したあとは、`runs/` 配下にあった git worktree の登録も解除します。
自身の tree を取り除く前に中断された `nuka run --base` が残した base の tree です。
もともと存在していた results ディレクトリは空の状態で作り直すため、そこを参照している `allure watch` が見失うことはありません。
空の results ディレクトリは一覧に出ないため、clean 直後の再実行では `ok: nothing to clean` が表示されます。
もともと存在していなかった results ディレクトリは作成しません。
カテゴリを問わず決して触れないファイルが 1 つあります。
`export/allure-history.jsonl` は `export/allure-results/` の中ではなく隣に置かれ、`.nukadoko/` 配下の成果物の中で唯一、再実行では作り直せないものです。

リポジトリには、feature ファイルと型付き step という耐久性のある成果物を置きます。

## レビュー

変更が受け入れ基準を満たすかどうかは人が決めます。
nukadoko はその人に 2 つの読み物を渡します。
feature ファイルと run サマリです(「Records」の run サマリの説明を参照)。
feature は、何が合意されたかをレビュアー自身の言葉で述べます。
run はその証跡であり、サマリはその証跡の内容を示します。
これらの scenario がこのコミットで、この条件のもとで、この計測とともに実行されたことです。
`nuka run --base <ref>` を付けた場合は、基点からどの受け入れ基準が変わっていないか、変わったか、新しいか、消えたかも示します。
さらに、新しい受け入れ基準や変わった受け入れ基準のそれぞれが基点のコードに対して Then で失敗したかどうか、そして step が変わったときに変わっていない各受け入れ基準が基点の step のもとでも引き続き通ったかどうかを示します(「断定」を参照)。
nukadoko が行うのはこの主張だけです。
誰が承認するかは決めず、承認も記録しません。
承認をどこに記録するかはチームのプロセスであり、nukadoko の範囲外です。
pull request のレビュー、変更チケット、監査ログのいずれからも、サマリに記載されたコミットと run id でその run を参照できます。
その後の変更は、独自の表を備えた新しい run として現れます。

green の run は「この scenario はコミット X で通った」という過去形の主張です。
サマリにもその形で記されます。
記録されるのは、コミット、作業ツリーに未コミットの変更があったかどうか、environment、ブラウザ、時刻です。
そのコミットより後のソフトウェアについては何も主張しません。
このように範囲を限定することで、要求トレーサビリティマトリクスの劣化を防ぎます。
マトリクスは現在のシステムを記述すると主張するため、変更のたびに実態とずれていきます。

チケットへのリンク欄も要りません。
tag と `Feature:` の下の自由な説明文に、チケットの id、URL、レビュアー自身の言葉による基準を記載すれば、差分にそのすべてが現れます。
nukadoko にはチケットという概念がありません。
計画のサブシステムや推論の欄もありません。
feature ファイルとそれに結び付いた型付き step が、何をすれば基準を証明したことになるかを示します。
scenario が基準を表しているかどうかは、レビュアーが pull request のレビューの中で判断します。

変更が取り込まれた後、プロジェクト側で feature の今後の役割を選びます。
ほとんどの受け入れ基準は、依頼された変更を記述します。
その変更が取り込まれた後は、再実行して確かめるべき主張は残っていません。
そうした feature は `featuresDir` の外に置いたまま `additionalFeatureDirs` に列挙できます(「Environment、secret」を参照)。
こうしておくと、静的チェックでは step の結び付きを確認し続けながら、自動実行の対象からは外せます。
削除してもかまいません。
製品における継続的な経路を記述する scenario もあります。
そうした feature は `featuresDir` に移しておけば、`nuka run` が以後のすべてのコミットで実行対象に含めます。

### 受け入れループ

agent は、チケットの受け入れ基準に対して次の手順を実行します。

1. `nuka steps --json` で語彙を確認し、関連しそうな step の契約を `nuka describe <step>` で読みます。
2. 操作が足りないときは `nuka scaffold <name>` で作成して実装し、step record が期待どおりになるまで `nuka do` で単体実行します。
   feature を先に書いた場合は、`nuka scaffold --feature <file>` を実行すると、step が一致しない行ごとに stub が 1 つ生成されます。
3. feature を書きます。
   tag と `Feature:` の下の説明文には、チケットの id とレビュアーの言葉による基準を記載します。
   scenario は、その基準を語彙に翻訳したものです。
4. 実行する前に `nuka check <feature>` を実行し、未定義の step、pattern と schema の不一致、実行を伴う step に結び付いた Then がないか確認します。
   feature を置いたディレクトリが `additionalFeatureDirs` に列挙されていない場合は、パスを明示的に渡してください。
   引数なしの `nuka check` は `featuresDir` と `additionalFeatureDirs` を走査するため、`featuresDir` の外に意図的に置いてどこにも記載していない feature には届かないためです。
5. green になるまで `nuka run <feature>` を実行します。
   デバッグ中は `<feature>:<line>` を指定した実行でかまいません。
   その場合、run サマリには選択した scenario だけが含まれます。
6. pull request などで、変更をレビューに出します。
   CI が feature を実行し、run サマリをその横に公開します(`docs/ci.ja.md` を参照)。
   `--base <base>` には変更の基点を指定します。
7. 人が feature とサマリを読みます。
   run が証跡です。
   承認をどこに記録するかはチームのプロセスに委ねられます。
   サマリ冒頭の表には、受け入れ基準ごとに基点からの変化が示されます。
   また、その振る舞いのない system で失敗を確認できたか(`proven`)、通過したことだけを示すか(`held`)、どちらでもないか(`unproven`)を示し、変わっていない基準が今も同じ意味を保っているか(保っていない場合は `moved`)を示します(「断定」を参照)。

実際の作業は手順 1 から 4 に集中します。
新しく追加した型付き step と feature は、通常のレビュー対象になります。
手順 5 と 6 は機械的です。
手順 7 が、nukadoko が人に委ねる唯一の判断です。
scenario がチケットで求められた内容を表しているかどうか、そしてサマリが示す run が証跡として有効な実行かどうかを判断します。

このループは受け入れ基準から始まります。
探索はこのループの手順 3 で合流します。
`nuka do` の一連の呼び出しを実行した agent は、各 step とその args を知っているので、keyword と主張も含めて scenario を書きます。
その後 `nuka check` が、何かを実行する前に各行を語彙と照合します。

## Allure results

`nuka report --format allure` は、終了した 1 つの run について、scenario の実行ごとに 1 つの Allure test result を出力します。
読み取るのは run ディレクトリ内のファイルだけです。
具体的には run.json、step record、そして run が parse した feature の本文である `sources.json` です。
そのため、CI のマシンから持ち出した run ディレクトリであっても、実行したプロジェクトにある run ディレクトリと同じ result を生成できます。
そうしたディレクトリは信頼できない入力として扱うため、record に記載されたパスは symlink も含めて解決し、run ディレクトリ内に収まる場合のみ読み取ります。
プロジェクト自身の run でも読める範囲は広がりません。
state ディレクトリにコピーしたディレクトリも自身の run として扱われるためであり、`nuka run` が記録するファイルはすべて run ディレクトリ内に置かれます。
report が直接開くファイル(run.json、`sources.json`、各 step の `record.json`、run の exports manifest)も実パスで同じ規則に従うため、中の symlink をたどって外に出ることはありません。
`<stateDir>/runs/` 配下の run ディレクトリが symlink の場合は、`run-invalid` で拒否します。
ここまでの確認はすべて run ディレクトリを基点にしているためです。
`runs/` の外のパスで指定した run ディレクトリは呼び出し側の選択とみなし、その実体を基点にします。
外に出るパスは読まず、`report-incomplete` の所見として報告され、そのファイルが result や messages ストリームに入ることはありません。
report は `run_id` をパスに連結するため、`nuka run` が生成する 1 つのパス要素(`run-YYYYMMDD-HHMMSS-xxxx`)ではない `run_id` が記載された run.json は `run-invalid` で拒否します。
3 つの形式のいずれかが読み取るフィールドが欠けている、null である、あるいは型が異なる run.json も、同様に `run-invalid` で拒否します。
この検査は 3 つの形式が読み取る項目をすべて網羅しているため、どの形式でも推測でフィールドを読む事態は起きません。
result には Allure 2 のファイル形式を使用するため、Allure 2 と Allure 3 の両方で読み取れます。
nukadoko は HTML をレンダリングしません。

`nuka run` は Allure の result を生成しません。
nukadoko を単体テストと並べて実行するプロジェクトの多くは Allure レポートを読まないため、run ごとに生成していた頃は、誰にも読まれない export ファイルが十数個残っていました。
run の後に描き出す設計にすれば、何も再実行せずに、1 つの run を別の形式や別のディレクトリへ描き直すこともできます。

result の出力先は `.nukadoko/export/allure-results/`、または `--out` で指定したディレクトリです。
相対パスの `--out` はプロジェクトルートを基準に解決し、絶対パスはそのまま使います。
`--out` までの途中に存在しないディレクトリは、呼び出し側がそのパスを指定しているため作成します。
それ以外のものがパスを塞いでいれば、run を読み取る前に `report-out-invalid` で拒否します。
具体的には、Markdown や messages のファイルを出力する場所にあるディレクトリ、Allure のディレクトリを作成する場所にあるファイル、FIFO などの特殊ファイル、リンク先のないシンボリックリンク、通常ファイルの下のパスです。
export ディレクトリの `allure-history.jsonl` も、大文字小文字を問わず、そのディレクトリへのリンク経由であっても拒否します。
上書きすると履歴が失われ、元に戻せなくなるためです。
Markdown や messages のファイルについて、読み取り専用ディレクトリの下や `/proc` の下などファイルシステム上の理由で書き込めない場合も、同じコードに返されたエラーコード(`ENOENT` や `EACCES` など)を添えて拒否します。
Allure のディレクトリに書き込めない場合は、result を 1 ファイルずつ出力するため `report-incomplete` になります。
拒否メッセージには、`--out` の値を入力されたとおりに記載し、`--out` がなければ既定の Allure ディレクトリを記載します。
run ディレクトリを省略した `nuka report` は最新の run を描き出し、引数で指定すればその run を描き出します。
その run がこのプロジェクトの run であれば、`<stateDir>/export/` 配下に出力した各ファイルはその run の exports manifest に記録され、retention によって run と一緒に削除されます。
同じ run を同じディレクトリに描き直すときは、前回その run を描き出した際に出力したファイルと manifest 上の該当行を先に削除します。
そのため、ディレクトリには各 scenario が 1 つずつ残り、manifest にも各ファイルが 1 度だけ記録されます。
result、container、attachment の名前はランダムではなく、run id、scenario record、environment から決定論的に決まります。
そのため、同じ run を 2 回目以降に描き出すと、出力先がどこであっても 1 回目を上書きします。
state ディレクトリの外にある `--out` のディレクトリでも、既定のディレクトリへ描き出したコピーの run でも同じです。
別の run を描き出すと、既存の result の隣に追加されます。
2 つの run を 1 つの Allure launch とみなすか 2 つとみなすかは、呼び出し側が決めます。
`nuka clean` は `.nukadoko/export/allure-results/` を空にします。
state ディレクトリの外に `--out` で出力したディレクトリを削除するのは呼び出し側の役割です。
`categories.json` と `environment.properties` は、描き出すたびに生成されます。
`nuka init --allure` は既定のディレクトリを作成するため、最初の描き出しより前に `allure watch` を開始できます。

描き出しでは、読めたものを出力し、出力できなかったものを一覧で示します。
読めなかった、対応づけられなかった、または出力できなかった scenario、step record、attachment は、すべて severity が `failed` の `report-incomplete` 所見になり、report は終了コード 1 で終了します。
そのため、公開用スクリプトが一部だけの出力を run 全体だと取り違えることはありません。
attachment が 1 つ欠けても失われるのはその attachment だけで、result の残りは出力されます。
run が記録した step record がディレクトリに残っていない step は `broken` になり、その record と run.json 上の step の状態を示すメッセージが付きます。
そのような step を含む passed の scenario も `broken` になります。
詳細のない passed の result は完全なものに見えてしまうためです。
messages ストリームでは、同じ step は `UNKNOWN` になります。
`nuka report` がディレクトリの隣に表示する数値は、出力した result の件数です。

各 result は pickle の名前を使い、Gherkin の step を `steps[]` に格納します。
step 名は Gherkin keyword と AST 上の空白を保ち、`And` も正規化しません。
各 step entry には status、時間、parameter、attachment、宣言された log、call、計測された子タイムラインが保持されます。

result には次の label と path が設定されます。

- `feature` label には Feature 名が入ります。
- `package` label には、プロジェクト名と feature の path をドットで区切った値が入ります。
- pickle が継承した各 tag は、次の 2 つの形式を除いて、`@` を保った `tag` label になります。
  `@allure.label.<name>:<value>` という tag は、その値を伴う `<name>` label になります。
  `@allure.id:<value>` という tag は、その値を伴う `ALLURE_ID` label になります。
  どちらの形式も `:` の代わりに `=` を受け付け、`tag` label にはなりません。
- scenario result は、宣言されたすべての label と link を受け取ります。
- `titlePath` には、プロジェクト名、feature のディレクトリ要素、Feature 名が入ります。
- `parentSuite` と `suite` は未設定のままにします。
  この階層が必要な場合は、宣言された label を使って suite label を追加できます。

`fullName` は `{project}:{feature path}#{scenario name}` です。
SDK は `fullName` から `testCaseId` を導出します。
`historyId` は、`fullName`、`testCaseId`、および scenario result に含まれる `excluded` でないすべての parameter から計算される決定的なハッシュです。
scenario 自体の名前は独立した hidden parameter にしません。
`fullName` を通じてすでに `historyId` に含まれているためです。
identity のためにすべての scenario result に含める唯一の hidden parameter は `nukadoko.scenario.steps` で、その scenario に含まれるすべての step のテキストを順番に連結した値です。
`excluded: true` ではなく `mode: "hidden"` にしているのは意図的です。
Allure はハッシュ計算の前に `excluded` な parameter を落としてしまうため、それでは本来の目的が果たせなくなるからです。
`hidden` は parameter を UI から隠すだけです。
Scenario Outline の行は Examples の各セルを可視 parameter として追加し、これも `historyId` の計算に含まれます。
可視セルは以前の隠された行 parameter を置き換え、行同士を区別します。
result には、run の表におけるその行の断定である `verdict` を `excluded` の parameter として、セルの役割である `role` を label として設定します(「断定」を参照)。
対照の result の名前は `<scenario> (control)` です。
`fullName` には元の名前だけを残すため、履歴が分かれることはありません。
失敗した対照は、設計どおりの実行結果として `failed` と表示されます。
その失敗こそがその行を証明するものであり、`verdict` に run がそう読み取った結果が記録されます。
run ごとに変化する断定は 1 つのテストの結果が変わるだけなので、`historyId` には含めません。
CI のジョブでゲートにするのは `nuka run` の終了コードであり(対照が赤にすることはありません)、Allure の result ではありません。

2 つの scenario が Gherkin の名前を共有する場合があります(典型的には 1 つの Scenario Outline の 2 つの行です)。
ハッシュへの入力がそれ以上なければ、両方が同じ `historyId` になり、2 つ目が 1 つ目の scenario の history に入ってしまいます。
通常の scenario では `nukadoko.scenario.steps` が、Outline の行では各行の Examples セルがこの隙間を埋めます。
どちらでも区別できないのは、名前とすべての step のテキストが同じで、区別する Examples の行もない 2 つの scenario です。
この組み合わせは意図的に区別しないままにしています。
誤った紐づけは紐づけがないことより悪いため、この identity では確実に判別できる以上の推測をしません。

この identity によって、通常の scenario の history は構造変更の前後でも維持されます。
Scenario Outline の行は可視 parameter によって identity が変わるため、変更後に 1 回だけ新しい history が始まります。
`nuka report` は TestOps の移行用フィールド `_fallbackTestCaseId` を出力しません。

step entry には run をまたいで残る identity がありません。
Allure の step-result モデルには、identity を保存できる `labels`、`links`、`historyId` のフィールドがないためです。
この設計に落ち着く前に identity を計算する方法が 4 通り試されましたが、どれも別の 2 つの step を同じものとして誤って紐づけてしまいました。
step のテキスト同士が衝突することがあり(2 つの step がまったく同じ文言になる場合があります)、位置(index や行番号)は feature ファイルの前方が編集されるたびにずれます。
出現回数を数える方法では、挿入された重複を元の step と区別できません。
行番号ベースの方式では、この失敗の起こり方がはっきり現れました。
feature ファイルの冒頭にコメント行を 1 行足しただけで、すべての step が隣の step の history を静かに乗っ取ってしまい、出力のどこにもその手がかりは残っていませんでした。
誤った紐づけは紐づけがないことより悪く、試した方式がすべて誤った紐づけを生んだため、step entry には一切 identity を与えません。
1 つの scenario result の中にネストされた 1 項目としてのみ扱います。

scenario の history を表示するには `historyPath` の設定が必要です。
この設定は nukadoko ではなく、Allure 3 を設定する `allurerc.mjs` に記述します。
この設定がないと、scenario の `historyId` が安定していても、Allure 3 は `generate`、`watch`、`report` の history を構築しません。
identity が完全に安定していて `historyPath` がないプロジェクトでは、trend も regressed/fixed の遷移も flaky の検出も表示されず、レポート上のどこにも設定キーの欠落を示す案内が出ません。
`nuka init --allure` は生成する `allurerc.mjs` にこの設定を無条件で含め、`.nukadoko/export/allure-history.jsonl` を指すようにします。
使い捨ての `allure-results/` ディレクトリの中ではなくその隣に配置されるため、run ごとに result を消去しても履歴は失われません。
[`examples/allure/allurerc.mjs`](https://github.com/meganemura/nukadoko/blob/main/typescript/examples/allure/allurerc.mjs) にも、`nuka init` を使わないプロジェクト向けに同じフィールドが含まれています。
なお、`historyPath` を設定しても step entry の history が表示されるようにはなりません。
step entry にはそもそも history を構築するための identity がないためです。

既存のスイートを nukadoko に移行するチームは、Allure の history、trend、リトライの追跡を新しく始めます。
以前のツールは別の `historyId` の計算式で history を作っており、nukadoko は意図的にそれを再利用しません。
compat の扉は nukadoko に移行するためのものであり、そこにとどまるためのものではありません。
nukadoko へ移行した後は、nukadoko 自身の run から scenario の history が新しく積み上がっていきます。

step entry には trace、HTTP log、MCP log、バリデーション済み result、`record.json`、宣言された attachment が含まれます。
Data table は `Data table` という名前の CSV attachment になります。
Doc string は text attachment になり、allure-cucumberjs が省く内容も保持します。
Examples table は `Examples` という名前の scenario attachment になります。
`final.png` などの scenario evidence は scenario result に直接添付されます。
claim step の `judged_view`(「ページが見せていたもの」を参照)は、その step entry に添付されます。
各スクリーンショットは `judged view`、各 ARIA スナップショットは `judged view ARIA`(`text/plain`)という名前になり、複数のページが開いていた場合は `judged view (page 1 of aki)` のように丸括弧でページを示します。
そのため、読み手が開いた step には claim を判定したときのページが表示され、scenario result には scenario が終わったときのページが表示されます。

step record のある各 step entry には、合否を問わず、完全な record が `record.json` として添付されます。
ディスクに記録されたのと同じオブジェクトであり、すでに redact 済みのため、ここで改めて redact することはありません。
フィールドごとに分解せず丸ごと添付しているのは意図的です。
後から `record.json` にフィールドが増えても、対応づけを変更せずにレポートへそのまま届くようにするためです。
この節のほかの箇所で個別にマップしているフィールドも残します。
1 つの事実を知りたいだけの読み手が、毎回 attachment を開かずに済むようにするためです。
`record.json` は、個別のマッピングが用意されていない場合でもレポートの完全性を保つための受け皿です。

宣言された attachment には `declared:` という接頭辞が名前につきます。
すべてが同じ result ファイルに収まったとき、この接頭辞こそが provenance(nukadoko によって計測されたのか、step によって自己申告されたのか)を確認できる唯一の目印です。

宣言された log、計測されたタイムラインの項目、part の call は、Gherkin step の下に子 step として現れます。

step entry は `sections`、`polls`、`actions` を 1 本のネストされた子 step タイムラインにまとめます(「Records」を参照)。
これらは `at` の昇順でマージされます。
同じミリ秒に複数の項目が重なった場合は、`sections`、`polls`、`actions` という固定の順序を保ちます。
同じ step record を読み直すたびに順序が入れ替わって差分が読みにくくなるのを防ぐためです。
section は、自身のラベルを名前にした幅ゼロのマーカーとしてレンダリングされます。
poll は開始時点から `waited_ms` 後までの幅になり、名前は `<description> (<attempts> attempts)` です。
所要時間だけでは、1 回の試行で解決した待ちと 40 回かかった待ちを見分けられず、試行回数は名前でしか表現できない情報だからです。
poll の成否によって子 step の status が決まります。
`resolved` は passed、`timed_out` は failed(待っていた条件が満たされず、step の契約が成り立たなかった状態)、`failed` は broken(待機対象とは無関係に poll のコールバック自身が例外を投げた状態)です。
action は開始時点から `ms` 後までの幅になり、名前は `method` に、呼び出しに含まれていれば `selector` か `url` を添えたものになります(例: `goto /orders`)。
`expect` の呼び出しだけは代わりに matcher と対象を名前にします(例: `expect #late to.be.visible`)。
否定された assertion では `not` が組み込まれます。
対象が `url` から自明な `goto` と違い、`expect` の matcher と対象はどちらも `method` だけでは分からないためです。
`ms` も `timeout_ms` も名前には入れません。
`ms` は子 step の幅としてすでに見えており、`page_events` の件数を step 名に入れないのと同じ理由です。
`timeout_ms` は attachment の `record.json` にだけ残します。
`actions` が 100 件で切り詰められていた場合(「Records」の `truncated.actions` を参照)、タイムラインの末尾に幅ゼロで passed の子 step を 1 つ追加し、切り詰めの事実を示します(例: `... 4113 more actions not shown`)。
タイムラインだけを見た読み手が、切り詰められたリストを全体だと取り違えないようにするためです。
親 step entry の start/stop の範囲にクランプすることはありません。
その範囲の外に出たタイムラインの項目も実際に起きたことであり、隠すと読めなくなるだけで事実が消えるわけではないからです。

claim は assertion であり、Allure で assertion を表す単位は独自の status を伴う step です。
そのため、claim step の各 claim は、タイムラインの後に置かれる幅ゼロの子 step 1 つになります(「Claims」を参照)。
名前は run サマリが出力するのと同じ文言による claim の行です(例: `0 (from:run-tally@16.exitCode) equal 0 (sentence:code) held`)。
status は、claim が成り立ったときは passed、成り立たなかったときは failed、step が何も観測できなかったときや nukadoko が claim を判定できなかったときは broken です。
parameter には `actual`、`actual from`、`expected`、`expected from`、`measured` が設定され、`measured` の値には生の actual 値が入っているチャネルか `none` が入ります。
`none` は run サマリと同じく、定数であることを表します。
`from` か `observe` に由来する期待値には、そのチャネルか `none` を値とする `expected measured` が加わり、`each` では該当する宣言ごとに 1 つずつ加わります(`expected measured claims[0]`)。
step が何も観測できなかった claim には、`measured` parameter は付きません。
読み手は `record.json` を開かずに両方の値を確認できます。
`claim_broken` で失敗した step は、`step_error` や `result_invalid` と同じく failed です。
成り立たなかった claim は基準が満たされなかったことを意味し、それが Allure における failed の意味だからです。

`page_events` は最大 3 つの parameter になります(「Records」を参照)。
parameter は `console errors (observed)`、`page errors (observed)`、`failed requests (observed)` です。
1 件以上の項目がある種類だけに parameter を追加するため、読み手は `record.json` を開かずに件数を確認できます。
コレクタが切り詰めた種類では、表示件数の隣に実際の総数を示します(例: `100 of 4213`)。
表示件数だけでは、実際に起きたことを過少に見せてしまうためです。

step entry の parameter には、宣言である `mutates (declared)` と、compat の step の場合は World 上で読み書きした `world reads (observed)` / `world writes (observed)` が記録されます。
HTTP の書き込み回数を数える parameter はありません。
メソッドによる回数はプロキシにすぎず、書き込みの計測ではないためです(「キーワードの意味論」を参照)。
step が送受信した内容は、隣に添付された step record に記録されています。

失敗した scenario では、`statusDetails.message` に `[nukadoko.failure=<kind>]` が入ります。
元のエラーメッセージは `statusDetails.trace` に出力されます。
このマーカーは、失敗した step の step record(hook が scenario を止めた場合は、その hook の record)にすでに記録されている同じ `error.kind` を示し、同じ `error.kind` が `nukadoko.failure` という result label としても出力されます。
Allure の 2 つの世代では、これを別々の経路で category に変換するため、利用者に求める設定も異なります。

- **Allure 2** には result ごとの category フィールドがないため、`nuka report` は描き出すたびに `categories.json` も出力します。
  このファイルには `error.kind` ごとに 1 つ、合計 10 個の rule が定義されており、メッセージの接頭辞を正規表現で照合します。
  メッセージの接頭辞と category rule は同じ分類を表すため、追加の設定は不要です。
- **Allure 3** は、`allure generate` や `allure report` の実行時に results ディレクトリ内の `categories.json` を読みません。
  Allure 3 は category を設定ファイルだけから取得し、result の label と照合します。
  `nukadoko.failure` がその label を提供します。
  `nuka init --allure` はプロジェクトルートに `allurerc.mjs` を生成し、`error.kind` ごとに 1 つ、10 個の label-matcher rule を記述します。
  これら 10 個の名前は `NAME_BY_KIND`(`src/report/allure/categories.ts`)から組み立てられるため、result で使われる名前とずれることはありません。
  プロジェクトルートに置けば自動で検出されます(Allure 3 はカレントディレクトリから `allurerc.{js,mjs,cjs,json,yaml,yml}` を自動検出するため、`--config` フラグは不要です)。
  `nuka init` はこの 6 つの拡張子をすべて先に確認し、すでにいずれか 1 つがあれば何も出力せず、見つけたファイル名を stderr に表示します。
  どれも配置しない場合、nukadoko の失敗はすべて Allure 3 組み込みの単一の category「Product errors」に分類されてしまいます。
  `nuka init` を使わないプロジェクトは、[`examples/allure/allurerc.mjs`](https://github.com/meganemura/nukadoko/blob/main/typescript/examples/allure/allurerc.mjs) を手動でコピーして配置することもできます。

Before hook と After hook は、scenario スコープの 1 つの Allure container を共有します。
各 hook は、trace、attachment、子タイムラインを備えた fixture になります。
hook の trace と `actions` は、その hook の fixture に添付されます。
マッピング方法は step entry と同じで、trace は `trace` という名前の attachment になり、`actions` は同じマージ規則で fixture の子 step タイムラインに合流します。
hook には合流させる `sections`/`polls` がありません。
`section`/`poll` を呼ぶための fixture bag がないためです。
それでも、trace から読み出された `actions` はレンダリングされます。
`this.openPage()` に一度も触れなかった hook の呼び出しには、trace の attachment もタイムラインの項目も付きません。
`page` に一度も触れなかった step entry が「表示するものがない」状態になるのと同じです。
Before hook が失敗すると、scenario result は failed になり、予定されていた各 Gherkin step は skipped になります。
BeforeAll と AfterAll には、result と対応づけられる run レベルの record がありません。
scenario record には hook ごとのタイムスタンプがないため、hook の所要時間には scenario の境界を使います。

すべてのファイルは一時ファイルの rename を通じて配置されるため、`allure watch` のような読み手が書きかけの result を目にすることはありません。
run の result が現れるのは、run の後に `nuka report` が描き出したときです。
進行中の run をリアルタイムで確認するには、`nuka run` が stderr に出力する進捗表示を使います。

ad-hoc な `nuka do` の record はダッシュボードの対象外です。
探索した内容を feature に記録し、`nuka run` でその scenario を実行して `nuka report` で描き出した時点で、初めてレポートの対象になります。

各 run は Allure で表示し、nukadoko 自身に web UI はありません。
history、trend、flakiness も Allure の機能です。
前述の identity の説明のとおり、result は `historyPath` が設定されていれば scenario 粒度でそれらを供給し、step 粒度では決して供給しません。
後の呼び出しの step entry が今回の呼び出しに紐づくことはなく、紐づくのは scenario だけです。

未実装なのは、`@issue:123` などの tag に対する link-template の設定です。

要点はフォーマット間の優劣ではありません。
従来の cucumber の実行で Allure レポートが埋まるのは glue の作者が手で evidence を添付した箇所だけですが、nukadoko の harness はどのみちすべてを計測しており、Allure のモデル(attachment、label、parameter)にはそれらすべてを一級に扱う置き場所がすでにありました。
Allure の result は、nukadoko が計測した豊富な情報を可視化する場所です。
次節の messages ストリームは 2 つ目のより限定的な出力であり、その役割は計測情報の公開ではなく compat の忠実さです。

## Messages stream

`nuka report --format messages` は、終了した 1 つの run を `@cucumber/messages` を通して 1 つの cucumber messages ストリームとして出力します。
1 行 1 envelope の NDJSON です。
出力先は stdout、または `--out` で指定したファイルです。
相対パスの `--out` はプロジェクトルートを基準に解決し、絶対パスはそのまま使います。
Allure の result と同じく、ストリームは run の後に run ディレクトリ内のファイルだけから描き出され、`nuka run` は何も出力しません。
scenario のスクリーンショットと各 hook の trace はストリームに envelope がないため読みませんが、その中に run ディレクトリの外へ解決されるパスがあれば、Allure の result と同じく `report-incomplete` 所見になります。
このプロジェクトの run について `<stateDir>/export/` 配下に出力したファイルは、その run の exports manifest に記録されるため、retention と `nuka clean` によって run と一緒に削除されます。

- 1 回の描き出しは、1 つの run の 1 つのストリームになります。
  2 つの run がストリームを共有することはなく、出力し終えたストリームは変化しないため、読み手が書きかけのストリームを目にすることはありません。
  run をリアルタイムで確認するのは stderr の進捗表示の役割であり、このストリームの役割ではありません。
- `meta` には scenario を実行した nukadoko のバージョンが記録され、`testRunStarted` と `testRunFinished` には run.json が記録した run の開始と終了が設定されます。
  同じ run を 2 回描き出すと、id を除いて同じストリームになります。
- cucumber-messages には、test case がどの environment に対して実行されたかを記録するフィールドがありません。
  そのため 2 つ以上の environment にわたる run(`--env a --env b`)では、各 pickle に environment ごとの複製を 1 つずつ作成します。
  複製には新しい id を振り、名前の後ろに丸括弧で environment を付けます(`checkout (staging)`)。
  Examples の行がそれぞれ独自の pickle になるのと同じやり方です。
  1 つの environment だけの run では、parse したままの pickle を使います。
  このストリームから `@cucumber/junit-xml-formatter` で作った JUnit レポートがその名前を示すのは、Examples の行だけです(`a cart with items - #1.1: a cart with items (staging)`)。
  formatter は test case の名前を pickle ではなく Gherkin の scenario から付け、pickle の tag も property も出力しないため、素の Scenario の environment を出力できるフィールドはこの形式にはありません。
  そうした Scenario を 2 つの environment で実行すると、同じ名前の 2 つの test case になり、`--env` で指定した順に並びます。
  JUnit を読み取ってそれらを見分ける必要がある CI のジョブでは、1 つのジョブで 1 つの environment を実行するか、environment が記録された run サマリまたは Allure の result を読みます。
  1 つの environment で 1 つの pickle を `--repeat` で実行するたびに、それぞれが独立した test case になり、`attempt` は 0、`willBeRetried` は false です。
  どの実行もセルに数えられるためです。
  最後の attempt 以外に `willBeRetried` を付けた 1 つの test case にまとめるリトライ形式は採りません。
  `@cucumber/query` のような読み手は最後の attempt だけを残すため、red の実行の後に green の実行が続くと green に見えてしまうからです。
- このストリームは Allure の result と逆の役割を担います。
  Allure は nukadoko が計測した豊富な情報を公開し、このストリームは compat の忠実さを保ちます。
  唯一の目的は、移行したスイートの既存フォーマッタと JUnit ベースの CI が、nukadoko の run を従来の cucumber-js の run と同じように読み続けられるようにすることです。
- step record の内部情報は、claim step の claim(後述)を除いて、ストリームに入りません。
  除外されるのはバリデーション済み result、`mutates`、`observed`、`error.kind`、`calls` です。
  `TestStepResult` と `TestStepFinished` は closed schema(`additionalProperties: false`)であり、そのいずれにもフィールドがなく、Allure の `[nukadoko.failure=<kind>]` label のようなマーカーで紛れ込ませることもできません。
  `calls` には、それに加えてもう 1 つの理由があります。
  この形式にはそもそも step の中の step という概念がありません。
  そのためスキーマが開いていたとしても、part をここで表現する形はありません(「Parts」を参照)。
  Allure で入れ子にできるのは、Allure のモデルがそれをサポートしているからです。
- Attachment に含まれるのは、step が自身について宣言したものだけです。
  具体的には `declared` の attachment、ログの行、claim step の claim です。
  claim は media type `application/vnd.nukadoko.claims+json` の `claims.json` という attachment になり、step record と同じ形の `claims`、`observation`、`attempts` に加え、poll する step では `readings`、`readings_left_out`、`settled`、ページを読んだ step では `pages`、`page_requests`、`judged_view` が含まれます(「Claims」を参照)。
  `judged_view` はファイル名を示すだけで、中身は埋め込みません。
  claim は step ファイルが確かめると宣言した内容と比較した値を記録し、読み取りは各読み取りで得られた値を示します。
  ログの行には cucumber-js の `text/x.cucumber.log+plain` という media type(`this.log()` が生成するもの)を使います。
  trace、スクリーンショット、HTTP log、バリデーション済み result は Allure だけにとどめます。
  計測した豊富な情報にはすでに置き場所があり、ここに trace を base64 で埋め込んでも、それを望む読み手がいないままストリームを肥大化させるだけだからです。
- step の開始時刻と終了時刻は、同じ scenario record から作る Allure レポートと同じです。
  step record のある step は、その record の `started_at` と `finished_at` を保ちます。
  step record のない step(skipped、undefined、ambiguous、または始まる前に拒否されたもの)には自身の時刻がありません。
  そのため両方の形式とも、その step を直前の step の終了時刻に幅ゼロで配置します。
  最初の step の場合は scenario の `started_at` に配置します。
  この基準点は `record.json` だけから読むため、run の後に record から作ったレポートでも同じタイムラインになります。
- ストリームからは、証明の実行も含めて、対照のセルの実行をすべて除きます(「断定」を参照)。
  対照はゲートするテストではなく証拠です。
  失敗した対照はその行を証明するものですが、JUnit のレポートでは green の run の失敗として数えられてしまいます。
  `run.json`、run サマリ、Allure の result には残ります。
- ストリームが示すのは scenario の結果であり、断定の表ではありません。
  `unproven` や `moved` の行が赤なのは base や old の system で実行されたもの、または実行されなかったもののためですが、ストリームからはそれらが除かれます。
  その行に含まれる test case は head での実行であり、どれも通っています。
  必須のセルがない行には、test case が 1 つもありません。
  そのとき false になるのは `testRunFinished.success` だけで、`@cucumber/junit-xml-formatter` はそれを出力しません。
  そのような run の JUnit レポートでは失敗が 1 件も数えられません。
  `nuka run` の終了コードでゲートしてください。
- 各 test case には、media type が `application/vnd.nukadoko.verdict+json` の `verdict.json` 添付が、最後の step の後に `testStepId` なしで付きます。
  中身は、行の `verdict` と `reason` です(「断定」を参照)。
  `TestCaseFinished` は実行がどう終わったかを示すもので、断定用のフィールドはありません。
- `testRunFinished.success` は常に run の断定と一致します。
  BeforeAll/AfterAll はこのストリームに出力する場所がありません(取得できる run スコープの record が存在しないためです)。
  そのため run スコープの hook が失敗した run は、どの scenario の中にも現れず、ここにだけ現れます。
- 内部の一貫性に加えて、実際の読み手を使った動作確認も行っています。
  このストリームを `@cucumber/junit-xml-formatter@0.14.0`(envelope ストリームの上で `@cucumber/query` を駆動するもの)に通してもエラーは投げられず、解決が必要なすべての id(pickle から testCase、testStepFinished へ、そして `pickleStepId` から Gherkin の step へ)が解決できます。
  失敗した scenario の `<failure>` には step のエラーメッセージが入り、`<system-out>` には step ごとの passed/failed/skipped の経過が入り、`<testsuite tests="...">` は実際の scenario 数と一致します。
  `<failure>` 自体には `type` も `message` の属性も付きません。
  `TestStepResult.exception` がセットされるのは成り立たなかった claim だけだからです(後述)。
  この確認ができているのは junit-xml の経路だけです。
  公式の HTML レポートやサードパーティの formatter はまだこのストリームに対して試していません。
  確認できているのは、実際の読み手がエラーなく読める well-formed な cucumber messages ストリームであるという点であり、既存のあらゆる formatter でレンダリングできると保証するものではありません。

正直な限界も隠さずに記しておきます。
hook は 1 つの汎用 Before と 1 つの汎用 After に集約されます。
同じ種類の hook が 1 つの Hook envelope を共有するためです。
保存された `name` は、Allure の fixture、run サマリで失敗した hook、trace chunk、失敗メッセージのタイトルとして使われます。
その共有 envelope の名前にはなりません。
hook の所要時間は常にゼロです。
これは Allure の result が抱えるのと同じ限界です。
`declared` の label、link、parameter はプロトコルの closed schema に入れる場所がないため落とされます。
`stepDefinition` の envelope は出力されません。
record には step の定義の位置情報が保持されておらず、出力しようとすると事実に基づかない情報になってしまうためです。
そして `TestStepResult.exception` がセットされるのは `claim_broken` で失敗した step だけで、type は `nukadoko.ClaimBroken`、message は claim のメッセージです。
プロトコルは `Exception.type` を要求しており、成り立たなかった claim は nukadoko 自身が type を定めた唯一の失敗です。
それ以外の失敗した step にはメッセージだけが入るため、JUnit の `<failure>` は本文だけになります。

## Self-healing(監査付き)

アプリケーションの変更によって、スクリプト化された scenario が実態と合わなくなった場合は、次の修復ループを使います。

1. agent は `nuka do` を使い、目標を 1 step ずつ適応的に実行します。
   各 step record を読んでから、次の呼び出しを選びます。
2. step record には、スクリプト化された scenario との差分を含め、実際に動いた一連の呼び出しが記録されます。
   これらの記録は修復内容を説明しますが、証明にはなりません。
   agent はこの一連の呼び出しを PR で引用できます。
3. PR で型付き step、feature ファイル、またはその両方を変更します。
   修復した scenario の green な run が、scenario record と step record を通じて証明を提供します。
   レビュアーは、それらの記録を他の変更と同じように調べます。
   証明は常に scenario を通じて行われ、ad-hoc な一連の呼び出しだけでは成立しません。

nukadoko はすべての段階を記録します。
同梱の agent skill が執筆のワークフローを提供するのであり、エンジンが scenario を自動で修復するわけではありません。
監査証跡がないと、self-healing によってテストスイートの検査対象が気づかないうちに消える恐れがあります。
逸脱を記録することで、その消失が隠れたままになるのを防ぎます。

## check と注記

`nuka check` は、プロジェクトを実行せずに nukadoko が判断できることをすべて報告します。
各所見には、次の 3 つの severity のいずれかが設定されます。

- **エラー**(`error`)は、プロジェクトと green な run の間に立ちはだかる問題です。
  スキーマに合わない pattern、どの step にも一致しない feature の行、前のどの行も成り立たせていない state を必要とする行、config の誤りがこれに当たります。
  `nuka run` は、選択した scenario にエラーがあれば実行を拒否します。
- **警告**(`warning`)は、人が確認すべき不整合や懸念点ですが、run を止めません。
  compat step に結び付いた Then、Then のない scenario、どの envFile も定義していないキーを指定した `secrets` の項目がこれに当たります。
- **注記**(`note`)は、壊れていることではなく腐っていることを示します。
  プロジェクトはすべての check を通過していても、放置すれば腐っていきます。
  宣言が何年も使われないまま残ったり、選ぶ側の agent にとって契約が読めなくなったりします。
  こうした問題は run を止めません。
  しかし、どれも時間とともにコストが高くなります。
  この失敗パターンが、このツールの名前の由来です。
  ぬか床は毎日の手入れで熟成し、放置すると死にます。

終了コードは、報告にエラーが 1 つ以上含まれるか、`--fail-on`(後述)で指定した code があるときに 1 になります。
警告と注記だけなら 0 で終了します。
テキスト出力は、エラー、警告、注記の順に並びます。
`ok: no issues found` が出力されるのは、この 3 つがいずれもなかったときだけです。

注記はプロジェクト全体についての事実です。
step の pattern が結び付いているか、`from` 宣言が一度でも使われるかは、プロジェクトがスキャンするすべての feature(`featuresDir` と各 `additionalFeatureDirs` 項目)で決まります。
そのため、注記を計算するのは対象を指定しない `nuka check` だけです。
対象を指定した `nuka check` と、`nuka run` が実行前に走らせる check では、注記を計算しません。
`nuka run` は、終了したばかりの run から独自の注記を 2 つ報告します。
`repeated-scenario-prefix` と `undeclared-write` です(「実行」を参照)。

注記は、かつては別の `tend` コマンドが出力していました。
nukadoko を使う 11 のプロジェクトを調べたところ、その 14 の code のうち 10 はどのプロジェクトでも発火せず、サマリを読む人もおらず、使われていたのは 2 つの code でゲートを掛けるテスト 1 つだけでした。
同じプロジェクトを読み込み、同じ文法で所見を出力するコマンドが 2 つあると、ツールを読む agent に余計な負担がかかります。
そこで現在は、1 つのコマンドが静的な検査結果をすべて報告し、何でゲートを掛けるかはプロジェクトが `--fail-on` で選ぶ設計になっています。

`nuka check --codes` は、すべての code を severity、1 行の説明、一般的な fix とともに一覧表示します。
`--json` を付けると、同じ一覧を `codes` の下に JSON で出力します。

次の注記は、`nuka check` がスタイルの問題ではなく腐敗として扱う対象の例です。

- **一度も使われない `from` 宣言**(`from-unused`)。
  どの feature 内でも、その step が現れるたびに該当キーを行から直接キャプチャします。
  そのため、宣言された生産者は一度も値を供給しません。
  削除を指示するものではなく、事実として報告されます(その宣言は `nuka do --use` を通じて引き続き到達できます)。
- **どの feature からも結び付けられていない pattern を備えた step**(`pattern-unbound`)。
  CLI 専用の step には pattern を定義すべきではありません。
  pattern があると、実際には占めていない scenario 上の場所を主張していることになります。
  この注記の `file` には、プロジェクトルートからの相対パスで step ファイルが記載されます。
  メッセージにはスキャンしたディレクトリも記載されます。
  `additionalFeatureDirs` から漏れたディレクトリでだけ結び付いている step は、結び付いていないように見えるためです。
  `nuka check` と `nuka run` も、同じ step を `undefined-step` のメッセージ末尾に記載します。
  文言や pattern 名を変更すると、1 つの行が未定義になり、1 つの step が結び付けられなくなる事態が同時に起きるためです。
  この末尾の判定は、対象でファイルを絞り込んでいても同じスキャン対象ディレクトリに対して行います。
  そのため、対象から外れたファイルで結び付いている step を未結合と呼ぶことはなく、同じ行のメッセージが対象によって変わることもありません。
- **`.describe()` のないスキーマフィールド**(`schema-field-undescribed`)。
  これは特に agent に向けた注記です。
  agent がフィールドの意味を知る手段は `nuka describe` です。
  description のないフィールドからは、名前がすでに伝えている以上の情報は得られません。
  step ファイルを読む人は周囲のコードも確認できますが、2 つの step のどちらかを選ぶ agent にはそれができません。
  `from` で埋められる args フィールドは、指定されているすべての生産者がその `returns` フィールドに description を記述していれば、記述済みとして数えます。
  agent はその値を自分で指定しないためです。
  `nuka describe` が生産者を示し、その生産者のフィールドが意味を説明します。
  同じ文をすべての利用側に書かせると、次第にずれていくコピーが増えるだけです。
- **description が scaffold の TODO のままの step**(`step-description-todo`)。
  `--description` なしの `nuka scaffold` は `TODO: describe <name>` を生成します。
  この文字列のままでも import でき、行に結び付き、実行もできるため、ほかの検査には引っかかりません。
  一方で `nuka steps` と `nuka describe` は、step を選ぶ人にその TODO をそのまま表示します。
  この注記はその文字どおりの接頭辞だけに一致するため、scaffold が生成して誰も置き換えていないものだけを報告します。
  step はそのまま実行できるため、エラーではなく注記です。
- **どの pattern からも使われていない設定済みの parameter type**(`parameter-type-unused`)。
  使われていない設定であり、ほかの項目と同様に報告されます。
- **どの型付き step も必要としない `config.fixtures` の項目**(`fixture-unused`)。
  直接にも、別の fixture を通じても必要とされないものです(「Fixtures」を参照)。
- **nukadoko が読み込む `.ts` や `.js` ファイルに適用される、`"type"` のない `package.json`**(`package-type-missing`)。
  Node はそのようなファイルを CommonJS として読み込み、ES module 構文を見つけると解析し直して `MODULE_TYPELESS_PACKAGE_JSON` の警告を出します。
  対象ファイルを読み込むたびに発生します。
  適用される `package.json` は Node が参照するのと同じもの、つまりそのファイルから見て最も近い上位の `package.json` です。
  注記はそのファイルと直し方を示します。
  `"type": "module"` を追加するか、プロジェクト自身の `.js` ファイルが CommonJS なら拡張子を `.mts` に変更してください。
  run 自体は動くため、注記として報告されます。
- **`connect` の呼び出しの中で作った transport につなぐ MCP のクライアント**(`mcp-transport-unmeasured`)。
  config の fixture や型付き step 内の `client.connect(new StdioClientTransport(...))` や、Ruby の `MCP::Client.new(transport: MCP::Client::Stdio.new(...))` のような書き方です。
  transport が引数の中にしか存在しないため、`measureMcp` で包むことができません。
  そのクライアントが送るどの呼び出しも step record に届かず、trace context も伝播しません(「MCP の呼び出し」を参照)。
  先に作成して変数で渡す transport は、作成した場所で包まれている可能性があるため報告しません。
  run 自体は動くため、注記として報告されます。

どの envFile も定義していないキーを指定した `secrets.public` や `secrets.redact` の項目(`secrets-public-key-unknown`、`secrets-redact-key-unknown`)は、注記ではなく警告です。
指示自体は実在するものの何にも適用されない、つまり対象ファイルと設定がずれている状態です。
関連する所見と対比すると分かりやすくなります。
値が短すぎて redact できない `redact` 項目と、secret らしいキーを含む追跡済みの env file は、どちらも run が始まった瞬間に平文がログへ漏れることを意味します。

`--fail-on <code>`(繰り返し指定、またはカンマ区切り)は、その code の所見が報告されたときに、その呼び出しの終了コードを 1 にします。
その際、stderr に `fail-on: <code> reported <n> finding(s)` と出力します。
`--json` では、envelope の `fail_on_hits` に該当する code とそれぞれの件数が並びます。
各 `--fail-on` は 1 つの値(code 1 つか、カンマ区切りの一覧)だけを取るため、その後ろに続く feature のパスは実行対象として扱われます。
出力上の所見は、元の severity のまま維持されます。
変わるのはそのジョブに対するプロジェクトの方針だけで、所見の性質ではないためです。
check の報告に決して含まれない code は、分析を始める前に拒否されるため、打ち間違いが「決して発火しないゲート」になることはありません。
その拒否メッセージは `nuka check --codes` を案内します。
対象を指定した check は注記を計算しないため、そこで注記の code を指定した場合も `fail-on-note-with-targets` で拒否されます。
その `do:` 行には、同じ `--fail-on` を付けたプロジェクト全体の check が案内されます。
このようにすれば、ほかの利用者にとってその注記を赤にせず、pull request のジョブだけを `pattern-unbound` でゲートできます。

フラグを付けたときだけ表示する、といった控えさせる注記はありません。
注記は終了コードを変えないため、既定で外しても減るのは出力量だけで、代わりに素の `--json` を読むゲートが本来確認すべき所見を見落としてしまいます。

`nuka check` は報告するだけで、修復は行いません。
修正には description の執筆、step の削除、feature の移動が伴いますが、どれも背後に書き手の判断が必要な作業だからです。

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
                              as another pattern, or that sits as a Then
                              where this one is not (or the reverse) or
                              with another attachment (a docstring, a
                              table, or none), the pattern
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

文字列または数値を 1 つ取るフラグを 2 回以上指定すると、nuka はそのフラグを拒否し、そのコマンドは何も出力しません。
`nuka do` の `--use`、`nuka run` の `--env`、`nuka check` の `--fail-on` は繰り返し指定でき、渡した値はすべて指定した順に保持されます。

テキスト出力(`--json` なし)は、人が読む向けに整形されます。
`--json` が機械可読な契約です。
stdout には、報告でも run の結果でも拒否でも、2 つの空白で整形した JSON 文書がちょうど 1 つ出力されます。
stderr は空です。
進捗、出力先、件数、警告の行や、JSON 文書に含まれる内容のコピーも出しません。
stdout でも stderr でも、ストリームが端末かどうかによって出力が変わることはありません。
`nuka steps` は出力先を問わず 80 桁で折り返し、nukadoko はカラーコードを使いません。

nukadoko が保存または出力する JSON 文書はすべて `schema_version` で始まります。
その種類の文書に固有の整数です。
対象は step record と envelope です。
`run.json` は `nuka run --json` の envelope なので、envelope の番号が使われます。
この番号は、文書にすでにあるフィールドの意味、型、名前が変わったとき、またはフィールドが削除されたときに上がります。
フィールドが追加されただけでは上がりません。
読み手は、構造を信頼する前にこの番号を確認します。
step record は 4 です。
2 で、実行が届かなかった `observed` のチャネルが `null` になり、`observed.processes` が常に存在するようになりました。
3 で `session` フィールドがなくなりました。
4 で、`observed` から HTTP メソッドによる 2 つの回数がなくなりました(`observed.http`、`observed.files`、`observed.unmeasured`、プロセスの `stdin` と `env`、`args_origin` も同時に入りました)。
envelope は 3 です。
run.json の scenario から `probes` が、各 step の `observed` から同じ 2 つの回数がなくなりました。
`schema_version` のない record は nukadoko 0.16.1 以前が作成したものです。

### envelope

すべてのコマンドの `--json` は 1 つの envelope を出力します。
テキスト形式のない `nuka describe` は、常に envelope を出力します。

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

`command` はコマンドのパス(`check`、`skill path`)で、argv がどのコマンドも指定していないときは `""` です。
`verdict` は終了コードの断定で、0 なら `passed`、2 なら `refused`、それ以外は `failed` です。
コマンド独自のフィールドは `findings` の後に置かれ、基本の 5 フィールドを置き換えることはありません。
具体的には `steps`(`nuka steps`)、契約(`nuka describe`)、`fail_on_hits`(`nuka check`)、`run.json` のフィールド(`nuka run`)、計画(`nuka clean`)、`codes`(`--codes`、各項目は場所情報のない所見)です。
`nuka do` は step record を出力します。
報告ではなく record なので、envelope も `--json` もありません。
拒否と警告は stderr に所見として出力されます。

### 所見

所見、拒否、失敗した scenario はいずれも同じ形式です。
フィールドは `severity`、`code`、`message` で、分かっているときは `file`、`line`、`step` が続き(fixture についての注記では `fixture`)、その後に `fix` と `do` が続きます。
severity は `error`、`warning`、`note`(`nuka check`、各コマンドの警告、`nuka run` が報告する注記)、`refused`(「拒否」を参照)、`failed`(失敗した scenario、BeforeAll または AfterAll の hook)です。
`file` はプロジェクトルートからの相対パスです。
1 つの step についての所見では、その step を定義する step ファイルです。
複数の step を挙げる `duplicate-pattern` では、最後に挙げた step のファイルです。
config の項目についての所見では、config ファイルです。
compat の hook についての所見には `file` が付きません。
discovery が、どのファイルで hook が登録されたかを記録しないためです。

`do` は常に、シェルでそのまま実行できるコマンドです。
値は埋められ、POSIX シェル向けにクォートされます(`nuka scaffold --feature features/greet.feature`、`nuka run features/greet.feature:4`)。
`fix` は言葉で示した編集内容で、変更するファイルと記述すべき内容を示します。
複数の編集案から選ぶ次の一手や、nukadoko が埋められない値を含むコマンドは `fix` になり、推測した `do` にはなりません。
どちらも指定されていない所見には、`--codes` が一覧にするコードの一般的な `fix` が付きます。
そのため、どの所見にも対処方法が表示されます。
`do` だけを示す拒否でも、その一般的な `fix` を併記します。
`do` は次に打つコマンドで、`fix` は拒否が変更を求めている内容だからです。

テキストでは、所見は 1 行の `<severity>\t<code>\t<where>\t<message>` です。
`<where>` は `<file>:<line>`、`<file>`、step 名、または `-` です。
値の中の改行やタブは空白になります。
その後に字下げした行が続くことがあります。
まとめた所見が対象とするファイル、次に `  fix: <text>`、次に `  do: <command>` です。
`nuka check --codes` は、各コードを同じ文法で出力します。

### 拒否

報告するものが何もないうちにコマンドが止まるとき、コマンドは拒否します。
対象は、yargs またはコマンドが受け付けないフラグ、読み込めない config、存在しない対象、知らない step 名、そして `nuka run` では選んだ scenario について `nuka check` が報告するエラーです。
終了コードは 2 で、拒否は severity が `refused` で code が付いた所見です。
code は `invalid-arguments`、`target-not-found`、`config-invalid`、`check-errors` など `nuka check --codes` が一覧にするもの、または同じ原因の check の code です(parse できない feature ファイルは、どのコマンドが見つけても `feature-parse-error` です)。
`--json` のときは envelope の `findings` に入り、`verdict` は `refused` で、stderr には何も出力しません。
それ以外のときは、その行が stderr に出力されます。
`nuka run` は、`check-errors` の拒否の前に、停止の原因になった `nuka check` の所見を出力します。
次のコマンドが分かっているとき、拒否の `do` にはそのコマンドが記載されます。
知らない step には `nuka steps`、入っていない peer dependency にはインストールコマンド、`check` が受け付けない `:line` には `nuka check <file>` です。
`check-errors` では、対象の各ファイルを `:line` を除いて 1 回ずつ指定し、run の `--env` フラグを付けた `nuka check` です。
プロジェクトのファイルが `nuka scaffold` を妨げるとき(step ファイルがすでにある、または `--from` で指定した step の `returns` にそのキーがない)、`fix` にそのファイルへの変更が示され、`do` は同じ `nuka scaffold` のコマンドラインになります。
それ以外では、`fix` がそのコードの一般的な編集になり、`do` はそのコマンドの `--help` になります。

### ストリームと終了コード

stdout にはコマンドに求められた結果が出力され、stderr にはコマンドが何をしているかを人が確認するための情報が出力されます。
終了コードは 3 つのうちどれが起きたかを示すため、スクリプトはどちらのストリームも読まずに「suite を直す」と「呼び出し方を直す」を区別できます。

| 終了コード | 意味 | 例 |
| --- | --- | --- |
| 0 | コマンドは求められたことを完了し、報告または run は green です。 | 警告だけの `nuka check`、通った `nuka run` |
| 1 | コマンドは実行され、報告または run が red であるか、実行中に失敗しました。 | `nuka check` のエラー、失敗した scenario、run の一部を出力しなかった `nuka report`、失敗した `nuka do` の step、`nuka steps` や `nuka describe` で import できなかった step ファイル、`nuka check` が報告した `--fail-on` の code、作業ツリーに対応する run がないか red の run を検出した `nuka verdict`(`--trailer` なし)、`judged` でない判断がある `nuka run` |
| 2 | コマンドは拒否しました。何も実行されず、何も報告されていません(「拒否」を参照)。 | 知らないフラグやコマンド、読み込めない config、存在しない対象、`nuka check` への `:line`、不正な `--repeat`、`--concurrency`、`--order`、入っていない peer dependency、書き込みを拒否した `nuka init` や `nuka scaffold`、知らない `--fail-on` の code や対象を指定したときの注記の code、`nuka do` や `nuka describe` での知らない step、`nuka check` が報告するエラーで止まった `nuka run` |
| 128 + n | `nuka run` または `nuka do` が、シグナル n を受けて teardown のあとに止まりました。 | SIGINT なら 130 |

| コマンド | stdout | stderr |
| --- | --- | --- |
| `nuka run` | `--records` なら 1 行に 1 つの scenario の `run.json` 項目、`--json` なら `run.json`(envelope)、それ以外は何も出力しない | 進捗、出力先、サマリ行、`scenario-failed` の所見、警告。`--json` なら何も出力しない |
| `nuka do` | step record(失敗した step でも出力) | 警告の所見 |
| `nuka check` | 報告、`--json` なら envelope | 何も出力しない(`--json` なしの拒否と警告、`fail-on` の行を除く) |
| `nuka steps`、`nuka describe` | 語彙または契約(`steps` は `--json`、`describe` は常に envelope) | import に失敗した step ファイルの所見(`--json` のときは `findings` に入るので除く) |
| `nuka clean` | パスごとに 1 行、`--json` なら envelope | 何も出力しない(`--json` なしの拒否と `walk-run-kept` の注記を除く) |
| `nuka verdict` | 最新の run が何を対象に判定したかを示す 1 行とその所見、`--trailer` なら trailer の 1 行だけ、`--json` なら envelope | 何も出力しない(`--json` なしの拒否を除く) |
| `nuka judge` | 判断する値、判断した値ごとに 1 行、`--json` なら envelope | 作成した判断ファイルと、それを読む run(`--json` なしの拒否を含む) |

`--json` のときの拒否は報告の代わりになります。
envelope には拒否の所見だけが入り、コマンド独自のフィールドは含まれません。
step record の `error.kind` は「Records」に一覧があります。

### 報告は寛容に、実行は速く失敗する

壊れた step ファイルへの反応は、この一覧の中で 2 通りに分かれます。
その分かれ目は 1 つの問いです。
そのコマンドがこれから step を実行しようとしているのか、それとも語彙を報告するだけなのかという点です。
`nuka steps`、`nuka describe`、`nuka check` は報告する道具です。
それぞれがファイル単位で step を発見します。
そのため、import に失敗した 1 ファイルのせいで、プロジェクトの残りがまだ表示できる情報まで空になってしまうことはありません。
`nuka check` はその失敗を `step-file-import-failed` として報告します。
原因が相対パスの `.js`、`.mjs`、`.cjs` の import で、それが指す `.ts`、`.mts`、`.cts` ファイルが存在しない場合は、Node 自身のメッセージの後ろに、そのファイルと import を直すべきファイルを、どちらもプロジェクトルートからの相対パスで付け足します。
`nuka steps`/`nuka describe` も同じ所見を(前述のとおり)出力します。
`nuka run`、`nuka do`、`nuka init` は、これから step を実行する道具、あるいはこれから実行するプロジェクトを立ち上げる道具なので、fail-fast のままです。
同じ壊れたファイルがあれば、呼び出し全体をそのまま拒否します。
報告だけの場合と違い、その先へ進むことはこれから実行する処理にとって危険だからです。
その拒否メッセージには、投げられたエラー自身の文より前に、そのファイルがプロジェクトルートからの相対パスで記載されます。
移行中のスイートにとって、glue の一部がまだ壊れているのは通常の状態です。
その状態でまったく動かなくなる報告ツールは、移行のダッシュボードとして役に立ちません。
一方でそのまま進んでしまう実行ツールは、一度も読めていない glue に対して実行することになります。

## Out of scope(正直な限界)

- step の実装の意味的な真偽は PR レビューに委ねられます。
  ツールが保証するのは入出力の形と、実行された事実だけです。
- nukadoko は、shell にアクセスできる agent が `.env` を直接読むことを止められません。
  nukadoko がなくすのは、secret が agent の context を通過する構造的な必要性です。
- green の run サマリは、ソフトウェアが正しいことの証明ではありません。
  合意された scenario が指定された 1 つの commit で green だったことを記録するものであり、今日について何も語りません。
  同じ commit が今なら green になるだろうと主張するものでもありません。
  run が行われた場所やタイミングに依存する欠陥(あるタイムゾーンで計算され別のタイムゾーンで読まれる日付、時計がまたぐ境界)は、run の system から欠けていたのとまったく同じようにサマリからも欠けています。
  プロジェクトは、そうした欠陥を示すはずの system を宣言することで、検出できる範囲を広げられます。
  `conditions` でタイムゾーンや固定した時計を指定する environment を作り、その値を `{condition.<name>}` でプログラムに渡し、受け入れ基準には tag を付けずにすべてのセルを必須にします(同梱の skill の `references/perturbed-systems.md`)。
  そのうえでセルが食い違う行は `failed` になり、その理由には通った場所も記載されます(「断定」を参照)。
  `--base` のもとでは、そうした欠陥の修正は、欠陥を示す system の base のセルによって `proven` に届きます。
  1 つのタイムゾーンだけの run では、同じ修正は `unproven` のままです。
  手の届かないまま残るのは、どの environment も宣言しない値のすべてです。
  どの時計も固定しない時刻(夏時間の切り替え、うるう日)、どの environment も指定しないタイムゾーン、そしてプログラム自身の継ぎ目を迂回する時計の読み取りです。
  nukadoko はプログラムの時計を動かせません。
  nukadoko はそうした値を選ばず、それを見つけるために別の時刻に scenario を再実行することもありません。
  サマリが語るのは常に実行した system についてだけだという点が正直さであり、そのどの system も示さない欠陥は一切見えないという点が限界です。
- **このパッケージは ESM だけを出荷します。
  意図してそうしています。**
  `package.json` の `exports` には `import` 条件だけがあり、`require` 条件はありません。
  ESM のビルドの隣に CommonJS のビルドはなく、増やす予定もありません。
  自身の `package.json` に `"type": "module"` がないプロジェクトでも nukadoko は使えます。
  そのフィールドの値にかかわらず曖昧さなく ESM として読まれるファイルを通して使います。
  設定は `nukadoko.config.mts`、step ファイルは `.mts` で、そのようなプロジェクトを見たときに `nuka init` と `nuka scaffold` が生成するのはこの形式です。
  したがって、どちらの場合も nukadoko を import するのは ESM 側であり、CommonJS プロジェクトに用意されるのは入口であって、保守し続ける 2 つ目のビルドではありません。
  代償は実在し、それを払うのは既存のスイートです。
  すでに `.ts` として書かれている glue は、発見される前にリネームが要ります。
  これは compat の扉が本来求める「import 指定子 1 つ」より重く、リネームが要るファイルは `nuka check` が 1 つずつ示します。
  読み込みに失敗した設定は、そのファイルと原因を示します。
  CommonJS の `.ts` 設定には、同じリネームを促すメッセージが表示されます。
- **step を `defineStep` に昇格させることは一方通行です。**
  compat の扉が約束するのは compat の資産についてだけです。
  import を元に戻せば、ただの cucumber-js スイートが残ります。
  `defineStep` には、切り替えて戻す import がありません。
  昇格させた step の body は移ります(`run` は Playwright 自身のオブジェクトに対して書かれており、下で述べるのと同じ選択によるものです)。
  けれどもスキーマ、step record の `result`、`from` とそれを読む束縛順序のチェック、そしてそれらの上に組まれたあらゆる契約チェックは移らず、ここには元に戻す手段もありません。
  埋めるべき欠落としてではなく、限界として述べます。
  変換は step ごとの機械的な作業であり、import の可逆性があるのは導入の最初の一歩を安くするためであって、型付き側を選択制にするためではありません。
- **意図的に driver-agnostic ではありません。**
  `page` と `request` の fixture は Playwright 自身の `Page` と `APIRequestContext` を返し、compat の扉は移行中の glue に、すでに使っていたのと同じオブジェクトを渡します。
  それらを nukadoko 独自のインターフェースの背後にラップすれば、そのラッパーが公開し忘れたあらゆる能力を犠牲にし、利用者がすでに知っている語彙をこのツールだけが話す語彙に置き換えることになります。
  公式の SDK を通して書く方針とは正反対です。
  引き換えに、別の driver へ後から差し替えるときは public API と compat の扉が同時に壊れます。
  これは見落としではなく、承知のうえで受け入れています。
  step の本体をある driver の API から別の API へ書き換えることは agent が得意とする作業ですが、portability のために先にコストを払うと、driver の差し替え以外のあらゆる変更が遅くなってしまいます。
  見直すのは、その差し替えの確率が上昇したと計測されたときであり、それより前ではありません。
- CI レポーティングはありません。
  前の試行の記録を消すリトライもありません。
  nukadoko 自身による outbound のネットワーク I/O もありません。
  HTML のレンダリングもありません。
  HTML のレンダリングは Allure の役割です。
  scenario は並列に実行されます(`nuka run --concurrency <n>`、「Scenario」を参照)が、1 つの invocation の中の worker プロセスをまたぐ並列だけです。
  1 つのスイートを複数の invocation に分割するフラグはありません。
  record が複数の run id にまたがって散らばったスイートは、どの run サマリも 1 つの run として記述できないためです。

## ロードマップ

- **M1(engine core)**: `defineStep`、`do`、pickle に対する `run`、step record、environment、`check`、`init`。
  secret のオンボーディングは再設計されました。
- **M2(compat API)**: `nukadoko/compat`(Given/When/Then/World/hooks のサブセット)、cucumber-js + Playwright のスイート向け移行ガイド。
- **M3(reporting interop)**: scenario 実行のための cucumber messages(NDJSON)ストリーム(移行チームの既存 formatter、JUnit ベースの CI、HTML レポートを動き続けさせる互換面)と、旗艦ダッシュボードとしての allure-results。
  どちらも最初は run の間に生成されていましたが、いまは `nuka report` が終了した run から描き出します。
- **M4(sign-off)**: green の run を feature の隣にコミットする記録として凍結するコマンドとして実装され、その後削除されました。
  その記録を残し続けたプロジェクトがなかったためです。
  記録が述べていた主張はいま run サマリが、コミットと run id に結び付いた証跡として示し、承認そのものはチームが承認を記録する場所に残ります(「レビュー」を参照)。
- **M5(skills)**: nukadoko が同梱する skill と、`nuka skill path` です。
  CLI は意図的に小さな動詞の集まりにしています。
  skill はそれらを agent が指示なしに従えるワークフローに変えるものであり、エンジン自体を変えることはありません。
  skill は Agent Skills specification に従うため、`gh skill install` と Claude Code の plugin marketplace の両方が複数ホストへの配布を担います。
  nukadoko 自身はどのホストのディレクトリにもファイルをコピーしません。
  `nuka skill path` が残っているのは、その 2 つには出せない情報(インストール済みの nukadoko と同じバージョンの skill の在り処)を示すためです。
  skill は CLI を説明したものなので、両者のバージョンがずれると記述が虚構になってしまいます。
  2 つとも出荷されました。
  **acceptance skill** は受け入れループを最初から最後まで動かします(基準を入力に、`steps` と `describe` で語彙を読み、欠けている操作を scaffold して実装し、scenario を書き、green になるまで `run` し、人がレビューする pull request へ渡します)。
  **migration skill** は compat の監査で計測された内容(実際の cucumber-js のスイートが実際にぶつかる gap を、ドキュメントの順序ではなくつまずく順序で並べたもの)を扱います。
  その最初の段階は `nuka check` がそれらの gap を報告することに依存しており、`nuka check` はすでにそれを行っています(docs/typescript/doors.ja.md の「Compat steps(移行の扉)」を参照)。
  どちらの skill も、CLI がすでに返せる事実(語彙、契約、拒否の根拠)を書き写しません。
  それらを書き写した skill は、コマンドが変わった瞬間から誤った情報を伝えるようになるためです。
  migration skill は、のちに削除されました。
  移行はスイートごとに一度しか起きないため、その決まりは docs/typescript/migration.ja.md(「進め方の決まり」)に移り、agent はそこを案内されたときに読みます。
- **M6(chained arguments)**: `from`、`nuka check` と `nuka run` が共有する scenario 順序チェック、`do` の `--use`、そして引用する step record の隣に step 名を記す `used` の項目です。
  step の入力がどこから来るかが、`run` の本体の中の散文ではなく、ツールが読む宣言になります(「step の連鎖」を参照)。
- **M7(tending)**: 壊れることではなく腐ることについての所見を出す `tend` コマンドです。
  `check` が立ち止まる価値を保てるよう、`nuka check` からは外していました。
  のちに `nuka check` に統合されました。
  2 つの code でゲートを掛けるテスト 1 つのほかに実行するプロジェクトがなく、同じプロジェクトを読み込んで同じ所見を出力するコマンドが 2 つあると、ツールを読む agent に余計な負担がかかったためです。
  その所見は `nuka check` の注記になり、どれでゲートを掛けるかは `--fail-on` で選びます(「check と注記」を参照)。
- **M8(fixtures)**: `nukadoko.config.ts` の `fixtures` の下に宣言するユーザー定義の資源です(「Fixtures」を参照)。
  完全な型付けのための `defineFixtures`、scope、step や scenario の成否を受け取る `use()` ベースの teardown、fixture ごとのタイムアウト、そしてそれらに付随する `check` の所見が含まれます。
  typed 側にあった、compat の After hook にはなかった 1 つの gap を塞ぎます。
  受け入れ条件そのものではない片付けを置く場所です。
- **M9(parts)**: `defineStep` の `parts`、`call` fixture、step record に新たに加わる `calls` 項目、そしてそれに伴う check です(「Parts」を参照)。
  feature ファイルを書き換えずに step を分割できるようになり、scenario の行より小さい粒度での再利用が可能になります。
- **M10(harvesting)**: 指定された `do` の一連の呼び出しから 1 つの feature の下書きを組み立てる `harvest` コマンドです。
  のちに削除されました。
  一連の呼び出しを実行した agent はその step をすでに知っており、下書きは scenario が述べるべき主張を空欄のまま残していたためです。
  探索によって見つかった経路は、今も探索した者が書くことで、1 つの文に固定された経路になります。
- **M11(live sessions)**: `session` コマンドの下の `start` と `stop`、プロセス内で開いたまま保持する 1 つの `ctx` でした。
  これにより、`nuka do` はすでに途中まで進んだ system に接続できました。
  のちに削除されました。
  agent のホストがすでに動かしている Playwright MCP サーバが、nukadoko 独自のプロセスも socket もアイドルタイムアウトもなしに、同じように呼び出しをまたいでブラウザを開いたまま保つためです(「繰り返せない状態」を参照)。
  session の残り、`session list` と `session clear` のコマンドと `do` の `--session` フラグも、その後に削除されました。
  ログイン状態は fixture から得るため、呼び出しをまたいで引き継がれる状態はありません。
- **M12(concurrency)**: `nuka run --concurrency <n>`、feature ファイルをまるごと担当する worker プロセス、単独で実行しなければならないファイルのための `@nukadoko:serial`、そしてそれらが動く間 run の identity を保つ親プロセスです(「Scenario」を参照)。
  すべての scenario は依然として同じ直列エンジンの下で実行されます。
  変わるのは、一度に何個実行されるかだけです。
  worker プロセスにしたことで、高速化がスイートの処理内容に依存せず、fixture の teardown 規則もそのまま保たれています。
- **M13(Markdown oaths)**: `.feature` ファイルと同じ pickle にコンパイルされる Markdown ファイルでした。
  のちに削除されました。
  2 つ目の入り口には 2 つ目のパーサと 2 つ目の所見の組が要り、`.feature` ファイルで同じことが表現できるためです。
- **M14(exploring、実験的)**: `experimental explore` コマンドでした。
  request だけを使う step に対してモデルまたは関係を実行し、縮小した scenario を貼り付け用に表示しました。
  のちに `defineModel` と `defineRelation` とともに削除されました。
  feature ファイルは人が残すと決めた列の集まりであり、探索で見つかった列はそこに scenario として記述されるためです。
- **Later**: AI 支援の glue コンバータ(既存の正規表現ベースの glue → 型付き step)、tag-expression によるフィルタリング、移行ではなくその場での共存が必要な実際のスイートのための cucumber-js アダプタ。

## 実装ノート

- ランタイム依存: `@cucumber/gherkin`、`@cucumber/cucumber-expressions`、`@cucumber/messages`、`allure-js-commons`、`playwright`、`zod`、`yargs`(CLI)。
  TypeScript はローダーのパッケージを使わず、Node 自身の型の除去で読み込みます。
  Node は `>=24` です。
- 形式やプロトコルに公式の SDK があるときは、nukadoko は形式を再実装せず、その SDK を通して出力します(allure-results は allure-js-commons の reporter 機構を、cucumber messages は `@cucumber/messages` を通します)。
  nukadoko 自身はその上の薄い写像層にとどまります。
  公式機構の一部を上書きするのは、具体的な必要が現れたときに行う計測された判断であって、既定の選択ではありません。
- id の形式: `<kind>-<timestamp>-<short random>`。
- `nuka steps` と `nuka describe` は step モジュールをインポートします(compat の登録と pattern を集めるにはインポートが必要なためです)。
  インポートはファイルのトップレベルのコードを実行するため、実行時と同じ注意が必要です。
  CLI は shell の補完を出荷していません。
- 最初の実プロジェクトでの検証ゲート(M2 が詳細に設計される前)。
  約 10 個の実際の feature ファイルを結び付け、AI が下書きした型付き step をレビューすることが、手で glue を書くことより実際に優れているかを測りました。
  公開されている 7 プロジェクトの 11 個の feature ファイルに対して実行し、結果は 7 プロジェクト中 6 つで yes でした。
  第二のゲートは typed の方ではなく compat の扉を測るもので、docs/typescript/doors.ja.md の Compat steps の節で報告しています。
