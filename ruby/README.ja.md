# nukadoko の Ruby 版

[![Gem Version](https://img.shields.io/gem/v/nukadoko?logo=rubygems)](https://rubygems.org/gems/nukadoko)

[nukadoko](../README.ja.md) の Ruby エンジンです。
Gherkin の step に対する型付きの契約を Ruby で記述し、実行前に scenario の誤りを検出します。
TypeScript 版と同じ feature ファイルを読み込み、同じ判定を返すことが求められます。
[`../conformance/`](../conformance/README.md) のテストケースで両者の一致を検証します。

状態: `conformance/engine/` のすべてのシナリオを通します。
これらのシナリオは、`nuka` の各コマンドを両方のエンジンに対して実行します。
`conformance/` の 10 のケースも通します。
HTTP のステップ、ブラウザのステップ、コマンドラインのステップ、プロジェクトが定義するフィクスチャ、parts でできたステップ、poll する Then ステップ、`from`、docstring、Scenario Outline、条件つきの環境、control と proof run、判定表です。
`--base`、`--step`、`nuka do`、`nuka scaffold`、`nuka init` も動きます。
`nuka check` は、パターン、ステップの位置、タグ、Scenario Outline、`from` の順番、フィクスチャ、構文エラーについての指摘と、どこにも使われないステップ・フィクスチャ・`from` のキーや scaffold のままの説明についての注意を、TypeScript 版と同じく報告します。
TypeScript 版の機能の一部はまだありません。
何がないかは [llms.txt](../llms.txt) の Ruby の節にあります。

## インストール

テストするプロジェクトの Gemfile に足します。
Ruby 3.4 以上が要ります。

```ruby
gem "nukadoko", group: :test
```

**nukadoko 0.7.0 以降**の gem はスキルを同梱し、[Rails Hyperdrive](https://github.com/rails-hyperdrive/rails-hyperdrive) の companion としての導入に対応します。
nukadoko を bundle している Rails アプリでは、`bin/rails hyperdrive:init` がスキルを `.claude/skills/nukadoko/SKILL.md`、`.claude/skills/nukadoko-dev-tasks/SKILL.md`、`.claude/skills/nukadoko-verification/SKILL.md` に入れます。

## ステップ

`features/steps/` の下に 1 ファイル 1 ステップで書きます。
ファイル名がステップ名です(`add_todo.rb` は `add-todo`)。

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

- nil を許すフィールドには `null: true` を付けます。`enum :outcome, %w[accepted refused]` はその語だけを許し、Steep はリテラルの和として扱います。
- `optional: true` はキーがなくてもよいことを表し、本体には nil が渡ります(zod の `.optional()`)。`from` が一部のシナリオでだけ埋めるキーに使います。`default: 10` は、キーがないときにその値を渡します(`.default(10)`)。`min:`、`max:`、`positive: true`、`negative: true` は、数の値、文字列の長さ、配列の要素数の範囲を決め、zod と同じメッセージを出します。
- `array :todos do string :id end` はオブジェクトの配列です。`strings`、`numbers`、`integers` は 1 つのスカラー型の配列で、`array :ids, of: :string` は任意の要素型を指定します。`each: { positive: true }` はすべての要素の範囲を決めます。
- `features/steps/` の下の `*.rb` は、`features/steps/lib/` の補助ファイルも含めてすべて読み込まれます。ステップのクラスはファイル名を CamelCase にした名前で探します(`add_todo.rb` は `AddTodo` を定義します)。補助モジュールも同じ決まりで名付ければ(`lib/todo_api.rb` は `TodoApi`)、どのステップからも `require` なしで使えます。
- パターンの取り出し部分にはすべて名前を付けます。名前は `args` のキーです。
- `run`(Then ステップでは `observe`)のキーワード引数が、ステップが使うフィクスチャです。`nuka check` は本体を呼ばずに `Method#parameters` で読みます。
- `request` フィクスチャは `get`、`post`、`put`、`patch`、`delete` を送り、それぞれをステップの `http.jsonl` に記録します。パスはプログラムの URL につなげます。`http` か `https` の絶対 URL はその場所に送るので、外部の API も呼べます。プログラムのないプロジェクトでも使えます。
- `context` は `page` が属するブラウザコンテキストです。`page_as.("aki", { javaScriptEnabled: false })` は、その名前だけのブラウザコンテキストのページを返します。シナリオに 2 人目がいても、その人の cookie は別になります。同じ名前で後から呼ぶと、同じページが返ります。呼んだステップには `trace.aki.zip` が残り、シナリオの終わりに `final.aki.png` が残ります。
- `section.("label")` は本体がどこまで進んだかを記録の `sections` に残します。`poll.(description: "the order", timeout: 30_000, interval: 500) { 値か nil }` は、ブロックが値を返すまで呼び直します。時間切れなら `Nukadoko::PollTimeoutError` を出し、呼び出しごとに `polls` に残します。`evidence.attach(name, body)` はステップ自身のディレクトリにファイルを書き、`evidence.path(name)` はそこに書くためのパスを返します。どちらも記録の `evidence.attachments` に載ります。`result_of.(MakeTotal)` は、シナリオの前のステップが最後に返した値を読みます。まだなければ nil です。
- `base_url:`、`require_env:`、`page_as:`、`result_of:` は、`baseURL`、`requireEnv`、`pageAs`、`resultOf` の snake_case の名前です。RuboCop の命名の cop に引っかかりません。どちらの名前でも同じフィクスチャです。`require_env.("KEY")` はキーがないか空のときに例外を出し、記録の `required_env` に聞いたキーを並べます。
- Then ステップは `claims` と、system を読む `observe` を書きます。claim の判定は nukadoko が行います。claim が比べる args のキーは `observe` に渡されません。

## コマンド

- `nuka init` は、`nukadoko.config.rb`、空の `features/steps/`、`.nukadoko/` と `.env` のための `.gitignore` の行を書きます。
Rakefile に `scenarios` タスクがなければ、`bundle exec nuka run` を実行するタスクを足すので、人も CI も `rake scenarios` を実行します。
`--allure` を付けると、`nuka report --format allure` のために `allurerc.mjs` と空の `.nukadoko/export/allure-results/` も書きます。
設定ファイルがすでにあれば断ります。
- `nuka <command> --help` は、そのコマンドの使い方、何のためのものか、読むフラグを出します。
- `nuka check [--json] [--fail-on <code>]... [--env <name>]...` は、実行前にまちがいを報告します。
  `--fail-on` は、そのコードの指摘を注意も含めて検査の失敗にします。
  `nuka check --codes` はすべてのコードと意味を並べます。
- `nuka run [<feature[:line]|dir>...] [--tag <expression>]... [--env <name>]... [--order file|shuffled[:<seed>]] [--repeat <n>] [--concurrency <n>] [--proof-runs <n>] [--step] [--headed] [--records] [--json] [--no-check]` は、選んだ system ごとにプログラムを起動し、選んだシナリオを実行して、ステップごとの記録を `.nukadoko/runs/` に書きます。
対象を書かなければ `features/` を実行します。
`--order shuffled` は、ファイルを、そしてファイルの中のシナリオを、seed が決める順番で実行します。
seed が同じなら、TypeScript 版と同じ順番です。
`--concurrency` は、feature ファイルを丸ごと、その数の worker プロセスに分けて実行します。
Feature の行に `@nukadoko:serial` があるファイルは、ほかのファイルのあとに 1 つずつ実行します。
`--repeat` は選んだシナリオをその回数だけ実行し、`--proof-runs` は control を何回実行するかを決め、`--records` はシナリオの記録を終わるたびに stdout に書きます。
- `nuka verdict [--json] [--trailer]` は、いちばん新しい run が今の作業ツリーを判定し、赤を残さなかったかを答えます。
run は始めません。
`--trailer` は、その答えでコミットに印を付ける git の trailer を 1 行出し、終了コード 0 で終わります。
- `nuka judge <feature>:<line> [--run <id>] [--json]` は、Then が判断を求める基準(`judged-as` の claim)について、run が読んだ値を見せます。
`--meets` か `--misses` に `--by <who>` と `--because <一文>` を付けると、その値の判断を `judgments/<feature>.json` に記録します。
次の run は、この記録と照らして基準を読みます。
- `nuka report [run] --format markdown|messages|allure [--out <path>] [--json]` は、run を run ディレクトリだけからもう一度書きます。
run を名指ししなければ、いちばん新しい run を使います。
`markdown` は run の `summary.md` です。
`messages` は cucumber-messages の stream で、1 行に 1 つの envelope を書きます。
cucumber のプロトコルを読む formatter や JUnit のステップは、そのまま動きます。
claim のステップの claims と、各基準の判定は attachment として載ります。
`allure` は Allure の結果のディレクトリで、`--out` で別の場所を指定しなければ `.nukadoko/export/allure-results` に書きます。
1 回の実行が 1 つの結果になり、各 claim はその Then の子ステップになります。
history id は、同じシナリオについて TypeScript 版が書く結果と同じです。
- `nuka run <feature>:<line> --step` は、1 つのシナリオを 1 ステップずつ進めます。
各ステップのあと、`nuka step` が答えるまで待ちます。
`nuka step wait [--walk <n>] [--timeout <s>] [--json]` は、walk がいまどこにいるかを出します。
止まったステップ、その記録、開いたままのページのスクリーンショットと ARIA スナップショットです。
`nuka step next <pause> --walk <n>` は次のステップを実行し、`nuka step stop <pause> --walk <n>` は残りを飛ばします。
止めたシナリオは stopped になり、その行は赤になります。
どちらのエンジンの `nuka step` も、どちらのエンジンの walk に答えられます。
`--headed` はブラウザをウィンドウ付きで開き、人が見守れるようにします。
walk はあとからウィンドウを開けないので、walk を始めるときに渡してください。
- `nuka clean [--dry-run] [--json]` は、`.nukadoko/` の下の run ディレクトリを消します。
- `nuka skill path` は、gem に入っているエージェント向けスキル(`nukadoko`、`nukadoko-dev-tasks`、`nukadoko-verification`)のディレクトリを出します。
npm パッケージに入っているものと同じスキルです。
- `nuka do <step> [--args <json>] [--use <step-id>]...` は、シナリオの外で 1 つのステップを実行し、ステップの記録を出します。
`--use` は、前の記録(`do` のものでも run のものでも)から、ステップの `from` の args を埋めます。
- `nuka scaffold <name> [--pattern <p>] [--then] [--description <text>] [--replace]` は、`features/steps/<name>.rb` を書きます。
本体は、だれかが書くまで `not implemented` で失敗します。
`nuka scaffold --feature <path>` は、どのステップにも合わない行ごとに 1 つ書き、パターンは行から読みます。
`--command <entry point>` は、プログラムを Ruby で scratch ディレクトリの中で実行し、`exitCode`、`stdout`、`stderr` を返すステップを書きます。
`--cwd <key>` は args のキーが持つディレクトリで実行し、`--argv <key>` は 1 つのキャプチャを空白で分けて引数にします。
gem が入れる実行ファイルには、`bundle binstubs <gem>` が `bin/<name>` を書くので、それを `--command` に渡せます。
`--request "<METHOD> <path>"` は、リクエストを 1 つ送り、`status` と `body` を返すステップを書きます(`--body <key>` はその args のキーを送ります)。
`--from <step>.<key>` は、前のステップの returns から args のキーを埋めます。
`--then` とキャプチャ 1 つと一緒に使うと、claim がその 2 つを比べるので、ステップは書き直さずに使えます。
- ブラウザの起動設定は `nukadoko.config.rb` に `Nukadoko.config(browser: { executablePath: "..." })` と書きます。`page` を使うステップは、シナリオごとに自分のブラウザコンテキストを持ちます。ステップの記録には、ページが送ったリクエストとステップのトレースが残ります。
- `scratch` を使うステップは `scratch.dir` で新しいディレクトリを得ます。シナリオが終わると消えます。`scratch.copy(source)` は、プロジェクトのファイルかディレクトリの写しを入れた新しいディレクトリを返します。`args:` キーワードを書かない本体は、args なしで呼ばれます。`Nukadoko.run_command(command, args, cwd:, env:, input:, timeout:, redact:)` はプログラムを実行し、`{ exitCode:, signal:, stdout:, stderr: }` を返します。ステップの記録には実行したプロセスが残り、`redact:` に渡した値は `{{secret.NAME}}` になります。
  `timeout:` の単位は秒です。
  ステップの `timeout` と `poll` の `timeout_ms` はミリ秒なので、単位が違います。
  `timeout:` で止めた実行には終了コードがないので、`Timeout::Error` を投げます。
  プログラムは nuka の環境変数を受け継ぎ、`bundle exec` の下では nuka の Gemfile を指します。
  別の Ruby プロジェクトのコマンド(`bin/rails runner` など)を動かすときは、`unbundled: true` で Bundler が入る前の環境変数を使います。
- `Nukadoko.config(envFiles: [".env"])` は env ファイルを `env` フィクスチャに読み込みます。config の `program:` の環境は、その後ろに自分の `envFiles:` を足せます。git が追跡していないファイルと HEAD と違うファイルは秘密の出どころです。その 4 文字以上の値は、ステップの記録、`http.jsonl`、system の `program.log`、`nuka do` の出力で `{{secret.NAME}}` に置き換わります。ステップが表示したものは、秘密を伏せて stderr に出ます。`secrets: { public: [...], redact: [...] }` で、そのようなキーを平文のままにしたり、追跡しているファイルのキーを伏せたりできます。`nuka check` は、無いファイル、読み飛ばした行、どのファイルにもない `secrets` のキーを警告し、値は表示しません。
- `Nukadoko.config(parameterTypes: [{ name: "priority", regexp: /高|低/, transformer: ->(s) { s == "高" ? "high" : "low" } }])` は、TypeScript の config の `parameterTypes` と同じようにパラメータ型を登録します。前後に空白のない文の中の値も、`{p:priority}` で読めます。regexp は Ruby の Regexp か文字列です。transformer は省いてもよく、regexp が捕まえたグループを受け取ります。`nuka check` は、組み込みの名前を使う型、どのパターンも使わない型、transformer が書き換えた値と比べる主張を報告します。
- cucumber-ruby のスイートは、そのまま取り込めます。step 定義と `features/support/` のファイルは cucumber-ruby と同じ順に読み込まれ、`Given`、`When`、`Then`、`Before`、`After`、`AfterStep`、`BeforeAll`、`AfterAll`、`World`、`ParameterType` がトップレベルにあります。compat step が受け持つ行は、`compat: <pattern>` という名前の step record をそれぞれ持って動き、step は 1 つずつ `Nukadoko::Step` に移せます。compat step には契約がないので、Then の位置にあれば `nuka check` が警告します(`then-compat-step`)。扉が受け付けるものと拒否するものは [docs/ruby/reference.ja.md](../docs/ruby/reference.ja.md#compat-steps移行の扉) にあります。
- プロジェクトのフィクスチャは `nukadoko.config.rb` に書きます。ブロックは値を `use` に渡し、その後ろが後片付けです。例: `Nukadoko.fixture(:store) { |use| use.(Store.new) }`。`scope: :process` にすると、環境ごとの実行全体で 1 つの値を使います。キーワード引数は、フィクスチャが使うもの(別のプロジェクトのフィクスチャか、`page`、`request`、`env`、`requireEnv`、`baseURL`、`scratch` などの組み込み)を表します。組み込みと同じ名前のフィクスチャは、すべてのステップでそれを置き換えます。そのフィクスチャ自身の `page:` は組み込みの page なので、包んで渡せます。例: `Nukadoko.fixture(:page) { |use, page:| page.set_default_navigation_timeout(10_000); use.(page) }`。`page`、`context`、`pageAs` のどれも受け取らない `page` の上書きは、`nuka check` が `page-override-unowned` で止めます。
- `parts [CreateTodo, CompleteById]` で、ステップが呼べるステップを宣言します。`call.(CreateTodo, title: args.title)` で 1 つを実行し、args と返り値を確かめます。パターンのない part も書けます。呼び出しは、呼んだステップの記録の `calls` に残ります。`nuka check` は、`parts` の循環と、`mutates false` なのに `mutates true` の part を持つステップを報告します。
- `poll timeout_ms: 3000` は、すべての claim が 2 回続けて成り立つか時間切れになるまで、100 ミリ秒おきに `observe` を読み直します。`settled:` には、一度なったら変わらない状態を書きます。2 回続けてその状態なら、壊れた claim を待つのをやめます。読んだ結果はすべてステップの記録に残ります。
- `nuka steps [--json]` は語彙の一覧を出します。`nuka describe <step>` は 1 つのステップを、args と返り値の JSON Schema とともに出します。項目は TypeScript 版と同じです。
- `returns` の無いステップは、`run` が返したものを残しません。そのため本体の最後はどんな呼び出しでもかまいません。キーのある Hash を返すと、失うキーを名指しして失敗します。
- 契約が宣言していない返り値のキーは、zod のオブジェクトと同じく捨てられます。ステップの記録の `returns_dropped` に、捨てたキーが残ります。
- `nuka sig` は `sig/nukadoko/steps.rbs` を書きます。Steep を使うと、宣言していない args のキーを読む本体や、形のちがう値を返す本体がエラーになります。

テスト対象のプログラムは `nukadoko.config.rb` の `program:` に書きます。プログラムの起動のしかたを返すラムダです。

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
- `bundle exec bin/test` で単体テストと、`test/hegel/` の Hegel の性質テストを走らせます。gem には Ruby 3.4 以上が要ります。
- `bundle exec rbs-inline --output=sig/generated lib` で、`lib/` の `#:` と `# @rbs` のコメントから型の定義を書き出します。
  `bundle exec steep check` で、`lib/` をその定義で検査します。
  rbs-inline が書き出したものはコミットします。
  `sig/nukadoko.rbs` には rbs-inline が書けないものを、`sig-deps/` には型の定義を持たない gem の、使っている部分を書きます。
