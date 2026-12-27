# nukadoko の Ruby 版

[![Gem Version](https://img.shields.io/gem/v/nukadoko?logo=rubygems)](https://rubygems.org/gems/nukadoko)

[nukadoko](../README.ja.md) の Ruby エンジンです。
Gherkin の step に対する型付きの契約を Ruby で記述し、実行前に scenario の誤りを検出します。
TypeScript 版と同じ feature ファイルを読み込み、同じ判定を返すことが求められます。
[`../conformance/`](../conformance/README.md) のテストケースで両者の一致を検証します。

状態: `conformance/engine/` のすべての scenario を通します。
これらの scenario は、`nuka` の各コマンドを両方のエンジンに対して実行します。
`conformance/` の 10 のケースも通します。
HTTP の step、ブラウザの step、コマンドラインの step、プロジェクトが定義する fixture、`parts` で組み立てた step、poll する Then step、`from`、docstring、Scenario Outline、condition 付きの environment、対照と証明の実行、断定の表です。
`--base`、`--step`、`nuka do`、`nuka scaffold`、`nuka init` も動きます。
`nuka check` は TypeScript 版と同じく、pattern、step の位置、タグ、Scenario Outline、`from` の順序、fixture、構文エラーについての問題を報告します。
あわせて、どこにも使われない step・fixture・`from` のキー、scaffold のままの description についての注記も出力します。
TypeScript 版の機能の一部はまだありません。
何がないかは [llms.txt](../llms.txt) の Ruby の節にあります。

## インストール

テスト対象のプロジェクトの Gemfile に追加します。
Ruby 3.4 以上が必要です。

```ruby
gem "nukadoko", group: :test
```

**nukadoko 0.7.0 以降**の gem は skill を同梱し、[Rails Hyperdrive](https://github.com/rails-hyperdrive/rails-hyperdrive) の companion としての導入に対応します。
nukadoko を bundle している Rails アプリでは、`bin/rails hyperdrive:init` が skill を `.claude/skills/nukadoko/SKILL.md`、`.claude/skills/nukadoko-dev-tasks/SKILL.md`、`.claude/skills/nukadoko-verification/SKILL.md` に配置します。

## ステップ

`features/steps/` の下に 1 ファイル 1 step で記述します。
ファイル名が step 名です(`add_todo.rb` は `add-todo`)。

```ruby
class AddTodo < Nukadoko::Step
  pattern "a todo titled {title:string} is added"
  args { string :title, "The title of the todo to create" }
  returns do
    string :id
    string :title
    boolean :done
  end

  def run(request:, args:)
    request.post("/todos", data: { title: args.title }).json
  end
end
```

- nil を許すフィールドには `null: true` を付けます。
  `enum :outcome, %w[accepted refused]` はその語だけを許し、Steep はリテラルの和型として扱います。
- `optional: true` はキーがなくてもよいことを表し、本体には nil が渡ります(zod の `.optional()`)。
  `from` が一部の scenario でだけ埋めるキーに使います。
  `default: 10` は、キーがないときにその値を渡します(`.default(10)`)。
  `min:`、`max:`、`positive: true`、`negative: true` は、数の値、文字列の長さ、配列の要素数の範囲を決め、zod と同じメッセージを出します。
- `array :todos do string :id end` はオブジェクトの配列です。
  `strings`、`numbers`、`integers` は 1 つのスカラー型の配列で、`array :ids, of: :string` は任意の要素型を指定します。
  `each: { positive: true }` はすべての要素の範囲を決めます。
- `features/steps/` の下の `*.rb` は、`features/steps/lib/` の補助ファイルも含めてすべて読み込まれます。
  step のクラスはファイル名を CamelCase にした名前で探します(`add_todo.rb` は `AddTodo` を定義します)。
  補助モジュールも同じ決まりで名付ければ(`lib/todo_api.rb` は `TodoApi`)、どの step からも `require` なしで使えます。
- pattern の capture にはすべて名前を付けます。
  名前は `args` のキーになります。
- `run`(Then step では `observe`)のキーワード引数が、step が使う fixture です。
  `nuka check` は本体を呼ばずに `Method#parameters` で読み取ります。
- `request` fixture は `get`、`post`、`put`、`patch`、`delete` を送り、それぞれを step の `http.jsonl` に記録します。
  パスはプログラムの URL につなげます。
  `http` か `https` の絶対 URL はその宛先に送るため、外部の API も呼べます。
  プログラムのないプロジェクトでも使えます。
- `context` は `page` が属する browser context です。
  `page_as.("aki", { javaScriptEnabled: false })` は、その名前だけの browser context のページを返します。
  scenario に 2 人目がいても、その人の cookie は別になります。
  同じ名前で後から呼ぶと、同じページが返ります。
  呼んだ step には `trace.aki.zip` が残り、scenario の終わりに `final.aki.png` が残ります。
- `section.("label")` は本体がどこまで進んだかを step record の `sections` に残します。
  `poll.(description: "the order", timeout: 30_000, interval: 500) { 値か nil }` は、ブロックが値を返すまで呼び直します。
  時間切れなら `Nukadoko::PollTimeoutError` を出し、呼び出しごとに `polls` に残します。
  `evidence.attach(name, body)` は step 自身のディレクトリにファイルを生成し、`evidence.path(name)` はそこに書き込むためのパスを返します。
  どちらも record の `evidence.attachments` に載ります。
  `result_of.(MakeTotal)` は、scenario の前の step が最後に返した値を読みます。
  まだなければ nil です。
- `base_url:`、`require_env:`、`page_as:`、`result_of:` は、`baseURL`、`requireEnv`、`pageAs`、`resultOf` の snake_case の名前です。
  RuboCop の命名の cop に引っかかりません。
  どちらの名前でも同じ fixture です。
  `require_env.("KEY")` はキーがないか空のときに例外を出し、record の `required_env` に指定したキーを並べます。
- Then step は `claims` と、system を読む `observe` を宣言します。
  claim の判定は nukadoko が行います。
  claim が比べる args のキーは `observe` に渡されません。

## コマンド

- `nuka init` は、`nukadoko.config.rb`、空の `features/steps/`、`.nukadoko/` と `.env` 用の `.gitignore` の行を作成します。
  Rakefile に `scenarios` タスクがなければ、`bundle exec nuka run` を実行するタスクを追加するため、人も CI も `rake scenarios` を実行できます。
  `--allure` を付けると、`nuka report --format allure` のために `allurerc.mjs` と空の `.nukadoko/export/allure-results/` も作成します。
  設定ファイルがすでにあれば拒否します。
- `nuka <command> --help` は、そのコマンドの使い方、目的、指定できるフラグを表示します。
- `nuka check [--json] [--fail-on <code>]... [--env <name>]...` は、実行前に誤りを報告します。
  `--fail-on` は、そのコードの報告を注記も含めて検査の失敗にします。
  `nuka check --codes` はすべてのコードと意味を一覧表示します。
- `nuka run [<feature[:line]|dir>...] [--tag <expression>]... [--env <name>]... [--order file|shuffled[:<seed>]] [--repeat <n>] [--concurrency <n>] [--proof-runs <n>] [--step] [--headed] [--records] [--json] [--no-check]` は、選んだ system ごとにプログラムを起動し、選んだ scenario を実行して、step ごとの step record を `.nukadoko/runs/` に出力します。
  対象を指定しなければ `features/` を実行します。
  `--order shuffled` は、ファイルを、そしてファイルの中の scenario を、seed が決める順序で実行します。
  seed が同じなら、TypeScript 版と同じ順序です。
  `--concurrency` は、feature ファイルを丸ごと、その数の worker プロセスに分けて実行します。
  Feature の行に `@nukadoko:serial` があるファイルは、ほかのファイルのあとに 1 つずつ実行します。
  `--repeat` は選んだ scenario をその回数だけ実行し、`--proof-runs` は対照を何回実行するかを決め、`--records` は scenario record を終わるたびに stdout に出力します。
- `nuka verdict [--json] [--trailer]` は、いちばん新しい run が現在の作業ツリーを判定し、赤を残さなかったかを返します。
  run は始めません。
  `--trailer` は、その答えでコミットに印を付ける git の trailer を 1 行出力し、終了コード 0 で終わります。
- `nuka judge <feature>:<line> [--run <id>] [--json]` は、Then が判断を求める基準(`judged-as` の claim)について、run が読んだ値を表示します。
  `--meets` か `--misses` に `--by <who>` と `--because <一文>` を付けると、その値の判断を `judgments/<feature>.json` に記録します。
  次の run は、この記録と照らして基準を読みます。
- `nuka report [run] --format markdown|messages|allure [--out <path>] [--json]` は、run ディレクトリだけから run を再出力します。
  run を指定しなければ、いちばん新しい run を使います。
  `markdown` は run の `summary.md` です。
  `messages` は cucumber-messages のストリームで、1 行に 1 つの envelope を出力します。
  cucumber のプロトコルを読むフォーマッタや JUnit の step は、そのまま動きます。
  claim step の claim と、各受け入れ基準の断定は attachment として載ります。
  `allure` は Allure の結果ディレクトリで、`--out` で別の場所を指定しなければ `.nukadoko/export/allure-results` に出力します。
  1 回の実行が 1 つの結果になり、各 claim はその Then の子 step になります。
  history id は、同じ scenario について TypeScript 版が出力する結果と同じです。
- `nuka run <feature>:<line> --step` は、1 つの scenario を 1 step ずつ進めます。
  各 step のあと、`nuka step` が答えるまで一時停止して待ちます。
  `nuka step wait [--walk <n>] [--timeout <s>] [--json]` は、walk がいまどこにいるかを表示します。
  一時停止した step、その record、開いたままのページのスクリーンショットと ARIA スナップショットです。
  `nuka step next <pause> --walk <n>` は次の step を実行し、`nuka step stop <pause> --walk <n>` は残りを飛ばします。
  中止した scenario は `stopped` になり、その行は赤になります。
  どちらのエンジンの `nuka step` も、どちらのエンジンの walk に答えられます。
  `--headed` はブラウザをウィンドウ付きで開き、人が見守れるようにします。
  walk はあとからウィンドウを開けないので、walk を始めるときに渡してください。
- `nuka clean [--dry-run] [--json]` は、`.nukadoko/` の下の run ディレクトリを削除します。
- `nuka skill path` は、gem に入っている agent 向け skill(`nukadoko`、`nukadoko-dev-tasks`、`nukadoko-verification`)のディレクトリを表示します。
  npm パッケージに入っているものと同じ skill です。
- `nuka do <step> [--args <json>] [--use <step-id>]...` は、scenario の外で 1 つの step を実行し、step record を出力します。
  `--use` は、前の record(`do` のものでも run のものでも)から、step の `from` の args を埋めます。
- `nuka scaffold <name> [--pattern <p>] [--then] [--description <text>] [--replace]` は、`features/steps/<name>.rb` を生成します。
  本体は、だれかが書くまで `not implemented` で失敗します。
  `nuka scaffold --feature <path>` は、どの step にも一致しない行ごとに 1 つ生成し、pattern は行から読み取ります。
  `--command <entry point>` は、プログラムを Ruby で scratch のディレクトリの中で実行し、`exitCode`、`stdout`、`stderr` を返す step を生成します。
  `--cwd <key>` は args のキーが指すディレクトリで実行し、`--argv <key>` は 1 つの capture を空白で分けて引数にします。
  gem がインストールする実行ファイルには、`bundle binstubs <gem>` が `bin/<name>` を生成するので、それを `--command` に渡せます。
  `--request "<METHOD> <path>"` は、リクエストを 1 つ送り、`status` と `body` を返す step を生成します(`--body <key>` はその args のキーを送ります)。
  `--from <step>.<key>` は、前の step の `returns` から args のキーを埋めます。
  `--then` と capture 1 つと一緒に使うと、claim がその 2 つを比べるので、step は編集せずにそのまま使えます。
- ブラウザの起動設定は `nukadoko.config.rb` に `Nukadoko.config(browser: { executablePath: "..." })` と書きます。
  `page` を使う step には、scenario ごとに独立した browser context が割り当てられます。
  step record には、ページが送ったリクエストと step の trace が残ります。
- `scratch` を使う step は `scratch.dir` で新しいディレクトリを得ます。
  scenario が終わると削除されます。
  `scratch.copy(source)` は、プロジェクトのファイルかディレクトリの写しを入れた新しいディレクトリを返します。
  `args:` キーワードを書かない本体は、args なしで呼ばれます。
  `Nukadoko.run_command(command, args, cwd:, env:, input:, timeout:, redact:)` はプログラムを実行し、`{ exitCode:, signal:, stdout:, stderr: }` を返します。
  step record には実行したプロセスが残り、`redact:` に渡した値は `{{secret.NAME}}` になります。
  `timeout:` の単位は秒です。
  step の `timeout` と `poll` の `timeout_ms` はミリ秒なので、単位が違います。
  `timeout:` で止めた実行には終了コードがないので、`Timeout::Error` を投げます。
  プログラムは nuka の環境変数を受け継ぎ、`bundle exec` の下では nuka の Gemfile を指します。
  別の Ruby プロジェクトのコマンド(`bin/rails runner` など)を動かすときは、`unbundled: true` で Bundler が入る前の環境変数を使います。
- `Nukadoko.config(envFiles: [".env"])` は env ファイルを `env` fixture に読み込みます。
  config の `program:` の environment は、その後ろに独自の `envFiles:` を足せます。
  git が追跡していないファイルと HEAD と違うファイルは secret の出どころです。
  その 4 文字以上の値は、step record、`http.jsonl`、system の `program.log`、`nuka do` の出力で `{{secret.NAME}}` に置き換わります。
  step が出力した内容は、secret を redact したうえで stderr に出ます。
  `secrets: { public: [...], redact: [...] }` で、そのようなキーを平文のままにしたり、追跡しているファイルのキーを redact したりできます。
  `nuka check` は、ないファイル、読み飛ばした行、どのファイルにもない `secrets` のキーを警告し、値は表示しません。
- `Nukadoko.config(parameterTypes: [{ name: "priority", regexp: /高|低/, transformer: ->(s) { s == "高" ? "high" : "low" } }])` は、TypeScript の config の `parameterTypes` と同じようにパラメータ型を登録します。
  前後に空白のない文の中の値も、`{p:priority}` で読めます。
  regexp は Ruby の Regexp か文字列です。
  transformer は省いてもよく、regexp が capture したグループを受け取ります。
  `nuka check` は、組み込みの名前を使う型、どの pattern も使わない型、transformer が書き換えた値と比べる claim を報告します。
- cucumber-ruby のスイートは、そのまま取り込めます。
  step 定義と `features/support/` のファイルは cucumber-ruby と同じ順に読み込まれ、`Given`、`When`、`Then`、`Before`、`After`、`AfterStep`、`BeforeAll`、`AfterAll`、`World`、`ParameterType` がトップレベルにあります。
  compat step が受け持つ行は、それぞれ `compat: <pattern>` という名前の step record を残して動き、step は 1 つずつ `Nukadoko::Step` に移せます。
  compat step には契約がないので、Then の位置にあれば `nuka check` が警告します(`then-compat-step`)。
  扉が受け付けるものと拒否するものは [docs/ruby/reference.ja.md](../docs/ruby/reference.ja.md#compat-steps移行の扉) にあります。
- プロジェクトの fixture は `nukadoko.config.rb` に書きます。
  ブロックは値を `use` に渡し、その後ろが後片付けです(たとえば `Nukadoko.fixture(:store) { |use| use.(Store.new) }` のように書けます)。
  `scope: :process` にすると、environment ごとの実行全体で 1 つの値を使います。
  キーワード引数は、fixture が使うもの(別のプロジェクトの fixture か、`page`、`request`、`env`、`requireEnv`、`baseURL`、`scratch` などの組み込み)を表します。
  組み込みと同じ名前の fixture は、すべての step でそれを置き換えます。
  その fixture 自身の `page:` は組み込みの page なので、包んで渡せます(たとえば `Nukadoko.fixture(:page) { |use, page:| page.set_default_navigation_timeout(10_000); use.(page) }` のように書けます)。
  `page`、`context`、`pageAs` のどれも受け取らない `page` の上書きは、`nuka check` が `page-override-unowned` で止めます。
- `parts [CreateTodo, CompleteById]` で、step が呼べる step を宣言します。
  `call.(CreateTodo, title: args.title)` で 1 つを実行し、args と返り値を確かめます。
  pattern のない part も書けます。
  呼び出しは、呼んだ step の record の `calls` に残ります。
  `nuka check` は、`parts` の循環と、`mutates false` なのに `mutates true` の part を宣言する step を報告します。
- `poll timeout_ms: 3000` は、すべての claim が 2 回続けて成り立つか時間切れになるまで、100 ミリ秒おきに `observe` を読み直します。
  `settled:` には、一度なったら変わらない状態を指定します。
  2 回続けてその状態なら、成り立たない claim を待つのをやめます。
  読み取りの結果はすべて step record に残ります。
- `nuka steps [--json]` は語彙の一覧を表示します。
  `nuka describe <step>` は 1 つの step を、args と返り値の JSON Schema とともに表示します。
  項目は TypeScript 版と同じです。
- `returns` のない step は、`run` が返したものを残しません。
  そのため本体の最後はどんな呼び出しでもかまいません。
  キーのある Hash を返すと、失われるキーを示して失敗します。
- 契約が宣言していない返り値のキーは、zod のオブジェクトと同じく捨てられます。
  step record の `returns_dropped` に、捨てたキーが残ります。
- `nuka sig` は `sig/nukadoko/steps.rbs` を生成します。
  Steep を使うと、宣言していない args のキーを読む本体や、形のちがう値を返す本体がエラーになります。

テスト対象のプログラムは `nukadoko.config.rb` の `program:` に記述します。
プログラムの起動のしかたを返すラムダです。

```ruby
Nukadoko.config(
  program: -> { { serve: { command: "bin/rails server -p {port}", ready: "/up" } } },
)
```

`ready` が `timeout_ms`(既定は 60000)のうちに 2xx を返した時点で、system の準備ができたとみなします。
コマンドは空白で分け、シェルは通しません。
すべてのフィールドは [docs/ruby/reference.ja.md](../docs/ruby/reference.ja.md#プログラム) にあります。

## 開発

- このディレクトリで `bundle install` を実行します。
- `bundle exec ruby ../conformance/run-rb.rb` で、すべての検査ケースをこのエンジンで走らせます。
- `bundle exec bin/test` で単体テストと、`test/hegel/` の Hegel の性質テストを走らせます。
  gem には Ruby 3.4 以上が必要です。
- `bundle exec rbs-inline --output=sig/generated lib` で、`lib/` の `#:` と `# @rbs` のコメントから型定義を書き出します。
  `bundle exec steep check` で、`lib/` をその型定義で検査します。
  rbs-inline が書き出したものはコミットします。
  `sig/nukadoko.rbs` には rbs-inline が書けないものを、`sig-deps/` には型定義のない gem の使っている部分を記述します。
