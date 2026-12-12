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

それぞれの場合に 1 つずつ、2 つの scenario を書きます。
scenario は feature ファイルに書いた一連の行で構成されます。
各行に対応する処理を記述したコードが step です。
step はプログラムを実行することも、claim を置くこともできます。
claim では、run で計測した値とその行で指定した値を nukadoko が比較します。
インストール後に scenario を書き、check と scaffold を経て実行します。
続いて record を読み、意図的に claim を失敗させてから後片付けをします。

次のどちらかが必要です。

- Ruby 3.4 以降と Bundler。
- Node 22 系なら 22.18 以降、または Node 23.6 以降。

以下の出力はすべて、空のディレクトリで nukadoko 0.29.0(npm)と 0.6.0(gem)を実際に実行して写したものです。
run の ID、時間、一時的なパスは、あなたのマシンでは違います。

## インストール

新しい空のディレクトリを作り、そこに移ります。

Ruby のプロジェクトでは、`Gemfile` の `test` グループに nukadoko を加えて、インストールします。

<!-- engine: ruby -->
```ruby
source "https://rubygems.org"

gem "nukadoko", group: :test
```

<!-- engine: ruby -->
```sh
bundle install
```

TypeScript のプロジェクトでは、`"type": "module"` を持つ `package.json` を作り、nukadoko を devDependency として、1 つの版に厳密に固定してインストールします。

<!-- engine: typescript -->
```sh
npm init -y
npm pkg set type=module
npm install -D -E nukadoko
```

このガイドで `nuka` は、あなたのエンジンのランチャーを意味します。
以下の `nuka <arguments>` というコマンドは、実際のプロジェクトではそれぞれ次のどちらかです。

<!-- engine: ruby -->
```sh
bundle exec nuka init
```

<!-- engine: typescript -->
```sh
npx nuka init
```

次の節でこのコマンドを実行します。
コードとテストをすでに持つ TypeScript のプロジェクトに nukadoko を加えるなら、このチュートリアルのあとで [既存のプロジェクトに nukadoko を導入する](typescript/adopting.ja.md) を読んでください。

## nuka init を実行する

プロジェクトのディレクトリで `nuka init` を実行します。
これは設定ファイルと `features/steps/` ディレクトリを書きます。
`.gitignore` には `.nukadoko/` と `.env` の項目(`.env`、`.env.*`、`!.env.example`)を加えます。
2 つのエンジンは違う行を出力します。

Ruby のプロジェクトでは次のとおりです。

<!-- engine: ruby -->
```text
next: read <gem directory>/llms.txt, written for an agent: the loop, every command, and every finding code; its Ruby section is how a Ruby step is written
nukadoko.config.rb
features/steps
.gitignore
```

`next:` の行は、インストールした gem の中のファイルを名指します。
TypeScript のプロジェクトでは次のとおりです。

<!-- engine: typescript -->
```text
nukadoko.config.ts
features/steps
.gitignore
package.json
next: read node_modules/nukadoko/llms.txt, written for an agent: the loop, every command, and every finding code
```

TypeScript のプロジェクトでは、`nuka init` は `package.json` に `test:scenarios` スクリプトも加えます。

設定ファイルはプロジェクトの設定を持ちます。
たとえば、scenario を走らせる前に起動するプログラムです。
いまは空の設定と、キーの一覧を指すコメントだけを持ちます。
この CLI のプロジェクトには設定は要りません。
各ファイルをどこに置くかは [プロジェクトの配置](layout.ja.md) にあります。

## プログラムと feature を書く

まずテスト対象のプログラムを書きます。
Ruby の読者は `src/greet.rb` を、TypeScript の読者は `src/greet.ts` を書きます。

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

次に `features/greet.feature` を書きます。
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

各 scenario には、動作する `When` の行が 1 つと、結果について claim を置く `Then` の行が 2 つあります。

## 確かめる

`nuka check` を実行します。
これは feature ファイルと step ファイルを読み、何も実行しません。
step の行 1 つにつき 1 つ、6 つの finding を出力します。
どちらのエンジンも同じテキストを出力します。
最初の 2 つは次のとおりで、残りの 4 つも同じ形です。

```text
error	undefined-step	features/greet.feature:4	No step definition matches "I run greet with "Ada""
  do: nuka scaffold --feature features/greet.feature
error	undefined-step	features/greet.feature:5	No step definition matches "it exits with 0"
  do: nuka scaffold --feature features/greet.feature
```

コマンドは 1 で終了します。
各 finding は、重大度、コード、場所、メッセージを持ちます。
その下の `do:` の行は、それを直すコマンドです。

ここでは `do:` のコマンドを実行しないでください。
これは行が必要とする step ごとに 1 つのスタブを書きます。
6 行に対して 4 つのスタブです。
スタブは pattern と、"not implemented" を投げる本体を持つので、各本体を手で置き換えなければなりません。
次の節では、スタブの代わりに、別の名前の完全な step を書きます。
`do:` のコマンドを実行してしまったら、先に `features/steps/` の 4 つのスタブのファイルを消してください。
同じ pattern の step が 2 つあると、`nuka check` が失敗するからです。

## step を scaffold する

次の 4 つのコマンドを実行します。
最初のコマンドはプログラムを名指すので、エンジンごとに違います。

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

各コマンドは、書いたファイルのパスを出力します。
たとえば `features/steps/run_greet.rb` や `features/steps/run-greet.ts` です。

- `--command <entry point>` は、新しい空の scratch のディレクトリでプログラムを実行し、`exitCode`、`stdout`、`stderr` を返す step を書きます。
- `--argv <key>` は、その名前のキャプチャを空白で分けて、プログラムの引数にします。
- `--then` は `Then` の行のための step を書きます。
  その step は claim を置き、自分のコードは実行しません。
- `--from <step>.<key>` は、前の step が返した値から引数を埋めます。
  `--then` とキャプチャ 1 つと組み合わせると、claim がその 2 つを比べます。

最初のコマンドは、`greet` を実行する step である `run-greet` を書きます。
3 つ目のコマンドは、下に示す `output-is` を書きます。
これには assert するコードがありません。
claim を 1 つ宣言します。
`run-greet` の `stdout` をテキストとして読んだものが、行の `text` キャプチャと等しい、という claim です。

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

`text` ビューは、値の末尾の空白を、最後の改行も含めて取り除きます。
だから `"Hello, Ada!\n"` は `"Hello, Ada!"` と等しくなります。
claim のフィールドの全体は [Claims](spec.ja.md#claims) を読んでください。
`from` については [step の連鎖](spec.ja.md#step-の連鎖) を読んでください。

## 実行する

`nuka run` を実行します。
これは step をもう一度 check し、それからすべての scenario を走らせます。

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
`step` の行は、状態、かかった時間、feature の行のテキストを示します。
`steps`、`summary`、`run` の行は run の record のパスを示し、最後の行は合計を示します。

## run が残したものを読む

run は 1 回ごとに 1 つのディレクトリ `.nukadoko/runs/<run_id>/` を書きます。
`nuka init` が書いた `.gitignore` が、それを git に入れないようにします。
`run.json` は run 全体の record で、プログラムが読むためのものです。
`summary.md` は同じ run を、人が読むためのものです。
たとえば pull request の上で読みます。
`steps/` は、実行した step ごとに 1 つのディレクトリを持ち、そこに `record.json` と、その step が作ったファイルが入ります。
完全な一覧は [state ディレクトリ](layout.ja.md#state-ディレクトリ) にあります。

これは `summary.md` の始まりです。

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

`nukadoko` の行は、エンジンの版を示します。
この抜粋は TypeScript のプロジェクトのもので、Ruby のプロジェクトではこの行が gem の版を示します。
たとえば `0.6.0` です。
`commit` の行が `unknown` なのは、チュートリアルのディレクトリが git のリポジトリではないからです。
git のリポジトリの中では、この行は実行したコミットを名指します。
各 record のすべてのフィールドは [Records](spec.ja.md#records) を読んでください。

## わざと失敗させる

`features/greet.feature` の期待するテキストを変えます。
6 行目の `"Hello, Ada!"` を `"Hello, Ada."` に置き換えます。
それから最初の scenario だけを走らせます。
feature ファイルと、scenario の行を渡します。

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
`record` の行は、失敗した step の step record を名指します。
最後の 2 行は `do:` の行を持つ finding で、`do:` はこの scenario をもう一度走らせるコマンドです。

では 6 行目を `"Hello, Ada!"` に戻し、同じコマンドをもう一度実行します。
最後の行は `1 scenario: 1 passed, 0 failed  (0s)` になります。

## 注記を片づける

run は成功していますが、`nuka check` はどちらのエンジンでもまだ 7 つの注記を出力し、0 で終了します。
`step-description-todo` の注記は、scaffold が書いた `TODO` の description がまだ残っている step を名指します。
`schema-field-undescribed` の注記は、description のないフィールドを持つ step を名指します。
Ruby のプロジェクトでは、`output-is` についての 2 つの注記は次のとおりです。
TypeScript の注記も同じ 2 つのコードを持ち、フィールドを `args.text` と `args.stdout` と名指します。

<!-- engine: ruby -->
```text
note	step-description-todo	features/steps/output_is.rb	Step "output-is" still has the description nuka scaffold wrote ("TODO: describe output-is"); nuka steps and nuka describe show it to whoever picks a step, so say what the step does.
  fix: Replace the description with one sentence that says what the step does.
note	schema-field-undescribed	features/steps/output_is.rb	Step "output-is" has schema fields with no description: text, stdout
  fix: Give each field a description, so nuka steps and an agent can say what it means.
```

4 つの step ファイルを編集します。
3 つの `Then` の step では、`TODO` の description を 1 つの文に置き換えます。
4 つの step すべてで、各フィールドに description を付け、それを求めるコメントを消します。
`from` が `run-greet` から写すフィールドは、description をそこから受け取ります。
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

注記は `mutates` については尋ねません。
`run-greet` はプログラムを実行するだけなので、`false`(Ruby では `mutates false`)にしてかまいません。
後の scenario が読む system を変える step がいつ `true` のままでなければならないかは、[step の契約](writing-scenarios.ja.md#step-の契約) が説明しています。
それから `nuka check` をもう一度実行します。

```text
ok: no issues found
```

`nuka run` をもう一度実行すると、2 つの scenario がどちらも通ります。

## 次に読むもの

- [scenario と step を書く](writing-scenarios.ja.md): 1 つより多くのプログラムについて、feature の行と claim をどう書くか。
- [Web アプリをテストする](web-app.ja.md): サーバをどうテストするか。
  HTTP API、ブラウザの中のページ、Rails アプリのどれでも扱います。
- [プロジェクトの配置](layout.ja.md): nukadoko のプロジェクトの各ファイルをどこに置くか。
- [コマンド](commands.ja.md): すべての `nuka` コマンドとそのオプション。
- [Ruby エンジン](ruby/reference.ja.md) と [TypeScript エンジン](typescript/reference.ja.md): それぞれのエンジンで step をどう書くか。
- [CI で nukadoko を実行する](ci.ja.md): すべての pull request で scenario をどう走らせるか。

[English](tutorial.md)
