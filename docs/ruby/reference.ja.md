# Ruby エンジン

> 原文は reference.md。

`nukadoko` gem での step、fixture、config の書き方を説明します。
feature ファイル、claim、run、record の意味は両エンジンで共通です。
定義は [spec](../spec.ja.md) にまとめています。
[TypeScript エンジンのページ](../typescript/reference.ja.md) も見出しと順序が同じなので、対応する項目を比較しながら読めます。

## インストールとコマンド

Ruby 3.4 以降が必要です。
テスト対象のプロジェクトの Gemfile に gem を足し、`bundle exec nuka` で実行します。

```ruby
gem "nukadoko", group: :test
```

```sh
bundle install
bundle exec nuka init
```

プロジェクトに `Rakefile` があれば、`init` はそこに `bundle exec nuka run` を実行する `scenarios` タスクを足します。
人も CI も、この 1 つのコマンドを実行します。

`page` を使う step には、`playwright-ruby-client` が起動できるブラウザが要ります([ブラウザをインストールする](../web-app.ja.md#ブラウザをインストールする))。
`page` を使わない場合、`package.json` も Node のインストールも不要です。

nukadoko 0.7.0 以降の gem は agent の skill を同梱し、[Rails Hyperdrive](https://github.com/rails-hyperdrive/rails-hyperdrive) の companion としての導入に対応します。
nukadoko を bundle している Rails アプリでは、`bin/rails hyperdrive:init` が skill を `.claude/skills/nukadoko/SKILL.md`、`.claude/skills/nukadoko-dev-tasks/SKILL.md`、`.claude/skills/nukadoko-verification/SKILL.md` に配置します。

## 設定

`nuka init` は `nukadoko.config.rb` を生成します。
このファイルは `Nukadoko.config(...)` をキーワード引数で呼び、オプションの名前は TypeScript の config と同じです。
`program` とプロジェクトの fixture はこのページの後述の節で説明します。
`envFiles:` と `secrets:` は `env` fixture のため、`browser:` はブラウザの起動オプション、`stepTimeout:` は step が動いてよい時間(ミリ秒、既定は 20 分)、`parameterTypes:` は文の途中で値を読む parameter type のためのものです。

```ruby
Nukadoko.config(parameterTypes: [{ name: "priority", regexp: /高|低/, transformer: ->(s) { s == "高" ? "high" : "low" } }])
```

## step を定義する

`features/steps/` の下に、1 ファイルに 1 つの step を snake_case の名前で置きます。
step の名前は、ファイル名の `_` を `-` にしたものです(`an_item_exists.rb` は `an-item-exists`)。
ファイル内では、step 名を CamelCase にしたクラスを `Nukadoko::Step` のサブクラスとして定義します。

```ruby
class AnItemExists < Nukadoko::Step
  description "Create an item through the API so a later step can read it"
  pattern "an item named {name:string} exists"
  args { string :name, "The item's name" }
  returns do
    number :id, "The id the API assigned"
    object :body, "The item as the API answered it" do
      number :id
      string :name
    end
  end

  def run(baseURL:, args:)
    res = Net::HTTP.post(URI("#{baseURL}/items"), JSON.generate(name: args.name))
    raise %(creating "#{args.name}": status #{res.code.to_i}, not 201) unless res.code.to_i == 201

    item = JSON.parse(res.body)
    { id: item["id"], body: item }
  end
end
```

`mutates false` は、何も変えない step であることを宣言します。
`patterns` は `pattern` のあとに同じ step の別の言い方を足します。
どの言い方も同じキーをキャプチャしなければなりません(そうでなければ `alias-key-mismatch`)。
`timeout 5000` は step 自身の `run` か `observe` の時間をミリ秒で区切ります。
過ぎると `run_command` がまだ動かしているプログラムも止まり、step は `error.kind` が `timeout` で失敗します。
指定がなければ config の `stepTimeout` が適用されます。

```ruby
class ItemCount < Nukadoko::Step
  description "Count the items the API lists"
  pattern "I count the items"
  patterns "the items are counted"
  timeout 5000
  # ...
end
```

`requires` は行の前に成り立っている必要がある state、`gives` は行のあとに成り立つ state、`ends` は行のあとに成り立たなくなる state を指定します。
各エントリは state の名前、または名前と持ち主を区別する値が入った args キーの組です(`requires ["signed-in", :person]`)。
`nuka check` は各 scenario をこれに沿ってたどり、必要な state がない状態でしか到達できない行に `state-missing` を報告します。
`nuka run` はその scenario を、どの step も動かす前に拒否します。
何を宣言するかは spec の「States」に書いてあります。

`features/steps/` の下の `*.rb` は、`features/steps/lib/` の下の補助ファイルも含めてすべて読み込みます。
そのため、ファイル名どおりの名前の補助モジュールは、`require` なしでどの step からも使えます。

## フィールドとスキーマ

`args` と `returns` は、フィールドを並べたブロックを受け取ります。
フィールドは `string`、`number`、`integer`、`boolean`、`object`、`array`、`unknown`、`table` と、リストの `strings`、`numbers`、`integers` です。
nil を許すフィールドには `null: true`、キーがなくてもよいフィールドには `optional: true`、キーがないときに読む値には `default:` を付けます。
`enum :outcome, %w[accepted refused]` は、その語だけを許します。
`min:`、`max:`、`positive: true`、`negative: true` は、数の値、文字列の長さ、配列の要素数を、zod と同じメッセージで制限します。
`nuka describe` は、各スキーマを TypeScript エンジンと同じ JSON Schema で出力します。

## キャプチャ、テーブル、doc string

pattern の `{key:type}` は、args のキー `key` を埋めます。
データテーブルは `table` のキーに、doc string は `string` として、そのキーに届きます。

```ruby
args { table :todos, "The data table's rows, one todo per row, the title in the first cell" }
```

## Claims

Then の step は、`run` の代わりに `claims` と、system を読む `observe` を宣言します。
各 claim は nukadoko が判定します([spec](../spec.ja.md#claims) の「Claims」)。
claim が比べる args のキーは、`observe` には渡りません。

`files written: { of: RunBuild, change: "added", under: "src" }` は、前の step のコマンドが追加・変更・削除したパスを指定します。
claim はそのキーを実際の値として読みます([spec](../spec.ja.md) の「前の step が変えたファイル」)。
一覧はその step の record(各 `Nukadoko.run_command` の実行記録)から作られ、`run` の返り値からは作られません。

`events writes: { of: PlaceScore, count: { kind: "db", op: %w[insert update delete other], committed: true } }` は、前の step の実行イベントを数え、claim はそのキーを実際の値として読みます([spec](../spec.ja.md) の「実行イベントの数についての claim」)。
数え方の値は、`table: { sentence: "table" }` のように文から取れます。
`count` と並べて `service: "billing"` を指定したキーはそのサービスの行だけを数え、サービスを指定しないキーはすべてのサービスの行を数えます。
step は claim を判定する前にその step の trace の行を読み、読んだものを record の `events_read` に残します。

## 連鎖(`from`)

`from id: [StartJob, :id]` は、`StartJob` という step がこの scenario で先に返した値で `id` を埋めます。
`field :id, StartJob.returns[:id]` で、返す側のフィールドをそのキーに使い回せます。

## Parts

`parts [CreateTodo, CompleteById]` は `run` が呼んでよい step を並べ、`call.(CreateTodo, title: args.title)` はその 1 つを args と returns を検査しながら実行します([spec](../spec.ja.md#parts) の「Parts」)。

```ruby
parts [CreateTodo, CompleteById]

def run(call:, args:)
  created = call.(CreateTodo, title: args.title)
  completed = call.(CompleteById, id: created.id)
  { id: completed.id, done: completed.done }
end
```

## Fixtures

config の `Nukadoko.fixture` で、プロジェクトの fixture を足します。
ブロックが値を渡して `use` を呼び、そのあとが後片付けです。
必要な fixture はキーワード引数で指定し、組み込みと同じ名前の fixture は、すべての step でその組み込みに置き換わります。
`scope: :process` は、1 つの environment の run 全体で 1 つの値を使い続けます。
`use` はスコープがどう終わったかを `"passed"` か `"failed"` で返すので、後片付けで失敗の跡を残せます。
後片付けが例外を出すと `fixture-teardown-failed` の警告になり、scenario の結果は変わりません。
そのエラーは scenario record の `teardown_errors` に記録されます。

```ruby
Nukadoko.fixture(:page) do |use, page:|
  page.add_init_script(script: "window.wrapped = 'by the project'")
  use.(page)
end
```

MCP のクライアントを作る fixture は、その transport を `Nukadoko.measure_mcp` に通します。
これにより、step から送る各呼び出しが step record の `mcp.jsonl` に 1 行ずつ記録され、step の trace context を引き継ぎます(docs/spec.ja.md「MCP の呼び出し」)。

```ruby
Nukadoko.fixture(:notes) do |use, base_url:|
  transport = Nukadoko.measure_mcp(MCP::Client::HTTP.new(url: "#{base_url}/mcp"))
  client = MCP::Client.new(transport: transport)
  client.connect
  use.(client)
  transport.close
end
```

## Context

`run` と `observe` のキーワード引数が、step の必要とする fixture です。
名前は `page`、`context`、`page_as`、`request`、`env`、`require_env`、`base_url`、`services`、`setup_result`、`scratch`、`section`、`poll`、`evidence`、`result_of`、`call` です。
`baseURL`、`requireEnv`、`pageAs`、`setupResult`、`resultOf` と TypeScript の名前で書いても、同じ fixture に届きます。
`nuka check` は本体を呼ばずに `Method#parameters` でこれを読みます([spec](../spec.ja.md#context-api) の「Context API」)。
`scratch.dir` は新しいディレクトリで、scenario が終わると消えます。
`Nukadoko.run_command` はプログラムを実行し、それを step record に残します。
その `timeout:` の単位は秒で、step の `timeout` と `poll` の `timeout_ms` がミリ秒なのとは違います。
`timeout: 120` は 2 分です。
止めた実行には終了コードがないので、`Timeout::Error` を投げます。
`Nukadoko.secret(name, value)` はプログラムが発行した token を登録して返し、それ以降の run ではその値を `{{secret.NAME}}` として出力します。
識別子でない名前と 4 文字未満の値には `ArgumentError` を、String でない値には `TypeError` を投げます([spec](../spec.ja.md#environmentsecret) の「Environment、secret」)。

## ポーリングと待ち

Then の step の `poll timeout_ms: 3000, settled: [...]` は、続けて 2 回読んだ値ですべての claim が成り立つか、時間が切れるまで、`observe` を読み直します。

## プログラム

テスト対象のプログラムは config の `program:` に、プログラムの起動方法を返す lambda として指定します。

```ruby
Nukadoko.config(
  program: -> { { serve: { command: "bin/rails server -p {port}", ready: "/up" } } },
)
```

フィールドは [spec](../spec.ja.md#テスト対象のプログラム) の「テスト対象のプログラム」にあります。
`serve` は `command`、`port`(既定の `"auto"` か、まだ何も応答しない番号)、`ready`(既定は `/`)、`timeout_ms`(既定は 60000)を取ります。
`ready` が `timeout_ms` のうちに 2xx を返した時点で、system の準備ができたとみなします。
コマンドは単語の Array か、空白で分ける String です。
どちらもシェルを通さないので、シェルが要るプログラムは `["sh", "-c", "..."]` と書きます。
プログラム定義に未知のキーがあると実行を拒否します。
TypeScript エンジンでは扱えても、Ruby エンジンではまだ対応していないキー(後述)も拒否します。
プログラムが起動しなかった system では scenario を 1 つも実行せず、`program-start-failed` と system の `program.log` の末尾を表示して失敗します。

system は TypeScript エンジンと同じ順に段階を進みます。
`build`(実行ごとに tree ごと 1 回、どの system よりも前に走るコマンド)、`prepare`(system ごと 1 回、その env とプレースホルダーで走るコマンド)、次に `serve` か `url`(nukadoko が起動しないプログラムの URL か、それを返す lambda)、最後に `setup`(system として `name`、`root`、`dir`、`tree`、`url`、`port`、`env`、`services`、`conditions` を含むオブジェクトを受け取る lambda)です。
`setup` が返すものは JSON の値でなければならず、すべての step がそれを `setup_result` fixture として読みます。
symbol キーの Hash は、文字列キーに変換されて読み返されます。
プログラムが `stepsReach: "url"` を宣言した system の step は、サービスの URL でだけプログラムに届くので、そこでは `Nukadoko.run_command` が `Nukadoko::CommandRefused` を投げます([spec](../spec.ja.md#steps-reachstep-が届く範囲) の「Steps reach(step が届く範囲)」)。
コマンドは `{ command:, timeout_ms: }` とも書けます。
`setup` と `url` の lambda も、`timeout_ms` 付きの `{ run: }` と `{ resolve: }` で書けます。
いずれかの段階が失敗したり持ち時間を過ぎたりすると system を停止し、該当する段階の名前を表示します。
environment は `policy: "read-only"` を取り、mutates を宣言する step をすべて失敗にします。
`version:` は String を返す lambda で、その値は run.json とすべての record に `target_version` として入ります。
system に値がないプレースホルダー(`serve` も `url` もない system の `{port}`、`build` の `{root}` 以外)は、`nuka check` で `program-placeholder-unfilled` になります。
`{system}` の以前の名前である `{world}` は、`program-placeholder-renamed` になります。

nukadoko が起動する system のサービスのうち `{events}` を指定したサービスには、run ディレクトリの外に空のファイルが 1 つずつ割り当てられ、プログラムはそこに実行イベントを追記します。
各 step の各サービスの行は record の隣に残り、`observed.events` の `services` にサービスごとに 1 つずつまとめられます。
system が止まると、redact した各サービスの写しがそのサービスの `program.log` の隣に入ります([spec](../spec.ja.md) の「実行イベント」)。

## Compat steps(移行の扉)

cucumber-ruby のスイートは、step 定義とサポートファイルをそのままにして取り込めます。
`features/` の下の `.rb` ファイルはすべて、cucumber-ruby と同じ順に読み込まれます。
`features/support/env.rb`、`features/support/` の残り、そのほかのファイルの順です。
`Given`、`When`、`Then`、`And`、`But`、`Before`、`After`、`AfterStep`、`BeforeAll`、`AfterAll`、`World`、`ParameterType` は、cucumber-ruby と同じくトップレベルにあります。
型付き step のファイルも並んで読み込まれるので、1 つの scenario で両方を使えます。
cucumber-ruby のスイートを段階的に移行する手順は [migration.ja.md](migration.ja.md) にあります。

```ruby
World(BasketHelpers)

Before("@tagged") do
  @tagged = true
end

When("I add {int} apples") do |count|
  count.times { @basket << "apple" }
end

When("I add these fruits:") do |table|
  table.hashes.each { |row| row["count"].to_i.times { @basket << row["name"] } }
end
```

- compat step の名前はパターンで、`compat: <pattern>` です。
  Regexp のパターンは `/.../` と書きます。
  文字列は cucumber expression で、型付き step と同じ parameter type を読みます。
  step はオプションを取らず、オプションの Hash はファイルの読み込みで拒否されます。
  `nuka steps` は `compat` として並べ、`nuka describe` は契約がないと報告し、`nuka do` は拒否します(`compat-step-not-runnable`)。
  1 つだけ動かすには `Nukadoko::Step` に昇格させます。
- ブロックは、マッチした値を順に受け取り、そのあと行のテーブルか doc string を受け取ります。
  マッチで埋まらない引数があるブロックは、cucumber-ruby と同じく step を失敗させます。
  テーブルは `DataTable` で、`raw`、`rows`、`hashes`、`symbolic_hashes`、`rows_hash`、`transpose`、`cells_rows` があります。
  `diff!`、`map_headers!`、`map_column!` は、中途半端に動かさず拒否します。
  step record は、テーブルを生の行のまま残します。
- scenario ごとに World が 1 つ用意され、その hook と compat step で共有します。
  `World(Module)` はモジュールを混ぜ込み、`World { MySystem.new }` はオブジェクトを作ります。
  名前空間つきの `World` は拒否します。
  インスタンス変数には包むアクセサがないので、このエンジンは World の読み書きを計測しません。
  そのため compat step の record には `world` は含まれません。
- `step "text"` は、同じ World の上で別の compat step を動かします。
  その中身は、呼んだ step の record に入ります。
  Gherkin のテキストを渡す `steps` と `skip_this_scenario` は拒否します。
  nukadoko には pending という結果がないので、`pending` はエラーの種類 `unsupported` で step を失敗させます。
  `log` と `attach` は step record の `attachments` に入ります。
- `open_page` と `open_request` は nukadoko が計測するページとリクエストを返すので、trace、スクリーンショット、リクエストはその step のものになります。
  使えるのは step の中だけです。
  glue が独自に起動した Capybara の `page` は、trace なしで動作します。
- `Before` と `After` は scenario(`name`、`source_tag_names`、`location`、`status`、`failed?`、`passed?`)を受け取り、`AfterStep` は step の結果とその行を受け取ります。
  hook のタグは `@tag` か `not @tag` で、1 つの hook が挙げるタグはすべて成り立つ必要があります。
  それより広い式はエラー `unsupported-hook-tag-expression` です。
  失敗した `Before` は、あとの `Before` hook を止め、すべての step を飛ばします。
  `After` は逆順に、失敗のあとでも動きます。
  `AfterStep` は始まった step のあとに毎回動き、その失敗は step 自身の失敗と同じく scenario を止めます。
  hook を 1 回動かすごとに、scenario record の `hooks` に 1 項目入ります。
  hook はページを開きません。
- `BeforeAll` と `AfterAll` は、environment ごとの実行で 1 回ずつ、World なしで、`--concurrency` の worker が fork する親プロセスで実行されます。
  失敗した場合は finding `hook-failed` となり、`BeforeAll` が失敗したあとは scenario を 1 つも実行しません。
- `Around`、`InstallPlugin`、`AfterConfiguration` は、ファイルの読み込みで拒否します。
  例外を出したファイルは `step-file-import-failed` で、ほかのファイルは読み込まれます。
- compat step は例外を出すかどうかで判定するので、Then の位置にあれば警告 `then-compat-step` になり、run.json はその scenario に `judged_by: "compat"` を付けます。

## 型とツール

`nuka sig` は、各 step の args と returns の RBS を `sig/nukadoko/steps.rbs` に出力します。
Steep を使うと、宣言していない args のキーを読む本体や、違う形を返す本体がエラーになります。

## このエンジンにないもの

TypeScript エンジンにあって、このエンジンにまだないものです。
spec では、その例に `<!-- engine: typescript -->` を付けています。

- Playwright Test からの扉。
JavaScript のスイートを取り込むものなので、TypeScript エンジンのものです([doors.ja.md](../typescript/doors.ja.md))。
上の compat の扉は、TypeScript エンジンの cucumber-js からの扉を、このエンジンの形にしたものです。
