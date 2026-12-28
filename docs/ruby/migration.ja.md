# cucumber-ruby スイートの移行

> 原文は migration.md。
> 相違があれば原文が正。

`features/` 配下に既存の cucumber-ruby スイートがあるチーム向けのガイドです。
step 定義と support ファイルは import を変更せずにそのまま読み込まれるため、まずスイート全体を nukadoko の harness 上で動かし、そのあと 1 つずつ `Nukadoko::Step` へ昇格させられます。

cucumber-js や Playwright Test(どちらも TypeScript エンジンが扱います)から移行する場合は [../migrating.ja.md](../migrating.ja.md) を参照してください。
Ruby API の完全なリファレンスは [reference.ja.md](reference.ja.md) にあります。

## Stage 0: インストールと初期化

Ruby エンジンには Ruby 3.4 以上が必要です。
テスト対象のプロジェクトの `Gemfile` に gem を追加してインストールし、プロジェクトルートから `init` を実行してください。

```ruby
gem "nukadoko", group: :test
```

```sh
bundle install
bundle exec nuka init
```

`nukadoko.config.rb` がすでに存在する場合、`nuka init` は実行を拒否します。
存在しなければ、次の内容を作成または更新します。

- `Nukadoko.config` を呼ぶ `nukadoko.config.rb` を作成します。
- 昇格させた `Nukadoko::Step` ファイルを置く空の `features/steps/` ディレクトリを作成します。
- `.nukadoko/`、`.env`、`.env.*`、`!.env.example` を `.gitignore` に追記します(すでに無視されている項目は飛ばします)。
- `Rakefile` が存在し、`scenarios` タスクが未定義であれば、`bundle exec nuka run` を実行する `scenarios` タスクを追記します(`Rakefile` がなければ新規作成しません)。

`Gemfile` に `gem "nukadoko"` が記載されていない場合は stderr に注記を出し、最後に設定と `features/steps/` を読み込むセルフチェックを実行します。

スイートがサーバを起動する場合は、`nukadoko.config.rb` の `program:` で宣言してください(nukadoko が起動しないサーバには `url:` を使います)。

```ruby
Nukadoko.config(
  program: -> { { serve: { command: "bin/rails server -p {port}", ready: "/up" } } },
)
```

`program:` の全フィールドは [reference.ja.md#プログラム](reference.ja.md#プログラム) にあります。

## Stage 1: 既存の cucumber-ruby の step を動かす

`features/` 配下のすべての `*.rb` ファイルが、cucumber-ruby の順序で自動的に読み込まれます。

1. `features/support/env.rb`
2. `features/support/` の残りのファイル
3. `features/steps/` を含む、`features/` 配下のその他の `*.rb` ファイル

compat の扉は、`Given`、`When`、`Then`、`And`、`But`、`Before`、`After`、`AfterStep`、`BeforeAll`、`AfterAll`、`World`、`ParameterType` をトップレベルに定義します。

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

`bundle exec nuka check` と `bundle exec nuka run` でスイートを確認して実行します。
各 compat step は `compat: <pattern>` という名前になります。
`<pattern>` は cucumber expression の文字列(型付き step と同じ parameter type レジストリを共有します)または `/.../` の `Regexp` です。

- `nuka steps` は各 compat step を `compat` として一覧表示します。
- `nuka describe` は契約がないことを報告します。
- `nuka do` は単体実行を拒否します(`compat-step-not-runnable`)。
  `nuka do` で実行するには `Nukadoko::Step` へ昇格させてください。
- `Then` の位置に結び付けられた compat step は例外を出すかどうかで判定するため、`nuka check` は警告 `then-compat-step` を出し、`run.json` はその scenario に `judged_by: "compat"` を記録します。

Ruby の compat の扉が受け付けるものと拒否するものは次のとおりです。

| 領域 | 受け付けるもの | 拒否または制限されるもの |
| --- | --- | --- |
| step | `String` または `Regexp` の pattern。マッチした値のあとにテーブルまたは doc string | step 定義へのオプション Hash(読み込み時に拒否)。マッチで埋まらない引数は step を失敗させる |
| テーブル | `raw`、`rows`、`hashes`、`symbolic_hashes`、`rows_hash`、`transpose`、`cells_rows` を備えた `DataTable`(step record には生の行で保存) | `diff!`、`map_headers!`、`map_column!` は拒否 |
| World | `World(Module)` と 1 つの `World { MySystem.new }` ブロック。`log`、`attach`(`attachments` に格納)、`step "text"`(呼び出し元 step の record 内で実行) | 名前空間付きの `World`、2 つ目の `World` ブロック、Gherkin テキストを渡す `steps`、`skip_this_scenario` は拒否。`pending` はエラー種別 `unsupported` で失敗 |
| hook | `@tag` または `not @tag`(指定タグがすべて成り立つこと)と任意の `name:` を受け取る `Before`、`After`、`AfterStep`。任意の `name:` を受け取る `BeforeAll`、`AfterAll`(environment ごとに 1 回、World なし、`--concurrency` の親プロセスで実行、失敗は `hook-failed`) | より広いタグ式(`unsupported-hook-tag-expression`)。`Around`、`InstallPlugin`、`AfterConfiguration` は読み込み時に拒否 |

読み込み時に例外を出したファイルは `step-file-import-failed` として報告され、残りのファイルはそのまま読み込まれます。
hook の引数と細かなエッジケースは [reference.ja.md#compat-steps移行の扉](reference.ja.md#compat-steps移行の扉) を参照してください。

## Stage 2: 計測されるブラウザと HTTP へ切り替える

compat step の中から `open_page` と `open_request` を呼ぶと、nukadoko が管理するページとリクエストのオブジェクトを取得できます。

- `open_request` で送ったリクエストと `open_page` 上のブラウザ操作は、その step の trace、スクリーンショット、HTTP ログ(`http.jsonl`)として記録されます。
- `open_page` と `open_request` は step の中でのみ動作し、hook の中では使えません。
- 既存の glue が独自に起動した Capybara の `page` は引き続き動作しますが、trace は残りません。

計測上の制限として、Ruby のインスタンス変数には包むアクセサがないため、World の読み書きは計測されません。
Ruby の compat step record には `world` フィールドがありません。

## Stage 3: step を Nukadoko::Step へ昇格させる

`features/steps/` 配下の型付き step ファイルは compat の glue と一緒に読み込まれるため、1 つの scenario 内で compat と `Nukadoko::Step` を混在させられます。
移行中もスイートを動かし続け、compat 定義を削除するのは型付きの置き換えが通ったあとにしてください。

`features/steps/` 配下に 1 ファイル 1 step で `Nukadoko::Step` のサブクラスを作成します。
ファイル名は `snake_case`、クラス名は対応する `CamelCase` にします(たとえば `an_item_exists.rb` で `AnItemExists` を定義します)。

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

consumer より先に producer を昇格させてください。

1. World のインスタンス変数に保存していた値を `returns` へ移し、後続の step では `from` で読みます。
2. `Then` の step は、`run` の代わりに `claims` と `observe` を宣言する claim step へ昇格させます([../spec.ja.md#claims](../spec.ja.md#claims))。
3. `nuka check` で残りの `then-compat-step` 警告の数を追い、昇格させた step を `nuka do` で単体実行して確認します。
4. `nuka sig` を実行して `sig/nukadoko/steps.rbs` を書き出すと、未宣言の `args` の読み取りや形の異なる返り値を Steep で検出できます。

schema、`parts`、fixture、`poll` は [reference.ja.md](reference.ja.md)、step の記述例は [../writing-scenarios.ja.md](../writing-scenarios.ja.md) を参照してください。

## 戻り道

未昇格の compat step は、素の cucumber-ruby の定義と support ファイルのままです。
`nukadoko.config.rb` と `nukadoko` gem を外し(`open_page` や `open_request` の呼び出しがあればスイート自身のブラウザや HTTP クライアントに戻して)、そのまま cucumber-ruby の glue として残せます。

昇格させた `Nukadoko::Step` ファイルは nukadoko 自身の API を使っており、自動の逆変換ツールはありません。
cucumber-ruby へ戻す場合は手作業で書き直します。
`run` または `observe` から本体をコピーし、`args`、`returns`、`from`、`claims` の宣言を外し、`pattern` の名前付きキャプチャを cucumber-ruby のキャプチャに戻し、共有する値を再び World のインスタンス変数へ格納してください。
