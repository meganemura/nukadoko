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

TypeScript のプロジェクトでは、npx 経由で `nuka` を実行します。
`nuka init` は `package.json` に `test:scenarios` スクリプトを追加し、そのスクリプトが `nuka run` を実行します。

<!-- engine: typescript -->
```sh
npx nuka check
npm run test:scenarios
```

以降のセクションでは、ランチャーを付けずに `nuka` と表記します。

`nuka --help` はすべてのコマンドを一覧表示します。
`nuka <command> --help` は指定したコマンドの使い方、用途、受け付ける各フラグを出力します。
`nuka step` は例外です。
そのフラグは各サブコマンドのヘルプ(`nuka step wait --help`、`nuka step next --help`、`nuka step stop --help`)と [nuka step](#nuka-step) の表に記載されています。

feature ファイルには、自然言語で書いた scenario を記述します。
scenario の各行が step にあたり、step ファイルには各行の内容を実行するコードを実装します。
run は各 scenario の step を実行します。
その際、各 step の記録である step record を残します。
あわせて、run の概要をまとめた run サマリも生成します。
nukadoko がこのように動作する理由は [意図](intent.ja.md) に記載されています。

environment は、テスト対象のプログラムのバリエーションの 1 つです。
たとえば、特定の機能を有効にしたサーバなどが該当します。
environment は config で宣言します。
規則は [Environment](spec.ja.md#environment) を参照してください。
対照とは、scenario の condition が成り立たない environment でその scenario を実行することです。
対照によって run が失敗することはありません。
対照で Then が失敗すると、scenario はその差異を確かめられます。
規則は [断定](spec.ja.md#断定) を参照してください。

`--json` を受け取るコマンドは、stdout に 1 つの JSON ドキュメント(envelope)を出力し、stderr には何も出力しません。
フィールドの詳細は [envelope](spec.ja.md#envelope) を参照してください。
全コマンドの終了コードは [ストリームと終了コード](spec.ja.md#ストリームと終了コード) に記載されています。

初めて読む場合は、次のいずれかのページから始めてください。

- [最初の scenario](tutorial.ja.md) では、空のディレクトリから始めて scenario が green になるまでの一連の流れを体験できます。
- [概念](concepts.ja.md) では、feature ファイル、契約、record、断定の背景にある仕組みを説明します。
- [プロジェクトの配置](layout.ja.md) では、プロジェクトを構成するファイルと、それぞれに記述する内容を紹介します。
- [scenario と step を書く](writing-scenarios.ja.md) では、feature ファイルと、それを実行する step の書き方を解説します。
- [Web アプリをテストする](web-app.ja.md) では、テスト対象のプログラムを起動し、サーバやブラウザのページを操作する方法を解説します。
- [実行と CI](running.ja.md) では、scenario の選択、並行度、environment、`--base` を扱います。
- [レポート](reports.ja.md) では、`summary.md`、Markdown、Allure results、cucumber-messages の出力を扱います。

下の表は作業の流れに沿って並んでいます。
プロジェクトの準備、step の作成、check、scenario の実行、結果の確認という順です。

| コマンド | 使うとき |
| --- | --- |
| `nuka init` | プロジェクトで nukadoko を使い始めるとき。 |
| `nuka scaffold` | feature の行に対応する step がないとき、または新しい step ファイルを作成したいとき。 |
| `nuka check` | feature ファイル、step、config を変更したあと、実行前に問題がないか確認したいとき。 |
| `nuka run` | scenario を実行して、step record と run サマリを取得したいとき。 |
| `nuka report` | 完了した run を、Markdown、Allure results、または cucumber-messages のストリームとして再出力したいとき。 |
| `nuka verdict` | 最新の run が現在のファイルに対してまだ有効か、run のあとに変更が加えられていないか確認したいとき。 |
| `nuka judge` | Then の行が人または agent に値の判断を求めており、その値を確認したり判断を記録したりしたいとき。 |
| `nuka steps` | feature の行を書く前に、既存の step の一覧を確認したいとき。 |
| `nuka describe` | 1 つの step の契約全体を確認したいとき。 |
| `nuka do` | feature ファイルや scenario を用意せずに 1 つの step だけを試して、step record を確認したいとき。 |
| `nuka step` | [`nuka run --step`](#nuka-run) で開始した run が各 step のあとで一時停止しているときに、続行または中止を指示したいとき。 |
| `nuka clean` | nukadoko が古い run や書き出しを保存する `.nukadoko/` から、それらを削除したいとき。 |
| `nuka skill` | 現在のバージョンに同梱された agent の skill のパスを知りたいとき。 |
| `nuka sig` | (Ruby のみ) Steep を使っていて、各 step の RBS の型を生成したいとき。 |

`nuka sig` は Ruby エンジン専用のコマンドです。

## nuka init

### 書式

```text
nuka init [--allure]
```

### 何をするか

`nuka init` はプロジェクトを nukadoko 用にセットアップします。
config ファイル、空の `features/steps/` ディレクトリ、`.gitignore` のエントリを作成します。
また、scenario を実行するコマンド(Rake タスクまたは npm スクリプト)も追加します。
その後、`nuka check` と同じ check を実行します。
stderr の最終行では `llms.txt` が案内されます。
このファイルはインストール済みのパッケージに含まれており、agent に nukadoko の使い方を伝えます。
config ファイルがすでに存在する場合、`nuka init` は実行を拒否し、何も書き込みません。

### フラグ

| フラグ | 意味 | 既定値 |
| --- | --- | --- |
| `--allure` | `nuka report --format allure` 向けに、`allurerc.mjs` と空の `.nukadoko/export/allure-results/` も作成します。ルートに `allurerc.*` がすでに存在する場合はそのまま残し、その旨を stderr に出力します。 | オフ |

### 書き込むもの

- config ファイル。
  Ruby では `nukadoko.config.rb` です。
  TypeScript では、`package.json` に `"type": "module"` があれば `nukadoko.config.ts`、なければ `nukadoko.config.mts` が作成されます。
  `.mts` の場合は、step ファイルも `.mts` で作成するよう stderr の注記で案内されます。
- 空の `features/steps/` ディレクトリ。
- `.gitignore` に `.nukadoko/`、`.env`、`.env.*`、`!.env.example` の各行を追加します。
- Ruby: `Rakefile` が存在し、`scenarios` タスクが未定義の場合にそのタスクを追加します。
  `Rakefile` がなければ作成しません。
- TypeScript: `package.json` に `test:scenarios` スクリプトがなければ追加します。
- TypeScript で `tsconfig.json` がある場合、`include` に step と config が含まれていなければ追加します。
  また、そのファイルにも extends 先のファイルにも `rewriteRelativeImportExtensions` と `allowImportingTsExtensions` のどちらも設定されていなければ、`compilerOptions` に `"rewriteRelativeImportExtensions": true` を追加します。
  `tsconfig.json` を変更した場合は、stdout の出力にも含まれます。
- `--allure` 指定時: `allurerc.mjs` と `.nukadoko/export/allure-results/` を作成します。

### 終了コード

- `0`: プロジェクトをセットアップし、自己 check が通りました。
- `1`: 自己 check が失敗しました。
  TypeScript エンジンでは、`features/steps/` の step ファイルが import できないと `step-file-import-failed` で失敗します。
  ファイルは自己 check より先に作成されています。
- `2`: 実行を拒否し、何も書き込みませんでした。
  たとえば、config ファイルがすでに存在する場合(`config-exists`)です。

### 例

`package.json` に `"type": "module"` があり(`npm pkg set type=module` で設定可能)、`tsconfig.json` がない新しい TypeScript プロジェクトの例です。

<!-- engine: typescript -->
```text
$ npx nuka init
nukadoko.config.ts
features/steps
.gitignore
package.json
next: read node_modules/nukadoko/llms.txt, written for an agent: the loop, every command, and every finding code
```

Gemfile と空の Rakefile がある新しい Ruby プロジェクトでは、stdout は次のようになります。

<!-- engine: ruby -->
```text
$ bundle exec nuka init
nukadoko.config.rb
features/steps
.gitignore
Rakefile
```

stdout には `nuka init` が書き込んだパスが出力されます。
`next:` の行は stderr に出力されます。
Ruby では、この行にインストール済み gem の `llms.txt` のパスが示されます。

### よくある間違い

- config があるプロジェクトでもう一度 `nuka init` を実行した場合、`config-exists` で拒否されます。

  ```text
  refused	config-exists	-	Refusing to init: /path/to/project/nukadoko.config.ts already exists; nothing was written
    fix: Edit the config file that exists, or delete it to start again.
    do: nuka check
  ```

- `features/steps/` の step ファイルに解決できない import がある場合、TypeScript エンジンでは自己 check が `step-file-import-failed` を報告し、終了コード 1 で終了します。
  import を修正してから、`nuka check` を実行してください。

全文は [CLI summary](spec.ja.md#cli-summary) を参照してください。

## nuka scaffold

### 書式

```text
nuka scaffold <name> [--pattern <text>] [--then | --command [<entry point>] [--cwd <key>] [--argv <key>] | --request "<METHOD> <path>" [--body <key>]] [--from <step>.<key>]... [--description <text>] [--replace]
nuka scaffold --feature <path>
```

### 何をするか

`nuka scaffold` は型付きの step ファイルを生成します。
生成された step は本体を実装するまで "not implemented" で失敗するため、雛形が意図せず通ることはありません。
`--pattern` で一致させる行を指定すると、各 `{key:type}` のキャプチャが args のフィールドになります。
`--then`、`--command`、`--request`、`--from` を組み合わせると、よくあるケースでは編集不要の完全な step が生成されます。
`--feature` を指定すると、feature ファイル内でどの step にも一致しない行ごとに雛形を 1 つずつ生成し、pattern は行の内容から読み取ります。

### フラグ

位置引数の `<name>` には、kebab-case の step 名を指定します。
この名前がファイル名になり、TypeScript では `features/steps/<name>.ts`、Ruby ではハイフンをアンダースコアに替えた `features/steps/<name>.rb` になります。
`--feature` 指定時は省略します。

| フラグ | 意味 | 既定値 |
| --- | --- | --- |
| `--feature <path>` | feature ファイル、またはそれらを格納したディレクトリ。`nuka check` が `undefined-step` と報告する行ごとに雛形を 1 つ生成します。step 名やほかのフラグは併用できません。TypeScript では `invalid-arguments` で拒否され、Ruby では無視されます。 | なし |
| `--pattern <text>` | step が一致する feature 行のテキスト。各 `{key:type}` のキャプチャが args のフィールドになります。 | なし |
| `--then` | Then の行向けの claim の step を生成します。run の代わりに claim を定義し、行に記述された値と比較します。 | オフ |
| `--command [<entry point>]` | scratch のディレクトリでプログラムを実行し、`exitCode`、`stdout`、`stderr` を返す When の step を生成します。エントリポイントは、`nuka` を実行するディレクトリからの相対パスまたは絶対パスでファイルを指定します。絶対パスは step 内にそのまま保持されます。エントリポイントを省略すると TODO が残り、実行は拒否されます。 | なし |
| `--cwd <key>` | `--command` と併用します。この args のキーで指定されたディレクトリでプログラムを実行します。 | scratch のディレクトリ |
| `--argv <key>` | `--command` と併用します。この文字列キャプチャを空白で分割し、プログラムの引数として渡します。 | なし |
| `--request "<METHOD> <path>"` | HTTP リクエストを 1 回送信し、`status` と `body` を返す When の step を生成します。 | なし |
| `--body <key>` | `--request` と併用します。この args のキーをリクエストデータとして送信します。 | なし |
| `--from <step>.<key>` | 前の step が返す値で args のキーを埋めます。複数回指定できます。`--then` と併用し、行に記述された値が 1 つある場合、claim はその 2 つを比較します。 | なし |
| `--description <text>` | step の説明。省略すると、`--command` と `--request` では自動生成され、それ以外の形式では TODO が入ります。この TODO は `nuka check` が `step-description-todo` として注記します。 | TODO |
| `--replace` | step ファイルが、scaffold の生成内容から 1 バイトも変更されていない場合にのみ上書きします。それ以外のファイルは拒否します。 | オフ |

### 書き込むもの

step ごとに、`features/steps/` 配下に step ファイルを 1 つ生成します。
`--feature` 指定時は、新しい pattern ごとにファイルを 1 つ生成します。
stdout には生成された各ファイルのパスが出力されます。
`--feature` 指定時は、stderr に `next:` 行と、各雛形を `--replace` 付きで再生成するための `nuka scaffold` コマンドが出力されます。
`note:` 行が出力されることもあります。
同じ位置(Given、When、Then)にある同じ形式の行は、1 つの雛形を共有します。
キャプチャにすると別の値を記述した行にもマッチしてしまう場合は、キャプチャを含まない元の行が pattern に使われ、その旨が note で通知されます。
値を含まない Then の行には雛形を生成せず、行に値を記述するよう note で促します。

### 終了コード

- `0`: step ファイルを生成しました。
- `2`: 実行を拒否し、何も書き込みませんでした。
  たとえば、ファイルがすでに存在する場合、`--from` で指定した step が該当のキーを返さない場合、`--then` に値を含まない行が渡された場合です。

### 例

greet のプロジェクトで `run-greet` の step だけが定義されている状態から、feature ファイルの 3 つの Then 行の雛形を生成する例です。
このコマンドは、行の文言から名前を付けた雛形を生成します。
[tutorial](tutorial.ja.md#step-を-scaffold-する) では代わりに `exits-with`、`output-is`、`error-says` という名前を使っており、下の `nuka check` の例でもそちらの step を使用します。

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

Ruby エンジンでも同じ行が出力され、`it_exits_with.rb`、`the_output_is.rb`、`the_error_says.rb` が生成されます。
tutorial では `--command`、`--then`、`--from` を使って greet の完全な step を作成します。

### よくある間違い

- step ファイルがすでに存在する場合、scaffold は `file-exists` で拒否します。
  scaffold が生成したまま誰も編集していなければ、`do:` 行には `--replace` を付けた同じコマンドが示されます。

  ```text
  refused	file-exists	-	Refusing to scaffold: features/steps/run-greet.ts already exists, and it still holds what scaffold wrote
    fix: Pass --replace if scaffold wrote the file and nobody edited it, or delete the file.
    do: nuka scaffold run-greet --pattern 'I run greet with {name:string}' --command src/greet.ts --argv name --replace
  ```

- `--from` で、指定した step が返さないキーを指定した場合、scaffold は `step-inputs-invalid` で拒否し、その step が返すキーの一覧を示します。
  下は TypeScript の出力です。
  Ruby では `fix:` 行に `run_greet.rb` が表示されます。

  ```text
  refused	step-inputs-invalid	-	Refusing to scaffold: run-greet does not return "status"; its keys are exitCode, stdout, stderr
    fix: Add "status" to returns in features/steps/run-greet.ts and return status from its run().
    do: nuka scaffold x --pattern 'it is {value:int}' --then --from run-greet.status
  ```

- `--then` に、`it is done` のようにキャプチャも値を示す語も含まない pattern を渡した場合、scaffold は `invalid-value` で拒否します。
  `the count is {count:int}` のように、`--pattern` で値をキャプチャしてください。

全文は [CLI summary](spec.ja.md#cli-summary) を参照してください。

## nuka check

### 書式

```text
nuka check [<feature|dir>...] [--json] [--fail-on <code>]... [--env <name>]...
nuka check --codes [--json]
```

### 何をするか

`nuka check` は feature ファイル、step ファイル、config を読み込みますが、何も実行しません。
たとえば、どの step にも一致しない行や、2 つの step に一致してしまう行など、実行前に検出できる問題をすべて報告します。
各所見には、severity(`error`、`warning`、`note`)、コード、場所、メッセージ、および `fix:` または `do:` 行が含まれます。
対象を指定しない場合は、features ディレクトリ配下の全 feature を check し、どの feature 行からも使われていない step などの注記も追加します。
`nuka run` も、実行前に同じ check を行います。
規則は [check と注記](spec.ja.md#check-と注記) を参照してください。

### フラグ

位置引数の対象は feature ファイルまたはディレクトリで、`nuka run` と同じ方法で選択します。
check はファイル全体を読むため、`:line` の指定は拒否されます。

| フラグ | 意味 | 既定値 |
| --- | --- | --- |
| `--json` | `findings` と `fail_on_hits` を含む envelope を出力します。 | オフ |
| `--fail-on <code>` | 指定したコードの所見が報告された場合に 1 で終了します。所見自体の severity は変わりません。複数回指定するか、カンマ区切りで渡せます。 | なし |
| `--codes` | プロジェクトの check を行う代わりに、すべての所見コードを 1 行の説明付きで一覧表示します。 | オフ |
| `--env <name>` | 同じ `--env` フラグを付けた `nuka run` と同様に check します。複数回指定できます。 | condition を宣言するすべての environment、または `default` |

すべてのコードを確認するには、`nuka check --codes` を実行してください。

### 書き込むもの

何も書き込みません。

### 終了コード

- `0`: error はありません。
  warning や注記は終了コードに影響しません。
- `1`: error が少なくとも 1 件あるか、`--fail-on` で指定したコードの所見が報告されました。
- `2`: 実行を拒否しました。
  `:line` 付きの対象や、不明な `--fail-on` コードなどが該当します。
  TypeScript では、読み込めない config は `config-invalid` で拒否されます。
  Ruby では、エラーを起こす config ファイルにより、Ruby のバックトレースと終了コード 1 でコマンドが停止します。

### 例

tutorial の greet プロジェクトでは、step がそろっており、check で error は見つかりません。
TypeScript では、対象を指定した check の出力は次のようになります。

<!-- engine: typescript -->
```text
$ npx nuka check features/greet.feature
ok: no issues found
```

Ruby では、同じ check で、フィールドに説明がない step ごとに `schema-field-undescribed` の注記も出力され、終了コード 0 で終了します。

対象を指定しない場合、どちらのエンジンでも注記が報告されます。
greet の step には scaffold が生成した説明文が残っているため、`--fail-on` を使ってその注記で check を失敗させられます。

<!-- engine: typescript -->
```text
$ npx nuka check --fail-on step-description-todo
note	step-description-todo	features/steps/error-says.ts	Step "error-says" still has the description nuka scaffold wrote ("TODO: describe error-says"); nuka steps and nuka describe show it to whoever picks a step, so say what the step does.
  fix: Replace the description with one sentence that says what the step does.
...
fail-on: step-description-todo reported 3 findings
```

`...` は、ほかの注記を省略しています。
コマンドは終了コード 1 で終了し、`fail-on:` 行は stderr に出力されます。
Ruby エンジンでは `.rb` のファイル名で同じ `step-description-todo` の注記が出力されますが、`schema-field-undescribed` の注記は文面が異なります。

### よくある間違い

これらの例では、[scenario と step を書く](writing-scenarios.ja.md) の tally プロジェクトを使います。
`run-tally` は `I run tally with {argv:string}` に一致し、`exits-with` は `run-tally` から `exitCode` を受け取ります。
各所見には、コード、ファイル(該当する場合は行番号も)、および `fix:` または `do:` 行が含まれます。
以下の check はいずれも終了コード 1 で終了します。

最初の 2 つの間違いは、次の `features/mistakes.feature` にあります。
5 行目の Then は、プログラムが実行される前に終了コードを読もうとしています。
6 行目の値には引用符が付いていません。
7 行目は、Then の位置でプログラムを実行しています。

```gherkin
Feature: three mistakes

  Scenario: a file that cannot be read
    Given an empty directory
    Then it exits with 2
    When I run tally with missing.csv
    Then I run tally with "missing.csv"
```

- 6 行目のように、feature 行の値に引用符がない場合。
  どの step にも一致せず、check は `undefined-step` を報告します。
  TypeScript エンジンでは、引用符を付ける位置も示されます。

  <!-- engine: typescript -->
  ```text
  error	undefined-step	features/mistakes.feature:6	No step definition matches "I run tally with missing.csv"; step "run-tally" with pattern "I run tally with {argv:string}" takes a quoted value at this position, as a {...:string} parameter
    fix: Rewrite line 6 of features/mistakes.feature as: When I run tally with "missing.csv"
  ```

  Ruby では文面が異なります。
  引用符を付ける位置は示されず、`fix:` 行の代わりに `do: nuka scaffold --feature features/mistakes.feature` が出力されます。

- 5 行目のように、値を作る When の行より前で Then の行がその値を読んでいる場合。
  引用符付きの値で `run-tally` を実行するのは 7 行目で、5 行目より後です。
  check は `from-order-violation` を報告します。
  どちらのエンジンでも次の文面が出力されます。

  ```text
  error	from-order-violation	features/mistakes.feature:5	Step "exits-with"'s from.exitCode needs step "run-tally" to have already run earlier in this scenario, but "run-tally" is bound in this scenario, but only at or after this line, never before it. This line would fail args validation with certainty
    fix: Put a line that runs step "run-tally" earlier in the scenario. Or, if a step that an earlier line runs returns exitCode, list that step as another [step, "exitCode"] candidate in from.exitCode of step "exits-with".
  ```

  7 行目も関連する間違いです。
  Then の位置でプログラムを実行しているため、`then-without-claims` も報告されます。

- step の pattern のキャプチャ名が args のキーと一致しない場合。
  たとえば、キーが `argv` なのに `{argb:string}` と記述しているケースです。
  この間違いは step ファイル `features/steps/run-tally.ts`(Ruby では `run_tally.rb`)にあります。
  check は該当 step ファイルに対して `unknown-capture-key` を報告します。
  その結果、どのキャプチャも `argv` を埋められないため、この step に一致する feature の各行に対しても `unfillable-required-key` が報告されます。

  <!-- engine: typescript -->
  ```text
  error	unknown-capture-key	features/steps/run-tally.ts	Step "run-tally" pattern "I run tally with {argb:string}" binds key "argb", which is not a key of its args schema
    fix: Rename the capture to a key of the args schema, or add the key to the schema.
  ```

  Ruby でも文面は同じですが、場所には `run` の行番号も含まれます(`features/steps/run_tally.rb:17`)。

全文は [CLI summary](spec.ja.md#cli-summary) を参照してください。

## nuka run

### 書式

```text
nuka run [<feature[:line]|dir>...] [--no-check] [--env <name>]... [--tag <expression>]... [--order file|shuffled[:<seed>]] [--repeat <n>] [--concurrency <n>] [--proof-runs <n>] [--base <git ref>] [--step] [--headed] [--records] [--json]
```

### 何をするか

`nuka run` は、まず選択された scenario を check します。
error が見つかった場合は、何も実行せずに終了します。
check を通過すると、environment ごとにテスト対象のプログラムを起動します。
選択した各 scenario を実行し、step ごとに step record を 1 つ記録します。
stderr には、進捗、出力されたパス、およびまとめの行が出力されます。
失敗した scenario には、再実行用の `do:` コマンド行が付きます。
どの run でも `run.json` と Markdown のサマリが生成されます。
対照と証明の実行を使って各断定がどう決まるかは、[断定](spec.ja.md#断定) を参照してください。
environment の宣言方法は、[Environment](spec.ja.md#environment) を参照してください。

### フラグ

位置引数の対象には、feature ファイル、1 つの scenario を指す `file:line`、またはディレクトリを指定します。
対象を省略すると、features ディレクトリが使われます。
ディレクトリに対する `:line` の指定は拒否されます。

| フラグ | 意味 | 既定値 |
| --- | --- | --- |
| `--no-check` | run の前の check をスキップし、check が拒否する scenario も実行します。 | check を実行する |
| `--env <name>` | 指定した environment でプログラムを実行します。複数回指定すると、各 scenario をそれぞれの environment で 1 回ずつ実行します。 | condition を宣言するすべての environment、または `default` |
| `--tag <expression>` | tag が `@name` または `not @name` を満たす scenario のみを実行します。複数回指定すると、すべての条件を満たす scenario が選ばれます。 | すべての scenario |
| `--order file\|shuffled[:<seed>]` | feature ファイルと、各ファイル内の scenario の実行順序。`shuffled` は seed をランダムに選び、`shuffled:<seed>` は順序を再現します。[順序](spec.ja.md#順序) を参照してください。 | `file` |
| `--repeat <n>` | この run で、選択した各 scenario を n 回実行します。 | `1` |
| `--concurrency <n>` | worker プロセスを n 個起動し、それぞれが feature ファイルを 1 つ丸ごと担当します。`@nukadoko:serial` の tag が付いたファイルは単独で実行されます。 | `1` |
| `--proof-runs <n>` | 対照が scenario を証明したとみなすまでに、同じ claim を何回成り立たなくする必要があるか。 | `2` |
| `--base <git ref>` | 各 scenario を、ref が指すコミットと比較します。新しい scenario と変更された scenario は、基点のコードに対しても実行されます。 | なし |
| `--step` | 1 つの scenario の各 step のあとで、`nuka step` が答えるまで一時停止します。[人と一緒の walk](spec.ja.md#人と一緒の-walk) を参照してください。 | オフ |
| `--headed` | `nuka run` が step 用に起動するブラウザをウィンドウ付きで開きます(config のブラウザ起動オプションより Playwright の `headless: false` を優先します)。人が操作の様子を見守れるようにするためのフラグです。`--step` の有無を問わず使えます。walk はブラウザ起動後に表示モードを変更できないため、最初から `--step` と併用してください。 | config の `headless`、未設定時は headless |
| `--records` | 各 scenario が完了するたびに、その `run.json` の項目を 1 行の JSON として stdout に出力します。 | stdout は空のまま |
| `--json` | `run.json` を 1 つの JSON ドキュメントとして stdout に出力し、stderr には何も出力しません。 | オフ |

### 書き込むもの

- `.nukadoko/runs/<run_id>/` 配下に、`run.json`、`summary.md`、`sources.json`、および各 step が取り込んだファイルを伴う `steps/<step id>/record.json` を保存します。
- config にプログラムの定義がある場合は、run ディレクトリの `systems/<environment>/<service>/` に各サービスの `program.log` を出力します。
  Ruby ではプログラムの定義がなくても `systems/<environment>/` を作成します。
- `--step` 指定時は、run ディレクトリの `pauses/<n>/` に開いている各ページのスクリーンショットと ARIA スナップショットを保存し、`nuka step` の各答えを `answers/<n>.json` に記録します。
- `--headed` 指定時は、`run.json` に `"headed": true` が記録され、サマリのブラウザ行に `headed` と記載されます。
- TypeScript: 環境変数 `$GITHUB_STEP_SUMMARY` が設定されている場合、サマリをそのファイルにも追記します。

run は Allure results や messages ストリームを出力しません。
これらが必要な場合は、完了した run に対して [`nuka report`](#nuka-report) を実行してください。

### 終了コード

- `0`: 選択したすべての scenario が通りました。
- `1`: scenario が失敗したか、`--tag` によりすべての scenario が除外されました(`nothing-selected`)。
  `--base` を指定した場合や、対照が scenario を証明しない場合は、すべての scenario が通っていても、受け入れ基準が失敗したか、証明されていない(`criterion-unproven`)か、意味が動いたときにも 1 で終了します。
- `2`: 実行を拒否し、何も実行されませんでした。
  check の error(`check-errors`)、存在しない対象、未知の environment、`--repeat 0`、ディスプレイのない Linux 環境での `--headed`(`headed-no-display`)などが該当します。
- `130`: run が SIGINT(Ctrl-C)で停止しました。
  ほかのシグナルの場合は、128 にシグナル番号を足した値です。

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

`greet` が `Hello, Ada!` の代わりに `Hi, Ada!` を出力すると claim が成り立たず、run は 1 で終了し、末尾に次のような出力が表示されます。

```text
failed	scenario-failed	features/greet.feature:3	greets by name: claim broken: "Hi, Ada!" (from:run-greet@4.stdout as text) equal "Hello, Ada!" (sentence:text)
  do: nuka run features/greet.feature:3
```

### よくある間違い

- check で `undefined-step` などの error が見つかった場合。
  run は所見を出力して `check-errors` で拒否し、何も実行しません。
  error を修正するか、それでも実行したい場合は `--no-check` を指定してください。
- 2 つ以上の scenario を選ぶ対象と一緒に `--step` を指定した場合。
  run は `step-needs-one-scenario` で拒否し、`do:` 行で `nuka run features/greet.feature:3 --step` のように 1 つの scenario を指定するコマンドを示します。
- `features:3` のように、ディレクトリに対して `:line` を付けた場合。
  run は `line-on-directory` で拒否します。
- CI や SSH 接続先のように、`DISPLAY` も `WAYLAND_DISPLAY` もない Linux 環境で `--headed` を指定した場合。
  run は何も実行せずに `headed-no-display` で拒否します。
  稼働中の X サーバ(Xvfb など)を `DISPLAY` に設定するか、`--headed` を外してください。
- `--headed` なしで walk を開始したあとで、人がブラウザを見たくなった場合。
  walk は途中からウィンドウを開けません。
  `--headed` を付けて最初からやり直すと、すでに実行済みの step や書き込みを行う step ももう一度実行されるため、walk を開始する前に決めておいてください。

全文は [CLI summary](spec.ja.md#cli-summary) を参照してください。

## nuka report

### 書式

```text
nuka report [<run dir>] --format markdown|allure|messages [--out <path>] [--json]
```

### 何をするか

`nuka report` は、完了した 1 つの run を、その run ディレクトリだけを使って再出力します。
scenario を実行することはありません。
`markdown` は run サマリ、`allure` は Allure results のディレクトリ、`messages` は cucumber-messages の NDJSON ストリームを出力します。
別のマシンからコピーした run ディレクトリや、もう一方のエンジンで作成された run ディレクトリも同様に扱えます。
2 つの書き出し形式の詳細は、[Allure results](spec.ja.md#allure-results) と [Messages stream](spec.ja.md#messages-stream) を参照してください。

### フラグ

位置引数の `<run dir>` には run ディレクトリを指定します。
省略した場合、`.nukadoko/runs/` 配下の最新の run が使われます。

| フラグ | 意味 | 既定値 |
| --- | --- | --- |
| `--format markdown\|allure\|messages` | 出力形式。必須です。 | なし |
| `--out <path>` | `markdown` と `messages` ではファイル、`allure` ではディレクトリを指定します。途中のディレクトリが存在しない場合は作成されます。 | `markdown` と `messages` では stdout、`allure` では `.nukadoko/export/allure-results/` |
| `--json` | `run_id`、`format`、`written` を含む envelope を出力します。`markdown` と `messages` では `--out` の指定が必須です。 | オフ |

### 書き込むもの

- `markdown` と `messages`: `--out` で指定したファイル。
  `--out` を省略した場合は何も書き込まず、出力は stdout に送られます。
- `allure`: `.nukadoko/export/allure-results/`、または `--out` で指定したディレクトリに結果ファイルを生成します。
  同じ run を同じ場所にもう一度出力すると、前回のファイルが置き換えられます。

### 終了コード

- `0`: run を出力しました。
- `1`: `allure` または `messages` の出力時に、run の一部が除外されました(`report-incomplete`)。
  たとえば、run ディレクトリから step record が削除されている場合です。
  `markdown` は `run.json` だけから生成されるため、step record が削除されても終了コードは変わりません。
- `2`: 実行を拒否しました。
  `--format` がない場合、`run.json` を含む run ディレクトリが存在しない場合(`run-not-found`)、`markdown` や `messages` で `--out` を指定せずに `--json` を渡した場合などが該当します。

### 例

greet のプロジェクトで `nuka run` を実行したあとの例です。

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

- `--format` を省略した場合。
  `invalid-arguments` と、メッセージ `Missing required argument: format` を出力して拒否されます。
- run がまだ存在しない場合。
  `run-not-found` で拒否され、`do:` 行には `nuka run` が示されます。

  ```text
  refused	run-not-found	-	no run under .nukadoko/runs has a run.json
    fix: Name a run directory that holds a run.json, or run nuka run first.
    do: nuka run
  ```

- `--format markdown` または `--format messages` で、`--out` なしに `--json` を指定した場合。
  生成した出力と envelope の両方を stdout に出すことはできないため、`invalid-arguments` で拒否されます。

全文は [CLI summary](spec.ja.md#cli-summary) を参照してください。

## nuka verdict

### 書式

```text
nuka verdict [--json] [--trailer]
```

### 何をするか

作業ツリーとは、コミットしていない変更も含めた、プロジェクトの現在のファイル群のことです。
`nuka verdict` は、完了した最新の run を読み込み、その run が check したファイル群を作業ツリーと比較します。
run が現在の作業ツリーを check しており、どの受け入れ基準も失敗していなければ `passed` を出力します。
次のいずれかに該当する場合は `failed` を出力します。
完了した run がない場合(`run-missing`)、run のあとにファイルが変更された場合(`run-stale`)、run が一部の scenario を除外していたか `nuka run --step` の walk だった場合(`run-partial`)、受け入れ基準が失敗した場合(`run-failed`)です。
git リポジトリの外や初回コミットの前では、git が作業ツリーの id を返しません。
その場合の断定は run だけから判定され、注記 `working-tree-unknown` が付きます。
run を開始することはありません。
`run.json` を読み込み、作業ツリーの id を git に問い合わせるだけです。
コミットや push の前に、最新の run が現在のファイルに対してまだ有効かどうかを確認するために使います。

### フラグ

| フラグ | 意味 | 既定値 |
| --- | --- | --- |
| `--json` | stdout に envelope を出力します。`judged`、`working_tree`、`run_id`、`run_dir`、`run_working_tree`、`base`、`trailer` の各フィールドが追加されます。 | `false` |
| `--trailer` | git の trailer 行を 1 行だけ出力し、その内容にかかわらず 0 で終了します。`Nukadoko-Verdict:` に続く語は `passed`、`failed`、`stale`、`none`、`unknown` のいずれかです。`none`(run がない)は単独で出力されます。それ以外の語には `run <run-id>` が続き、run に tree が記録されていればさらに `tree <id>` が続きます。 | `false` |

### 書き込むもの

何も書き込みません。

### 終了コード

- `0`: 最新の run が現在の作業ツリーを check しており、どの受け入れ基準も失敗していません。
  git の外や初回コミットの前では、run のどの受け入れ基準も失敗していないことだけを意味します(注記 `working-tree-unknown`)。
  `--trailer` を指定した場合は、常に 0 で終了します。
- `1`: `run-missing`、`run-stale`、`run-partial`、`run-failed` のいずれかです。
- `2`: コマンドラインの指定に誤りがあります。
  たとえば、未定義のフラグを指定した場合(`invalid-arguments`)です。

### 例

greet のプロジェクトで、フル実行の `nuka run` のあとに実行した例です。

```sh
nuka verdict
```

```text
passed: the newest run, run-20261203-230843-lucw, judged this working tree and left nothing red
note	run-without-base	-	the newest run run-20261203-230843-lucw had no --base, so no row says which criteria are new or changed, and a new one that passes without the change was not caught
  fix: No change is necessary. Run with --base and the commit the change started from to have new and changed criteria proven against it.
```

同じ run の trailer 行は次のとおりです。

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
  `nuka run features/greet.feature:3` のあとは、ファイル内のもう 1 つの scenario が実行から外れているため、断定は `run-partial` になります。
  ファイル全体か、プロジェクト全体を実行してください。
- **最新の run が walk の場合。**
  `nuka run features/greet.feature:3 --step` のあとも、すべての step が通っていても断定は `run-partial` になります。
  walk は scenario を探るためのものであり、判定は行いません。
  もう一度 `nuka run` を実行してください。

全文は [Records](spec.ja.md#records) と [CLI summary](spec.ja.md#cli-summary) を参照してください。

## nuka judge

### 書式

```text
nuka judge <feature:line> [--run <run-id>] [--json]
nuka judge <feature:line> [--run <run-id>] --meets|--misses --by <name> --because <sentence> [--json]
```

### 何をするか

Then の step の中には、判断を求めるものがあります。
比較に `judged-as` を使う claim がこれに該当します。
run はこのような claim に対して値を読み取りますが、判断自体は行いません。
`nuka judge` は、ある 1 つの受け入れ基準に対して run が読み取った値を表示します。
表示されるのは、各値、文が示す性質、値を保持するチャネル、そのダイジェスト、そして step record です。
`--meets` または `--misses` に `--by` と `--because` を組み合わせて指定すると、各値の判断が判断ファイルに記録され、次の run からそのファイルをもとに受け入れ基準が読み取られます。
step を実行することはありません。

位置引数の `<feature:line>` には、受け入れ基準を指す feature ファイルと `Scenario` キーワードの行を指定します。
Then の行ではありません。

### フラグ

| フラグ | 意味 | 既定値 |
| --- | --- | --- |
| `--run <run-id>` | 値を記録した record が属する run。 | 完了した最新の run |
| `--meets` | 各値が、文が示す性質を満たすと記録します。 | `false` |
| `--misses` | 各値がその性質を満たさないと記録します。値が変わるまで、受け入れ基準は失敗します。 | `false` |
| `--by <name>` | 判断する人が名乗る名前。`--meets` または `--misses` を指定する場合は必須です。 | なし |
| `--because <sentence>` | 値が文の性質を満たす、または満たさない理由を 1 文で記述します。`--meets` または `--misses` を指定する場合は必須です。 | なし |
| `--json` | stdout に envelope を出力します。 | `false` |

### 書き込むもの

`--meets` も `--misses` も指定しなければ、何も書き込みません。
どちらか一方を指定した場合は、プロジェクトの最上位に `judgments/<feature file>.json`(たとえば `judgments/features/greeting.feature.json`)を生成します。
このファイルはコミットしてください。
そのレビューに、誰が判断したかが記録されます。

### 終了コード

- `0`: 値を表示したか、判断を記録しました。
- `2`: 実行を拒否したか(`judgment-refused`)、コマンドラインの指定に誤りがあります(`invalid-arguments`)。
  何も書き込まれていません。

### 例

greet のプロジェクトには `judged-as` の claim がありません。
この例は、リポジトリの `conformance/engine/projects/judgments` プロジェクトをコピーしたものです。
feature ファイルの内容は次のとおりです。

```gherkin
Feature: Greeting

  Scenario: a first-time visitor is greeted
    When I ask for the greeting
    Then the greeting reads as "friendly to a first-time visitor"

  Scenario: a cart total is shown
    When a cart holds 3 items
    Then the total reads as "a small number"
```

When の step `run-greet` は、固定の挨拶を出力する小さなプログラム `lib/greet.mjs` を実行します。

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

`nuka run` を実行すると、run は `judgment-pending` で失敗し、実行すべきコマンドを案内します。
最初の scenario の値を表示します。
出力内の `from:run-greet@4.stdout` は、feature の 4 行目で実行された step `run-greet` の結果 `stdout` を意味します。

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

- **Scenario の行ではなく Then の行を指定した場合。**
  `nuka judge features/greeting.feature:5` は Then の行を指していますが、run はその行で受け入れ基準を実行していません。

  ```text
  refused	judgment-refused	-	run-20261203-234049-hhaj ran no criterion at features/greeting.feature:5
  ```

- **`--because` を付けずに判断しようとした場合。**
  `--meets` や `--misses` には、`--by` と `--because` の両方が必要です。
  指定しないと、`refused	judgment-refused	-	a judgment needs --by, the judge's name, and --because, why the value meets or misses the sentence, in one sentence` と出力されます。
  `--meets` と `--misses` を同時に指定した場合も拒否されます。
- **step のコード内で計算された値を判断しようとした場合。**
  判断が参照できるのは、step record のチャネルが保持する値(レスポンス、プロセスの出力、ファイル、ページの ARIA スナップショット)だけです。
  2 つ目の scenario(7 行目)では、step `a-cart` が合計値を step のコード内で計算しています。
  そのため run は `judgment-uncitable` を報告します。
  `nuka judge features/greeting.feature:7` は、その値を状態 `uncitable` で表示して 0 で終了します。
  一方、`nuka judge features/greeting.feature:7 --meets --by <name> --because <sentence>` のように判断しようとすると、`judgment-refused` で拒否されて 2 で終了し、`line 9 read from:a-cart@8.total, which no channel of a step record holds, so a judgment cannot cite it` と出力されます。

全文は [判断](spec.ja.md#判断) を参照してください。

## nuka steps and nuka describe

### 書式

```text
nuka steps [<target>...] [--json]
nuka describe <name>
```

### 何をするか

`nuka steps` は、型付きのものも compat のものも含め、プロジェクトの語彙を一覧表示します。
表示されるのは、各 step の名前、ファイル、pattern、説明、mutate するかどうか、claim です。
対象(feature ファイル、`file:line`、またはディレクトリで、`nuka run` と同じ方法で選択します)を指定すると、それらの行が結び付く step と、parts を通じて呼ばれる step だけを、対応する行番号とあわせて一覧表示します。
`nuka describe` は、1 つの step の契約全体を JSON の envelope として出力し、args と returns を JSON Schema で示します。
既存の step を活用できるよう、feature の行や新しい step を書く前に両方を確認してください。
どちらのコマンドも各 step ファイルを個別に読み込むため、1 つの step ファイルが読み込めなくてもほかの step が隠れることはありません。

`nuka steps` は 0 個以上の対象を受け取ります。
`nuka describe` は、`nuka steps` の一覧に表示される step 名を 1 つ受け取ります。

### フラグ

| フラグ | 意味 | 既定値 |
| --- | --- | --- |
| `--json` | `nuka steps` 専用です。`steps` の配列を含む envelope を stdout に出力します。`nuka describe` は常に JSON を出力し、フラグはありません。 | `false` |

### 書き込むもの

何も書き込みません。

### 終了コード

- `0`: 語彙を一覧表示したか、契約を出力しました。
- `1`: `nuka steps` で、どの step にも結び付かない行が対象に含まれていたか(`undefined-step`)、読み込めない step ファイルがありました(`step-file-import-failed`)。
- `2`: 実行を拒否しました。
  存在しない対象(`target-not-found`)、scenario が始まらない行(`no-scenario-at-line`)、または `nuka describe` に渡された未知の step 名(`unknown-step`)が該当します。

エンジンごとの違いは次のとおりです。

| 場合 | TypeScript エンジン | Ruby エンジン |
| --- | --- | --- |
| 読み込めない step ファイルがあるときの `nuka steps` | ファイル名とともに `step-file-import-failed` を出力し、1 で終了します。 | `--json` 指定時のみ所見を出力し、0 で終了します。 |
| 未知の step 名を渡したときの `nuka describe` | 2 で終了します。 | 1 で終了します。 |
| step の `file` | `features/steps/run-greet.ts` | `features/steps/run_greet.rb` |

### 例

greet のプロジェクトで実行した例です。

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

`TODO` の行は `nuka scaffold` が生成した説明文です。
それぞれの step の役割に合わせて書き換えてください。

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

- **step 名ではなく、pattern やファイル名を指定した場合。**
  `nuka describe "I run greet with"` や `nuka describe run_greet` は `unknown-step` で拒否されます。
  `run-greet` のように、`nuka steps` が出力する名前を指定してください。
- **scenario の行ではなく、step の行を指定した場合。**
  `nuka steps features/greet.feature:5` は `refused	no-scenario-at-line	-	No scenario found at features/greet.feature:5` で拒否されます。
  `fix:` 行には、scenario が始まる行が示されます。
- **読み込めない step ファイルがある場合。**
  ほかの step は引き続き一覧に表示され、そのファイルの step だけが抜けます。
  `nuka check` を実行すると、どちらのエンジンでも該当ファイルが `step-file-import-failed` として報告されます。
  報告されたファイルを修正してください。

全文は [CLI summary](spec.ja.md#cli-summary) を参照してください。

## nuka do

### 書式

```text
nuka do <name> [--args '<json>'] [--use <step-record-id>]... [--env <name>]
```

### 何をするか

`nuka do` は、型付きの step を 1 つだけ scenario の外で実行し、その step record を stdout に出力します。
claim の step では、run と同様に値を読み取り、すべての claim を判定して成否を記録します。
step record とは、1 つの step が残す JSON ファイルで、args、実行結果、nukadoko が計測した内容、各 claim の成否が記録されます。
呼び出しのたびに、新しい状態から開始します。
config でテスト対象のプログラムを指定できます([テスト対象のプログラム](spec.ja.md#テスト対象のプログラム) を参照)。
指定されている場合、`nuka do` はこの 1 回の呼び出しのためにプログラムを起動し、終了後に停止します。
`from` のキーは、前の step の結果から値を受け取るための step の引数です。
`--use` を指定すると、過去の `nuka do` や run で作られた step record からこれらのキーを埋められます。
これにより、scenario が step を連鎖させるのと同じ要領で呼び出しをつなげられます。
step やその fixture が出力するテキストは stderr に送られるため、stdout には 1 つの JSON の値だけが出力されます。

位置引数の `<name>` には、`nuka steps` の一覧に表示される step 名を指定します。

### フラグ

| フラグ | 意味 | 既定値 |
| --- | --- | --- |
| `--args <json>` | JSON オブジェクトとして指定する step の引数。`--use` ですべてのキーが埋まる場合のみ省略できます。 | なし |
| `--use <step-record-id>` | この step の `from` のキーを結果で埋める元になる step record の id。複数回指定できます。同じキーが `--args` にも含まれる場合は `--args` が優先されます。 | なし |
| `--env <name>` | プログラムの名前付き environment で実行します。 | `default` |

### 書き込むもの

`.nukadoko/do/<step_record_id>/` に step record とその証跡を保存します。

### 終了コード

- `0`: step が通りました。
- `1`: step が失敗しました(たとえば、record の `error.kind` が `args_invalid` や `claim_broken` の場合)。
  この場合でも record は stdout に出力されます。
- `2`: 実行を拒否し、何も実行されませんでした。
  知らない step(`unknown-step`)、`--args` も `--use` もない(`step-args-invalid`)、知らない environment(`unknown-environment`)などが該当します。
- `128 + n`: teardown のあと、シグナル n で停止しました(SIGINT の場合は 130)。

### 例

greet のプロジェクトで、まず When の step を実行します。

```sh
nuka do run-greet --args '{"name":"Ada"}'
```

`"status": "passed"` と `"step_record_id": "step-20261203-230945-3132"` を含む `run-greet` の step record が出力されます。
次に、その結果に対して Then の step を実行します。

```sh
nuka do output-is --args '{"text":"Hello, Ada!"}' --use step-20261203-230945-3132
```

TypeScript エンジンでは、次の record が出力されます。
Ruby エンジンでもほぼ同じ record が出力されますが、次の 2 点が異なります。
`used` の各項目にその record の `result` も含まれる点と、claim の `measured` が `null` になる点です。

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

- **`--args` がない場合。**
  `nuka do run-greet` は拒否され、`refused	step-args-invalid	-	--args is required unless --use supplies this step's arguments` と出力されます。
  `do:` 行には、キーを一覧表示する `nuka describe run-greet` が示されます。
- **`--use` なしで claim の step を実行した場合。**
  `nuka do output-is --args '{"text":"Hello, Ada!"}'` は実行されますが、`from` のキー `stdout` に値が渡されないため、step は `"kind": "args_invalid"` で失敗します。
  `run-greet` の record id を指定した `--use` を追加してください。
- **プログラムで定義されていない environment を指定した場合。**
  config のプログラムに `staging` がないとき、`--env staging` は `unknown-environment` で拒否されます。

全文は [単体 step(agent の経路)](spec.ja.md#単体-stepagent-の経路) を参照してください。

## nuka step

### 書式

```text
nuka step wait [--walk <n>] [--timeout <s>] [--json]
nuka step next <pause> --walk <n> [--timeout <s>] [--json]
nuka step stop <pause> --walk <n> [--timeout <s>] [--json]
```

### 何をするか

`nuka run <feature>:<line> --step` は walk を開始します。
1 つの scenario を実行し、system、ブラウザ、fixture を開いたまま各 step のあとで一時停止します。
walk とは、各 step のあとで操作を待つ、1 つの scenario の 1 回分の run です。
walk のあいだにブラウザを確認したい場合は、`nuka run <feature>:<line> --step --headed` で開始してください。
headless で開始した walk は、あとからウィンドウを開けません。
`nuka step` は、別のシェルからその walk を追いかけて一時停止に答えます。
`nuka step wait` は、walk が一時停止するか終了するまで待機し、現在の状態(直前の step、その record、開いているページのビュー、次に実行するコマンド)を出力します。
`nuka step next` は次の step を実行することで一時停止に答え、`nuka step stop` は中止することで答えます。
中止すると、それ以降の step は実行されませんが、After hook と teardown は実行され、scenario は中止として記録されます。
どちらのエンジンの `nuka step` でも、どちらのエンジンの walk にも答えられます。

`next` と `stop` の位置引数 `<pause>` は、`nuka step wait` が出力した一時停止の番号です。
実行された step の番号と同じです。

### フラグ

| フラグ | 意味 | 既定値 |
| --- | --- | --- |
| `--walk <n>` | 一時停止時に出力される walk の番号。同じコマンドがあとの walk に誤って答えないよう、`next` と `stop` では必須です。 | `wait` では最新の walk |
| `--timeout <s>` | walk が一時停止か終了に達するまで待機する秒数。時間内に達しなかった場合、その walk は開始中または実行中として報告され、同じコマンドで再度待機できます。 | `90` |
| `--json` | walk の状態を 1 つの JSON ドキュメントとして stdout に出力し、stderr には何も出力しません。 | `false` |

### 書き込むもの

`nuka step next` と `nuka step stop` は、答えを `.nukadoko/runs/<run_id>/answers/` 配下に記録します。
`nuka step` の呼び出しが walk の終了状態を出力したときは、そのことを `.nukadoko/walks-reported/` に記録します。
walk 本体(`nuka run --step`)は、`.nukadoko/walk.json`、`.nukadoko/walk.lock/`、および `.nukadoko/runs/<run_id>/pauses/<n>/` 配下に、開いている各ページのスクリーンショットと ARIA スナップショットを保存します。

### 終了コード

- `0`: walk が通った step のあとの一時停止で待機しているか、まだ一時停止に達していない(`nuka step` は開始中または実行中として報告します)か、すべての step が通って終了しました。
- `1`: walk が scenario の失敗した一時停止で待機しているか、失敗で終了しました。
  中止(`walk-stopped`)や、scenario 実行前の拒否などが該当します。
- `2`: 実行を拒否しました。
  すでに別の答えが記録されている一時停止への答え(`pause-answered`)、現在の位置ではない一時停止への答え(`pause-not-current`)、プロジェクトの現在の walk ではない walk への答え(`walk-not-current`)、`--walk` のない `next` や `stop`(`invalid-value`)、待機対象の walk が存在しない(`walk-not-found`)場合が該当します。

### 例

greet のプロジェクトで、walk をバックグラウンドで開始します。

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
最後の一時停止に `stop` ではなく `next` で答えると、walk は `walk 1 ended: the run finished, exit 0` で終了します。

### よくある間違い

- **2 つ以上の scenario を含む walk。**
  ファイルに 2 つの scenario が含まれるため、`nuka run features/greet.feature --step` は拒否されます。

  ```text
  refused	step-needs-one-scenario	-	nuka run --step walks one execution of one scenario, and the targets select 2 scenarios
    fix: Name one scenario with <file>:<line>, one environment with --env, and leave out --repeat and --base.
    do: nuka run features/greet.feature:3 --step
  ```

  拒否された run も 1 つの walk として数えられ、walk 番号を消費します。
  そのため、そのあとの `nuka step wait` は `walk 1 ended before its scenario ran, exit 2` を出力して 1 で終了し、次の walk は walk 2 になります。
  `nuka step wait` が出力する walk 番号を指定して答えてください。

- **古い一時停止への答え。**
  `nuka step next 1 --walk 1` のあと、`nuka step stop 1 --walk 1` は `pause-answered` で、`nuka step next 3 --walk 1` は `pause-not-current` で拒否されます。
  `nuka step wait --walk 1` を実行し、出力された一時停止に答えてください。
  同じ答えをもう一度送ってもエラーにはならず、同じ一時停止が出力されます。
- **間違った walk 番号。**
  walk 1 が実行中のときの `nuka step next 1 --walk 2` は、`walk-not-current` で拒否されます。

全文は [人と一緒の walk](spec.ja.md#人と一緒の-walk) を参照してください。

## nuka clean

### 書式

```text
nuka clean [--dry-run] [--json]
```

### 何をするか

`nuka clean` は、state ディレクトリ `.nukadoko/` に蓄積された run ディレクトリ、`nuka do` の record、および `nuka report` が `export/` 配下に生成したファイルを削除します。
`export/` の下では、run のマニフェストが記載するファイルと `allure-results/` の中身だけを削除し、それ以外のファイルは残します。
以前のリリースが残した `cache/` と `records/` のディレクトリも削除します。
実行中の walk の run ディレクトリは削除せずに残し、注記 `walk-run-kept` で知らせます。
`--dry-run` を指定すると、同じ一覧を出力するだけで何も削除しません。

### フラグ

| フラグ | 意味 | 既定値 |
| --- | --- | --- |
| `--dry-run` | 削除対象を一覧表示するだけで、実際には削除しません。 | `false` |
| `--json` | `records`、`export`、`legacy`、`kept`、`dry_run` を含む envelope を stdout に出力します。 | `false` |

### 書き込むもの

stdout に出力されたパスを削除します。
注記 `walk-run-kept` は stderr に出力されます。
強制終了された `nuka run --base` が登録したまま残した基点の tree も、git 経由で削除します。
`export/allure-results/` が存在した場合は空のディレクトリとして作り直すため、対象ディレクトリに対する `allure watch` はそのまま動作し続けます。
新しいファイルは作成しません。

### 終了コード

- `0`: パスを削除したか、一覧表示したか、削除対象が見つかりませんでした。
- `2`: コマンドラインの指定に誤りがあります。
  たとえば、未定義のフラグを指定した場合(`invalid-arguments`)です。

### 例

greet のプロジェクトで、walk の実行中に `nuka clean --dry-run` を実行した例です。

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

walk が終わったあとに `nuka clean` を実行すると、すべての run ディレクトリと `do` の record が削除されます。
2 回目の `nuka clean` の出力は次のとおりです。

```text
ok: nothing to clean
```

### よくある間違い

- **walk 中に clean を実行した場合。**
  実行中の walk の run ディレクトリは残ります(`walk-run-kept`)。
  `nuka step stop` で walk を終了してから、もう一度 `nuka clean` を実行してください。
- **証跡を残したいときに clean を実行した場合。**
  `nuka clean` は、すべての run を `run.json`、step record、trace ごと削除します。
  実行後、`nuka verdict` は `run-missing` を報告します。
  残したい run ディレクトリは、clean の前に別の場所へコピーしておいてください。

全文は [State directory](spec.ja.md#state-directory) を参照してください。

## nuka skill

### 書式

```text
nuka skill path
```

### 何をするか

`nuka skill path` は、インストール済みの nukadoko に同梱された agent 用 skill が格納されているディレクトリの絶対パスを 1 つ出力します。
そのディレクトリには `nukadoko`、`nukadoko-dev-tasks`、`nukadoko-verification` の 3 つの skill が入っており、どちらのエンジンも同じ内容を同梱しています。
skill は特定バージョンの CLI を説明するものであるため、インストールしたバージョンに一致する skill が必要なときに使用してください。
nukadoko は skill を agent のホストに自動ではコピーしません。
手動でコピーするか、skill のインストーラでインストールしてください。

### フラグ

`nuka skill path` にフラグはありません。

### 書き込むもの

何も書き込みません。

### 終了コード

- `0`: パスを出力しました。
- `2`: サブコマンドがないか、不明なサブコマンドです(`invalid-arguments`)。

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

- **サブコマンドを省略した場合。**
  `nuka skill` だけでは拒否され、`refused	invalid-arguments	-	Not enough non-option arguments: got 0, need at least 1` と出力されます。
  `nuka skill path` と指定してください。

全文は [agent と skill](agents.ja.md) を参照してください。

## nuka sig

### 書式

<!-- engine: ruby -->
```text
nuka sig
```

### 何をするか

TypeScript エンジンは step の本体を自身で型検査するため、`nuka sig` コマンドはありません。
Ruby エンジンでは、`nuka sig` は各 step の args と returns の RBS を `sig/nukadoko/steps.rbs` に出力します。
このファイルは Steep 向けのものです。
生成しておくと、契約で宣言されていない args のキーを読む step の本体が型エラーになります。
nukadoko は Steep のセットアップまでは行いません。
Steepfile では、gem のシグネチャと、そこで参照されるライブラリのシグネチャも読み込む必要があります。
また、このリリースでは、scaffold で生成した greet の step に対しても Steep がエラーを報告します。
step の args や returns を変更するたびに、`nuka sig` を再実行してください。

### フラグ

`nuka sig` にフラグはありません。

### 書き込むもの

`sig/nukadoko/steps.rbs`。
既存のファイルがある場合は上書きします。

### 終了コード

- `0`: ファイルを出力しました。
- `2`: コマンドラインの指定に誤りがあります。
  たとえば、未定義のフラグを指定した場合(`invalid-arguments`)です。

### 例

greet のプロジェクトで実行した例です。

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

- **TypeScript エンジンで `nuka sig` を実行した場合。**
  `refused	invalid-arguments	-	Unknown argument: sig` で拒否されます。
- **読み込めない step ファイルがある場合。**
  `nuka sig` は、エラーが発生する前にそのファイルで定義されなかった step を除外したうえで、終了コード 0 で終了します。
  先に `nuka check` を実行してください。
  そのファイルが `step-file-import-failed` として報告されます。

全文は [型とツール](ruby/reference.ja.md#型とツール) を参照してください。

English: [commands.md](commands.md)
