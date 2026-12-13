# コマンド

> 原文は commands.md。
> 相違があれば原文が正。

## 概要

どちらのエンジンをインストールしても、使えるコマンドは `nuka` の 1 つです。
ランチャーは異なりますが、サブコマンドとフラグはほぼ共通です。
動作が異なる箇所には、エンジンごとの違いを記載しています。

Ruby のプロジェクトでは、Bundler 経由で `nuka` を実行します。
`nuka init` は Rakefile に `scenarios` タスクがなければ追加します。
このタスクは Bundler 経由で `nuka run` を実行します。

<!-- engine: ruby -->
```sh
bundle exec nuka check
rake scenarios
```

TypeScript のプロジェクトでは、`nuka` を npx を通して実行します。
`nuka init` は `package.json` に `test:scenarios` スクリプトを足し、そのスクリプトが `nuka run` を実行します。

<!-- engine: typescript -->
```sh
npx nuka check
npm run test:scenarios
```

このページの残りでは、ランチャーを付けずに `nuka` と書きます。

`nuka --help` はすべてのコマンドを一覧にします。
`nuka <command> --help` は 1 つのコマンドの使い方、そのコマンドが何のためにあるか、そして読む各フラグを出力します。
`nuka step` は例外です。
そのフラグはサブコマンドのヘルプ(`nuka step wait --help`、`nuka step next --help`、`nuka step stop --help`)と [nuka step](#nuka-step) の表にあります。

feature ファイルは、ふつうの言葉で書いた scenario を持ちます。
scenario の各行が step で、step ファイルは、その行が言うことをするコードを持ちます。
run は各 scenario の step を実行します。
run は各 step の記録、step record を残します。
また、run の短い報告、run サマリを書きます。
nukadoko がなぜこう動くのかは [意図](intent.ja.md) に書いてあります。

environment は、テスト対象のプログラムの 1 つの変種です。
たとえば、ある機能をオンにしたサーバです。
config が environment を宣言し、[Environment](spec.ja.md#environment) が規則を示します。
対照は、scenario の condition が成り立たない environment での、その scenario の実行です。
対照が run を失敗させることは決してありません。
対照で Then が失敗すると、scenario はその違いを確かめられます。
規則は [断定](spec.ja.md#断定) にあります。

コマンドが `--json` を受け取るとき、stdout に 1 つの JSON 文書、envelope を出力し、stderr には何も出しません。
そのフィールドは [envelope](spec.ja.md#envelope) にあります。
すべてのコマンドの終了コードは [ストリームと終了コード](spec.ja.md#ストリームと終了コード) にあります。

これが最初に読むページなら、次のどれかのページから始めてください。

- [最初の scenario](tutorial.ja.md) は、空のディレクトリから始めて、scenario が green になるまでループ全体を進めます。
- [プロジェクトの配置](layout.ja.md) は、プロジェクトのファイルを一覧にし、それぞれのファイルに何を書くかを示します。
- [scenario と step を書く](writing-scenarios.ja.md) は、feature ファイルとその裏にある step の書き方を示します。
- [Web アプリをテストする](web-app.ja.md) は、テスト対象のプログラムを起動し、サーバやブラウザのページを動かす方法を示します。

表はループの順に並んでいます。
プロジェクトを準備し、step を書き、それを check し、scenario を実行し、結果を読みます。

| コマンド | 使うとき |
| --- | --- |
| `nuka init` | プロジェクトで nukadoko を始めるとき。 |
| `nuka scaffold` | feature の行に step がないとき、または新しい step ファイルがほしいとき。 |
| `nuka check` | feature ファイル、step、config を変えて、何かを実行する前に何が間違っているかを知りたいとき。 |
| `nuka run` | scenario を実行して、step record と run サマリを得たいとき。 |
| `nuka report` | 終わった run を、Markdown、Allure results、cucumber-messages のストリームとしてもう一度ほしいとき。 |
| `nuka verdict` | いちばん新しい run が今のファイルについてまだ正しいか、run のあとにファイルを変えたかを知りたいとき。 |
| `nuka judge` | Then の行が人か agent に値の判断を求めていて、その値を見たいとき、または判断を記録したいとき。 |
| `nuka steps` | feature の行を書く前に、存在する step の一覧がほしいとき。 |
| `nuka describe` | 1 つの step の契約の全体がほしいとき。 |
| `nuka do` | feature ファイルも scenario もなしに 1 つの step だけを試して、その step record を見たいとき。 |
| `nuka step` | [`nuka run --step`](#nuka-run) で始めた run が各 step のあとで待っていて、続けるか止めるかを伝えたいとき。 |
| `nuka clean` | nukadoko が古い run と書き出しを置くディレクトリ `.nukadoko/` から、それらを消したいとき。 |
| `nuka skill` | このバージョンに同梱された agent の skill のパスがほしいとき。 |
| `nuka sig` | (Ruby のみ)Steep を使っていて、各 step の RBS の型がほしいとき。 |

`nuka sig` は Ruby エンジンにだけあります。

## nuka init

### 書式

```text
nuka init [--allure]
```

### 何をするか

`nuka init` はプロジェクトを nukadoko 用に準備します。
config ファイル、空の `features/steps/` ディレクトリ、`.gitignore` の項目を書きます。
scenario を実行するコマンドも足します。
Rake のタスクか npm のスクリプトです。
そのあと、`nuka check` と同じ check をします。
stderr の最後の行は `llms.txt` を名指しします。
このファイルはインストールしたパッケージの中にあり、nukadoko の使い方を agent に伝えます。
config ファイルがすでにあると、`nuka init` は拒否し、何も書きません。

### フラグ

| フラグ | 意味 | 既定値 |
| --- | --- | --- |
| `--allure` | `nuka report --format allure` のために、`allurerc.mjs` と空の `.nukadoko/export/allure-results/` も書きます。root に `allurerc.*` がすでにあれば残し、そのことを stderr に書きます。 | オフ |

### 書き込むもの

- config ファイル:
  Ruby では `nukadoko.config.rb` です。
  TypeScript では、`package.json` に `"type": "module"` があれば `nukadoko.config.ts`、なければ `nukadoko.config.mts` です。
  `.mts` のときは、step ファイルも `.mts` で書くようにと stderr の注記が伝えます。
- 空の `features/steps/`。
- `.gitignore`: `.nukadoko/`、`.env`、`.env.*`、`!.env.example` の行。
- Ruby: Rakefile があってそのタスクを持たないとき、`Rakefile` に `scenarios` タスク。
  Rakefile がなければ、Rakefile は書きません。
- TypeScript: `package.json` に `test:scenarios` スクリプト。
  すでにあれば書きません。
- TypeScript で `tsconfig.json` があるとき: その `include` が step と config を含んでいなければ、それらを足します。
  また、そのファイルにも、それが extends するファイルにも、`rewriteRelativeImportExtensions` と `allowImportingTsExtensions` のどちらも設定されていなければ、`compilerOptions` に `"rewriteRelativeImportExtensions": true` を足します。
  `nuka init` が `tsconfig.json` を変えたときは、stdout もそれを一覧に載せます。
- `--allure` のとき: `allurerc.mjs` と `.nukadoko/export/allure-results/`。

### 終了コード

- `0`: プロジェクトを準備し、自己 check が通りました。
- `1`: 自己 check が失敗しました。
  TypeScript エンジンでは、`features/steps/` の step ファイルが import できないと、`step-file-import-failed` で失敗します。
  ファイルは先に書かれています。
- `2`: 拒否し、何も書きませんでした。
  たとえば、config ファイルがすでにあるとき(`config-exists`)です。

### 例

`package.json` に `"type": "module"` があり(`npm pkg set type=module` で設定できます)、`tsconfig.json` のない新しい TypeScript のプロジェクトで:

<!-- engine: typescript -->
```text
$ npx nuka init
nukadoko.config.ts
features/steps
.gitignore
package.json
next: read node_modules/nukadoko/llms.txt, written for an agent: the loop, every command, and every finding code
```

Gemfile と空の Rakefile がある新しい Ruby のプロジェクトでは、stdout は次のとおりです。

<!-- engine: ruby -->
```text
$ bundle exec nuka init
nukadoko.config.rb
features/steps
.gitignore
Rakefile
```

stdout には `nuka init` が書いたパスが出ます。
`next:` の行は stderr に出ます。
Ruby では、その行はインストールした gem の `llms.txt` を名指しします。

### よくある間違い

- config のあるプロジェクトで、もう一度 `nuka init` を実行する。
  `config-exists` で拒否されます。

  ```text
  refused	config-exists	-	Refusing to init: /path/to/project/nukadoko.config.ts already exists; nothing was written
    fix: Edit the config file that exists, or delete it to start again.
    do: nuka check
  ```

- `features/steps/` の step ファイルに、解決できない import がある。
  TypeScript エンジンでは、自己 check が `step-file-import-failed` を報告し、1 で終了します。
  import を直してから、`nuka check` を実行してください。

全文: [CLI summary](spec.ja.md#cli-summary)。

## nuka scaffold

### 書式

```text
nuka scaffold <name> [--pattern <text>] [--then | --command [<entry point>] [--cwd <key>] [--argv <key>] | --request "<METHOD> <path>" [--body <key>]] [--from <step>.<key>]... [--description <text>] [--replace]
nuka scaffold --feature <path>
```

### 何をするか

`nuka scaffold` は型付きの step ファイルを書きます。
その step は、本体を書くまで "not implemented" で失敗するので、雛形がたまたま通ることはありません。
`--pattern` は step が一致する行を決め、各 `{key:type}` のキャプチャは args のフィールドになります。
`--then`、`--command`、`--request`、`--from` は、よくある場合のために完全な step を書くので、編集は要りません。
`--feature` は、feature ファイルのうちどの step も一致しない行ごとに雛形を 1 つ書き、pattern はその行から読み取ります。

### フラグ

位置引数の `<name>` は、kebab-case の step の名前です。
それがファイル名になります。
`features/steps/<name>.ts`、またはダッシュをアンダースコアに変えた `features/steps/<name>.rb` です。
`--feature` のときは省きます。

| フラグ | 意味 | 既定値 |
| --- | --- | --- |
| `--feature <path>` | feature ファイル、またはそれを入れたディレクトリ。`nuka check` が `undefined-step` と報告する行ごとに雛形を 1 つ書きます。名前もほかのフラグも一緒に渡しません。TypeScript はそれらを `invalid-arguments` で拒否し、Ruby は無視します。 | なし |
| `--pattern <text>` | step が一致する feature の行のテキスト。各 `{key:type}` のキャプチャは args のフィールドになります。 | なし |
| `--then` | Then の行のための claim の step を書きます。run の代わりに claim を持ち、行が述べる値と比べます。 | オフ |
| `--command [<entry point>]` | scratch のディレクトリでプログラムを実行し、`exitCode`、`stdout`、`stderr` を返す When の step を書きます。エントリポイントはファイルでなければならず、`nuka` を実行するディレクトリからの相対パスか、絶対パスです。絶対パスは step にそのまま書かれます。エントリポイントがなければ、step は TODO を持ち、実行を拒否します。 | なし |
| `--cwd <key>` | `--command` と一緒に使います。この args のキーが持つディレクトリでプログラムを実行します。 | scratch のディレクトリ |
| `--argv <key>` | `--command` と一緒に使います。この文字列のキャプチャを空白で分けて、プログラムの引数にします。 | なし |
| `--request "<METHOD> <path>"` | HTTP リクエストを 1 つ送り、`status` と `body` を返す When の step を書きます。 | なし |
| `--body <key>` | `--request` と一緒に使います。この args のキーをリクエストのデータとして送ります。 | なし |
| `--from <step>.<key>` | 前の step が返す値で args のキーを埋めます。繰り返せます。`--then` と、述べられた値が 1 つあるとき、claim はその 2 つを比べます。 | なし |
| `--description <text>` | step の説明。これがないと、`--command` と `--request` は説明を書き、ほかの形は TODO を書きます。その TODO は `nuka check` が `step-description-todo` として注記します。 | TODO |
| `--replace` | step ファイルが、scaffold が書いたものと 1 バイトも違わない間は、それを上書きします。ほかのファイルは拒否します。 | オフ |

### 書き込むもの

step ごとに、`features/steps/` に step ファイルを 1 つ書きます。
`--feature` のときは、新しい pattern ごとにファイルを 1 つ書きます。
stdout には書いた各パスが出ます。
`--feature` のときは、stderr に `next:` の行と、雛形ごとに `--replace` 付きでそれを書き直す `nuka scaffold` のコマンドが出ます。
`note:` の行が出ることもあります。
同じ位置(Given、When、Then)にある同じ形の行は、1 つの雛形を共有します。
キャプチャが別の値を書いた行にもマッチしてしまうときは、雛形の pattern はキャプチャのない、書かれたままの行になり、note がそう伝えます。
値を書いていない Then の行には雛形を書かず、note がその行に値を書くよう求めます。

### 終了コード

- `0`: step ファイルを書きました。
- `2`: 拒否し、何も書きませんでした。
  たとえば、ファイルがすでにあるとき、`--from` の step がそのキーを返さないとき、`--then` が値を述べない行を受け取ったときです。

### 例

greet のプロジェクトで、`run-greet` の step だけがあるとき、feature ファイルから 3 つの Then の行の雛形を作ります。
これは、行から取った名前の雛形を書きます。
[tutorial](tutorial.ja.md#step-を-scaffold-する) では、代わりに step を `exits-with`、`output-is`、`error-says` と名付けます。
下の `nuka check` の例は、tutorial の step を使います。

```text
$ nuka scaffold --feature features/greet.feature
features/steps/it-exits-with.ts
features/steps/the-output-is.ts
features/steps/the-error-says.ts
next: redo a stub in place with its line below, adding --command, --request, --from, or --description; --replace overwrites the stub while nobody has edited it:
  nuka scaffold it-exits-with --pattern 'it exits with {value:int}' --then --replace
  nuka scaffold the-output-is --pattern 'the output is {value:string}' --then --replace
  nuka scaffold the-error-says --pattern 'the error says {value:string}' --then --replace
```

Ruby エンジンは同じ行を出力し、`it_exits_with.rb`、`the_output_is.rb`、`the_error_says.rb` を書きます。
tutorial は `--command`、`--then`、`--from` を使って、greet の完全な step を書きます。

### よくある間違い

- step ファイルがすでにある。
  scaffold は `file-exists` で拒否します。
  scaffold がそのファイルを書き、誰も編集していなければ、`do:` の行は `--replace` を付けた同じコマンドです。

  ```text
  refused	file-exists	-	Refusing to scaffold: features/steps/run-greet.ts already exists, and it still holds what scaffold wrote
    fix: Pass --replace if scaffold wrote the file and nobody edited it, or delete the file.
    do: nuka scaffold run-greet --pattern 'I run greet with {name:string}' --command src/greet.ts --argv name --replace
  ```

- `--from` が、step の返さないキーを名指しする。
  scaffold は `step-inputs-invalid` で拒否し、step が返すキーを名指しします。
  これは TypeScript の出力です。
  Ruby は `fix:` の行で `run_greet.rb` を名指しします。

  ```text
  refused	step-inputs-invalid	-	Refusing to scaffold: run-greet does not return "status"; its keys are exitCode, stdout, stderr
    fix: Add "status" to returns in features/steps/run-greet.ts and return status from its run().
    do: nuka scaffold x --pattern 'it is {value:int}' --then --from run-greet.status
  ```

- `--then` が、キャプチャも値を述べる語もない pattern を受け取る。
  たとえば `it is done` です。
  scaffold は `invalid-value` で拒否します。
  `the count is {count:int}` のように、`--pattern` で値をキャプチャしてください。

全文: [CLI summary](spec.ja.md#cli-summary)。

## nuka check

### 書式

```text
nuka check [<feature|dir>...] [--json] [--fail-on <code>]... [--env <name>]...
nuka check --codes [--json]
```

### 何をするか

`nuka check` は feature ファイル、step ファイル、config を読み、何も実行しません。
run の前に見つけられる問題をそれぞれ報告します。
たとえば、どの step も一致しない行や、2 つの step が一致する行です。
各所見は、severity(`error`、`warning`、`note`)、コード、場所、メッセージ、そして `fix:` か `do:` の行を持ちます。
対象を渡さないと、features ディレクトリの下のすべての feature を check し、注記も足します。
たとえば、どの feature の行も使わない step です。
`nuka run` も、実行の前に同じ check をします。
規則は [check と注記](spec.ja.md#check-と注記) にあります。

### フラグ

位置引数の対象は feature ファイルかディレクトリで、`nuka run` と同じように選びます。
check はファイル全体を読むので、`:line` の接尾辞は拒否されます。

| フラグ | 意味 | 既定値 |
| --- | --- | --- |
| `--json` | `findings` と `fail_on_hits` を持つ envelope を出力します。 | オフ |
| `--fail-on <code>` | このコードの所見が報告されたら 1 で終了します。所見の severity は変わりません。繰り返すか、カンマで区切って渡します。 | なし |
| `--codes` | プロジェクトを check する代わりに、すべての所見のコードを 1 行の説明付きで一覧にします。 | オフ |
| `--env <name>` | 同じ `--env` フラグを付けた `nuka run` が実行するとおりに check します。繰り返せます。 | condition を宣言するすべての environment、または `default` |

すべてのコードを見るには、`nuka check --codes` を実行します。

### 書き込むもの

何も書きません。

### 終了コード

- `0`: error がありません。
  warning と注記は終了コードを変えません。
- `1`: error が少なくとも 1 つあるか、`--fail-on` が名指すコードの所見がありました。
- `2`: 拒否しました。
  たとえば、`:line` の付いた対象や、知らない `--fail-on` のコードです。
  TypeScript では、読み込めない config は `config-invalid` で拒否されます。
  Ruby では、エラーを起こす config ファイルは、Ruby のバックトレースと終了コード 1 でコマンドを止めます。

### 例

tutorial の greet のプロジェクトでは、step はそろっていて、check は error を見つけません。
TypeScript では、対象を渡した check は次を出力します。

<!-- engine: typescript -->
```text
$ npx nuka check features/greet.feature
ok: no issues found
```

Ruby では、同じ check が、フィールドに説明のない step ごとに `schema-field-undescribed` の注記も出力し、0 で終了します。

対象を渡さないと、どちらのエンジンでも check は注記も報告します。
greet の step はまだ scaffold が書いた説明を持っているので、`--fail-on` でそれらの注記に check を失敗させられます。

<!-- engine: typescript -->
```text
$ npx nuka check --fail-on step-description-todo
note	step-description-todo	features/steps/error-says.ts	Step "error-says" still has the description nuka scaffold wrote ("TODO: describe error-says"); nuka steps and nuka describe show it to whoever picks a step, so say what the step does.
  fix: Replace the description with one sentence that says what the step does.
...
fail-on: step-description-todo reported 3 findings
```

`...` は、ほかの注記を表します。
コマンドは 1 で終了します。
`fail-on:` の行は stderr に出ます。
Ruby エンジンは、`.rb` のファイル名で同じ `step-description-todo` の注記を出力し、その `schema-field-undescribed` の注記は文面が違います。

### よくある間違い

これらの例は、[scenario と step を書く](writing-scenarios.ja.md) の tally のプロジェクトを使います。
`run-tally` は `I run tally with {argv:string}` に一致し、`exits-with` は `exitCode` を `run-tally` から受け取ります。
各所見は、そのコード、ファイル(あれば行も)、そして `fix:` か `do:` の行を名指しします。
どの check も 1 で終了します。

最初の 2 つの間違いは、この `features/mistakes.feature` にあります。
5 行目の Then は、プログラムが実行される前に終了コードを読みます。
6 行目の値には引用符がありません。
7 行目は、Then の位置でプログラムを実行します。

```gherkin
Feature: three mistakes

  Scenario: a file that cannot be read
    Given an empty directory
    Then it exits with 2
    When I run tally with missing.csv
    Then I run tally with "missing.csv"
```

- 6 行目のように、feature の行の値に引用符がない。
  どの step もその行に一致せず、check は `undefined-step` を報告します。
  TypeScript エンジンは、引用符をどこに付けるかを示します。

  <!-- engine: typescript -->
  ```text
  error	undefined-step	features/mistakes.feature:6	No step definition matches "I run tally with missing.csv"; step "run-tally" with pattern "I run tally with {argv:string}" takes a quoted value at this position, as a {...:string} parameter
    fix: Rewrite line 6 of features/mistakes.feature as: When I run tally with "missing.csv"
  ```

  Ruby の文面は違います。
  引用符をどこに付けるかは示さず、`fix:` の行の代わりに `do: nuka scaffold --feature features/mistakes.feature` を示します。

- 5 行目のように、Then の行が、値を作る When の行より前でその値を読む。
  引用符付きの値で `run-tally` を実行する行は 7 行目で、5 行目より後です。
  check は `from-order-violation` を報告します。
  どちらのエンジンも次の文面を出力します。

  ```text
  error	from-order-violation	features/mistakes.feature:5	Step "exits-with"'s from.exitCode needs step "run-tally" to have already run earlier in this scenario, but "run-tally" is bound in this scenario, but only at or after this line, never before it. This line would fail args validation with certainty
    fix: Put a line that runs step "run-tally" earlier in the scenario. Or, if a step that an earlier line runs returns exitCode, list that step as another [step, "exitCode"] candidate in from.exitCode of step "exits-with".
  ```

  7 行目は、関連する間違いです。
  Then の位置でプログラムを実行するので、check はその行について `then-without-claims` も報告します。

- step の pattern のキャプチャの名前が、args のキーでない。
  たとえば、キーが `argv` なのに `{argb:string}` と書いたときです。
  この間違いは step ファイル `features/steps/run-tally.ts`(Ruby では `run_tally.rb`)にあります。
  check は step ファイルについて `unknown-capture-key` を報告します。
  これでどのキャプチャも `argv` を埋めないので、check はその step が一致する feature の各行について `unfillable-required-key` も報告します。

  <!-- engine: typescript -->
  ```text
  error	unknown-capture-key	features/steps/run-tally.ts	Step "run-tally" pattern "I run tally with {argb:string}" binds key "argb", which is not a key of its args schema
    fix: Rename the capture to a key of the args schema, or add the key to the schema.
  ```

  Ruby の文面は同じですが、場所は `run` の行も示します。
  `features/steps/run_tally.rb:17` です。

全文: [CLI summary](spec.ja.md#cli-summary)。

## nuka run

### 書式

```text
nuka run [<feature[:line]|dir>...] [--no-check] [--env <name>]... [--tag <expression>]... [--order file|shuffled[:<seed>]] [--repeat <n>] [--concurrency <n>] [--proof-runs <n>] [--base <git ref>] [--step] [--headed] [--records] [--json]
```

### 何をするか

`nuka run` は、まず選んだ scenario を check します。
error があれば、何かを実行する前に run は止まります。
次に `nuka run` は、environment ごとにテスト対象のプログラムを起動します。
選んだ各 scenario を実行し、step ごとに step record を 1 つ書きます。
stderr には、進み具合、run が書いたパス、まとめの行が出ます。
失敗した scenario には、それを再び実行する `do:` のコマンドの行が付きます。
どの run も `run.json` と Markdown のサマリを書きます。
run が対照と証明の実行を使って各断定をどう決めるかは、[断定](spec.ja.md#断定) にあります。
environment の宣言の仕方は、[Environment](spec.ja.md#environment) にあります。

### フラグ

位置引数の対象は、feature ファイル、1 つの scenario を表す `file:line`、またはディレクトリです。
対象を渡さないと、run は features ディレクトリを使います。
ディレクトリに付けた `:line` は拒否されます。

| フラグ | 意味 | 既定値 |
| --- | --- | --- |
| `--no-check` | run の前の check を飛ばして、check が拒否する scenario を実行します。 | check を実行する |
| `--env <name>` | プログラムのこの environment で実行します。繰り返すと、各 scenario をそれぞれの environment で 1 回ずつ実行します。 | condition を宣言するすべての environment、または `default` |
| `--tag <expression>` | tag が `@name` か `not @name` を満たす scenario だけを実行します。繰り返すと、scenario はそのすべてを満たす必要があります。 | すべての scenario |
| `--order file\|shuffled[:<seed>]` | feature ファイルと、各ファイルの scenario の順序。`shuffled` は seed を引きます。`shuffled:<seed>` は順序を再現します。[順序](spec.ja.md#順序) を参照してください。 | `file` |
| `--repeat <n>` | この run で、選んだ各 scenario を n 回実行します。 | `1` |
| `--concurrency <n>` | worker プロセスを n 個動かし、それぞれが feature ファイルを 1 つまるごと受け持ちます。`@nukadoko:serial` の tag を付けたファイルは単独で実行されます。 | `1` |
| `--proof-runs <n>` | 対照が scenario を証明するまでに、同じ claim を何回成り立たなくする必要があるか。 | `2` |
| `--base <git ref>` | 各 scenario を、ref が名指すコミットと比べます。新しい scenario と変わった scenario は、基点のコードに対しても実行されます。 | なし |
| `--step` | 1 つの scenario の各 step のあとで、`nuka step` が答えるまで一時停止します。[人と一緒の walk](spec.ja.md#人と一緒の-walk) を参照してください。 | オフ |
| `--headed` | `nuka run` が step のために起動するブラウザを、ウィンドウ付きで開きます(Playwright の `headless: false` を、config のブラウザの起動オプションより優先します)。人が見守れるようにするためです。`--step` があってもなくても使えます。walk はブラウザが開いたあとでそれを変えられないので、最初から `--step` と一緒に渡してください。 | config の `headless`、なければ headless |
| `--records` | 各 scenario が終わったとき、その `run.json` の項目を 1 行の JSON として stdout に出力します。 | stdout は空のまま |
| `--json` | `run.json` を 1 つの文書として stdout に出力し、stderr には何も出しません。 | オフ |

### 書き込むもの

- `.nukadoko/runs/<run_id>/`: `run.json`、`summary.md`、`sources.json`、そして各 step が取り込んだファイルを伴う `steps/<step id>/record.json`。
- config にプログラムがあるとき、run ディレクトリの `systems/<environment>/<service>/` に、各サービスの `program.log`。
  Ruby はプログラムがなくても `systems/<environment>/` を書きます。
- `--step` のとき、run ディレクトリの `pauses/<n>/` に、開いている各ページのスクリーンショットと ARIA スナップショット。
  また、`nuka step` の各答えを `answers/<n>.json` に書きます。
- `--headed` のとき、`run.json` に `"headed": true`。
  サマリのブラウザの行は `headed` と書きます。
- TypeScript: 変数 `$GITHUB_STEP_SUMMARY` が設定されていると、サマリをそこにも追記します。

run は Allure results も messages のストリームも書きません。
[`nuka report`](#nuka-report) が、終わった run からそれらを作ります。

### 終了コード

- `0`: 選んだすべての scenario が通りました。
- `1`: scenario が失敗したか、`--tag` がすべての scenario を除きました(`nothing-selected`)。
  `--base` を付けたとき、または対照がその scenario を証明しないときは、すべての scenario が通っても、受け入れ基準が失敗したか、証明されていない(`criterion-unproven`)か、意味が動いたときにも、run は 1 で終了します。
- `2`: 拒否し、何も実行しませんでした。
  たとえば、check の error(`check-errors`)、存在しない対象、知らない environment、`--repeat 0`、ディスプレイのない Linux での `--headed`(`headed-no-display`)です。
- `130`: run が SIGINT(Ctrl-C)で止まりました。
  ほかのシグナルでは、128 にシグナルの番号を足した値です。

### 例

```text
$ nuka run
scenario 1/2  features/greet.feature:3  greets by name
  step 1/3  passed  0.1s  I run greet with "Ada"
  step 2/3  passed  0.0s  it exits with 0
  step 3/3  passed  0.0s  the output is "Hello, Ada!"
scenario 2/2  features/greet.feature:8  no name is an error
  step 1/3  passed  0.1s  I run greet with ""
  step 2/3  passed  0.0s  it exits with 1
  step 3/3  passed  0.0s  the error says "greet: a name is required"
steps     .nukadoko/runs/run-20261203-230449-c1v6/steps/  6
summary   .nukadoko/runs/run-20261203-230449-c1v6/summary.md
run       .nukadoko/runs/run-20261203-230449-c1v6/run.json
2 scenarios: 2 passed, 0 failed  (0s)
```

`greet` が `Hello, Ada!` の代わりに `Hi, Ada!` を出力すると、claim は成り立たず、run は 1 で終了し、最後は次のようになります。

```text
failed	scenario-failed	features/greet.feature:3	greets by name: claim broken: "Hi, Ada!" (from:run-greet@4.stdout as text) equal "Hello, Ada!" (sentence:text)
  do: nuka run features/greet.feature:3
```

### よくある間違い

- check が `undefined-step` のような error を見つける。
  run は所見を出力し、`check-errors` で拒否し、何も実行しません。
  error を直すか、`--no-check` を渡してそれでも実行してください。
- 2 つ以上の scenario を選ぶ対象と一緒に `--step` を渡す。
  run は `step-needs-one-scenario` で拒否し、その `do:` の行は `nuka run features/greet.feature:3 --step` のように 1 つの scenario を名指しします。
- `features:3` のように、ディレクトリに `:line` を付ける。
  run は `line-on-directory` で拒否します。
- CI や SSH の先のように、`DISPLAY` も `WAYLAND_DISPLAY` もない Linux で `--headed` を渡す。
  run は何も実行する前に `headed-no-display` で拒否します。
  `DISPLAY` を動いている X サーバ(Xvfb など)に設定するか、`--headed` を外してください。
- `--headed` なしで walk を始めたあとで、人がブラウザを見たいと言う。
  walk はあとからウィンドウを開けません。
  `--headed` を付けて始め直すと、すでに実行した step も、書き込む step も、もう一度実行されます。
  walk を始める前に決めてください。

全文: [CLI summary](spec.ja.md#cli-summary)。

## nuka report

### 書式

```text
nuka report [<run dir>] --format markdown|allure|messages [--out <path>] [--json]
```

### 何をするか

`nuka report` は、終わった run を 1 つ、その run ディレクトリだけからもう一度描きます。
scenario を実行することは決してありません。
`markdown` は run サマリ、`allure` は Allure results のディレクトリ、`messages` は cucumber-messages の NDJSON ストリームです。
別のマシンからコピーした run ディレクトリも、もう一方のエンジンが書いた run ディレクトリも、同じように描けます。
2 つの書き出しについては、[Allure results](spec.ja.md#allure-results) と [Messages stream](spec.ja.md#messages-stream) にあります。

### フラグ

位置引数の `<run dir>` は run ディレクトリです。
これがないと、report は `.nukadoko/runs/` の下のいちばん新しい run を使います。

| フラグ | 意味 | 既定値 |
| --- | --- | --- |
| `--format markdown\|allure\|messages` | 描く出力。必須です。 | なし |
| `--out <path>` | `markdown` と `messages` ではファイル、`allure` ではディレクトリ。途中にないディレクトリは作ります。 | `markdown` と `messages` では stdout、`allure` では `.nukadoko/export/allure-results/` |
| `--json` | `run_id`、`format`、`written` を持つ envelope を出力します。`markdown` と `messages` では `--out` が要ります。 | オフ |

### 書き込むもの

- `markdown` と `messages`: `--out` のファイル。
  `--out` がなければ何も書きません(出力は stdout に出ます)。
- `allure`: `.nukadoko/export/allure-results/`、または `--out` のディレクトリに、結果のファイル。
  そこで同じ run をもう一度描くと、最初のものを置き換えます。

### 終了コード

- `0`: run を描きました。
- `1`: `allure` か `messages` の描画が、run の一部を除きました(`report-incomplete`)。
  たとえば、run ディレクトリから step record が消されたときです。
  `markdown` は `run.json` だけから描くので、step record が消されても終了コードは変わりません。
- `2`: 拒否しました。
  たとえば、`--format` がないとき、`run.json` を持つ run ディレクトリがないとき(`run-not-found`)、`markdown` か `messages` で `--out` なしに `--json` を渡したときです。

### 例

greet のプロジェクトで `nuka run` のあとに:

```text
$ nuka report --format allure
allure    .nukadoko/export/allure-results/  2
$ nuka report --format messages --out out/messages.ndjson --json
{
  "schema_version": 4,
  "nukadoko": "0.29.0",
  "command": "report",
  "verdict": "passed",
  "findings": [],
  "run_id": "run-20261203-230531-zmmd",
  "format": "messages",
  "written": [
    "out/messages.ndjson"
  ]
}
```

### よくある間違い

- `--format` を省く。
  report は `invalid-arguments` と、メッセージ `Missing required argument: format` で拒否します。
- run がまだない。
  report は `run-not-found` で拒否し、その `do:` の行は `nuka run` です。

  ```text
  refused	run-not-found	-	no run under .nukadoko/runs has a run.json
    fix: Name a run directory that holds a run.json, or run nuka run first.
    do: nuka run
  ```

- `--format markdown` か `--format messages` で、`--out` なしに `--json` を渡す。
  出力と envelope の両方を stdout に出すことはできないので、report は `invalid-arguments` で拒否します。

全文: [CLI summary](spec.ja.md#cli-summary)。

## nuka verdict

### 書式

```text
nuka verdict [--json] [--trailer]
```

### 何をするか

作業ツリーとは、プロジェクトの今のファイルで、コミットしていない変更も含みます。
`nuka verdict` は、終わったいちばん新しい run を読み、その run が check したファイルを作業ツリーと比べます。
run が今の作業ツリーを check し、どの受け入れ基準も失敗していなければ、`passed` を出力します。
次のときは `failed` を出力します。
終わった run がないとき(`run-missing`)、run のあとにファイルが変わったとき(`run-stale`)、run が scenario を除いたか `nuka run --step` での walk だったとき(`run-partial`)、受け入れ基準が失敗したとき(`run-failed`)です。
git リポジトリの外や最初のコミットの前では、git は作業ツリーの id を返しません。
そのときの断定は run だけから決まり、注記 `working-tree-unknown` が付きます。
run を始めることは決してありません。
`run.json` を読み、作業ツリーの id を git に尋ねるだけです。
コミットや push の前に、最後の run が今のファイルをまだ覆っていることを確かめるために使います。

### フラグ

| フラグ | 意味 | 既定値 |
| --- | --- | --- |
| `--json` | stdout に envelope を出力します。`judged`、`working_tree`、`run_id`、`run_dir`、`run_working_tree`、`base`、`trailer` を足します。 | `false` |
| `--trailer` | git の trailer の行を 1 行だけ出力し、その中身にかかわらず 0 で終了します。`Nukadoko-Verdict:` のあとの語は、`passed`、`failed`、`stale`、`none`、`unknown` のどれかです。`none`(run がない)は単独で立ちます。ほかの語には `run <run-id>` が続き、run が tree を記録していれば、さらに `tree <id>` が続きます。 | `false` |

### 書き込むもの

何も書きません。

### 終了コード

- `0`: いちばん新しい run が今の作業ツリーを check し、どの受け入れ基準も失敗していません。
  git の外や最初のコミットの前では、`0` は run のどの受け入れ基準も失敗していないことだけを意味します(注記 `working-tree-unknown`)。
  `--trailer` のときは、いつも 0 です。
- `1`: `run-missing`、`run-stale`、`run-partial`、`run-failed` のどれかです。
- `2`: コマンドラインが間違っています。
  たとえば、知らないフラグです(`invalid-arguments`)。

### 例

greet のプロジェクトで、フルの `nuka run` のあとに:

```sh
nuka verdict
```

```text
passed: the newest run, run-20261203-230843-lucw, judged this working tree and left nothing red
note	run-without-base	-	the newest run run-20261203-230843-lucw had no --base, so no row says which criteria are new or changed, and a new one that passes without the change was not caught
  fix: No change is necessary. Run with --base and the commit the change started from to have new and changed criteria proven against it.
```

同じ run の trailer の行:

```sh
nuka verdict --trailer
```

```text
Nukadoko-Verdict: passed run run-20261203-230843-lucw tree ccec673062d6b84e927e5629fb1736cdffd226a6
```

### よくある間違い

- **run のあとの変更。**
  run のあとに `src/greet.ts` を編集すると `run-stale` になり、1 で終了します。
  もう一度 `nuka run` を実行してください。

  ```text
  failed: the newest run, run-20261203-230843-lucw, judged another working tree
  failed	run-stale	-	the newest run run-20261203-230843-lucw (started 2026-12-03T23:08:43.310Z) judged working tree ccec673062d6, and the working tree is now 080612fccf7b: its verdicts say nothing about what changed since
    do: nuka run
  ```

- **1 つの scenario だけの run。**
  `nuka run features/greet.feature:3` のあとは、run がファイルのもう 1 つの scenario を除いたので、断定は `run-partial` です。
  ファイル全体か、プロジェクト全体を実行してください。
- **いちばん新しい run が walk。**
  `nuka run features/greet.feature:3 --step` のあとも、すべての step が通っていても、断定は `run-partial` です。
  walk は scenario を探るもので、判定はしません。
  もう一度 `nuka run` を実行してください。

全文: [Records](spec.ja.md#records) と [CLI summary](spec.ja.md#cli-summary)。

## nuka judge

### 書式

```text
nuka judge <feature:line> [--run <run-id>] [--json]
nuka judge <feature:line> [--run <run-id>] --meets|--misses --by <name> --because <sentence> [--json]
```

### 何をするか

Then の step の中には、判断を求めるものがあります。
比較が `judged-as` の claim です。
run はそういう claim のために値を読みますが、判断はしません。
`nuka judge` は、run が 1 つの受け入れ基準のために読んだ値を見せます。
各値、文が名指す性質、値を持つチャネル、そのダイジェスト、その step record です。
`--meets` か `--misses` と、`--by`、`--because` を付けると、各値の判断を 1 つずつ判断のファイルに記録し、次の run はそのファイルに照らして受け入れ基準を読みます。
step を実行することは決してありません。

位置引数の `<feature:line>` は受け入れ基準を名指しします。
feature ファイルと、その `Scenario` キーワードの行です。
Then の行ではありません。

### フラグ

| フラグ | 意味 | 既定値 |
| --- | --- | --- |
| `--run <run-id>` | 値を持つ record の run。 | 終わったいちばん新しい run |
| `--meets` | 各値が、その文が名指す性質を満たすと記録します。 | `false` |
| `--misses` | 各値がその性質を満たさないと記録します。値が変わるまで、受け入れ基準は失敗します。 | `false` |
| `--by <name>` | 判断した人の、本人が名乗るとおりの名前。`--meets` か `--misses` のとき必須です。 | なし |
| `--because <sentence>` | 値が文を満たす、または満たさない理由を 1 文で。`--meets` か `--misses` のとき必須です。 | なし |
| `--json` | stdout に envelope を出力します。 | `false` |

### 書き込むもの

`--meets` も `--misses` もなければ、何も書きません。
どちらかがあれば、プロジェクトの最上位に `judgments/<feature file>.json` を書きます。
たとえば `judgments/features/greeting.feature.json` です。
このファイルはコミットしてください。
そのレビューが、誰が判断したかを記録します。

### 終了コード

- `0`: 値を見せたか、判断を記録しました。
- `2`: 拒否したか(`judgment-refused`)、コマンドラインが間違っています(`invalid-arguments`)。
  何も書いていません。

### 例

greet のプロジェクトには `judged-as` の claim がありません。
この例は、リポジトリの `conformance/engine/projects/judgments` のプロジェクトをコピーしたものです。
その feature:

```gherkin
Feature: Greeting

  Scenario: a first-time visitor is greeted
    When I ask for the greeting
    Then the greeting reads as "friendly to a first-time visitor"

  Scenario: a cart total is shown
    When a cart holds 3 items
    Then the total reads as "a small number"
```

When の step `run-greet` は、決まった挨拶を出力する小さなプログラム `lib/greet.mjs` を実行します。

```ruby
class RunGreet < Nukadoko::Step
  pattern "I ask for the greeting"
  description "Runs the greeting program"
  returns do
    string :stdout
    number :exitCode, null: true
    string :stderr
  end
  mutates false

  def run(args:) = Nukadoko.run_command("node", [File.expand_path("lib/greet.mjs")])
end
```

```ts
import { defineStep, runCommand, z } from "nukadoko";
import { resolve } from "node:path";

export default defineStep({
  pattern: "I ask for the greeting",
  description: "Runs the greeting program",
  args: z.object({}),
  returns: z.object({ stdout: z.string(), exitCode: z.number().nullable(), stderr: z.string() }),
  mutates: false,
  async run() {
    return await runCommand(process.execPath, [resolve("lib/greet.mjs")]);
  },
});
```

Then の step は、`run-greet` の出力を受け取り、その判断を求めます。

```ruby
class ReadsAs < Nukadoko::Step
  pattern "the greeting reads as {quality:string}"
  description "The greeting, for a reader to judge against the quality"
  args do
    string :quality, "What the greeting should read as"
    field :stdout, RunGreet.returns[:stdout]
  end
  from stdout: [RunGreet, :stdout]
  claims [{ actual: "stdout", view: "text", compare: "judged-as", expected: "quality" }]
end
```

```ts
import { defineStep, z } from "nukadoko";
import runGreet from "./run-greet.ts";

export default defineStep({
  pattern: "the greeting reads as {quality:string}",
  description: "The greeting, for a reader to judge against the quality",
  args: z.object({ quality: z.string().describe("What the greeting should read as"), stdout: runGreet.returns.shape.stdout }),
  from: { stdout: [runGreet, "stdout"] },
  claims: [{ actual: "stdout", view: "text", compare: "judged-as", expected: "quality" }],
});
```

`nuka run` のあと、run は `judgment-pending` で失敗し、コマンドを名指しします。
最初の scenario の値を見せます。
出力の中の `from:run-greet@4.stdout` は、feature の 4 行目で実行された step `run-greet` の結果 `stdout` を意味します。

```sh
nuka judge features/greeting.feature:3
```

```text
features/greeting.feature:3 "a first-time visitor is greeted" in run-20261203-234049-hhaj: 1 value to judge
- line 5 "the greeting reads as "friendly to a first-time visitor"", claim 0, in default: pending
  quality: "friendly to a first-time visitor"
  value, from:run-greet@4.stdout as text, measured observed.processes[0].stdout of step-20261203-234049-sf56:
    Welcome! Make yourself at home.
  digest: sha256:a13063e645a1665939ff4ec6e9992f8d79b934c401aca7d7620375fddf3c73bb
  record: .nukadoko/runs/run-20261203-234049-hhaj/steps/step-20261203-234049-0wcs/record.json
  fix: judge each value against its quality, then record it: nuka judge features/greeting.feature:3 --run run-20261203-234049-hhaj --meets or --misses --by <who> --because <one sentence>
```

変更を書いていない判断する人が値を読み、判断を記録します。

```sh
nuka judge features/greeting.feature:3 --meets --by "Rin" --because "It welcomes the visitor and invites them in."
```

```text
meets	features/greeting.feature:3	line 5 claim 0	sha256:a13063e645a1665939ff4ec6e9992f8d79b934c401aca7d7620375fddf3c73bb
wrote judgments/features/greeting.feature.json: commit it, so its review records who judged; the next run reads features/greeting.feature:3 against it
  do: nuka run features/greeting.feature:3
```

### よくある間違い

- **Scenario の行ではなく Then の行。**
  `nuka judge features/greeting.feature:5` は Then の行を名指ししていて、run はそこで受け入れ基準を実行していません。

  ```text
  refused	judgment-refused	-	run-20261203-234049-hhaj ran no criterion at features/greeting.feature:5
  ```

- **`--because` のない判断。**
  `--meets` か `--misses` には、`--by` と `--because` の両方が要ります。
  `refused	judgment-refused	-	a judgment needs --by, the judge's name, and --because, why the value meets or misses the sentence, in one sentence`。
  `--meets` と `--misses` を一緒に渡しても拒否されます。
- **step のコードが計算した値。**
  判断が引けるのは、step record のチャネルが持つ値(レスポンス、プロセスの出力、ファイル、ページの ARIA スナップショット)だけです。
  2 つ目の scenario(7 行目)では、step `a-cart` が合計を step のコードで計算します。
  run は `judgment-uncitable` を報告します。
  `nuka judge features/greeting.feature:7` は、その値を状態 `uncitable` で見せ、0 で終了します。
  `nuka judge features/greeting.feature:7 --meets --by <name> --because <sentence>` のようにそれを判断すると、`judgment-refused` で拒否され、2 で終了します。
  `line 9 read from:a-cart@8.total, which no channel of a step record holds, so a judgment cannot cite it`。

全文: [判断](spec.ja.md#判断)。

## nuka steps and nuka describe

### 書式

```text
nuka steps [<target>...] [--json]
nuka describe <name>
```

### 何をするか

`nuka steps` は、プロジェクトの語彙を、型付きのものも compat のものも一覧にします。
各 step の名前、そのファイル、pattern、説明、mutate するかどうか、claim です。
対象(feature ファイル、`file:line`、ディレクトリで、`nuka run` と同じように選びます)を渡すと、それらの行が結び付ける step と、それらが parts を通して呼ぶ step だけを、それぞれを結び付ける行と一緒に一覧にします。
`nuka describe` は、1 つの step の契約の全体を JSON の envelope として出力し、その args と returns は JSON Schema で示します。
feature の行や新しい step を書く前に両方を読んで、存在する step を使うようにしてください。
どちらのコマンドも各 step ファイルを別々に読み込むので、読み込めない step ファイルが 1 つあっても、ほかの step は隠れません。

`nuka steps` は 0 個以上の対象を受け取ります。
`nuka describe` は、`nuka steps` が一覧に出すとおりの step の名前を 1 つ受け取ります。

### フラグ

| フラグ | 意味 | 既定値 |
| --- | --- | --- |
| `--json` | `nuka steps` のみ: `steps` の配列を持つ envelope を stdout に出力します。`nuka describe` はいつも JSON を出力し、フラグはありません。 | `false` |

### 書き込むもの

何も書きません。

### 終了コード

- `0`: 語彙を一覧にしたか、契約を出力しました。
- `1`: `nuka steps` で、どの step も結び付かない行が対象にあったか(`undefined-step`)、読み込めない step ファイルがありました(`step-file-import-failed`)。
- `2`: 拒否しました。
  存在しない対象(`target-not-found`)、scenario の始まらない行(`no-scenario-at-line`)、または `nuka describe` で知らない step の名前(`unknown-step`)です。

エンジンの違い:

| 場合 | TypeScript エンジン | Ruby エンジン |
| --- | --- | --- |
| 読み込めない step ファイルがあるときの `nuka steps` | ファイルと一緒に `step-file-import-failed` を出力し、1 で終了します。 | `--json` のときだけ所見を出力し、0 で終了します。 |
| 知らない step の名前での `nuka describe` | 2 で終了します。 | 1 で終了します。 |
| step の `file` | `features/steps/run-greet.ts` | `features/steps/run_greet.rb` |

### 例

greet のプロジェクトで:

```sh
nuka steps features/greet.feature:8
```

```text
error-says  typed  claims
  the error says {text:string}
  TODO: describe error-says
  claim: stderr as text equal text
  lines: features/greet.feature:11

exits-with  typed  claims
  it exits with {code:int}
  TODO: describe exits-with
  claim: exitCode equal code
  lines: features/greet.feature:10

run-greet  typed  mutates
  I run greet with {name:string}
  Run the command under test in an empty scratch directory, with name split on
    whitespace into its arguments
  lines: features/greet.feature:9
```

`TODO` の行は、`nuka scaffold` が書いた説明です。
それぞれの step が何を意味するかで置き換えてください。

```sh
nuka describe run-greet
```

```json
{
  "schema_version": 4,
  "nukadoko": "0.29.0",
  "command": "describe",
  "verdict": "passed",
  "findings": [],
  "kind": "typed",
  "name": "run-greet",
  "file": "features/steps/run-greet.ts",
  "patterns": [
    "I run greet with {name:string}"
  ],
  "description": "Run the command under test in an empty scratch directory, with name split on whitespace into its arguments",
  "mutates": true,
  "needs": [
    "scratch"
  ],
  "needs_browser": false,
  "args": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "name": {
        "type": "string"
      }
    },
    "required": [
      "name"
    ],
    "additionalProperties": false
  },
  "returns": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "exitCode": {
        "type": [
          "number",
          "null"
        ]
      },
      "stdout": {
        "type": "string"
      },
      "stderr": {
        "type": "string"
      }
    },
    "required": [
      "exitCode",
      "stdout",
      "stderr"
    ],
    "additionalProperties": false
  }
}
```

### よくある間違い

- **step の名前ではなく、pattern やファイル名。**
  `nuka describe "I run greet with"` と `nuka describe run_greet` は `unknown-step` で拒否されます。
  `run-greet` のように、`nuka steps` が出力する名前を使ってください。
- **scenario の行ではなく、step の行。**
  `nuka steps features/greet.feature:5` は拒否されます。
  `refused	no-scenario-at-line	-	No scenario found at features/greet.feature:5`。
  fix は、scenario が始まる行を名指しします。
- **読み込めない step ファイル。**
  ほかの step はそれでも一覧に出て、そのファイルの step が抜けます。
  `nuka check` を実行してください。
  どちらのエンジンでも、そのファイルを `step-file-import-failed` として名指しします。
  それからファイルを直してください。

全文: [CLI summary](spec.ja.md#cli-summary)。

## nuka do

### 書式

```text
nuka do <name> [--args '<json>'] [--use <step-record-id>]... [--env <name>]
```

### 何をするか

`nuka do` は、型付きの step を 1 つ、どの scenario の外でも実行し、その step record を stdout に出力します。
claim の step は、run と同じように値を読み、すべての claim を判定し、成否を記録します。
step record は、1 つの step が残す JSON ファイルです。
その args、結果、nukadoko が計測したもの、各 claim の成否を持ちます。
呼び出しのたびに、まっさらな状態から始めます。
config はテスト対象のプログラムを名指しできます([テスト対象のプログラム](spec.ja.md#テスト対象のプログラム) を参照)。
名指ししていれば、`nuka do` はこの 1 回の呼び出しのためにそのプログラムを起動し、あとで止めます。
`from` のキーは、step が前の step の結果から受け取る step の引数です。
`--use` は、`nuka do` か run の前の step record から、これらのキーを埋めます。
そのため、scenario が step を連鎖させるのと同じように、呼び出しを連鎖させられます。
step やその fixture が出力するテキストは stderr に出るので、stdout は 1 つの JSON の値だけを持ちます。

位置引数の `<name>` は、`nuka steps` が一覧に出すとおりの step の名前です。

### フラグ

| フラグ | 意味 | 既定値 |
| --- | --- | --- |
| `--args <json>` | JSON オブジェクトで書いた step の引数。`--use` がすべてのキーを埋めるときだけ省けます。 | なし |
| `--use <step-record-id>` | この step の `from` のキーを、その結果で埋める step record の id。繰り返せます。`--args` も同じキーを設定するときは、`--args` が勝ちます。 | なし |
| `--env <name>` | プログラムの名前付きの environment で実行します。 | `default` |

### 書き込むもの

`.nukadoko/do/<step_record_id>/`: step record とその証跡。

### 終了コード

- `0`: step が通りました。
- `1`: step が失敗しました(たとえば、record の `error.kind` が `args_invalid` や `claim_broken`)。
  それでも record は stdout に出ます。
- `2`: 拒否し、何も実行しませんでした。
  知らない step(`unknown-step`)、`--args` も `--use` もない(`step-args-invalid`)、知らない environment(`unknown-environment`)です。
- `128 + n`: teardown のあと、シグナル n で止まりました(SIGINT では 130)。

### 例

greet のプロジェクトで、まず When の step を実行します。

```sh
nuka do run-greet --args '{"name":"Ada"}'
```

`run-greet` の step record を、`"status": "passed"` と `"step_record_id": "step-20261203-230945-3132"` 付きで出力します。
次に、その結果に対して Then の step を実行します。

```sh
nuka do output-is --args '{"text":"Hello, Ada!"}' --use step-20261203-230945-3132
```

TypeScript エンジンは、次の record を出力します。
Ruby エンジンは同じ record を出力しますが、違いが 2 つあります。
`used` の各項目がその record の `result` も持つことと、claim の `measured` が `null` であることです。

<!-- engine: typescript -->
```json
{
  "schema_version": 4,
  "nukadoko": "0.29.0",
  "step_record_id": "step-20261203-230948-qr8b",
  "step": "output-is",
  "kind": "do",
  "args": {
    "text": "Hello, Ada!",
    "stdout": "Hello, Ada!\n"
  },
  "args_origin": {
    "text": "command_line",
    "stdout": {
      "from": {
        "step_record_id": "step-20261203-230945-3132",
        "step": "run-greet",
        "key": "stdout"
      }
    }
  },
  "result": {},
  "status": "passed",
  "environment": "default",
  "system_name": null,
  "scenario_record_id": null,
  "run_id": null,
  "started_at": "2026-12-03T23:09:48.825Z",
  "finished_at": "2026-12-03T23:09:48.830Z",
  "evidence": {
    "dir": ".nukadoko/do/step-20261203-230948-qr8b",
    "screenshots": []
  },
  "observed": {
    "processes": null,
    "http": null,
    "files": null,
    "unmeasured": []
  },
  "mutates": false,
  "used": [
    {
      "step_record_id": "step-20261203-230945-3132",
      "step": "run-greet"
    }
  ],
  "claims": [
    {
      "actual": "Hello, Ada!",
      "actual_from": "from:run-greet@step-20261203-230945-3132.stdout as text",
      "view": "text",
      "compare": "equal",
      "expected": "Hello, Ada!",
      "expected_from": "command_line:text",
      "expected_text": "\"Hello, Ada!\"",
      "outcome": "held",
      "measured": {
        "step_record_id": "step-20261203-230945-3132",
        "channel": "observed.processes[0].stdout"
      }
    }
  ],
  "observation": "observed",
  "attempts": 1
}
```

### よくある間違い

- **`--args` がない。**
  `nuka do run-greet` は拒否されます。
  `refused	step-args-invalid	-	--args is required unless --use supplies this step's arguments`。
  その `do` は `nuka describe run-greet` で、これがキーを一覧にします。
- **`--use` のない claim の step。**
  `nuka do output-is --args '{"text":"Hello, Ada!"}'` は実行されますが、`from` のキー `stdout` を何も埋めないので、step は `"kind": "args_invalid"` で失敗します。
  `run-greet` の record の id を付けた `--use` を足してください。
- **プログラムが定義していない environment。**
  config のプログラムに `staging` がないとき、`--env staging` は `unknown-environment` で拒否されます。

全文: [単体 step(agent の経路)](spec.ja.md#単体-stepagent-の経路)。

## nuka step

### 書式

```text
nuka step wait [--walk <n>] [--timeout <s>] [--json]
nuka step next <pause> --walk <n> [--timeout <s>] [--json]
nuka step stop <pause> --walk <n> [--timeout <s>] [--json]
```

### 何をするか

`nuka run <feature>:<line> --step` は walk を始めます。
1 つの scenario を実行し、system、ブラウザ、fixture を開いたまま、各 step のあとで一時停止します。
walk は、1 つの scenario の 1 回の run で、各 step のあとであなたを待つものです。
walk の間にブラウザを見るには、`nuka run <feature>:<line> --step --headed` で始めます。
headless で始まった walk は、あとからウィンドウを開けません。
`nuka step` は、別のシェルからその walk を追いかけ、答えます。
`nuka step wait` は、walk が一時停止するか終わるまで待ち、今どこにいるかを出力します。
その step、その record、開いているページのビュー、次のコマンドです。
`nuka step next` は次の step を実行することで一時停止に答え、`nuka step stop` は中止することで答えます。
中止すると、そのあとの step は実行されませんが、After hook と teardown は実行され、scenario は中止として記録されます。
どちらのエンジンの `nuka step` も、どちらのエンジンの walk にも答えられます。

`next` と `stop` の位置引数 `<pause>` は、`nuka step wait` が出力した一時停止の番号です。
それは、実行された step の番号でもあります。

### フラグ

| フラグ | 意味 | 既定値 |
| --- | --- | --- |
| `--walk <n>` | 一時停止が出力したとおりの walk。`next` と `stop` では必須で、同じコマンドがあとの walk に答えてしまわないようにします。 | `wait` では、いちばん新しい walk |
| `--timeout <s>` | walk が一時停止か終わりに着くまで待つ秒数。そのときまだ途中の walk は、始まっているところか実行中として報告され、同じコマンドでまた待てます。 | `90` |
| `--json` | walk を 1 つの JSON 文書として stdout に出力し、stderr には何も出しません。 | `false` |

### 書き込むもの

`nuka step next` と `nuka step stop` は、答えを `.nukadoko/runs/<run_id>/answers/` の下に書きます。
`nuka step` の呼び出しが walk の終わり方を出力したときは、そのことを `.nukadoko/walks-reported/` に書き留めます。
walk そのもの(`nuka run --step`)は、`.nukadoko/walk.json`、`.nukadoko/walk.lock/`、そして `.nukadoko/runs/<run_id>/pauses/<n>/` の下に、開いている各ページのスクリーンショットと ARIA スナップショットを書きます。

### 終了コード

- `0`: walk が、通った step のあとの一時停止で待っているか、まだ一時停止に着いていない(`nuka step` はそれを始まっているところか実行中として報告します)か、すべての step が通って終わりました。
- `1`: walk が、scenario の失敗した一時停止で待っているか、失敗で終わりました。
  たとえば、中止(`walk-stopped`)や、scenario が実行される前の拒否です。
- `2`: 拒否しました。
  すでに別の答えがある一時停止への答え(`pause-answered`)、walk が今いない一時停止への答え(`pause-not-current`)、プロジェクトの今の walk でない walk への答え(`walk-not-current`)、`--walk` のない `next` か `stop`(`invalid-value`)、待つ walk がない(`walk-not-found`)ときです。

### 例

greet のプロジェクトで、walk をバックグラウンドで始めます。

```sh
nuka run features/greet.feature:3 --step &
nuka step wait
```

```text
walk 1 paused after step 1/3 (passed): I run greet with "Ada"
  scenario: features/greet.feature:3 greets by name (default)
  record: .nukadoko/runs/run-20261203-231000-pj9g/steps/step-20261203-231000-4wyz/record.json
  do: nuka step next 1 --walk 1   (or: nuka step stop 1 --walk 1)
```

```sh
nuka step next 1 --walk 1
```

```text
walk 1 paused after step 2/3 (passed): it exits with 0
  scenario: features/greet.feature:3 greets by name (default)
  record: .nukadoko/runs/run-20261203-231000-pj9g/steps/step-20261203-231004-wojw/record.json
  do: nuka step next 2 --walk 1   (or: nuka step stop 2 --walk 1)
```

```sh
nuka step stop 2 --walk 1
```

```text
walk 1 ended: stopped by nuka step stop after step 2 (line 5), not failed, exit 1
  run: .nukadoko/runs/run-20261203-231000-pj9g/run.json
failed	walk-stopped	features/greet.feature:3	greets by name: the walk was stopped after step 2 (line 5) with nuka step stop, so the steps after it did not run; it did not fail, and the run exits 1 since nothing shows it holds
  do: nuka run features/greet.feature:3
```

バックグラウンドの run は `1 scenario: 0 passed, 0 failed, 1 stopped` を出力し、1 で終了します。
代わりに最後の一時停止に `next` で答えると、walk は `walk 1 ended: the run finished, exit 0` で終わります。

### よくある間違い

- **2 つ以上の scenario の walk。**
  ファイルが 2 つの scenario を持つので、`nuka run features/greet.feature --step` は拒否されます。

  ```text
  refused	step-needs-one-scenario	-	nuka run --step walks one execution of one scenario, and the targets select 2 scenarios
    fix: Name one scenario with <file>:<line>, one environment with --env, and leave out --repeat and --base.
    do: nuka run features/greet.feature:3 --step
  ```

  拒否された run も walk として数えられ、walk の番号を 1 つ取ります。
  そのあと、`nuka step wait` は `walk 1 ended before its scenario ran, exit 2` を出力して 1 で終了し、次の walk は walk 2 になります。
  `nuka step wait` が出力する walk の番号で答えてください。

- **古い一時停止への答え。**
  `nuka step next 1 --walk 1` のあと、コマンド `nuka step stop 1 --walk 1` は `pause-answered` で、`nuka step next 3 --walk 1` は `pause-not-current` で拒否されます。
  `nuka step wait --walk 1` を実行し、それが出力する一時停止に答えてください。
  同じ答えをもう一度送るのはエラーではありません。
  同じ一時停止を出力します。
- **間違った walk の番号。**
  walk 1 が実行中のときの `nuka step next 1 --walk 2` は、`walk-not-current` で拒否されます。

全文: [人と一緒の walk](spec.ja.md#人と一緒の-walk)。

## nuka clean

### 書式

```text
nuka clean [--dry-run] [--json]
```

### 何をするか

`nuka clean` は、run が state ディレクトリ `.nukadoko/` に集めたものを消します。
run ディレクトリ、`nuka do` の record、`nuka report` が `export/` の下に書いたものです。
`export/` の下では、run のマニフェストが名指すファイルと `allure-results/` の中身だけを消します。
ほかのファイルは残ります。
以前のリリースが残した `cache/` と `records/` のディレクトリも消します。
生きている walk の run ディレクトリは残し、注記 `walk-run-kept` でそう伝えます。
`--dry-run` のときは、同じ一覧を出力し、何も消しません。

### フラグ

| フラグ | 意味 | 既定値 |
| --- | --- | --- |
| `--dry-run` | 消すはずのものを一覧にし、何も消しません。 | `false` |
| `--json` | `records`、`export`、`legacy`、`kept`、`dry_run` を持つ envelope を stdout に出力します。 | `false` |

### 書き込むもの

stdout に出力したパスを消します。
注記 `walk-run-kept` は stderr に出ます。
強制終了された `nuka run --base` が登録したまま残した基点のツリーも、git で消します。
`export/allure-results/` があったときは、そのディレクトリを空にして作り直すので、それに対する `allure watch` は動き続けます。
ファイルは書きません。

### 終了コード

- `0`: パスを消したか、一覧にしたか、消すものが見つかりませんでした。
- `2`: コマンドラインが間違っています。
  たとえば、知らないフラグです(`invalid-arguments`)。

### 例

greet のプロジェクトで、walk が生きている間に:

```sh
nuka clean --dry-run
```

```text
.nukadoko/runs/run-20261203-230843-lucw
.nukadoko/runs/run-20261203-230850-flr8
.nukadoko/runs/run-20261203-231000-pj9g
.nukadoko/do/step-20261203-230945-3132
.nukadoko/do/step-20261203-230948-qr8b
.nukadoko/do/step-20261203-230954-17aw
.nukadoko/do/step-20261203-230956-4rzk
note	walk-run-kept	-	kept .nukadoko/runs/run-20261203-231039-mxur: walk 3 is live and its run writes there
  do: nuka step wait --walk 3
```

walk が終わったあと、`nuka clean` はすべての run ディレクトリとすべての `do` の record を消し、2 回目の `nuka clean` は次を出力しました。

```text
ok: nothing to clean
```

### よくある間違い

- **walk の間の clean。**
  生きている walk の run ディレクトリは残ります(`walk-run-kept`)。
  `nuka step stop` で walk を終えてから、もう一度 `nuka clean` を実行してください。
- **証跡を残すための clean。**
  `nuka clean` は、すべての run を、その `run.json`、step record、trace ごと消します。
  そのあと、`nuka verdict` は `run-missing` を報告します。
  残したい run ディレクトリは、clean の前にコピーしてください。

全文: [State directory](spec.ja.md#state-directory)。

## nuka skill

### 書式

```text
nuka skill path
```

### 何をするか

`nuka skill path` は絶対パスを 1 つ出力します。
インストールした nukadoko に同梱された agent の skill を持つディレクトリです。
そのディレクトリは `nukadoko`、`nukadoko-dev-tasks`、`nukadoko-verification` の 3 つの skill を持ち、どちらのエンジンも同じものを同梱します。
skill は 1 つのバージョンの CLI を説明するので、インストールしたバージョンに合う skill の写しがほしいときに使います。
nukadoko は skill を agent のホストにコピーしません。
自分でコピーするか、skill のインストーラでインストールしてください。

### フラグ

`nuka skill path` にフラグはありません。

### 書き込むもの

何も書きません。

### 終了コード

- `0`: パスを出力しました。
- `2`: サブコマンドがないか、知らないサブコマンドです(`invalid-arguments`)。

### 例

```sh
ls "$(nuka skill path)"
```

```text
nukadoko
nukadoko-dev-tasks
nukadoko-verification
```

### よくある間違い

- **サブコマンドがない。**
  `nuka skill` だけでは拒否されます。
  `refused	invalid-arguments	-	Not enough non-option arguments: got 0, need at least 1`。
  `nuka skill path` と打ってください。

全文: [Skills for coding agents](../README.ja.md#skills-for-coding-agents)。

## nuka sig

### 書式

<!-- engine: ruby -->
```text
nuka sig
```

### 何をするか

TypeScript は step の本体を自分で検査するので、TypeScript エンジンに `nuka sig` コマンドはありません。
Ruby エンジンでは、`nuka sig` は `sig/nukadoko/steps.rbs` を書きます。
各 step の args と returns の RBS です。
このファイルは Steep のためのものです。
これがあると、契約が宣言していない args のキーを読む step の本体は、型エラーになります。
nukadoko は Steep を準備しません。
Steepfile は、gem のシグネチャと、それが名指すライブラリのシグネチャも読み込む必要があります。
また、このリリースでは、Steep は scaffold した greet の step にもエラーを報告します。
step の args か returns を変えるたびに、もう一度実行してください。

### フラグ

`nuka sig` にフラグはありません。

### 書き込むもの

`sig/nukadoko/steps.rbs`。
ファイルがあれば置き換えます。

### 終了コード

- `0`: ファイルを書きました。
- `2`: コマンドラインが間違っています。
  たとえば、知らないフラグです(`invalid-arguments`)。

### 例

greet のプロジェクトで:

<!-- engine: ruby -->
```sh
bundle exec nuka sig
```

<!-- engine: ruby -->
```text
wrote sig/nukadoko/steps.rbs
```

<!-- engine: ruby -->
```rbs
class ErrorSays < Nukadoko::Step
  class Args
    attr_reader stderr: String
  end

  def observe: (args: Args) -> Hash[Symbol, untyped]
end

class RunGreet < Nukadoko::Step
  class Args
    attr_reader name: String
  end

  def run: (scratch: Nukadoko::Engine::Scratch, args: Args) -> { exitCode: (Numeric)?, stdout: String, stderr: String }
end

class ExitsWith < Nukadoko::Step
  class Args
    attr_reader exitCode: (Numeric)?
  end

  def observe: (args: Args) -> Hash[Symbol, untyped]
end

class OutputIs < Nukadoko::Step
  class Args
    attr_reader stdout: String
  end

  def observe: (args: Args) -> Hash[Symbol, untyped]
end
```

### よくある間違い

- **TypeScript エンジンでの `nuka sig`。**
  拒否されます。
  `refused	invalid-arguments	-	Unknown argument: sig`。
- **読み込めない step ファイル。**
  `nuka sig` は、そのファイルがエラーの前に定義しなかった各 step を除き、それでも 0 で終了します。
  先に `nuka check` を実行してください。
  そのファイルを `step-file-import-failed` として報告します。

全文: [型とツール](ruby/reference.ja.md#型とツール)。

English: [commands.md](commands.md)
