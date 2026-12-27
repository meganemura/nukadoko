# 最初の scenario

> 原文は tutorial.md。
> 相違があれば原文が正。

このチュートリアルでは、空のディレクトリから始めて、最初の scenario を作成し、実行が成功するまでを体験します。
Ruby のプロジェクトでも TypeScript のプロジェクトでも使えます。
手順が異なる場合は、エンジン名を付けて別々に説明します。

## 作るもの

`greet` という小さなコマンドラインのプログラムをテストします。
`greet Ada` は `Hello, Ada!` を出力し、0 で終了します。
名前なしの `greet` は stderr に `greet: a name is required` を出力し、1 で終了します。

それぞれの場合に 1 つずつ、計 2 つの scenario を書きます。
scenario は feature ファイルに書いた一連の行で構成されます。
各行に対応する処理を記述したコードが step です。
step では、プログラムを実行するか、claim を宣言します。
claim では、run で計測した値とその行で指定した値を nukadoko が比較します。
このチュートリアルでは、インストール、scenario の記述、check、scaffold、実行の順に進みます。
続いて record を確認し、意図的に claim を失敗させてから後片付けをします。

次のどちらかが必要です。

- Ruby 3.4 以降と Bundler。
- Node 24 以降。

以下の出力はすべて、空のディレクトリで nukadoko 0.29.0(npm)と 0.6.0(gem)を実際に実行して転記したものです。
run の ID、実行時間、一時的なパスは、実行環境によって異なります。

## インストール

新しい空のディレクトリを作成し、そこへ移動します。

Ruby のプロジェクトでは、`Gemfile` の `test` グループに nukadoko を追加し、インストールします。

<!-- engine: ruby -->
```ruby
source "https://rubygems.org"

gem "nukadoko", group: :test
```

<!-- engine: ruby -->
```sh
bundle install
```

TypeScript のプロジェクトでは、`"type": "module"` を指定した `package.json` を作成し、nukadoko を devDependency として特定のバージョンに厳密に固定してインストールします。

<!-- engine: typescript -->
```sh
npm init -y
npm pkg set type=module
npm install -D -E nukadoko
```

このガイドでは、`nuka` はお使いのエンジンのランチャーを指します。
以降の `nuka <arguments>` というコマンドは、実際のプロジェクトではそれぞれ次の形式で実行します。

<!-- engine: ruby -->
```sh
bundle exec nuka init
```

<!-- engine: typescript -->
```sh
npx nuka init
```

次の節でこのコマンドを実行します。
すでにコードとテストがある TypeScript のプロジェクトに nukadoko を追加する場合は、このチュートリアルのあとで [既存のプロジェクトに nukadoko を導入する](typescript/adopting.ja.md) を読んでください。

## nuka init を実行する

プロジェクトのディレクトリで `nuka init` を実行します。
このコマンドにより、設定ファイルと `features/steps/` ディレクトリが作成されます。
また、`.gitignore` に `.nukadoko/` と `.env` 関連の項目(`.env`、`.env.*`、`!.env.example`)が追加されます。
出力される内容はエンジンによって異なります。

Ruby のプロジェクトでは次のとおりです。

<!-- engine: ruby -->
```text
next: read <gem directory>/llms.txt, written for an agent: the loop, every command, and every finding code; its Ruby section is how a Ruby step is written
nukadoko.config.rb
features/steps
.gitignore
```

`next:` の行は、インストールした gem 内のファイルを指しています。
TypeScript のプロジェクトでは次のとおりです。

<!-- engine: typescript -->
```text
nukadoko.config.ts
features/steps
.gitignore
package.json
next: read node_modules/nukadoko/llms.txt, written for an agent: the loop, every command, and every finding code
```

TypeScript のプロジェクトでは、`nuka init` によって `package.json` に `test:scenarios` スクリプトも追加されます。

設定ファイルにはプロジェクトの設定を記述します。
たとえば、scenario を実行する前に起動するプログラムの設定です。
現時点では、空の設定とキーの一覧を参照するコメントだけが入っています。
この CLI プロジェクトには設定は不要です。
各ファイルの配置場所は [プロジェクトの配置](layout.ja.md) で説明しています。

## プログラムと feature を書く

まずテスト対象のプログラムを作成します。
Ruby の場合は `src/greet.rb`、TypeScript の場合は `src/greet.ts` を作成します。

```ruby
# greet: print a greeting for the name given as the first argument.
name = ARGV[0]
if name.nil? || name.empty?
  warn "greet: a name is required"
  exit 1
end
puts "Hello, #{name}!"
```

```ts
// greet: print a greeting for the name given as the first argument.
const name = process.argv[2];
if (!name) {
  process.stderr.write("greet: a name is required\n");
  process.exit(1);
}
process.stdout.write(`Hello, ${name}!\n`);
```

次に `features/greet.feature` を作成します。
このファイルはどちらのエンジンでも同じです。

```gherkin
Feature: greet says hello

  Scenario: greets by name
    When I run greet with "Ada"
    Then it exits with 0
    And the output is "Hello, Ada!"

  Scenario: no name is an error
    When I run greet with ""
    Then it exits with 1
    And the error says "greet: a name is required"
```

各 scenario には、操作を行う `When` の行が 1 つと、結果についての claim を宣言する `Then` の行が 2 つ含まれます。

## 確かめる

`nuka check` を実行します。
このコマンドは feature ファイルと step ファイルを読み込むだけで、何も実行しません。
step の各行に対して 1 つずつ、合計 6 つの finding が出力されます。
どちらのエンジンも同じテキストを出力します。
最初の 2 つは次のとおりです。
残りの 4 つも同じ形式です。

```text
error	undefined-step	features/greet.feature:4	No step definition matches "I run greet with "Ada""
  do: nuka scaffold --feature features/greet.feature
error	undefined-step	features/greet.feature:5	No step definition matches "it exits with 0"
  do: nuka scaffold --feature features/greet.feature
```

コマンドは 1 で終了します。
各 finding には、重大度、コード、場所、メッセージが含まれます。
その下の `do:` の行には、問題を修正するためのコマンドが表示されます。

ここでは `do:` のコマンドを実行しないでください。
このコマンドは、各行が必要とする step ごとにスタブファイルを 1 つずつ作成します。
6 つの行に対して 4 つのスタブが生成されます。
スタブには pattern と、"not implemented" の例外を投げる本体が記述されているため、各本体を手で置き換える必要があります。
次の節では、スタブを使う代わりに、別の名前の完成した step を生成します。
もし `do:` のコマンドを実行してしまった場合は、先に `features/steps/` 内の 4 つのスタブファイルを削除してください。
同じ pattern の step が 2 つ存在すると、`nuka check` が失敗します。

## step を scaffold する

次の 4 つのコマンドを実行します。
最初のコマンドではプログラムを指定するため、エンジンごとに異なります。

<!-- engine: ruby -->
```sh
nuka scaffold run-greet --pattern "I run greet with {name:string}" --command src/greet.rb --argv name
```

<!-- engine: typescript -->
```sh
nuka scaffold run-greet --pattern "I run greet with {name:string}" --command src/greet.ts --argv name
```

残りの 3 つのコマンドはどちらのエンジンでも同じです。

```sh
nuka scaffold exits-with --pattern "it exits with {code:int}" --then --from run-greet.exitCode
nuka scaffold output-is --pattern "the output is {text:string}" --then --from run-greet.stdout
nuka scaffold error-says --pattern "the error says {text:string}" --then --from run-greet.stderr
```

各コマンドは、生成したファイルのパスを出力します。
たとえば `features/steps/run_greet.rb` や `features/steps/run-greet.ts` です。

- `--command <entry point>` は、新しい空の scratch のディレクトリでプログラムを実行し、`exitCode`、`stdout`、`stderr` を返す step を生成します。
- `--argv <key>` は、指定した名前のキャプチャを空白で分割し、プログラムの引数として渡します。
- `--then` は `Then` の行用の step を生成します。
  この step は claim を宣言するだけで、独自のコードは実行しません。
- `--from <step>.<key>` は、前の step が返した値で引数を埋めます。
  `--then` および 1 つのキャプチャと組み合わせると、claim がその 2 つの値を比較します。

最初のコマンドは、`greet` を実行する step `run-greet` を生成します。
3 つ目のコマンドは、次の `output-is` を生成します。
このファイルにはアサーションを実行するコードはありません。
代わりに、claim を 1 つ宣言しています。
`run-greet` の `stdout` をテキストとして読み取った値が、行の `text` キャプチャと等しいことを表す claim です。

```ruby
# frozen_string_literal: true

class OutputIs < Nukadoko::Step
  description "TODO: describe output-is"
  pattern "the output is {text:string}"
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
import { defineStep, z } from "nukadoko";
import runGreet from "./run-greet.ts";

export default defineStep({
  description: "TODO: describe output-is",
  pattern: "the output is {text:string}",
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

`text` ビューは、最後の改行を含め、値の末尾にある空白を取り除きます。
そのため、`"Hello, Ada!\n"` は `"Hello, Ada!"` と等しくなります。
claim の全フィールドについては [Claims](spec.ja.md#claims) を読んでください。
`from` については [step の連鎖](spec.ja.md#step-の連鎖) を読んでください。

## 実行する

`nuka run` を実行します。
このコマンドは step をもう一度チェックしてから、すべての scenario を実行します。

```text
scenario 1/2  features/greet.feature:3  greets by name
  step 1/3  passed  0.1s  I run greet with "Ada"
  step 2/3  passed  0.0s  it exits with 0
  step 3/3  passed  0.0s  the output is "Hello, Ada!"
scenario 2/2  features/greet.feature:8  no name is an error
  step 1/3  passed  0.1s  I run greet with ""
  step 2/3  passed  0.0s  it exits with 1
  step 3/3  passed  0.0s  the error says "greet: a name is required"
steps     .nukadoko/runs/run-20261203-225738-vv3x/steps/  6
summary   .nukadoko/runs/run-20261203-225738-vv3x/summary.md
run       .nukadoko/runs/run-20261203-225738-vv3x/run.json
2 scenarios: 2 passed, 0 failed  (0s)
```

コマンドは 0 で終了します。
`scenario` の行は、scenario の場所と名前を示します。
`step` の行は、状態、実行時間、feature の行のテキストを示します。
`steps`、`summary`、`run` の行は run の record のパスを示し、最後の行は集計結果を示します。

## run が残したものを読む

実行ごとに `.nukadoko/runs/<run_id>/` ディレクトリが 1 つ生成されます。
`nuka init` で追加された `.gitignore` の設定により、このディレクトリは git の管理対象外になります。
`run.json` はプログラムが読み取るための run 全体の record です。
`summary.md` は同じ run の内容を人が読むためのものです。
たとえば、pull request 上で確認する際に使います。
`steps/` 配下には実行した step ごとにディレクトリが作られ、それぞれに `record.json` とその step が生成したファイルが入ります。
完全な一覧は [state ディレクトリ](layout.ja.md#state-ディレクトリ) にあります。

次は `summary.md` の冒頭です。

```text
<!-- nukadoko:run -->
# nukadoko run passed: 2 criteria, 2 held

| verdict | criterion | head default |
| --- | --- | --- |
| held | `features/greet.feature:3` greets by name | pass |
| held | `features/greet.feature:8` no name is an error | pass |

- commit: unknown (no git state was readable when the run started)
- environment: default
- browser: none launched
- selection: full
- nukadoko: 0.29.0
- run: run-20261203-225738-vv3x
- started 2026-12-03T22:57:37.878Z, finished 2026-12-03T22:57:38.297Z (0s)
```

`nukadoko` の行にはエンジンのバージョンが表示されます。
この抜粋は TypeScript のプロジェクトの例で、Ruby のプロジェクトではこの行に gem のバージョンが表示されます。
たとえば `0.6.0` です。
`commit` の行が `unknown` になっているのは、チュートリアルのディレクトリが git リポジトリではないからです。
git リポジトリ内で実行すると、この行には実行対象のコミットが表示されます。
各 record の全フィールドについては [Records](spec.ja.md#records) を読んでください。

## わざと失敗させる

`features/greet.feature` の期待値を変更します。
6 行目の `"Hello, Ada!"` を `"Hello, Ada."` に置き換えます。
次に、最初の scenario だけを実行します。
引数として feature ファイルと scenario の行番号を指定します。

```sh
nuka run features/greet.feature:3
```

```text
scenario 1/1  features/greet.feature:3  greets by name
  step 1/3  passed  0.1s  I run greet with "Ada"
  step 2/3  passed  0.0s  it exits with 0
  step 3/3  failed  0.0s  the output is "Hello, Ada."
      claim broken: "Hello, Ada!" (from:run-greet@4.stdout as text) equal "Hello, Ada." (sentence:text)
      record  .nukadoko/runs/run-20261203-225756-dbl4/steps/step-20261203-225756-6w9w
steps     .nukadoko/runs/run-20261203-225756-dbl4/steps/  3
summary   .nukadoko/runs/run-20261203-225756-dbl4/summary.md
run       .nukadoko/runs/run-20261203-225756-dbl4/run.json
1 scenario: 0 passed, 1 failed  (0s)
failed	scenario-failed	features/greet.feature:3	greets by name: claim broken: "Hello, Ada!" (from:run-greet@4.stdout as text) equal "Hello, Ada." (sentence:text)
  do: nuka run features/greet.feature:3
```

コマンドは 1 で終了します。
`claim broken` の行は、左に実際の値を、右に期待する値を示します。
`record` の行は、失敗した step の step record のパスを示します。
最後の 2 行は `do:` 行付きの finding で、この scenario を再実行するコマンドが記載されています。

6 行目を `"Hello, Ada!"` に戻して同じコマンドを再実行します。
最後の行は `1 scenario: 1 passed, 0 failed  (0s)` になります。

## 注記を片づける

run は成功していますが、`nuka check` はどちらのエンジンでもまだ 7 つの注記を出力し、0 で終了します。
`step-description-todo` の注記は、scaffold が生成した `TODO` の description がまだ残っている step を示します。
`schema-field-undescribed` の注記は、description が設定されていないフィールドがある step を示します。
Ruby のプロジェクトでは、`output-is` についての 2 つの注記は次のとおりです。
TypeScript の注記も同じ 2 つのコードで、対象のフィールドは `args.text` と `args.stdout` として示されます。

<!-- engine: ruby -->
```text
note	step-description-todo	features/steps/output_is.rb	Step "output-is" still has the description nuka scaffold wrote ("TODO: describe output-is"); nuka steps and nuka describe show it to whoever picks a step, so say what the step does.
  fix: Replace the description with one sentence that says what the step does.
note	schema-field-undescribed	features/steps/output_is.rb	Step "output-is" has schema fields with no description: text, stdout
  fix: Give each field a description, so nuka steps and an agent can say what it means.
```

4 つの step ファイルを編集します。
3 つの `Then` の step では、`TODO` の description を 1 文の説明に置き換えます。
4 つの step すべてで、各フィールドに description を追記し、description を求めるコメントを削除します。
`from` で `run-greet` から引き継ぐフィールドには、`run-greet` 側の description がそのまま反映されます。
編集したあとの `run-greet` の `returns` のフィールドは次のとおりです。

```ruby
  returns do
    number :exitCode, "The process exit code", null: true
    string :stdout, "Everything greet wrote to stdout"
    string :stderr, "Everything greet wrote to stderr"
  end
```

```ts
  returns: z.object({
    exitCode: z.number().nullable().describe("The process exit code"),
    stdout: z.string().describe("Everything greet wrote to stdout"),
    stderr: z.string().describe("Everything greet wrote to stderr"),
  }),
```

編集したあとの `exits-with` は次のとおりです。

```ruby
class ExitsWith < Nukadoko::Step
  description "The exit code of the greet run is exactly this"
  pattern "it exits with {code:int}"
  args do
    number :code, "The expected exit code"
    field :exitCode, RunGreet.returns[:exitCode]
  end
  from exitCode: [RunGreet, :exitCode]
  claims [{ actual: "exitCode", compare: "equal", expected: "code" }]
end
```

```ts
import { defineStep, z } from "nukadoko";
import runGreet from "./run-greet.ts";

export default defineStep({
  description: "The exit code of the greet run is exactly this",
  pattern: "it exits with {code:int}",
  args: z.object({
    code: z.number().describe("The expected exit code"),
    exitCode: runGreet.returns.shape.exitCode,
  }),
  from: {
    exitCode: [runGreet, "exitCode"],
  },
  claims: [{ actual: "exitCode", compare: "equal", expected: "code" }],
});
```

注記では `mutates` については指摘されません。
`run-greet` はプログラムを実行するだけなので、`false`(Ruby では `mutates false`)にしてかまいません。
後続の scenario が読み取る system を変更する step で `true` のままにする必要がある条件は、[step の契約](writing-scenarios.ja.md#step-の契約) で説明しています。
編集が終わったら、`nuka check` をもう一度実行します。

```text
ok: no issues found
```

`nuka run` をもう一度実行すると、2 つの scenario がどちらも通ります。

## 次に読むもの

- [scenario と step を書く](writing-scenarios.ja.md) では、複数のプログラムを対象に、feature の行や claim を書く方法を説明します。
- [Web アプリをテストする](web-app.ja.md) では、HTTP API、ブラウザ上のページ、Rails アプリなどのサーバをテストする方法を説明します。
- [プロジェクトの配置](layout.ja.md) では、nukadoko プロジェクトの各ファイルをどこに配置するかを説明します。
- [コマンド](commands.ja.md) は、すべての `nuka` コマンドとオプションの一覧です。
- [Ruby エンジン](ruby/reference.ja.md) と [TypeScript エンジン](typescript/reference.ja.md) では、各エンジンにおける step の書き方を説明します。
- [CI で nukadoko を実行する](ci.ja.md) では、すべての pull request で scenario を実行する方法を説明します。

[English](tutorial.md)
