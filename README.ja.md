# nukadoko

[![npm version](https://img.shields.io/npm/v/nukadoko?logo=npm)](https://www.npmjs.com/package/nukadoko)
[![Gem Version](https://img.shields.io/gem/v/nukadoko?logo=rubygems)](https://rubygems.org/gems/nukadoko)

> 実装が自動生成される今でも、それを確かめる側まで自動生成には任せられません。
> 自然言語の受け入れ基準と実際の実行内容を結ぶのは、実行前に検査する型付き step の契約、ツールが計測した step record、そして証跡となる run サマリです。

> 原文は README.md。
> 相違があれば原文が正。

nukadoko は、型付き step の契約のもとで Gherkin の scenario を実行し、実行ごとにツールが計測した step record を書き出します。
受け入れ基準は、それを定める人たちの言語のまま残ります。
各 run はコミットと条件に結び付いた Markdown 形式の run サマリで終わります。
`nuka run --base <ref>` を使うと、基点から見た各受け入れ基準の分類 (追加、変更、変更なし、削除)、追加・変更したものが基点のコードで失敗したか、そして変更のないものが承認時の step で今も成り立つかも示します。
人は `.feature` とそのサマリを読みます。
承認をどこに記録するかは nukadoko の外に置かれます。

2 つのエンジンが同じ仕様を実装し、同じ feature ファイルを読み込みます。
Ruby の gem ([ruby/README.ja.md](https://github.com/meganemura/nukadoko/blob/main/ruby/README.ja.md)) と TypeScript の npm パッケージ ([typescript/README.ja.md](https://github.com/meganemura/nukadoko/blob/main/typescript/README.ja.md)) です。
[conformance/](https://github.com/meganemura/nukadoko/blob/main/conformance/README.md) のケースと scenario により、両方のエンジンが同じように振る舞うことを確かめています。

[インストール](#install) | [チュートリアル](docs/tutorial.ja.md) | [ドキュメント](docs/README.ja.md) | [ドキュメントサイト](https://meganemura.github.io/nukadoko/ja/)

## Why nukadoko

**なぜ nukadoko か**

コードはますます、プロンプトから確率的に生成されるようになっています。
生成された実装を正しいと呼ぶには、生成 *前* に固定されていて動かない基準が必要です。
そうでなければ、検査される側と検査する側が同じ分布から生まれてしまいます。

受け入れ基準は、ソフトウェアの目的を決める人たちが自然言語で書いている、すでに固定された基準です。
nukadoko はその下に硬い対応づけを用意します。
実行前に検査する型付き step の契約、アサート用のコードなしで宣言した出所を比べる `Then` の claim、そして agent の報告ではなくツールが書く step record です。

Gherkin は nukadoko が守ろうとする対象ではなく、Cucumber 自身のパーサで共有する土台です。
型のない glue、中身が見えない `passed` 出力、意味のないキーワードを、契約と証跡に置き換えます。
背景の全体、agent-first の設計、正直な限界は [docs/concepts.ja.md](docs/concepts.ja.md) を参照してください。

## Install

**インストール**

どちらのエンジンも同じ `nuka` CLI を動かし、同じ conformance スイートを通過します。
プロジェクトに合うエンジンを選んでください。

**Ruby** (Ruby 3.4 以降) では、`Gemfile` に gem を追加します。

<!-- engine: ruby -->
```ruby
gem "nukadoko", group: :test
```

```sh
bundle install
```

Rake 連携や Rails Hyperdrive の companion skill 導入など、gem 固有の詳細は [ruby/README.ja.md](https://github.com/meganemura/nukadoko/blob/main/ruby/README.ja.md) にあります。

**TypeScript** (Node 24 以降) では、devDependency として入れます。
Node 24 は自身の型の除去で `.ts` を読み込むため、別のローダーは不要です。

```sh
npm install -D -E nukadoko
```

Playwright は任意の peer dependency (`^1.61.1`) で、`page` か `request` を使う step だけが必要とします。
入っていなければ、何かを実行する前に `nuka check` が該当の step と次のインストールコマンドを表示し、ほかのコマンドはすべて動きます (Playwright を入れるまで `page` と `request` の型は `any` です)。

```sh
npm install -D -E playwright@1.63.0
npx playwright install chromium
```

パッケージ固有の詳細は [typescript/README.ja.md](https://github.com/meganemura/nukadoko/blob/main/typescript/README.ja.md) にあります。

各エンジンが提供するコマンドの一覧です。
[docs/engines.json](docs/engines.json) から生成され、conformance の scenario が各エンジンの `--help` と照合しています。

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
scenario は、プログラムを外側から検査し、レビューする人が pull request 上でそのまま読める文になります。
以下の手順では、`Hello, <name>!` を出力する CLI (Ruby では `src/cli.rb`、TypeScript では `src/cli.ts`) に scenario を 1 つ追加します。
出力のブロックはすべて実際の実行からコピーしたものです。

```sh
nuka init
```

`init` は config (`nukadoko.config.rb` か `nukadoko.config.ts`) と `features/steps/` を作り、`.gitignore` に `.nukadoko/`、`.env`、`.env.*`、`!.env.example` を追加します。
エンジン固有の準備は [Ruby](docs/ruby/reference.ja.md#インストールとコマンド) と [TypeScript](docs/typescript/reference.ja.md#インストールとコマンド) にあります。

`--command` を付けて When の step を scaffold します (TypeScript では `src/cli.ts` を指定します)。
nukadoko を通じて一時的な scratch のディレクトリでプログラムを実行し、プロセスを記録し、`exitCode`、`stdout`、`stderr` を返します。

```sh
nuka scaffold run-greet --pattern "I run greet with {name:string}" --command src/cli.rb
```

存在しないパスは拒否され、値を省くと埋めるまで失敗する TODO が残ります。
scaffold の生成結果は次のとおりです。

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

`--then --from run-greet.stdout` を付けて、そこから Then の step を scaffold します。
`--from` が When の step の `returns` から `args` フィールドの型を取り、`--description` によって TODO の注記が残るのを防ぎます。

```sh
nuka scaffold output-says --pattern "the output says {text:string}" --then --from run-greet.stdout --description "The CLI printed exactly this line"
```

Then の step は、アサート用のコードを書く代わりに claim を宣言します。
nukadoko が `stdout` (`view: "text"` で末尾の改行を除去) と feature 行の `text` を比べ、両方の値と出所を記録します。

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

feature を書きます。

```gherkin
# features/greet.feature
Feature: greet

  Scenario: greets by name
    When I run greet with "Ada"
    Then the output says "Hello, Ada!"
```

実行します。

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

`nuka run` は実行前に選択した scenario を検査します。
同じ検査を単独で実行する `nuka check` は数秒で終わります。
claim が成り立たなかった場合 (ここでは `"Hi, Ada!"` を期待)、stderr には両方の値、出所、step record、再実行コマンドが表示されます。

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

同じ内容が `summary.md` に出力され、GitHub Actions ではジョブのサマリページに自動で表示されます。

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

`features/` と config をコミットし、`.nukadoko/` は無視したままにしてください。
CI の workflow は [docs/ci.ja.md](docs/ci.ja.md) に、HTTP サーバやブラウザアプリのテストは [docs/web-app.ja.md](docs/web-app.ja.md) にあります。

## How a run is judged

**run はどう判定されるか**

すべての run は、ツールが記録する 3 つの層で断定に達します。

1. **実行前の静的検査。**
   `nuka run` はまず `nuka check` を実行し、未定義の step、あいまいな pattern、まだ実行されていない step を参照する `from` などのエラーがあれば停止します。
   すべての finding code は `nuka check --codes` で確認できます。
2. **すべての `Then` に対する宣言的な claim。**
   型付きの `Then` はアサート用のコードを実行しません。
   nukadoko が宣言された actual と expected の値を比べ、両方の値、出所、計測したチャネル (値を含むチャネルがなければ `measured: none`) を記録します。
   詳細は [Claims](docs/spec.ja.md#claims) を参照してください。
3. **受け入れ基準ごとの断定の表。**
   `run.json` と `summary.md` が environment ごとに各受け入れ基準を判定します。
   必須のセルが通らなかった行は `failed`、対照のセル (`@with:<switch>`) が Then で 2 回失敗した行は `proven`、そこでも通った行は `held` です。
   `nuka run --base <ref>` を指定すると、各受け入れ基準に `new`、`changed`、`unchanged`、`removed` の区分も付きます。
   新規と変更の行は基点のコードで失敗してはじめて `proven` (そうでなければ `unproven`) になり、変更のない行で step が変わったものは承認時の step で通らなければ `moved` になります。
   詳細は [断定](docs/spec.ja.md#断定) を参照してください。

`failed`、`unproven`、`moved` の行があれば終了コードは `1` です。
`nuka verdict` は新しい run を始めずに、最新の run が現在の作業ツリーを判定し、赤が残っていないかを返します。
人と 1 つの scenario を 1 step ずつたどるときは `nuka run <file>:<line> --step` で始め、`nuka step next` か `nuka step stop` で進めます。
詳しくは [docs/running.ja.md](docs/running.ja.md) と [docs/concepts.ja.md](docs/concepts.ja.md) を参照してください。

## Skills for coding agents

**コーディング agent のための skill**

nukadoko は [Agent Skills specification](https://agentskills.io/specification) に準拠した 3 つの skill を同梱しています。

- **nukadoko** はチケットの受け入れ基準から `.feature`、step、人のレビュー用の run サマリまでを仕上げます。
- **nukadoko-verification** は制御用ライブラリを共有し、バグをまず赤で再現しながら、プロジェクトの verification skill を scenario で裏付けます。
- **nukadoko-dev-tasks** はプロジェクトの step を短い feature に組み立て、稼働中の開発環境での作業に使います ([docs/dev-tasks.ja.md](docs/dev-tasks.ja.md))。

```sh
gh skill install meganemura/nukadoko --all   # all three, on any Agent Skills host
nuka skill path                              # the copy matching your installed version
```

gem と npm パッケージはどちらも、導入情報、ループ、コマンド、finding code を 1 ファイルにまとめた `llms.txt` を同梱しており、`nuka --help` と `nuka init` の末尾でも案内します。
agent の規律 (修復の失敗 3 回で止める、`mutate` する step の初回実行前に確認する、record を編集・削除しない) やループの回し方は [docs/agents.ja.md](docs/agents.ja.md) を参照してください。

## Documentation

**ドキュメント**

全体の地図は [docs/README.ja.md](docs/README.ja.md) または[ドキュメントサイト](https://meganemura.github.io/nukadoko/ja/)で参照できます。

| 分類 | ガイド |
| --- | --- |
| はじめに | [concepts](docs/concepts.ja.md)、[tutorial](docs/tutorial.ja.md) |
| 書いて動かす | [writing-scenarios](docs/writing-scenarios.ja.md)、[layout](docs/layout.ja.md)、[web-app](docs/web-app.ja.md)、[running](docs/running.ja.md)、[reports](docs/reports.ja.md)、[ci](docs/ci.ja.md)、[dev-tasks](docs/dev-tasks.ja.md)、[agents](docs/agents.ja.md)、[commands](docs/commands.ja.md) |
| 移行 | [migrating](docs/migrating.ja.md)、[ruby/migration](docs/ruby/migration.ja.md)、[typescript/doors](docs/typescript/doors.ja.md)、[typescript/migration](docs/typescript/migration.ja.md)、[typescript/migration-playwright-test](docs/typescript/migration-playwright-test.ja.md) |
| エンジン | [ruby/reference](docs/ruby/reference.ja.md) ([README](https://github.com/meganemura/nukadoko/blob/main/ruby/README.ja.md)、[CHANGELOG](https://github.com/meganemura/nukadoko/blob/main/ruby/CHANGELOG.md))、[typescript/reference](docs/typescript/reference.ja.md) ([README](https://github.com/meganemura/nukadoko/blob/main/typescript/README.ja.md)、[CHANGELOG](https://github.com/meganemura/nukadoko/blob/main/typescript/CHANGELOG.md))、[typescript/upgrading](docs/typescript/upgrading.ja.md)、[conformance](https://github.com/meganemura/nukadoko/blob/main/conformance/README.md) |
| リファレンス | [intent](docs/intent.ja.md)、[execution-events](docs/execution-events.ja.md)、[spec](docs/spec.ja.md) |

## Status

**現況**

**0.x です。**
1.0 まで (0.1 だけでなく 0.x 全体で)、public API はどのリリースでも変更される可能性があります。

Ruby と TypeScript の両方のエンジンが同じ feature ファイルを読み込み、[conformance/](https://github.com/meganemura/nukadoko/blob/main/conformance/README.md) のすべてのケースと scenario を通過します。
現在実装されているのは、型付き step、step record、claim と断定の表、condition と対照を備えた environment、`--base`、secret、compat 移行の扉、`nuka report` による Allure と cucumber-messages 出力、Markdown の run サマリ、`--step` の walk、`nuka check` の注記、そして 3 つの agent skill です。
未実装なのは AI 支援による glue の変換です。
詳細は[ロードマップ](docs/spec.ja.md#ロードマップ)を参照してください。

## License

**ライセンス**

[MIT](LICENSE)

---

[English](README.md)
