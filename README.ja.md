# nukadoko

[![npm version](https://img.shields.io/npm/v/nukadoko?logo=npm)](https://www.npmjs.com/package/nukadoko)
[![Gem Version](https://img.shields.io/gem/v/nukadoko?logo=rubygems)](https://rubygems.org/gems/nukadoko)

> 実装を自動生成できる今でも、その実装を検証する仕組みまで自動生成に任せるわけにはいきません。
> 自然言語で書かれた受け入れ基準と実際の実行内容を結び付けるのは、実行前に検査する型付き step の契約、ツールが計測した step record、そして証跡となる run サマリです。

> 原文は README.md。
> 相違があれば原文が正。

nukadoko は、型付き step の契約のもとで Gherkin の scenario を実行し、実行ごとに step record を出力します。
この record は agent の報告に頼らず、ツールが計測します。
受け入れ基準は、それを定めた人たちが使う言語のまま残ります。
受け入れ基準の記述からテスト対象のシステムに至るまで、両者をつなぐ処理にはすべて型があり、実行前に検査されます。
これらの処理は差分でレビューできます。
各 run の最後に Markdown 形式の run サマリが生成されます。
どのコミットで、どのような条件のもと、どの scenario を実行したかがわかるので、実行結果を受け入れ基準の証跡として使えます。
`nuka run --base <ref>` を使えば、基点と比較して、受け入れ基準を追加、変更、変更なし、削除の 4 種類に分類できます。
追加・変更した受け入れ基準については、基点のコードで Then が失敗したかどうかもわかります。
変更のない受け入れ基準については、承認時の step を使って今も満たされるかを確認できます。
人は `.feature` とそのサマリを読みます。
承認の記録先は pull request のレビュー、変更チケット、監査ログなどからチームで選び、nukadoko の外で管理します。

エンジンは 2 つあります。
npm パッケージは TypeScript で書いた step を実行し、`nukadoko` gem は Ruby で書いた step を実行します([ruby/README.ja.md](https://github.com/meganemura/nukadoko/blob/main/ruby/README.ja.md))。
どちらも同じ feature ファイルを読み、同じように判定しなければなりません。
[conformance/](https://github.com/meganemura/nukadoko/blob/main/conformance/README.md) のケースと scenario は、両方のエンジンで実行されます。
この README では TypeScript のエンジンを説明します。

## Why this exists now

**いま、これが存在する理由**

コードは、ますますこの文章と同じような手順で書かれるようになっています。
誰かが欲しいものを説明し、モデルがそれらしいものを生成します。
このやり方はうまく機能しますが、それによって「検証済み」が意味するところも変わります。
実装が確率的に生成されるとき、それを正しいと呼ぶには、生成される *前に* 固定されていて動かない基準が必要です。
そうでなければ、検査される側と検査する側が同じ分布からサンプリングされてしまい、独立した確認になりません。

受け入れ基準は、すでに固定されたものです。
ソフトウェアが何のためのものかを決める人たちが、すでに自然言語で書いています。
欠けていたのは、その言葉を守らせる方法です。
書かれた一文は、実際に起きたか起きなかったかがはっきり決まる実行へ対応づけられなければなりません。
その対応づけには、出来上がった実装に黙って合わせてしまわないだけの厳格さが求められます。

それが、nukadoko の役割です。
すべての step は型付きの契約です(境界でバリデーションされる schema を備え、依存関係は実行前に宣言・検査されます)。
すべての `Then` は何を比べ、expected の値がどこから来るかを宣言します。
そして、すべての実行には agent ではなくツールが記録した record が残ります。
自然言語の側は柔らかいままにしてあります。
人が思考する場所だからです。
その下にある対応づけは意図的に硬くしてあります。
保証を担保できるのはその部分だけだからです。

Gherkin は、nukadoko が守ろうとしている対象ではありません。
拠って立つ土台です。
自然言語で受け入れ基準を述べる形式は、そのパーサやツール群、そして教わらずに読める世代の人々ごと、すでに存在しています。
同じ主張をするために、その語彙を一から作り直すのはただの自己満足にすぎません。
ここに Cucumber への郷愁はありません。
保証を担保できなかった部分、すなわち型のない glue、`passed` としか出力しない報告、そして実行時には何も意味しないキーワードこそが、nukadoko が置き換える部分そのものです。

## Install

**インストール**

Node 24 以降が必要です(`package.json` の `engines.node` は `">=24"`)。
Node 24 はフラグなしで `.ts` ファイルを実行できます。
nukadoko は config と step ファイルを Node 自身の型の除去で読み込むので、独自に TypeScript のローダーをインストールすることはありません。
nukadoko は devDependency としてインストールします。

```sh
npm install -D -E nukadoko
```

ブラウザはインストールされません。
Playwright は optional な peer dependency で、`page` か `request` を使う step だけが必要とします。
そうした step を使うプロジェクトでは、nukadoko がテストしているバージョンの Playwright と、それが起動するブラウザを追加します。

```sh
npm install -D -E playwright@1.63.0
npx playwright install chromium
```

peer の範囲は `^1.61.1` なので、すでに 1.61.1 より新しい Playwright 1.x を使っているプロジェクトは、その版のままで構いません。

入れていなければ、何かが実行される前に `nuka check` がその step とこのインストールコマンドを示し、それ以外のコマンドは `tsc` も含めてすべて動きます。
nukadoko の `page` と `request` の型は、Playwright をインストールするまで `any` です。

Ruby のプロジェクトでは、代わりに Gemfile へ `gem "nukadoko", group: :test` を加えます。
Ruby 3.4 以降が必要です。
現時点で実行できる機能は [ruby/README.ja.md](https://github.com/meganemura/nukadoko/blob/main/ruby/README.ja.md) に記載されています。

それぞれのエンジンのコマンドと、片方にだけあるフラグは次のとおりです。
この表は [docs/engines.json](docs/engines.json) から生成されており、conformance の scenario が各エンジンの `--help` と照らし合わせています。

<!-- engines:begin -->
| コマンド | Ruby | TypeScript |
| --- | --- | --- |
| `nuka init` | あり | あり |
| `nuka scaffold` | あり | あり |
| `nuka check` | あり | あり |
| `nuka run` | あり | あり |
| `nuka report` | あり | あり |
| `nuka verdict` | あり | あり |
| `nuka judge` | あり | あり |
| `nuka steps` | あり | あり |
| `nuka describe` | あり | あり |
| `nuka do` | あり | あり |
| `nuka step` | あり | あり |
| `nuka clean` | あり | あり |
| `nuka skill` | あり | あり |
| `nuka sig` | あり | このエンジンにはない |
<!-- engines:end -->

## Beside your unit tests

**ユニットテストの横で**

ユニットテストは、関数を内側から検査します。
scenario は、プログラムを外側から検査します。
その記述は、変更を求めた人が pull request 上でそのまま読めるものです。
日常の開発ループは、`.feature` ファイル、行の種類ごとの step、`nuka check`、`nuka run` の 4 つだけです。

以下の手順では、`Hello, <name>!` を出力する CLI プロジェクトに scenario を 1 つ追加します。
CLI は、Ruby のプロジェクトでは `src/cli.rb`、TypeScript のプロジェクトでは `src/cli.ts` です。
出力のブロックはすべて、実際の実行からコピーしたものです。
お使いのプロジェクトに、インストールから CI までを 1 手順ずつ導入するには、[docs/typescript/adopting.ja.md](docs/typescript/adopting.ja.md) を参照してください。

```sh
nuka init
```

`init` は config(`nukadoko.config.rb` か `nukadoko.config.ts`)と `features/steps/` を作成し、`.gitignore` に `.nukadoko/`、`.env`、`.env.*`、`!.env.example` を追加します。
エンジンごとにほかで用意する項目は、それぞれのページ([Ruby](docs/ruby/reference.ja.md#インストールとコマンド)、[TypeScript](docs/typescript/reference.ja.md#インストールとコマンド))に記載されています。

When の step を scaffold します。
`--command` は、プログラムを scratch のディレクトリで実行し、その `exitCode`、`stdout`、`stderr` を返す step を生成します。
scratch のディレクトリは空のディレクトリで、scenario の終了後に削除されます。
step は nukadoko を通じてプログラムを実行するので、そのプロセスは step record に記録されます。

```sh
nuka scaffold run-greet --pattern "I run greet with {name:string}" --command src/cli.rb
```

`--command` がエントリポイント(TypeScript では `src/cli.ts`)を指定するので、このファイルを編集する必要はありません。
`nuka` を実行したディレクトリに存在しないパスを指定すると、scaffold は拒否します。
値を省くと、その行には TODO が残り、埋めるまで step はファイル名と行番号を示して失敗します。
scaffold が生成する内容は次のとおりです。

```ruby
# features/steps/run_greet.rb
class RunGreet < Nukadoko::Step
  CLI = File.expand_path("src/cli.rb")

  description "Run the command under test in an empty scratch directory"
  pattern "I run greet with {name:string}"
  # Give each field a description: `nuka describe` shows it to whoever picks this step.
  args { string :name }
  returns do
    number :exitCode, null: true
    string :stdout
    string :stderr
  end
  # Set this to false when the program changes nothing outside a scratch directory.
  mutates true

  def run(args:, scratch:)
    Nukadoko.run_command(RbConfig.ruby, [CLI, args.name], cwd: scratch.dir)
  end
end
```

```ts
// features/steps/run-greet.ts
import { defineStep, runCommand, z } from "nukadoko";
import { resolve } from "node:path";

const cli = resolve("src/cli.ts");

export default defineStep({
  description: "Run the command under test in an empty scratch directory",
  pattern: "I run greet with {name:string}",
  // Give each field a .describe(): `nuka describe` shows it to whoever picks this step.
  args: z.object({
    name: z.string(),
  }),
  returns: z.object({
    exitCode: z.number().nullable(),
    stdout: z.string(),
    stderr: z.string(),
  }),
  // Set this to false when the program changes nothing outside a scratch directory.
  mutates: true,
  async run({ scratch }, { name }) {
    return await runCommand(process.execPath, [cli, name], { cwd: scratch.dir() });
  },
});
```

それをもとに Then の step を scaffold します。
`--from run-greet.stdout` は、When の step の `returns` から型を取った `args` のフィールドと、その値を Then の step に渡す `from` のエントリを生成します。
`--description` には、その step が確認する内容を記述します。
省くと description は TODO になり、`nuka check` がそれを注記として報告します。

```sh
nuka scaffold output-says --pattern "the output says {text:string}" --then --from run-greet.stdout --description "The CLI printed exactly this line"
```

Then の step では本体を記述する必要がありません。
step が claim を宣言すると、nukadoko が比較を行います。
actual の値は When の step が返した `stdout`、expected の値は feature の行に記載された `text` です。
record には両方の値がそれぞれの出所とともに残ります。
greet の出力行の末尾には改行が付きますが、feature の行にはその改行が含まれません。
そのため claim は末尾の改行を取り除く `view: "text"` を通して `stdout` を読み取るので、このファイルは編集不要です。


```ruby
# features/steps/output_says.rb
class OutputSays < Nukadoko::Step
  description "The CLI printed exactly this line"
  pattern "the output says {text:string}"
  # Give each field a description: `nuka describe` shows it to whoever picks this step.
  args do
    string :text
    field :stdout, RunGreet.returns[:stdout]
  end
  from stdout: [RunGreet, :stdout]
  # The program ends its output with a newline that the feature line does not show.
  claims [{ actual: "stdout", view: "text", compare: "equal", expected: "text" }]
end
```

```ts
// features/steps/output-says.ts
import { defineStep, z } from "nukadoko";
import runGreet from "./run-greet.ts";

export default defineStep({
  description: "The CLI printed exactly this line",
  pattern: "the output says {text:string}",
  // Give each field a .describe(): `nuka describe` shows it to whoever picks this step.
  args: z.object({
    text: z.string(),
    stdout: runGreet.returns.shape.stdout,
  }),
  from: {
    stdout: [runGreet, "stdout"],
  },
  // The program ends its output with a newline that the feature line does not show.
  claims: [{ actual: "stdout", view: "text", compare: "equal", expected: "text" }],
});
```

feature ファイルには、その 2 行の記述だけを書きます。

```gherkin
# features/greet.feature
Feature: greet

  Scenario: greets by name
    When I run greet with "Ada"
    Then the output says "Hello, Ada!"
```

次のコマンドで実行します。

```sh
nuka run
```

<details>
<summary>成功時と失敗時の出力、実行結果のサマリ</summary>

```text
scenario 1/1  features/greet.feature:4  greets by name
  step 1/2  passed  0.1s  I run greet with "Ada"
  step 2/2  passed  0.0s  the output says "Hello, Ada!"
steps     .nukadoko/runs/run-20261016-123947-b4q6/steps/  2
summary   .nukadoko/runs/run-20261016-123947-b4q6/summary.md
run       .nukadoko/runs/run-20261016-123947-b4q6/run.json
1 scenario: 1 passed, 0 failed  (2s)
```

`nuka run` は何かを実行する前に、対象の scenario に対して `nuka check` と同じ検査結果を出力し、エラーがあれば停止します。
そのため、どの step にも一致しない行が run に届くことはありません。
`nuka check` を単独で実行すると、同じ check が数秒で済みます。

scenario が失敗すると、stderr に該当する step、エラー内容、step record、再実行用のコマンドが出力されます。
次の例では、feature が `"Hi, Ada!"` を期待しています。
成り立たなかった claim は、両方の値とそれぞれの出所を示します。
5 行目の step の `stdout` と、文に記載された `text` です。

```text
scenario 1/1  features/greet.feature:4  greets by name
  step 1/2  passed  0.1s  I run greet with "Ada"
  step 2/2  failed  0.0s  the output says "Hi, Ada!"
      claim broken: "Hello, Ada!" (from:run-greet@5.stdout as text) equal "Hi, Ada!" (sentence:text)
      record  .nukadoko/runs/run-20261024-123634-z9t2/steps/step-20261024-123634-s9j0
steps     .nukadoko/runs/run-20261024-123634-z9t2/steps/  2
summary   .nukadoko/runs/run-20261024-123634-z9t2/summary.md
run       .nukadoko/runs/run-20261024-123634-z9t2/run.json
1 scenario: 0 passed, 1 failed  (0s)
failed	scenario-failed	features/greet.feature:4	greets by name: claim broken: "Hello, Ada!" (from:run-greet@5.stdout as text) equal "Hi, Ada!" (sentence:text)
  do: nuka run features/greet.feature:4
```

同じ内容が Markdown 形式の run サマリにも記録されます。
GitHub Actions では、このサマリが自動的にジョブのサマリページに表示されます。
冒頭部分は次のとおりです。

```text
<!-- nukadoko:run -->
# nukadoko run failed: 1 criterion, 0 held, 1 failed

| verdict | criterion | head default |
| --- | --- | --- |
| failed | `features/greet.feature:4` greets by name | fail@6 |

- `features/greet.feature:4` greets by name: a claim broke at line 6 in default
  - step "the output says "Hi, Ada!"": `claim broken: "Hello, Ada!" (from:run-greet@5.stdout as text) equal "Hi, Ada!" (sentence:text)`; record `steps/step-20261024-123634-s9j0`

- commit: `e26cf85`
- environment: default
- browser: none launched
- selection: full
- nukadoko: 0.21.0
- run: run-20261024-123634-z9t2
- started 2026-10-24T12:36:34.018Z, finished 2026-10-24T12:36:34.449Z (0s)

## Claims

Each line is one claim of a Then: the actual value and where it came from, how it was compared, the expected value and where it came from, whether it held, and the recorded channel that holds the actual value (`measured: none` when no channel does, or when another channel holds the same number). An expected value an earlier step returned or `observe` read gets the same, as `expected measured`.

- `features/greet.feature:6` the output says "Hi, Ada!"
  - "Hello, Ada!" (from:run-greet@5.stdout as text) equal "Hi, Ada!" (sentence:text) broken; measured: observed.processes[0].stdout of step-20261024-123634-plgs
```

</details>

CI では、ユニットテストの横に同じ `nuka run` の 1 行を加えるだけです([docs/ci.ja.md](docs/ci.ja.md) に workflow 全体があります)。

`features/`(feature とその step)と config をコミットしてください。
`.nukadoko/` はコミットしないでください。
そこには step record と run サマリが保存されます。
`nuka init` によってすでに `.gitignore` に追加されています。

HTTP サーバのプログラムは config の `program` に指定すると、nukadoko が run ごとに起動します。
同じ流れを HTTP サーバに対して進める手順は [Web アプリをテストする](docs/web-app.ja.md) を参照してください。

## How a run is judged

**run はどう判定されるか**

run は 3 つの層で断定に達します。
どの層もツールが記録した record であり、agent が入力した 1 行ではありません。

1. **何かが走る前。**
   `nuka run` はまず、選択した scenario に対して `nuka check` と同じ検査を行い、エラーがあれば run を停止します。
   どの step にも一致しない行、2 つの pattern に一致する行、scenario でまだ実行されていない step を参照する `from` などです。
   検出できる問題の一覧は [Wrong before it runs](#wrong-before-it-runs) を参照してください。
2. **Then はそれぞれ claim です。**
   型付きの Then は、アサートするコードを実行しません。
   どの値を読み、その値をどう比べ、期待値がどこから来るかを宣言し、比べるのは nukadoko です。
   成り立たなかった claim は、上記の失敗例のように、両方の値とそれぞれの出所を示します。
   [Claims](docs/spec.ja.md#claims) を参照してください。
3. **受け入れ基準はそれぞれ 1 行です。**
   `run.json` と run サマリには断定の表が含まれます。
   受け入れ基準ごとに 1 行、environment ごとに 1 つのセルです。
   必須のセルが通らなかった行は `failed` です。
   `@with:<switch>` タグの付いた scenario は、その switch を無効にした environment でも対照として実行されます。
   そこで Then が 2 回の run で失敗すれば、行は `proven` です。
   通った場合は `held` のままとなり、Then が switch による違いを確認できていないことを示します。
   `nuka run --base <ref>` は、各受け入れ基準の履歴を追加します。
   基点から見て `new`、`changed`、`unchanged`、`removed` のどれかです。
   新しい受け入れ基準や変わった受け入れ基準は、基点のコードに対して失敗してはじめて `proven` になり、そうでなければ `unproven` です。
   変わっていない受け入れ基準で step が変わったものは、承認されたときの step のもとで通らなければならず、そうでなければ `moved` です。
   [断定](docs/spec.ja.md#断定)を参照してください。

終了コードはこの表に従います。
`failed`、`unproven`、`moved` の行があれば `1` です。
`nuka verdict` は新たな run を開始せず、最新の run が現在の作業ツリーをそのまま判定し、赤が残っていないかを返します。

## Wrong before it runs

**実行する前から間違っている**

Gherkin は、受け入れ基準を実行可能な scenario として記述する形式です。
`.feature` ファイルの中に `Given` / `When` / `Then` の行を書き、各行に対応するコードは別に書きます。
これらのキーワードはこのプロジェクトのものではなく Cucumber のものであり、その定義は [Cucumber 自身の Gherkin リファレンス](https://cucumber.io/docs/gherkin/) にあります。
nukadoko はこの形式を Cucumber 自身のパーサで読み込みます。

```gherkin
Feature: Projects

  Scenario: A new project appears in the list
    Given a project "acme" exists
    Then the project list includes "acme"
```

それらの行の背後にある語彙を調べるために、ソースを読む必要はありません。
`nuka steps --json` が機械可読な形で一覧表示します。
agent の探索ループも、この呼び出しから始まります。
このリポジトリの `examples/todo` には、小さな語彙が入っています。
その出力には次の項目が含まれます。

```json
{
  "name": "add-todo",
  "kind": "typed",
  "patterns": ["a todo titled {title:string} is added"],
  "description": "Create a todo via POST /todos and return the created record",
  "mutates": true,
  "needs": ["request"],
  "needs_browser": false
}
```

この項目は `steps` の下にあり、`steps` はすべての `--json` が出力する envelope `{ schema_version, nukadoko, command, verdict, findings, steps }` の中で `findings` と並んで含まれます。
この呼び出しが import できなかった各 step ファイルは `step-file-import-failed` の finding になります(足りないパッケージが Playwright のときは `playwright-missing` です)。
すべての import が成功すれば `findings` は空です。

何かが実行される前に、`nuka check` があらゆる feature ファイルと step ファイルを読み込み、各問題を報告します。
未定義の step は、最も単純なケースです。
どの step 定義もその行のテキストに一致しないため、run に到達する前に `check` が該当行を特定して報告します。
`nuka check` は `nuka run` と同様に複数のファイルやディレクトリ(`nuka check features/checkout`)を指定でき、`nuka run` が選択するのと同じファイルを検査します。
対象を指定しなければ、プロジェクト全体を検査します。

```
error	undefined-step	features/todo.feature:7	No step definition matches "the todo titled "Walk the dog" is completed"
  do: nuka scaffold --feature features/todo.feature
```

pattern を宣言しているにもかかわらず、スキャン対象の feature ディレクトリ内のどの行にも結び付けられていない step があると、同じメッセージの末尾に `patterned steps no scanned feature line binds:` が追加され、該当する step、pattern、ファイルが出力されます。
文言や pattern を変更すると、まさにこの組み合わせが残ります。
そのため、2 つ目の step を scaffold する前にこの一覧を読んでください。

feature を先に書いたときは、`nuka scaffold --feature <file>` が、`check` が未定義とする行ごとに stub を 1 つ生成します。
これにより、それぞれの文を入力するのは 1 回だけで済みます。

```sh
npx nuka scaffold --feature features/greet.feature
```

```text
features/steps/i-run-greet-with.ts
features/steps/the-output-says.ts
features/steps/the-exit-code-is.ts
```

pattern は、cucumber-expressions がその行を解釈した形そのままになります。
引用符で囲んだ値は `{value:string}`、整数は `{value:int}`、小数は `{value:float}` になり、Then の行には `observe` が TODO の claim step が生成されます。
値を含まない Then の行には stub を生成せず、注記だけを出力します。
行の下の docstring は `docstring: z.string()` のキーに、table は行の配列を表す `table` のキーになります。
`value` の名前を変えるときは、pattern と `args` を一緒に変更してください。
行が 2 通り以上に解釈できるとき(登録済みの型と組み込みの型の両方に一致するとき)や、その解釈がプロジェクト内の別の行にも一致するときは、stub の pattern に行そのものをキャプチャなしで使い、stderr の `note:` 行にその旨が出力されます。
stub は `returns` も `from` も宣言しません。
プログラムを実行する When と、その結果を読む Then には、[Beside your unit tests](#beside-your-unit-tests) と同じように、`--command` と `--then --from` で step を 1 つずつ scaffold してください。
そのファイルには stub がすでにあるので、`--replace` を付けます。
そのため `--feature` は stderr の末尾に `next:` ブロックを出力し、stub ごとに `--replace` 付きの個別 scaffold コマンドを示します。
出力されたコマンドをそのまま実行すると同じ stub を書き直すだけなので、上記のオプションを追加して実行してください。
このコマンドが表示されるのは、生成内容が現在のファイルとバイト単位で一致するときだけです。
`--replace` は、scaffold が何らかのオプションの組み合わせで生成する内容から 1 バイトも変更されていないファイル(`--feature` の stub や、オプションを 1 つ間違えた `--command`・`--from` の step)だけを上書きし、誰かが編集したファイルは拒否します。
`--replace` を付けないときは、拒否時の `do:` 行に `--replace` 付きの同じコマンドが表示されます。

`from` の束縛順序違反は、ふつうの glue には表現すらできない種類のケースです。
型付きの契約がなければ、こうした順序制約を表現する土台自体がないからです。
次の例では、step B が `from` を宣言して step A の返り値を読むにもかかわらず、scenario 内で A がまだ実行されていないうちに B が束ねられており、どちらの step も実行される前に `check` がそれを検出します。

```
error	from-order-violation	features/chain.feature:11	Step "archive-project"'s from.projectId needs step "create-project" to have already run earlier in this scenario, but "create-project" is never bound anywhere in this scenario. This line would fail args validation with certainty
  fix: Put a line that runs step "create-project" earlier in the scenario.
```

この 2 つのケースは一例にすぎません。
`nuka check --codes` を実行すると、既知の finding code が 1 行の説明付きで一覧表示され、どのような問題を検出できるかを確認できます。

step は scenario なしで単独実行でき、実行後に何が残るかを確認できます。
結果は pass/fail の 1 行ではなく、step record です。

```json
{
  "step_record_id": "step-20260804-224640-50lp",
  "step": "add-todo",
  "kind": "do",
  "args": { "title": "Buy milk" },
  "args_origin": { "title": "command_line" },
  "result": { "id": "5c07a3aa-d06a-4421-a708-9d69d8a238e3", "title": "Buy milk", "done": false },
  "status": "passed",
  "observed": {
    "processes": null, "http": 1, "files": null, "unmeasured": [],
    "program_log": { "trace_id": "9c41d07e5b2a4f60b1e83d7c2a90f415", "stamped": 1, "services": { "main": { "lines": 1, "file": "program-log.main.txt", "stamped": 1 } } }
  }
}
```

上記の出力では、紙面の都合により `evidence`、`environment`、および各種タイムスタンプを省略しています。
実際の step record にはそれらも含まれます。

`args_origin` は、各引数の出所を示します。
ここではコマンドラインです。
scenario の中では、capture、docstring、table、または前の step の result です。
`observed` には、step の実行中に nukadoko が計測した内容が記録されます。
キーは次のとおりです。
`processes` は `runCommand` で起動した各プロセスで、stdin と、渡された環境変数も含みます。
環境変数の値が表示されるのは、実在するパス、整数、真偽値のときだけです。
`http` は step が送ったリクエストの数です。
各リクエストは step record の `http.jsonl` に 1 行ずつ記録され、リクエスト本文とレスポンス本文が含まれます。
`files` は、step が scratch のディレクトリ内で変更したファイルと `node:fs` で書き込んだファイルで、その中身も含みます。
`program_log` には、nukadoko がプログラムを起動した場合に、そのログのうち step の trace id を含む行がサービスごとに記録されます。
プログラムへの各リクエストには `traceparent` ヘッダが付与されるため、プログラム側でその値をログの各行に出力できます。
`url` のサービスでは `null` です。
`events` は、プログラムが `{events}` を指定している場合に、文・ジョブ・呼び出しごとの実行内容を [docs/execution-events.ja.md](docs/execution-events.ja.md) の形式で 1 行ずつ記録したものです。
`unmeasured` は、nukadoko が検知したものの計測できない操作の一覧です。
たとえば `runCommand` を通さずに起動したプロセスです。
これにより、計測漏れがあることがわかった record を、完全な記録と誤認せずに済みます。
該当する操作がなかったキーは `null` です。

既存の cucumber-js のスイートも、import を 1 つ切り替えるだけでこの扉から取り込めます(下の [Coming from cucumber-js or Playwright Test](#coming-from-cucumber-js-or-playwright-test) を参照)。
ただし compat の step には型付きの契約がないため、`nuka check` で feature の行を検査する対象がありません。
`nuka do` は、そうした step を名前で実行することを一切拒否します。

`check` は安価な静的ゲートであり、その注記に腐敗が現れます。
`run` は step record の証跡と、run の証跡である run サマリを残します。

## Running this in CI

**CI で実行する**

`nuka run` は選択した scenario を実行前に検査し、エラーがあれば終了コード 1 で停止します。
PR でブラウザを起動せずに検査だけを行うには、`nuka check` を使います。
対象を指定しない場合、`nuka check` は `additionalFeatureDirs` も検査しますが、`nuka run` はそこにある scenario を実行しません。

[CI の設定例](docs/ci.ja.md)と[並列実行や複数環境での実行方法](docs/guide.ja.md#ci-runs-in-depth)を参照してください。

## Agent-first is a design constraint, not a slogan

**agent-first はスローガンではなく、設計上の制約**

agent は、介助なしにループ全体を完了できなければなりません。
まず語彙を確認し(`nuka steps --json`)、契約を読みます(`nuka describe`、schema は JSON Schema です)。
次に step を 1 つ実行し(`nuka do`、step record は stdout に出力され、終了コードで結果が判別できます)、バリデーション済みの result を読んで次の呼び出しを選びます。
語彙に操作が欠けているときは、agent が新しい step を scaffold して実装します。
その後、人間が PR をレビューします。

その制約が、この設計の大部分を生み出しました。
step は単独で実行できる必要があるため、依存関係は World ではなくシグネチャに現れます。
これにより、`this.foo` でデータフローを隠すこともできません。
次の呼び出しが result を読めるように、ツールは result を捨てずにバリデーションします。
agent の報告は run の記録にならないため、ツールが step record を記録します。
これらの性質は、agent と人の両方に役立ちます。
agent が動かせるスイートは、人もデバッグできるスイートです。

それはまた、この設計がどこへ伸びていくかも決めています。
end-to-end の実行には、ブラウザと分単位の時間というコストがかかります。
そのため、scenario を実行せずにどれだけ誤りを判定できるかが、誰にとっても反復の速さをそのまま決めます。
安価なコマンドのループで動く agent にとっては、それがそのまま自分の作業をどれだけ速く修正できるかにつながります。
ここでのあらゆる宣言は、その代価の一部をそうやって負担しています。
そして実行が失敗するたびに立ち返る問いは、`nuka check` がそれをもっと前に検出できなかったか、という点です。

すべてのコマンドが機械可読な形式(`--json`)に対応しています。
リッチな人間向けレポートは Allure に委ねています。

## Skills for coding agents

**コーディング agent のための skill**

nukadoko は [Agent Skills specification](https://agentskills.io/specification) に従う 3 つの skill を同梱しており、Claude Code、Copilot、Cursor、Codex、Gemini CLI のどれからでも読み込めます。

- **nukadoko** はチケットの受け入れ基準をもとに、feature とその証跡となる run を完成させます(語彙を確認し、欠けているものを scaffold し、feature を書いて green になるまで実行し、人がレビューできるよう feature とその run サマリを渡します)。
- **nukadoko-verification** は、プロジェクトの verification skill(動いているアプリを操作する control CLI と機能の地図)の下に scenario を置き、地図のどの主張を scenario で証明するか、CLI と step で 1 つのライブラリを共有する方法、バグ報告を直す前に赤で再現する方法、cleanup の後も証拠を残す方法を扱います。
- **nukadoko-dev-tasks** は、プロジェクトの step を短い feature に組み立て、開発者がすでに動かしている開発環境で実行して、作業(テナントを作る、フラグを切りかえる)を行います([docs/dev-tasks.ja.md](docs/dev-tasks.ja.md))。

```sh
gh skill install meganemura/nukadoko --all   # all three, on any Agent Skills host
nuka skill path                              # the copy matching your installed version
```

既存のスイートの移行には skill がありません。
移行は一度しか起きないので、agent には [docs/typescript/migration.ja.md](docs/typescript/migration.ja.md) を案内します。
その「進め方の決まり」の節は、移行を行う人や agent のために書かれています。

skill を読み込んでいない agent は `node_modules/nukadoko/llms.txt` から始めます。
インストール情報、開発ループ、すべてのコマンド、すべての finding code が 1 つのファイルにまとまっています。
`nuka --help` と `nuka init` の末尾にこのファイルへの案内が表示されます。

どの skill も、CLI が答えられる内容を書き写しません(語彙、契約、拒否の理由はすべて `nuka steps`、`nuka describe`、stderr から得られます)。
それらを書き写した skill は、コマンドが変わった瞬間から嘘をつき始めるからです。

skill が代わりに担うのは、放っておくと agent が自分では思いつかない規律です。
具体的には次の 3 点です。
修復に 3 回失敗したらそこで止め、さらに推測を重ねる代わりに状況を報告します。
契約で `mutates` を宣言している step を最初に実行する前には、一度だけ確認を取ります。
記録済みのファイルを手で編集せず、きれいな記録を作るために既存の記録を削除しません。
そうしなければ、green な実行を最適化する agent は、green への最もコストの低い経路を見つけてしまいます。
そしてその最もコストの低い経路は、たいてい弱い assertion です。

## Coming from cucumber-js or Playwright Test

**cucumber-js や Playwright Test から来る**

既存の Cucumber + Playwright のスイートは、import を `@cucumber/cucumber` から `nukadoko/compat` に 1 つ切り替えるだけで取り込めます。
同じ pattern、hook、World はそのまま動き、各 step の実行では step record が記録され、個別に `defineStep` へ移せます。
この扉は入口であり、行き先ではありません。
compat の step には契約がないため、`nuka check` でその行を検査する基準がなく、green の run で確認できるのは step が実行されたことだけです。
CommonJS のスイートは、モジュール形式を変えるまでこの扉を使えません。
手順は [docs/typescript/migration.ja.md](docs/typescript/migration.ja.md) にあり、公開されている 8 つのスイートの監査は [The compat door](docs/guide.ja.md#the-compat-door) に記載されています。

Gherkin を使わない Playwright Test のスイートでは、元のランナーをそのまま使います。
[docs/typescript/migration-playwright-test.ja.md](docs/typescript/migration-playwright-test.ja.md) では、操作を通常の関数に移し、spec と型付き step の両方から呼び出す手順を説明しています。
移行作業を始める前に nukadoko が適しているかを確認するには、[評価用のプロンプト](docs/guide.ja.md#try-it-against-your-own-suite-first)をお使いのリポジトリで動く agent に貼り付けてください。

## What this does not do

**これがやらないこと**

- **Step record は偽造不可能ではありません。**
  shell アクセスのある agent は、step record を含めどんなファイルでも書き換えられます。
  これは secret の扱いと同じ、正直な限界です。
  nukadoko がなくすのは、agent の **説明** を信頼する必要そのものです。
  実行と計測はツール側が担い、報告を行う agent 側には委ねません。
- **claim がその文の意図どおりの意味になっているかは検査しません。**
  型付きの `Then` は claim を宣言しますが、ツールが保証する範囲は証明より狭いものです。
  record に虚偽は含まれません(各ラベルは値が実際に来た場所を示し、表示される値は比較した値そのものです)。
  また、record の読み手から確認できない方法で claim を成り立たせようとすると、拒否されるか成り立たない扱いになります。
  読み手から確認できる方法は読み手の判断に委ね、その内容が record に示されます。
  run サマリには、各 claim が文の下に比較方法と出所とともに出力され、記録されたどのチャネルにも値がないとき(または同じ数値を別のチャネルも含むとき)には `measured: none` が表示されます。
  定数に対しては `measured: none` が表示されます。
  また、どの claim も判定されなかった scenario がすべて一覧表示されます。
  受け入れ基準が `equal` を意図しているのに `contains-text` で十分か、あるいは `observe` が文の指す対象を読んでいるかは、PR レビューで判断します。
  それ以外の step が description のとおりに正しく動作するかどうかも、PR レビューで判断します。
  ツールが保証するのは入出力の形と実行された事実だけです。
- **`mutates` は信頼される宣言であり、ネットワークから読み取れる内容から導き直すものではありません。**
  HTTP メソッドは書き込みの有無そのものではなく、代理の指標にすぎません。
  純粋にクライアント側だけの状態や、GET で mutate してしまうサーバは、これでは見えません。
  一方で、意味的には純粋な読み取りを POST 上に実装している呼び出し(GraphQL、RPC-over-POST、多くのベンダーの query エンドポイント)は、一度も行っていない書き込みに見えてしまいます。
  この 2 つのケースを一般的な HTTP レイヤーのルールで区別することはできません。
  そのため nukadoko は、HTTP メソッドから書き込みを推測しません。
  詳しい議論は [キーワードの意味論](docs/spec.ja.md#キーワードの意味論) を参照してください。
  step record には計測した各リクエストが事実として残るため、誤った `mutates` の宣言も事後に確認できます。
  判断を担うのは宣言とレビューです。
- **step のすべての操作が見えるわけではありません。**
  記録するのは、step が `fetch`、`node:http`、`node:https`、Playwright、グローバルの `WebSocket` を通して送ったもの、`runCommand` で起動した各プロセス、scratch のディレクトリのファイル、そして自分のプロセスの `node:fs` の書き込みです。
  `runCommand` を通さずに起動したプロセス(プログラム名と引数の数のみ記録されます)、Worker、記録したリクエストを伴わずに step が開くか書き込む接続、`node:http` 上のライブラリ(`ws` パッケージ)で作った WebSocket でハンドシェイク後に送受信する内容は、`observed.unmeasured` に名前だけ記録され、具体的な動作の証拠は残りません。
  ネイティブアドオン、子プロセス自身の通信、子プロセスが scratch のディレクトリおよび自身の作業ディレクトリの外で行う書き込み、step の開始前に開いた接続から読み取るだけの操作、nukadoko の後に入れたインターセプタ(msw など)が直接応答した `fetch` は、まったく記録されません。
- **CommonJS のスイートは、先にモジュール形式を変更しない限り `nukadoko/compat` を使えません**(上記参照)。
- **CI レポーティングと HTML のレンダリングは組み込まれていません。**
  レンダリングを担うのは Allure のダッシュボードです([Reports fill themselves](docs/guide.ja.md#reports-fill-themselves))。
  CI で何が動き何が動かないか、なかでもリトライだけが計画されていない理由は、[CI runs in depth](docs/guide.ja.md#ci-runs-in-depth) で扱っています。

自然言語の層がまったく不要だとチームが判断するなら(何を作るかを決める人とチェックを書く人が同じであるなら)、Playwright Test を直接選ぶのは合理的な判断です。
nukadoko はその判断を否定しません。
nukadoko の意義は、その両者が別人であるところから始まります。
そして、実装のどれだけが「なぜそう書いたのかを尋ねられない相手」によって生成されているかに応じて、その必要性はさらに強まります。

## 誰が何を読むか

コードを書かずに承認する人が読むのは 2 つのものです。
`.feature` を読んで、チケットの意図どおりに書かれているかを確かめます。
run サマリを読んで、何がどの commit で走ったか、そして承認した基点からどの受け入れ基準と step ファイルが変わったかを、比較可能な範囲で確認します。
`.nukadoko/` 配下のファイルと `nuka` のすべてのコマンドは、agent または CI が扱います。
`nuka run` は実行のたびにそのサマリを Markdown 形式で生成します。
サマリには、commit、各 environment、ブラウザ、feature ごとの表(各 environment での各 scenario の断定、所要時間、失敗した step)、各 Then の全 claim の結果と計測したチャネルを載せた Claims の節、どの claim も判定しなかった scenario、計測できない操作を行った各 step、そして失敗した各 scenario の再実行コマンドが含まれます。
GitHub Actions では設定なしでジョブのサマリページに載り、`nuka report --format markdown --out <path>` を使うと、CI の step から PR コメントとして投稿できるコピーを出力できます([docs/ci.ja.md](docs/ci.ja.md))。

nukadoko が記録するのは証跡であり、承認ではありません。
サマリには対象の commit が明記されているため、承認をどこに記録していても(pull request のレビュー、変更チケット、監査ログ)、承認した run と紐づけられます。
nukadoko 自身は承認の記録を作成しません([レビュー](docs/spec.ja.md#レビュー)を参照)。

各 step を自分の目で確認したい場合は、agent と一緒に 1 つの scenario を walk できます。
`nuka run <file>:<line> --step` は各 step の後で、system、ブラウザ、fixture を開いたまま一時停止します。
agent は step record と開いているページのビューを確認者に伝え、その答えが `nuka step next <n> --walk <w>` または `nuka step stop <n> --walk <w>` として返ってきたときにだけ run を進めます。
walk した run では、サマリにその旨が記載されます。
step の合間は、プログラムが外部からの操作を受け付けられる状態にあるからです。
これは scenario を理解するための方法であって、承認する run ではありません([人と一緒の walk](docs/spec.ja.md#人と一緒の-walk)を参照)。

## Status

**現況**

**0.x です。**
1.0 になるまで、public API はどのリリースでも変わり得ます。
これは 0.x の全区間に当てはまるのであって、0.1 で終わる話ではありません。
0.1 に到達するのは roadmap がより多く実現されたという意味であって、公開面が凍結されたという意味ではありません。

実装済みでテストによってカバーされているのは、型付き step、step record、claim と断定の表、condition と対照を備えた environment、`--base`、secret、`nukadoko/compat`、`nuka report` による Allure と cucumber-messages の出力、Markdown の run サマリ、`--step` による 1 つの scenario の walk、腐敗を知らせる注記(`nuka check`)、そして 2 つの agent skill です。
Ruby のエンジンは同じ feature ファイルを読み込み、[conformance/](https://github.com/meganemura/nukadoko/blob/main/conformance/README.md) のすべてのケースと scenario を通します。
まだ実行できない機能は [ruby/README.ja.md](https://github.com/meganemura/nukadoko/blob/main/ruby/README.ja.md) に記載されています。
未実装なのは、AI 支援による glue の変換です(詳しくは [roadmap](docs/spec.ja.md#ロードマップ) を参照してください)。

## Where to go next

**次に読むもの**

- [docs/tutorial.ja.md](docs/tutorial.ja.md): 空のディレクトリから緑の run まで、Ruby または TypeScript で最初の scenario を作成します。
- [docs/writing-scenarios.ja.md](docs/writing-scenarios.ja.md)、[docs/layout.ja.md](docs/layout.ja.md)、[docs/web-app.ja.md](docs/web-app.ja.md): feature と step の書き方、どのファイルに何を書くか、サーバやページのテスト方法を解説します。
- [docs/commands.ja.md](docs/commands.ja.md): すべての `nuka` コマンドのフラグ、出力するファイル、終了コードを一覧にしています。
- [docs/typescript/adopting.ja.md](docs/typescript/adopting.ja.md): お使いのプロジェクトに、インストールから CI までを 1 手順ずつ導入するガイドです。
- [ガイド](docs/guide.ja.md): セットアップの詳細、アップグレード、secret、昇格の前後の step、nukadoko が修正するもの、レポート、自己修復、compat の扉の全体像、CI の詳細、`nuka check` が加える注記をまとめています。
- [docs/ci.ja.md](docs/ci.ja.md): CI の完全な workflow 例です。
- [docs/typescript/migration.ja.md](docs/typescript/migration.ja.md) と [docs/typescript/migration-playwright-test.ja.md](docs/typescript/migration-playwright-test.ja.md): 既存のスイートを取り込む手順を解説します。
- [docs/typescript/upgrading.ja.md](docs/typescript/upgrading.ja.md) と [changelog](https://github.com/meganemura/nukadoko/blob/main/typescript/CHANGELOG.md): バージョン間の変更点と対応手順を確認できます。
- [ruby/README.ja.md](https://github.com/meganemura/nukadoko/blob/main/ruby/README.ja.md): Ruby のエンジンについて説明します。
- [conformance/](https://github.com/meganemura/nukadoko/blob/main/conformance/README.md): 両方のエンジンが同じように判定すべき仕様をまとめています。

## Design

**設計**

課題設定、型付き step、キーワードの意味論、record、environment と secret、レビュー、roadmap、正直な限界を含む設計の全体は、[docs/spec.ja.md](docs/spec.ja.md) にまとめてあります。

English: [README.md](README.md) / [docs/spec.md](docs/spec.md)

## License

**ライセンス**

[MIT](LICENSE)
