# プロジェクトの配置

> 原文は layout.md。

このページでは、nukadoko のプロジェクトで使うファイルと、それぞれに記述する内容をエンジン別に説明します。
各エンジンにつき 1 つ、計 2 つのプロジェクトを例に使います。
どちらのプロジェクトも 2 つのプログラムをテストします。
コマンドラインのプログラムである `greet` と、todo のサーバです。

## ツリー

プロジェクトは `nuka init` で始めます。
このコマンドは、エンジンごとに異なるランチャーを付けて実行します。

<!-- engine: ruby -->
```sh
bundle exec nuka init
```

<!-- engine: typescript -->
```sh
npx nuka init
```

このページ以降では、お使いのエンジンのランチャーを付けて実行するコマンドを `nuka` と表記します。

`nuka init` は config ファイルと `features/steps/` ディレクトリを作成します。
また、`.gitignore` に `.nukadoko/`、`.env`、`.env.*`、`!.env.example` の各行を追加します。
さらに、エンジンごとに次のファイルも変更します。

| エンジン | `nuka init` によるその他の変更 |
| --- | --- |
| Ruby | プロジェクトに `Rakefile` がある場合、`nuka run` を実行する `scenarios` タスクを追加します。`Rakefile` がないプロジェクトには追加しません。 |
| TypeScript | `package.json` に `test:scenarios` スクリプト(`nuka run`)を追加します。`tsconfig.json` に `include` のリストがある場合は、そこに `features/**/*` と config ファイルを追加します。また、`compilerOptions` に `rewriteRelativeImportExtensions` も設定します。ただし、直接または `extends` を通じてこのオプションか `allowImportingTsExtensions` がすでに指定されている場合は設定しません。 |

TypeScript のプロジェクトでは、`package.json` に `"type": "commonjs"` と指定されている場合や、`type` フィールドがない場合もあります。
その場合、`nuka init` は `nukadoko.config.mts` を、`nuka scaffold` は `.mts` の step ファイルを生成します。

次の 2 つのディレクトリツリーは、以下の操作を終えたあとの各プロジェクトの構成を示しています。
`init` の実行、2 つの feature ファイル、11 個の step ファイル、1 つのヘルパー、1 つの判断の作成、そして 1 回の run の実行です。
判断とは、step 単体では比較できない値に対して、判断する人が下した決定の記録です([判断](spec.ja.md#判断))。
step ファイルのうち 9 個は、CI が実行する greet と todo のケースの step です。
残りの 2 つは、[config ファイル](#config-ファイル) の project fixture `todos` を使う `todo-count-is` と、判断する人が値を判断する `greeting-reads-as` です。
fixture は nukadoko が step に渡す値で、project fixture は config で追加する fixture です([step が求めることのできる Fixtures](writing-scenarios.ja.md#step-が求めることのできる-fixtures))。
各行のコメントには、そのファイルの作成元を記載しています。
git にコミットするファイルの分類は [何をコミットするか](#何をコミットするか) を参照してください。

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

Ruby エンジンの gem は `playwright-ruby-client` に依存しています。
`page` を使う step には、このクライアントから起動できるブラウザが必要です([インストールとコマンド](ruby/reference.ja.md#インストールとコマンド))。
Ruby の `request` fixture は、Playwright を使わずにリクエストを送ります。

TypeScript のプロジェクトで `page` または `request` を使う step を動かすには、`devDependencies` に `playwright` が必要です。
インストールされていない場合、`nuka check` が `playwright-missing` を報告し、適切なバージョンをインストールするコマンドを提示します。

<!-- engine: typescript -->
```sh
npm install -D -E playwright@1.63.0
```

## config ファイル

config とテスト対象のプログラムの設定は 1 つのファイルにまとめます。
ファイル名は `nukadoko.config.rb` または `nukadoko.config.ts` です。
`nuka` は実行されたディレクトリにあるこのファイルだけを読み込み、親ディレクトリへさかのぼって探すことはありません。
次の config では、run ごとに todo のサーバを起動し、`.env` を読み込みます。
さらに、project fixture の `todos` を追加します。
この fixture は `features/steps/lib/` のヘルパーを使います。
CI で実行しているテストケースには、この fixture とヘルパーは含まれていません。
ただし、このページの作成にあたって両方のエンジンで動作確認済みです。

テスト対象のプログラムは todo のサーバです。
どちらのプロジェクトでも Node のプログラムなので、`command` では `node` で起動するよう指定します。
Rails アプリでは、代わりに `bin/rails server -p {port}` を使います([Rails アプリでは](web-app.ja.md#rails-アプリでは))。
nukadoko は system ごとに空きポートを割り当て、`{port}` に展開します([serve](spec.ja.md#serve))。
system は、1 つのプログラムに対して行う run の 1 回分の実行です([System](spec.ja.md#system))。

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

次が、この fixture から利用するヘルパーです。
`GET /todos` から todo のタイトル一覧を読み取ります。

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

step で `todos` を名前で指定すると、この fixture を受け取れます([step が求めることのできる Fixtures](writing-scenarios.ja.md#step-が求めることのできる-fixtures))。
これらのプロジェクトでは、step `todo-count-is` がこの fixture を利用します。
どの step からも使われていない fixture があると、`nuka check` が注記を報告します。

次の表は、config の最上位キーの一覧です。
エンジンの列の「yes」は、そのエンジンが該当キーを読み取ることを表します。
両方のエンジンで読み取るキーの綴りは共通です。
Ruby エンジンでは、`fixtures` キーではなく `Nukadoko.fixture` の呼び出しで project fixture を追加します。
各エンジンが読み取るキーの詳細は、それぞれのリファレンスの「設定」の節を参照してください([Ruby](ruby/reference.ja.md#設定) と [TypeScript](typescript/reference.ja.md#設定))。
すべてのキーの仕様は、spec の [Environment、secret](spec.ja.md#environmentsecret) で説明しています。

| キー | 内容 | Ruby | TypeScript |
| --- | --- | --- | --- |
| `program` | テスト対象のプログラムの起動方法または稼働先と、その environment([テスト対象のプログラム](spec.ja.md#テスト対象のプログラム)) | yes | yes |
| `envFiles` | すべての environment で読み込む env file | yes | yes |
| `secrets` | キーの redact 方法を切り替える `public` と `redact` のリスト、およびプログラムが発行する値を secret として扱う本文のフィールド名を指定する `redactFields` | yes | yes |
| `fixtures` | project fixture([Fixtures](spec.ja.md#fixtures)) | no、`Nukadoko.fixture` の呼び出しを使う | yes |
| `parameterTypes` | pattern 用の独自のパラメータ型 | yes | yes |
| `browser` | Playwright の起動オプション | yes | yes |
| `stepTimeout` | 1 つの step の `run` のタイムアウト(ms) | yes | yes |
| `featuresDir` | feature ファイルと step のコード(既定は `features`) | no、常に `features` | yes |
| `additionalFeatureDirs` | `nuka check` の対象にはするが `nuka run` では実行しない、追加の feature ディレクトリ | no | yes |
| `stateDir` | `nuka` が実行時にデータを書き出すディレクトリ(既定は `.nukadoko`) | no、常に `.nukadoko` | yes |
| `retention` | 保持する run の件数と `nuka do` の record の日数 | no | yes |
| `browserType` | `chromium`、`firefox`、`webkit` のいずれか | no | yes |
| `browserContext`、`requestContext` | ブラウザのコンテキストと `request` fixture のオプション | no | yes |
| `showRequests` | (実験的)step が送信する各リクエストを、trace を取得したページ上に描画する | no | yes |
| `judgedView` | 判断のための読み取りのあとに、開いている各ページのビューを残す | no | yes |
| `worldParameters` | compat の World の `parameters` | no | yes |
| `fixtureTimeout` | fixture の準備と後片付けの既定の持ち時間 | no | yes |

エンジンがキーを検査する箇所は 2 つあります。

- config の最上位では、TypeScript エンジンは未知のキーを `config-invalid` で拒否します。
  `nuka check` と `nuka run` の両方で同じ動作です。
  Ruby エンジンは、最上位の未知のキーを警告なしで無視します。
  綴りを間違えたキーも、Ruby の列が「no」のキーも、どちらも無視されます。
- `program` の中では、両方のエンジンが未知のキーを `config-invalid` で拒否します。
  `nuka check` と `nuka run` の両方で同じ動作です([プログラム](ruby/reference.ja.md#プログラム)、Ruby のリファレンス)。

## feature ファイル

feature ファイルは、既定の `featuresDir` である `features/` に置きます。
feature ファイルには 1 つの `Feature:` を記述し、その配下の各 scenario が受け入れ基準になります。
対象を指定せずに `nuka run` を実行すると、`featuresDir` 配下の各 feature ファイルが実行されます。
`node_modules` と、名前が `.` で始まるディレクトリはスキップされます。
ただし Ruby エンジンでは、`nuka check` は `node_modules` 配下の feature ファイルも読み込みます。

feature ファイルは、`nuka run --concurrency <n>` が worker に渡す単位です。
1 つのファイル内の scenario は、すべて同じ worker で順番に実行されます。
ファイルによっては、nukadoko から見えないリソースをほかのファイルと共有していることがあります。
たとえば、共通のテスト用アカウントやキューなどです。
そのようなファイルでは、`Feature:` の行に `@nukadoko:serial` を付けます。

```gherkin
@nukadoko:serial
Feature: Todo list
```

こうすると、そのファイルはほかのファイルが実行されていないタイミングで単独実行されます([Scenario(スクリプト化された経路)](spec.ja.md#scenarioスクリプト化された経路))。

## step ファイル

1 つの step ファイルには 1 つの step を定義し、ファイル名が step の名前になります。
`exits_with.rb` も `exits-with.ts` も、step `exits-with` を定義します。
Ruby では、ファイル名を CamelCase にした名前のクラスを定義します。
`exits_with.rb` には `ExitsWith` を定義します。
TypeScript では、step を default export します。

次の 2 つのファイルは step `exits-with` の定義例です。
CI で実行している greet のケースから抜粋しました。
`from` では step `run-greet` の結果 `exitCode` を読み込み、claim でそれを文中の数値と比較します。
各要素の詳細は [step の契約](writing-scenarios.ja.md#step-の契約) と [Claims](writing-scenarios.ja.md#claims) で説明しています。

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
ファイルの読み込み方はエンジンごとに異なります。

Ruby エンジンでは、次のとおりです。

- `nuka` は `features/` 配下の各 `.rb` ファイルを読み込みます。
  `features/steps/lib/` 内のヘルパーも対象に含まれます。
- step から、ほかの step のクラスを名前(`RunGreet`)で参照できます。
  ファイルの読み込み順は問いません。
- ヘルパーのモジュールには、ファイル名を CamelCase にした名前を付けます。
  たとえば `todos.rb` では `Todos` を定義します。
  こうしておくと、config からもそのモジュールを名前で参照できます。

TypeScript エンジンでは、次のとおりです。

- `nuka` は `featuresDir` 配下の各 `.ts`、`.mts`、`.js`、`.mjs` ファイルを import します。
- step を default export していないファイルは step とはみなされません。
  `nuka` は警告なしでスキップするため、ヘルパーファイルに特別な目印は不要です。
- step の定義が返した値そのものではなく、そのコピーを default export している場合はエラーメッセージとともに拒否されます。
- step ファイルや config は、ほかのファイルを `.ts` 拡張子付きの相対パスで import します。

`nuka scaffold` を使うと、規約に沿った名前で新しい step ファイルが生成されます。
`nuka steps` には `nuka` が認識した step だけが表示されるため、スキップされた step ファイルは一覧に出ません。
Ruby エンジンでは、`nuka sig` を実行すると Steep 用の `sig/nukadoko/steps.rbs` が生成されます([型とツール](ruby/reference.ja.md#型とツール))。

## state ディレクトリ

`nuka` は、実行時のデータをすべて `.nukadoko/` に出力します。
`nuka run` は scenario を実行します。
`nuka do` は、run の外で 1 つの step を手動実行します。
`nuka report` は、Allure results などのレポートを生成します。
詳細は [running.ja.md](running.ja.md) と [reports.ja.md](reports.ja.md) を参照してください。
次の一覧は、Ruby のプロジェクトで `nuka run`、`nuka do`、`nuka report --format allure` を 1 回ずつ実行したあとの構成です。
TypeScript のプロジェクトでも、ID が異なるだけで同じ構成のファイルが生成されます。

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

TypeScript エンジンでは、`stateDir` キーでこのディレクトリの場所を変更できます。
Ruby エンジンは常に `.nukadoko/` を使います。
このディレクトリ配下には次のエントリが入ります。

- `runs/<run_id>/` には 1 回分の run のデータが格納されます。
  含まれるファイルは `run.json`(結果)、`summary.md`(run サマリ)、`sources.json`(run が読み込んだ各 feature ファイルの本文)です。
  `nuka report` は、このディレクトリだけでレポートを描画できます。
- `runs/<run_id>/steps/<id>/` には 1 つの step record が格納されます。
  1 つの step についてツールが計測した記録です([Records](spec.ja.md#records))。
  ここには `record.json` と、対応する evidence が入ります。
  evidence には、たとえば `http.jsonl`、`program-log.main.txt`、trace、プロセス出力などがあります。
- `runs/<run_id>/scenarios/<id>/` には 1 つの scenario の evidence が格納されます。
  最後のスクリーンショットと、ブラウザを使用した各 hook の trace です。
  独自の evidence を出力しない scenario ではこのディレクトリが作られないため、上の一覧には含まれていません。
- `runs/<run_id>/systems/<environment>/<service>/` には `program.log` が格納されます。
  run が起動したプログラムのサービスごとのログで、サービスが 1 つだけのプログラムでは `main` になります([サービス](spec.ja.md#サービス))。
  run は、選択した environment ごとに system を 1 つ起動します([Environment](spec.ja.md#environment))。
  そのサービスが実行イベントを出力する場合は、redact 済みの `events.jsonl` もここに置かれます([実行イベント](execution-events.ja.md))。
- `runs/<run_id>/exports` には、`nuka report` がその run 用に state ディレクトリ配下へ出力したファイルの一覧が記録されます。
  TypeScript エンジンでは、retention と `nuka clean` によって、これらのファイルも run と一緒に削除されます。
  Ruby エンジンには retention がなく、`nuka clean` もこのファイルを読みません(下の表を参照)。
- `runs/<run_id>/pauses/<n>/` と `runs/<run_id>/answers/<n>.json` は、`nuka run --step` を指定した run にだけ作成されます。
  `pauses/<n>/` には、一時停止 n の時点で開いていたページのビューと、walk の一時停止中にそれらのページが送ったリクエストが格納されます。
  開いているページがなければ、ディレクトリは空です。
  `answers/<n>.json` は、`nuka step` が一時停止 n に返した答えです。
- `do/<id>/` には、1 回の `nuka do` の呼び出しの record が `steps/<id>/` と同じ形式で格納されます。
  加えて、その呼び出しで起動したプログラムの各サービスのログ `system/<service>/program.log` も入ります。
  `nuka do` の呼び出しは run の一部ではないため、どの run ディレクトリにも属しません。
- `export/` には `nuka report` の出力ファイルが格納されます。
  `export/allure-results/` は `nuka report --format allure` の既定の出力先です。
  `export/allure-history.jsonl` は、state ディレクトリの中で新しい run から再生成できない唯一のファイルです。
- `walk.json` と `walk.lock/<n>` には、`nuka run --step` の最新の walk の状態が格納されます。
  次の walk を始めると置き換えられます。
- `walks-reported/<n>` は、`nuka step` が終了を報告した walk ごとに作成されるファイルです。
  これらのファイルは残るので、walk の番号は増え続けます。

次の一覧は、Ruby のプロジェクトで最初の todo の scenario を 1 回 walk したあと(`nuka run features/todo.feature:3 --step`)の構成です。
2 つの答えは `nuka step next 1 --walk 1` と `nuka step next 2 --walk 1` でした。
TypeScript のプロジェクトでも、ID が異なるだけで同じ構成のファイルが生成されます。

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

このディレクトリは `.gitignore` に登録されており、コミット対象ではありません。
中には機密情報が含まれます。
trace と、step が保存したスクリーンショットは redact されません。

古いデータの削除方法はエンジンごとに異なります。

| エンジン | `nuka run` のあと | `nuka clean` |
| --- | --- | --- |
| Ruby | 何も削除しません。run と `do/` の record は手動で削除するまで残ります | すべての run、すべての `do/` の record、`export/allure-results/` の中身を削除します。`export/` 配下のその他のファイルはすべて残します |
| TypeScript | 最新の 20 件の run と直近 7 日分の `nuka do` の record を残し(`retention`)、それ以外を削除します | すべての run、すべての `do/` の record、`export/allure-results/` の中身、および run の `exports` ファイルに記載された `export/` 配下の各ファイルを削除します |

どちらのエンジンでも、`nuka clean --dry-run` で削除対象の一覧を事前に確認できます。
また、`nuka clean` は次のファイルやディレクトリを削除せず残します。

- `export/allure-history.jsonl` と、ユーザーが `export/` 配下に手動で置いた各ファイル。
- 実行中の walk の run ディレクトリ。
  `nuka clean` はこれに対して注記 `walk-run-kept` を報告します。
- `walk.json`、`walk.lock/`、`walks-reported/`。

`nuka clean` は、以前のリリースで生成された `cache/` と `records/` ディレクトリも削除します。
現在のバージョンではどちらも読み込まれないためです。

判断は state ディレクトリの中には保存されません。
`nuka judge` は判断をプロジェクト直下の `judgments/<feature path>.json` に出力するため、retention や `nuka clean` で削除されることはありません([判断](spec.ja.md#判断))。
このディレクトリの仕様は spec の [State directory](spec.ja.md#state-directory) でも説明しています。

## 何をコミットするか

| パス | 作成元 | コミットするか |
| --- | --- | --- |
| `features/*.feature` | 開発者 | する |
| `features/steps/*` | 開発者、または `nuka scaffold` | する |
| `features/steps/lib/` | 開発者 | する |
| `nukadoko.config.rb`、`nukadoko.config.ts` | `nuka init`、その後は開発者 | する |
| `Gemfile`、`Gemfile.lock` | 開発者と Bundler | する |
| `package.json`、`package-lock.json` | 開発者と npm(`nuka init` が `test:scenarios` を追加) | する |
| `Rakefile` | 開発者(`nuka init` が `scenarios` タスクを追加) | する |
| `tsconfig.json` | 開発者(`nuka init` が `include` リストと `compilerOptions` に追加) | する |
| `.gitignore` | 開発者(`nuka init` が該当行を追加) | する |
| `judgments/` | `nuka judge` | する(誰が判断したかをレビューに残すため) |
| `sig/nukadoko/steps.rbs` | `nuka sig` | Steep で step をチェックする場合はする |
| `.env.example` | 開発者 | する |
| `.env`、`.env.*` | 開発者 | しない |
| `.nukadoko/` | `nuka run`、`nuka do`、`nuka report` | しない |

## 何をどこに書くか

| したいこと | 書く場所 |
| --- | --- |
| 新しい受け入れ基準を述べる | feature ファイルの `Scenario:` |
| まだどの step にも一致しない文を使う | `features/steps/` の新しい step ファイル(`nuka scaffold` で生成) |
| scenario の前にアプリを起動する | config の `program`([テスト対象のプログラム](spec.ja.md#テスト対象のプログラム)) |
| すでに起動しているアプリをテストする | `program` の `url`([nukadoko が起動しないプログラム](spec.ja.md#nukadoko-が起動しないプログラム)) |
| secret を読み取る | `envFiles` の env file と `requireEnv` fixture([Environment、secret](spec.ja.md#environmentsecret))。Ruby での名前は `require_env` で、`requireEnv` でも動作します([Context](ruby/reference.ja.md#context)) |
| secret を git に入れない | gitignore 対象の `.env`(キー名は `.env.example` に記載) |
| プログラムが発行する token を record に残さない | 取得した step で `secret(name, value)`(Ruby では `Nukadoko.secret`)を呼ぶか、そのフィールド名を `secrets.redactFields` に指定([Environment、secret](spec.ja.md#environmentsecret)) |
| step 間でクライアントやログインを共有する | config の project fixture([Fixtures](spec.ja.md#fixtures)) |
| step ではないコードを共有する | `features/steps/lib/` のヘルパー |
| ほかのファイルと並行せず単独で feature ファイルを実行する | その `Feature:` 行の `@nukadoko:serial` |
| 値について判断する人の決定を残す | `judgments/` に出力する `nuka judge`([判断](spec.ja.md#判断)) |
| 型チェッカーで step の型を検査する | `sig/nukadoko/steps.rbs` を生成する `nuka sig`(Ruby のみ) |
| Rake や npm から scenario を実行する | `nuka init` が追加する `scenarios` タスクまたは `test:scenarios` スクリプト |

[English](layout.md)
