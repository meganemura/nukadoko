# プロジェクトの配置

> 原文は layout.md。

このページは、nukadoko のプロジェクトにあるファイルをエンジンごとに挙げ、それぞれのファイルに何を書くかを示します。
例は、エンジンごとに 1 つずつ、2 つのプロジェクトから取っています。
どちらのプロジェクトも 2 つのプログラムをテストします。
コマンドラインのプログラムである `greet` と、todo のサーバです。

## ツリー

プロジェクトは `nuka init` で始めます。
このコマンドの前にはランチャーが付き、ランチャーはエンジンごとに違います。

<!-- engine: ruby -->
```sh
bundle exec nuka init
```

<!-- engine: typescript -->
```sh
npx nuka init
```

このページの残りでは、`nuka` は、自分のエンジンのランチャーを前に付けたコマンドを表します。

`nuka init` は config ファイルと `features/steps/` ディレクトリを書きます。
また、`.gitignore` に `.nukadoko/`、`.env`、`.env.*`、`!.env.example` の行を足します。
さらに、エンジンごとにプロジェクトのファイルを 1 つ変えます。

| エンジン | `nuka init` がほかに変えるもの |
| --- | --- |
| Ruby | プロジェクトに `Rakefile` があれば、`init` は `nuka run` を実行する `scenarios` タスクを足します。`Rakefile` のないプロジェクトにはタスクが入りません。 |
| TypeScript | `init` は `package.json` に `test:scenarios` スクリプト(`nuka run`)を足します。`tsconfig.json` に `include` のリストがあれば、`init` はそこに `features/**/*` と config ファイルを足します。`init` は `compilerOptions` に `rewriteRelativeImportExtensions` も設定します。ファイルがこのオプションか `allowImportingTsExtensions` を、直接または `extends` を通して、すでに選んでいるときは設定しません。 |

TypeScript のプロジェクトでは、`package.json` が `"type": "commonjs"` と書くことも、`type` を持たないこともあります。
そのとき `init` は `nukadoko.config.mts` を書き、`nuka scaffold` は `.mts` の step ファイルを書きます。

2 つのツリーは、次のことをしたあとの各プロジェクトを示します。
`init`、2 つの feature ファイル、11 個の step ファイル、1 つのヘルパー、1 つの判断、1 回の run です。
判断とは、step が自分では比べられない値について、判断する人が下した決定を記録したものです([判断](spec.ja.md#判断))。
step ファイルのうち 9 個は、CI が実行する greet と todo のケースの step です。
残りの 2 つは、[config ファイル](#config-ファイル) の project fixture `todos` を使う `todo-count-is` と、判断する人が値を判断する `greeting-reads-as` です。
fixture は nukadoko が step に渡す値で、project fixture は config が足す fixture です([step が求めることのできる Fixtures](writing-scenarios.ja.md#step-が求めることのできる-fixtures))。
各行のコメントは、そのファイルを誰が書いたかを示します。
どのファイルを git に入れるかは [何をコミットするか](#何をコミットするか) にあります。

<!-- engine: ruby -->
```text
.env                            you (secrets; not committed)
.gitignore                      you, and nuka init adds lines
Gemfile                         you
Gemfile.lock                    Bundler
Rakefile                        you, and nuka init adds a task
nukadoko.config.rb              nuka init, then you
app/server.ts                   the todo server under test (TypeScript; not part of nukadoko)
src/greet.rb                    greet, the program under test
features/greet.feature          you
features/todo.feature           you
features/steps/add_todo.rb      you, or nuka scaffold
features/steps/exits_with.rb
features/steps/run_greet.rb
features/steps/...              (eight more step files)
features/steps/lib/todos.rb     you (a helper, not a step)
judgments/features/greet.feature.json   nuka judge
sig/nukadoko/steps.rbs          nuka sig
.nukadoko/runs/run-20261203-230707-urk6/   nuka run
```

<!-- engine: typescript -->
```text
.env                            you (secrets; not committed)
.gitignore                      you, and nuka init adds lines
package.json                    you, and nuka init adds a script
package-lock.json               npm
nukadoko.config.ts              nuka init, then you
app/server.ts                   the todo server under test (not part of nukadoko)
src/greet.ts                    greet, the program under test
features/greet.feature          you
features/todo.feature           you
features/steps/add-todo.ts      you, or nuka scaffold
features/steps/exits-with.ts
features/steps/run-greet.ts
features/steps/...              (eight more step files)
features/steps/lib/todos.ts     you (a helper, not a step)
judgments/features/greet.feature.json   nuka judge
.nukadoko/runs/run-20261203-230451-w48l/   nuka run
```

Ruby エンジンでは、gem が `playwright-ruby-client` に依存します。
`page` を使う step には、このクライアントが起動できるブラウザが要ります([インストールとコマンド](ruby/reference.ja.md#インストールとコマンド))。
Ruby の `request` fixture は、Playwright を使わずにリクエストを送ります。

TypeScript のプロジェクトでは、`page` か `request` を使う step には、`devDependencies` に `playwright` が要ります。
それがないと、`nuka check` は `playwright-missing` を報告し、正しい版をインストールするコマンドを示します。

<!-- engine: typescript -->
```sh
npm install -D -E playwright@1.63.0
```

## config ファイル

1 つのファイルが、config とテスト対象のプログラムを持ちます。
`nukadoko.config.rb` か `nukadoko.config.ts` です。
`nuka` は、自分が実行されたディレクトリからこのファイルを読み、親のディレクトリからは決して読みません。
この config は、run ごとに todo のサーバを起動し、`.env` を読み込みます。
また、project fixture `todos` を 1 つ足します。
この fixture は `features/steps/lib/` のヘルパーを使います。
CI が実行するどのケースも、この fixture とヘルパーを持っていません。
ただし、このページのために、両方のエンジンで両方を実行しました。

テスト対象のプログラムは todo のサーバです。
どちらのプロジェクトでも Node のプログラムなので、`command` は `node` でそれを起動します。
Rails アプリでは、代わりに `bin/rails server -p {port}` を使います([Rails アプリでは](web-app.ja.md#rails-アプリでは))。
nukadoko は system ごとに空いているポートを渡し、`{port}` の場所に入れます([serve](spec.ja.md#serve))。
system は、1 つのプログラムに対する run の 1 回の pass です([System](spec.ja.md#system))。

```ruby
Nukadoko.config(
  envFiles: [".env"],
  program: -> { { serve: { command: "node app/server.ts --port {port}", ready: "/todos" } } },
)

Nukadoko.fixture(:todos) do |use, request:|
  use.(Todos::Reader.new(request))
end
```

```ts
import { defineConfig, defineFixtures } from "nukadoko";
import { todoTitles } from "./features/steps/lib/todos.ts";

export default defineConfig({
  envFiles: [".env"],
  program: () => ({
    serve: { command: "node app/server.ts --port {port}", ready: "/todos" },
  }),
  fixtures: defineFixtures({
    todos: async ({ request }, use) => {
      await use({ titles: () => todoTitles(request) });
    },
  }),
});
```

これが、fixture が使うヘルパーです。
`GET /todos` から todo のタイトルを読みます。

```ruby
# Reads the todo list through the request fixture. Not a step: it defines no Nukadoko::Step class.
module Todos
  Reader = Struct.new(:request) do
    def titles = request.get("/todos").json.map { _1["title"] }
  end
end
```

```ts
// Reads the titles from GET /todos. Not a step: it has no default export.
export interface TodoReader {
  get(url: string): Promise<{ json(): Promise<unknown> }>;
}

export async function todoTitles(request: TodoReader): Promise<string[]> {
  const res = await request.get("/todos");
  const todos = (await res.json()) as Array<{ title: string }>;
  return todos.map((todo) => todo.title);
}
```

step が `todos` を名前で求めると、その step は fixture を受け取ります([step が求めることのできる Fixtures](writing-scenarios.ja.md#step-が求めることのできる-fixtures))。
これらのプロジェクトでは、step `todo-count-is` がそれを求めます。
どの step も求めない fixture があると、`nuka check` は注記を報告します。

次の表は、config の最上位のキーを 1 つずつ挙げます。
エンジンの列の「yes」は、そのエンジンがそのキーを読むことを表します。
両方のエンジンが読むキーは、両方で同じ綴りです。
Ruby エンジンは、`fixtures` キーではなく `Nukadoko.fixture` の呼び出しで project fixture を足します。
各リファレンスの「設定」の節が、そのエンジンが読むキーを挙げています([Ruby](ruby/reference.ja.md#設定) と [TypeScript](typescript/reference.ja.md#設定))。
spec は [Environment、secret](spec.ja.md#environmentsecret) ですべてのキーを説明します。

| キー | 持つもの | Ruby | TypeScript |
| --- | --- | --- | --- |
| `program` | テスト対象のプログラムがどう起動するか、またはどこで動いているかと、その environment([テスト対象のプログラム](spec.ja.md#テスト対象のプログラム)) | yes | yes |
| `envFiles` | どの environment も読み込む env file | yes | yes |
| `secrets` | `public` と `redact` のリスト。キーがどう redact されるかを変える。`redactFields` は、プログラムが発行する値を secret にする本文のフィールド | yes | yes |
| `fixtures` | project fixture([Fixtures](spec.ja.md#fixtures)) | no、`Nukadoko.fixture` の呼び出しを使う | yes |
| `parameterTypes` | pattern のための独自のパラメータ型 | yes | yes |
| `browser` | Playwright の起動オプション | yes | yes |
| `stepTimeout` | 1 つの step の `run` にかけてよい時間(ms) | yes | yes |
| `featuresDir` | feature ファイルと step のコード(既定は `features`) | no、常に `features` | yes |
| `additionalFeatureDirs` | `nuka check` は読むが `nuka run` は実行しない、追加の feature ディレクトリ | no | yes |
| `stateDir` | `nuka` が実行時に書く場所(既定は `.nukadoko`) | no、常に `.nukadoko` | yes |
| `retention` | いくつの run と、何日分の `nuka do` の record を残すか | no | yes |
| `browserType` | `chromium`、`firefox`、`webkit` のどれか | no | yes |
| `browserContext`、`requestContext` | ブラウザのコンテキストと `request` fixture のオプション | no | yes |
| `showRequests` | 実験的: step が送る各リクエストを、trace をとったページに描く | no | yes |
| `judgedView` | 判断のための読み取りのあとに、開いている各ページのビューを残す | no | yes |
| `worldParameters` | compat の World の `parameters` | no | yes |
| `fixtureTimeout` | fixture の準備と後片付けの既定の持ち時間 | no | yes |

エンジンは 2 か所でキーを確かめます。

- config の最上位では、TypeScript エンジンは知らないキーを `config-invalid` で拒否します。
  これは `nuka check` でも `nuka run` でも同じです。
  Ruby エンジンは、最上位の知らないキーを無視し、何も伝えません。
  綴りを間違えたキーも、Ruby の列が「no」のキーも、どちらも無視されます。
- `program` の中では、両方のエンジンが知らないキーを `config-invalid` で拒否します。
  これは `nuka check` でも `nuka run` でも同じです([プログラム](ruby/reference.ja.md#プログラム)、Ruby のリファレンス)。

## feature ファイル

feature ファイルは、既定の `featuresDir` である `features/` に置きます。
feature ファイルは 1 つの `Feature:` を持ち、その scenario があなたの受け入れ基準です。
対象を渡さない `nuka run` は、`featuresDir` の下の各 feature ファイルを実行します。
`node_modules` と、名前が `.` で始まる各ディレクトリは飛ばします。
Ruby エンジンでは、`nuka check` は `node_modules` の下の feature ファイルも読みます。

feature ファイルは、`nuka run --concurrency <n>` が worker に渡す単位です。
1 つのファイルの scenario は、すべて 1 つの worker の中で順に実行されます。
ファイルによっては、nukadoko から見えないものをほかのファイルと共有しています。
たとえば 1 つのテスト用アカウントや、1 つのキューです。
そのようなファイルでは、`Feature:` の行に `@nukadoko:serial` を付けます。

```gherkin
@nukadoko:serial
Feature: Todo list
```

すると、そのファイルは、ほかのファイルが何も実行されていないあいだに実行されます([Scenario(スクリプト化された経路)](spec.ja.md#scenarioスクリプト化された経路))。

## step ファイル

step ファイルは 1 つの step を持ち、ファイル名が step の名前です。
`exits_with.rb` も `exits-with.ts` も、step `exits-with` を定義します。
Ruby のファイルは、ファイル名を CamelCase にした名前のクラスを定義します。
`exits_with.rb` は `ExitsWith` を持ちます。
TypeScript のファイルは、step を default export にします。

次の 2 つのファイルは step `exits-with` を定義します。
CI が実行する greet のケースから取ったものです。
`from` の行は step `run-greet` の結果 `exitCode` を読み、claim はそれを文の中の数と比べます。
各部分は [step の契約](writing-scenarios.ja.md#step-の契約) と [Claims](writing-scenarios.ja.md#claims) が説明します。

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

クライアントやパーサのように step ではないコードは、`features/steps/lib/` に置きます。
ファイルの読み込み方は、エンジンごとに違います。

Ruby エンジンでは、次のとおりです。

- `nuka` は `features/` の下の各 `.rb` ファイルを読み込みます。
  `features/steps/lib/` のヘルパーも読み込みます。
- step は、ほかの step のクラスを名前(`RunGreet`)で使えます。
  ファイルの順番は問いません。
- ヘルパーのモジュールには、ファイル名を CamelCase にした名前を付けます。
  `todos.rb` は `Todos` を持ちます。
  そうすると、config もそのモジュールを名前で使えます。

TypeScript エンジンでは、次のとおりです。

- `nuka` は `featuresDir` の下の各 `.ts`、`.mts`、`.js`、`.mjs` ファイルを import します。
- step を default export にしていないファイルは step ではありません。
  `nuka` はそれを何も伝えずに飛ばすので、ヘルパーに印は要りません。
- step のコピー(step の定義が返した値そのものではないもの)を default export にしていると、メッセージとともに拒否されます。
- step ファイルや config は、ほかのファイルを `.ts` 拡張子付きの相対パスで import します。

`nuka scaffold` は、正しい名前で新しい step ファイルを書きます。
`nuka steps` は `nuka` が見つけた step を挙げるので、`nuka` が飛ばした step ファイルはその一覧にありません。
Ruby エンジンでは、`nuka sig` が Steep のために `sig/nukadoko/steps.rbs` を書きます([型とツール](ruby/reference.ja.md#型とツール))。

## state ディレクトリ

`nuka` は、実行時のデータをすべて `.nukadoko/` に書きます。
`nuka run` は scenario を実行します。
`nuka do` は、run の外で、1 つの step を手で実行します。
`nuka report` は、Allure results のような run のレポートを書きます。
次の一覧は、Ruby のプロジェクトで `nuka run`、`nuka do`、`nuka report --format allure` を 1 回ずつ実行したあとのものです。
TypeScript のプロジェクトでも、同じ 3 つのコマンドのあとには、id が違うだけで同じファイルがあります。

```text
.nukadoko/do/step-20261203-230708-b08b/record.json
.nukadoko/do/step-20261203-230708-b08b/process-1.stdout.txt
.nukadoko/do/step-20261203-230708-b08b/system/main/program.log
.nukadoko/export/allure-results/
.nukadoko/runs/run-20261203-230707-urk6/exports
.nukadoko/runs/run-20261203-230707-urk6/run.json
.nukadoko/runs/run-20261203-230707-urk6/sources.json
.nukadoko/runs/run-20261203-230707-urk6/summary.md
.nukadoko/runs/run-20261203-230707-urk6/steps/step-20261203-230707-b621/
.nukadoko/runs/run-20261203-230707-urk6/systems/default/main/program.log
```

TypeScript エンジンでは、`stateDir` キーでこのディレクトリを動かせます。
Ruby エンジンは常に `.nukadoko/` を使います。
このディレクトリには次のものがあります。

- `runs/<run_id>/` は 1 回の run を持ちます。
  `run.json`(結果)、`summary.md`(run サマリ)、`sources.json`(run が読んだ各 feature ファイルの本文)です。
  `nuka report` は、このディレクトリだけから run を描けます。
- `runs/<run_id>/steps/<id>/` は 1 つの step record を持ちます。
  これは、ツールが 1 つの step について計測したものです([Records](spec.ja.md#records))。
  このディレクトリは `record.json` とその evidence を持ちます。
  evidence は、たとえば `http.jsonl`、`program-log.main.txt`、trace、プロセスの出力です。
- `runs/<run_id>/scenarios/<id>/` は 1 つの scenario の evidence を持ちます。
  最後の screenshot と、ブラウザを使った各 hook の trace です。
  自分の evidence を何も書かない scenario にはディレクトリがないので、最初の一覧にはこのディレクトリがありません。
- `runs/<run_id>/systems/<environment>/<service>/` は `program.log` を持ちます。
  これは、run が起動したプログラムの 1 つのサービスのログで、サービスが 1 つのプログラムでは `main` です([サービス](spec.ja.md#サービス))。
  run は、選んだ environment ごとに system を 1 つ起動します([Environment](spec.ja.md#environment))。
  そのサービスが実行イベントを書くときは、そのサービスの redact 済みの `events.jsonl` もここにあります([実行イベント](execution-events.ja.md))。
- `runs/<run_id>/exports` は、`nuka report` がその run のために state ディレクトリの下に書いた各ファイルを挙げます。
  TypeScript エンジンでは、retention と `nuka clean` が、これらのファイルを run といっしょに消します。
  Ruby エンジンには retention がなく、その `nuka clean` はこのファイルを読みません(下の表を参照)。
- `runs/<run_id>/pauses/<n>/` と `runs/<run_id>/answers/<n>.json` は、`nuka run --step` の run にだけあります。
  `pauses/<n>/` は、一時停止 n のときに開いていたページのビューと、walk が一時停止しているあいだにそれらのページが送ったリクエストを持ちます。
  開いているページがなければ、ディレクトリは空です。
  `answers/<n>.json` は、`nuka step` が一時停止 n に返した答えです。
- `do/<id>/` は、1 回の `nuka do` の呼び出しの record を、`steps/<id>/` と同じ形で持ちます。
  加えて、その呼び出しが起動したプログラムの各サービスのログ `system/<service>/program.log` を持ちます。
  `nuka do` の呼び出しは run の一部ではないので、どの run のディレクトリの外にもあります。
- `export/` は `nuka report` が書くものを持ちます。
  `export/allure-results/` は `nuka report --format allure` の既定の出力先です。
  `export/allure-history.jsonl` は、state ディレクトリの中で、新しい run が作り直せない唯一のファイルです。
- `walk.json` と `walk.lock/<n>` は、`nuka run --step` のいちばん新しい walk の状態を持ちます。
  次の walk がそれらを置き換えます。
- `walks-reported/<n>` は、`nuka step` が終わりを報告した walk ごとのファイルです。
  これらのファイルは残るので、walk の番号は増え続けます。

次の一覧は、Ruby のプロジェクトで最初の todo の scenario を 1 回 walk したあと(`nuka run features/todo.feature:3 --step`)のものです。
2 つの答えは `nuka step next 1 --walk 1` と `nuka step next 2 --walk 1` でした。
TypeScript のプロジェクトでも、同じ walk のあとには、id が違うだけで同じファイルがあります。

```text
.nukadoko/runs/run-20261204-002030-9s07/answers/1.json
.nukadoko/runs/run-20261204-002030-9s07/answers/2.json
.nukadoko/runs/run-20261204-002030-9s07/pauses/1/
.nukadoko/runs/run-20261204-002030-9s07/pauses/2/
.nukadoko/runs/run-20261204-002030-9s07/run.json
.nukadoko/runs/run-20261204-002030-9s07/sources.json
.nukadoko/runs/run-20261204-002030-9s07/steps/step-20261204-002030-dd9w/
.nukadoko/runs/run-20261204-002030-9s07/steps/step-20261204-002034-gkrj/
.nukadoko/runs/run-20261204-002030-9s07/summary.md
.nukadoko/runs/run-20261204-002030-9s07/systems/default/main/program.log
.nukadoko/walk.json
.nukadoko/walk.lock/1
.nukadoko/walks-reported/1
```

このディレクトリは `.gitignore` に入っていて、コミットするものではありません。
中身は機密です。
trace と、step が保存した screenshot は redact されません。

古いデータの消し方は、エンジンごとに違います。

| エンジン | `nuka run` のあと | `nuka clean` |
| --- | --- | --- |
| Ruby | 何も消しません。run と `do/` の record は、自分で消すまで残ります | すべての run、すべての `do/` の record、`export/allure-results/` の中身を消します。`export/` の下のほかのファイルはすべて残します |
| TypeScript | いちばん新しい 20 個の run と、最近 7 日の `nuka do` の record を残し(`retention`)、残りを消します | すべての run、すべての `do/` の record、`export/allure-results/` の中身、そして run の `exports` ファイルが名指す `export/` の下の各ファイルを消します |

どちらのエンジンでも、`nuka clean --dry-run` が先に一覧を見せます。
また、`nuka clean` は次のものを残します。

- `export/allure-history.jsonl` と、人が `export/` の下に置いた各ファイル。
- 生きている walk の run ディレクトリ。
  `nuka clean` はそれについて注記 `walk-run-kept` を報告します。
- `walk.json`、`walk.lock/`、`walks-reported/`。

`nuka clean` は、以前のリリースが書いた `cache/` と `records/` のディレクトリも消します。
いまはそれらを何も読まないからです。

判断は state ディレクトリの中にはありません。
`nuka judge` は判断をプロジェクトの最上位の `judgments/<feature path>.json` に書くので、retention も `nuka clean` も判断を決して消しません([判断](spec.ja.md#判断))。
spec も [State directory](spec.ja.md#state-directory) でこのディレクトリを説明します。

## 何をコミットするか

| パス | 書くもの | コミットするか |
| --- | --- | --- |
| `features/*.feature` | あなた | する |
| `features/steps/*` | あなた、または `nuka scaffold` | する |
| `features/steps/lib/` | あなた | する |
| `nukadoko.config.rb`、`nukadoko.config.ts` | `nuka init`、そのあとはあなた | する |
| `Gemfile`、`Gemfile.lock` | あなたと Bundler | する |
| `package.json`、`package-lock.json` | あなたと npm。`nuka init` が `test:scenarios` を足す | する |
| `Rakefile` | あなた。`nuka init` が `scenarios` タスクを足す | する |
| `tsconfig.json` | あなた。`nuka init` が `include` のリストと `compilerOptions` に足す | する |
| `.gitignore` | あなた。`nuka init` が自分の行を足す | する |
| `judgments/` | `nuka judge` | する。レビューに、誰が判断したかが残るように |
| `sig/nukadoko/steps.rbs` | `nuka sig` | Steep が step を確かめるなら、する |
| `.env.example` | あなた | する |
| `.env`、`.env.*` | あなた | しない |
| `.nukadoko/` | `nuka run`、`nuka do`、`nuka report` | しない |

## 何をどこに書くか

| したいこと | 書く場所 |
| --- | --- |
| 新しい受け入れ基準を述べる | feature ファイルの `Scenario:` |
| まだどの step にも一致しない文を使う | `features/steps/` の新しい step ファイル(`nuka scaffold` が書く) |
| scenario の前に自分のアプリを起動する | config の `program`([テスト対象のプログラム](spec.ja.md#テスト対象のプログラム)) |
| すでに動いているアプリをテストする | `program` の `url`([nukadoko が起動しないプログラム](spec.ja.md#nukadoko-が起動しないプログラム)) |
| secret を読む | `envFiles` の env file を、`requireEnv` fixture で読む([Environment、secret](spec.ja.md#environmentsecret))。Ruby での名前は `require_env` で、`requireEnv` でも動く([Context](ruby/reference.ja.md#context)) |
| secret を git に入れない | gitignore される `.env`。キーの名前は `.env.example` に書く |
| プログラムが発行する token を record に残さない | それを得た step で `secret(name, value)`(Ruby では `Nukadoko.secret`)、またはそのフィールドの名前を `secrets.redactFields` に書く([Environment、secret](spec.ja.md#environmentsecret)) |
| step のあいだでクライアントやログインを共有する | config の project fixture([Fixtures](spec.ja.md#fixtures)) |
| step ではないコードを共有する | `features/steps/lib/` のヘルパー |
| ほかのファイルが何も実行されていないあいだに feature ファイルを実行する | その `Feature:` の行の `@nukadoko:serial` |
| 値についての判断する人の決定を残す | `judgments/` を書く `nuka judge`([判断](spec.ja.md#判断)) |
| 型チェッカーで step の型を確かめる | `sig/nukadoko/steps.rbs` を書く `nuka sig`(Ruby だけ) |
| Rake や npm から scenario を始める | `nuka init` が足す `scenarios` タスクか `test:scenarios` スクリプト |

[English](layout.md)
