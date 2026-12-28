# Web アプリをテストする

> 原文は web-app.md。

[チュートリアル](tutorial.ja.md) ではコマンドラインのプログラムをテストします。
このページでは、HTTP API、ブラウザで開くページ、Rails アプリなど、サーバとして動作するプログラムをテストする方法を扱います。
nukadoko がサーバを起動する仕組み、step からサーバにアクセスする方法、各 step record に残る情報を説明します。
step と config の組はどれも、両方のエンジンで実行済みです。
Rails の節は Ruby エンジンだけを使います。

## テスト対象のプログラム

このページでは、小さな todo API である [typescript/examples/todo/app/server.ts](https://github.com/meganemura/nukadoko/blob/main/typescript/examples/todo/app/server.ts) をテスト対象にします。
todo をメモリ上に保存し、`--port` で指定されたポートで待ち受けます。
ほかのルートもありますが、`GET /todos`、`POST /todos`、`GET /todos/<id>`、`PATCH /todos/<id>` に応答します。
また、リクエストごとに `traceparent` ヘッダで始まるログを 1 行出力します。
`traceparent` ヘッダには、step が送る各リクエストに nukadoko が付ける trace id が入ります。

<!-- engine: neither -->
```ts
  return createServer(async (req, res) => {
    console.log(`[${req.headers.traceparent ?? "-"}] ${req.method} ${req.url}`);
```

config の `program` は関数です。
この関数は、プログラムの起動方法を nukadoko に伝える表を返します。
ここでは、プロジェクト内の `app/server.ts` をプログラムとして指定します。

```ruby
# nukadoko.config.rb
Nukadoko.config(
  program: -> {
    { serve: { command: "node app/server.ts --port {port}", ready: "/todos" } }
  },
)
```

```ts
// nukadoko.config.ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  program: () => ({
    serve: { command: "node app/server.ts --port {port}", ready: "/todos" },
  }),
});
```

system は、run が起動するプログラムの 1 つの複製であり、独自のポートとディレクトリが割り当てられます。
run は system を 1 つ起動するか、config の `environments` に指定された environment ごとに 1 つずつ起動します([System](spec.ja.md#system))。
nukadoko は system ごとに次の手順を実行します。

1. 空いているポートを見つけ、コマンド内の `{port}` をそのポート番号に置き換えます。
2. コマンドを起動します。
   コマンドは空白で分割され、シェルを通さずに動きます。
   シェルが必要なコマンドは `["sh", "-c", "..."]` の形式で指定します。
3. 2xx のレスポンスが返るまで、`ready` のパスに `GET` リクエストを送ります。
   既定は `/` です。
   このプログラムは `/` に 404 を返すため、config では `/todos` を指定しています。
4. scenario を実行します。
   どの step も同じプログラムにアクセスします。
5. プログラムと、そのプログラムが起動したプロセスを停止します。

ポートを環境変数から読むプログラムには、`program` の `env` フィールドでポートを渡します。
たとえば `env: { PORT: "{port}" }` のように指定します。
このフィールドの名前と形式は、両方のエンジンで共通です。
nukadoko は、プログラムが指定していない環境変数を設定しません。
`nuka run` は、URL とプログラムのログのパスを stderr に出力します。

```text
system default: serve started: node app/server.ts --port 37139, waiting for http://localhost:37139/todos
system default: serve 0.1s, http://localhost:37139  (log .nukadoko/runs/run-20261203-235017-2z3j/systems/default/main/program.log)
```

`program.log` には、プログラムの出力が記録されます。
`ready` が応答する前にプログラムが終了した場合、run は `program-start-failed` とそのログの末尾を示して失敗します。
ステージング環境へのデプロイのように nukadoko が起動しないプログラムには、`serve` の代わりに `url` を使います。
[spec](spec.ja.md#テスト対象のプログラム) の「テスト対象のプログラム」に、すべてのフィールド、持ち時間、プレースホルダーの一覧があります。

## HTTP API の例

ここでは、テスト対象のプログラムが `/greet/<name>` に対して `Hello, <name>!` というテキストを返します。
`program` は空いているポート(既定の `port: "auto"`)でそのプログラムを起動し、`PORT` でそのポートを渡します。

```ruby
# nukadoko.config.rb
Nukadoko.config(
  program: -> {
    {
      serve: { command: "ruby src/server.rb" },
      env: { PORT: "{port}" },
    }
  },
)
```

```ts
// nukadoko.config.ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  program: () => ({
    serve: { command: "node src/server.ts" },
    env: { PORT: "{port}" },
  }),
});
```

コマンドは空白で分割され、シェルを通さずに実行されます。
`ready` の既定は `/` です。
それでも、同時に動く 2 つの run が同じ空きポートを取り合うことはあります。
その際、待ち受けに失敗して終了したサーバはその system を失敗させます。
もう一方の run のサーバがすでに準備完了チェックに応答していた場合は、system の停止時に `program-exited` として報告されます。
`program` では、`build` や `prepare` のコマンド、system ごとの専用ディレクトリ(`{dir}`)、nukadoko が起動しないサーバ向けの `url` も指定できます([run ごとに新しいデータ](#run-ごとに新しいデータ)、[spec](spec.ja.md#テスト対象のプログラム) の「テスト対象のプログラム」)。

次のような feature ファイルがあるとします。

```gherkin
# features/greet.feature
Feature: greet API

  Scenario: greets by name
    When I request the greeting for "Ada"
    Then the greeting is "Hello, Ada!"
```

When の step と Then の step を scaffold するだけで、手を加えずに scenario を実行できます。
When の step は `request` fixture でリクエストを送ります。
TypeScript では Playwright の `request` を使うため、`playwright` もインストールしてください([Install](../README.ja.md#install))。

```sh
nuka scaffold get-greeting --pattern "I request the greeting for {name:string}" --request "GET /greet/{name}"
nuka scaffold greeting-is --pattern "the greeting is {text:string}" --then --from get-greeting.body
```

`get-greeting` は `request` の `GET` の呼び出しを 1 回行い、`status` と `body`(レスポンスのテキスト)を返します。
各リクエストは step record の `http.jsonl` に記録されます。

`--request "<METHOD> <path>"` はパスをプログラムの URL を基準に解決します。
パス内の `{key}` には、対応する args キーの値がそのまま埋め込まれます。
`--body <key>` は args キー(たとえばその行の `docstring`)をリクエストのデータとして送ります。
リクエストで使われない値が残っていると、配置先が決まるまでその名前を示して例外を投げます。
scaffold で生成した step は、状態を mutate するものとして宣言されます。
HTTP メソッドは書き込み操作かどうかの証明にならないため、何も変更しないリクエストでは false に設定してください。

## fetch や Net::HTTP でプログラムを呼ぶ

step は代わりに言語標準の HTTP クライアント(Ruby では `Net::HTTP`、TypeScript では `fetch`)でプログラムを呼ぶこともでき、その場合は何もインストールする必要がありません。
`base_url`(TypeScript では `baseURL`)には、上で設定したプログラムの URL が入ります。

```ruby
# features/steps/get_greeting.rb
class GetGreeting < Nukadoko::Step
  description "GET /greet/<name> from the program under test"
  pattern "I request the greeting for {name:string}"
  args { string :name }
  returns do
    number :status
    string :message
  end

  def run(base_url:, args:)
    response = Net::HTTP.get_response(URI("#{base_url}/greet/#{URI.encode_www_form_component(args.name)}"))
    { status: response.code.to_i, message: JSON.parse(response.body)["message"] }
  end
end
```

```ts
// features/steps/get-greeting.ts
import { defineStep, z } from "nukadoko";

export default defineStep({
  description: "GET /greet/<name> from the program under test",
  pattern: "I request the greeting for {name:string}",
  args: z.object({ name: z.string() }),
  returns: z.object({ status: z.number(), message: z.string() }),
  async run({ baseURL }, { name }) {
    const response = await fetch(`${baseURL}/greet/${encodeURIComponent(name)}`);
    const body = (await response.json()) as { message: string };
    return { status: response.status, message: body.message };
  },
});
```

各呼び出しは `request` と同じく、リクエスト本文とレスポンス本文とともに step record の `http.jsonl` に記録されます。

Then の step は `nuka scaffold message-is --pattern "the message is {text:string}" --then --from get-greeting.message` で生成します。
メッセージには改行が含まれないため、claim に `view` は必要なく、scaffold が生成したまま編集せずに動きます。
feature ファイルは次のとおりです。

```gherkin
# features/greet.feature
Feature: greet API

  Scenario: greets by name
    When I request the greeting for "Ada"
    Then the message is "Hello, Ada!"
```

## リクエストを送る step

`request` fixture は、プログラムにリクエストを送ります。
指定したパスはプログラムの URL に連結されます。
プログラムの URL は `baseURL` fixture から取得できます(Ruby では `base_url` で、`baseURL` も受け付けます)。
次の step は、`todo` の conformance case の例です。

```ruby
class AddTodo < Nukadoko::Step
  pattern "a todo titled {title:string} is added"
  description "Create a todo via POST /todos and return the created record"
  args { string :title, "The title of the todo to create" }
  returns do
    string :id, "The id the server assigned"
    string :title, "The title as the server stored it"
    boolean :done, "Whether the todo is done; false for a new one"
  end
  mutates true

  def run(request:, args:)
    request.post("/todos", data: { title: args.title }).json
  end
end
```

```ts
import { defineStep, z } from "nukadoko";

export default defineStep({
  pattern: "a todo titled {title:string} is added",
  description: "Create a todo via POST /todos and return the created record",
  args: z.object({ title: z.string().describe("The title of the todo to create") }),
  returns: z.object({
    id: z.string().describe("The id the server assigned"),
    title: z.string().describe("The title as the server stored it"),
    done: z.boolean().describe("Whether the todo is done; false for a new one"),
  }),
  mutates: true,
  async run({ request }, args) {
    const res = await request.post("/todos", { data: { title: args.title } });
    return res.json();
  },
});
```

TypeScript では、`request` は Playwright の `APIRequestContext` そのものです。
そのため、プロジェクトには `playwright` パッケージが必要ですが、ブラウザは必要ありません([ブラウザをインストールする](#ブラウザをインストールする))。
Ruby では、`request` は `Net::HTTP` を使うため、追加のパッケージは不要です。

step record には `http.jsonl` が残ります。
リクエストごとに 1 行記録され、リクエスト本文とレスポンス本文が含まれます。

```json
{"method":"POST","url":"http://localhost:37139/todos","declared_url":"/todos","status":201,"duration_ms":5,"via":"request","traceparent":"00-1d8d9d3a57209c5506c4e9241e3497db-e7cefde795943ba6-01","traceparent_sent_to":["http://localhost:37139"],"request_body":{"text":"{\"title\":\"Walk the dog\"}","bytes":24},"response_body":{"text":"{\"id\":\"d6590efc-47bf-43ae-87da-c24b8beb7a4e\",\"title\":\"Walk the dog\",\"done\":false}","bytes":81}}
```

step record には `program-log.main.txt` も残ります。
ここには `program.log` のうち、この step の trace id を含む行が記録されます。
`main` は、サービスが 1 つだけのプログラムに付く既定の名前です。
上記の例では `[00-1d8d9d3a57209c5506c4e9241e3497db-e7cefde795943ba6-01] POST /todos` が該当します。

[`nuka scaffold`](commands.ja.md#nuka-scaffold) では、`--request` とあわせて `--body <key>` を指定すると、args のそのキーの値をリクエスト本文として送れます。
scaffold が doc string を参照できるよう、先に feature ファイルの行を記述しておきます。

```gherkin
Scenario: a todo posted as JSON is created
  When I post this todo:
    """
    {"title": "Buy milk"}
    """
  Then the response status is 201
```

```sh
nuka scaffold post-todo --pattern "I post this todo:" --request "POST /todos" --body docstring
nuka scaffold status-is --pattern "the response status is {code:int}" --then --from post-todo.status
```

`--from post-todo.status` を指定すると、Then の step の args キーに `post-todo` が返す `status` が渡され、この scenario は手直しせずに通ります。
上記と同様に、何も変更しないリクエストでは `mutates` を false に設定してください。

Ruby の `Net::HTTP` や TypeScript の `fetch` による呼び出しも、`http.jsonl` に `via` が `net/http` または `fetch` として記録されます。
次の読み取り専用の step は `http-api` の conformance case の例で、テスト対象のプログラムは `/items` で item の一覧を返します。

```ruby
class ListItems < Nukadoko::Step
  description "GET /items"
  pattern "I request the item list"
  returns do
    number :status, "HTTP status"
    unknown :body, "The parsed JSON response"
  end
  mutates false

  def run(baseURL:, args:)
    res = Net::HTTP.get_response(URI("#{baseURL}/items"))
    { status: res.code.to_i, body: JSON.parse(res.body) }
  end
end
```

```ts
import { defineStep, z } from "nukadoko";

export default defineStep({
  description: "GET /items",
  pattern: "I request the item list",
  args: z.object({}),
  returns: z.object({
    status: z.number().describe("HTTP status"),
    body: z.unknown().describe("The parsed JSON response"),
  }),
  mutates: false,
  async run({ baseURL }) {
    const res = await fetch(`${baseURL}/items`);
    return { status: res.status, body: await res.json() };
  },
});
```

## ブラウザをインストールする

`page` を使う step には、Node の `playwright` パッケージとブラウザが必要です。
`request` を使う TypeScript の step には、パッケージは必要ですが、ブラウザは必要ありません。
インストール手順は 2 つのエンジンで異なります。

TypeScript のプロジェクトでは、nukadoko がテストに使用しているバージョンの `playwright` パッケージを追加し、Chromium をインストールします。

<!-- engine: typescript -->
```sh
npm install -D -E playwright@1.63.0
npx playwright install chromium
```

パッケージがないと、`nuka check` はパッケージを必要とする行ごとに `playwright-missing` を報告し、インストールコマンドを表示します。

Ruby のプロジェクトでも、Node(このバージョンの Playwright では 20 以降)と同じ Node の `playwright` パッケージが必要です。
gem は、依存している `playwright-ruby-client` を通してブラウザを操作します。
このクライアントは Node の `playwright` パッケージのドライバを起動します。
既定では `npx playwright` で起動します。
`package.json` がないプロジェクトでは、`npm install` の実行時に自動で作成されます。

<!-- engine: ruby -->
```sh
npm install -D -E playwright@1.63.0
npx playwright install chromium
```

Ruby では、`nuka check` はパッケージの不足を検出しません。
パッケージがない状態で実行すると、`npx` が別のバージョンの Playwright を起動するため、ページの step はどれも実行時に失敗します。
たとえば `Executable doesn't exist at .../chromium_headless_shell-1255/...` のようなエラーが出ます。
別のチェックアウトにある `node_modules/.bin/playwright` など、別のドライバコマンドを使いたい場合は `PLAYWRIGHT_CLI` で指定します。
ブラウザの起動オプションは、config の `browser:` に記述します([Ruby エンジン](ruby/reference.ja.md#設定))。

## ページを操作する step

`page` fixture は、プログラムの URL がベース URL として設定された Playwright のページです。
次の step は `shopping-list` の conformance case の例で、テスト対象のページではフォームから item を一覧に追加できます。

```ruby
class AddOnPage < Nukadoko::Step
  pattern "{name:string} is added on the page"
  args { string :name }
  mutates true

  def run(page:, args:)
    page.get_by_label("Name").fill(args.name)
    page.get_by_role("button", name: "Add").click
    page.locator("#items li", hasText: args.name).wait_for
    {}
  end
end
```

```ts
import { defineStep, z } from "nukadoko";

export default defineStep({
  pattern: "{name:string} is added on the page",
  args: z.object({ name: z.string() }),
  mutates: true,
  async run({ page }, args) {
    await page.getByLabel("Name").fill(args.name);
    await page.getByRole("button", { name: "Add" }).click();
    await page.locator("#items li", { hasText: args.name }).waitFor();
    return {};
  },
});
```

scenario ごとに新しい browser context が作られ、その scenario 内の step はすべて 1 つのページを共有します。
ページを操作する step では、step record に次のファイルも残ります。

- `trace.zip`: step の Playwright trace です。
  `npx playwright show-trace` で開けます。
- `http.jsonl`: ページがプログラムに送ったリクエストの記録です。
  `via` は `page` になります。
- `judged/page.png` と `judged/page.aria.yml`: Then の step 用に残るファイルで、[claim](writing-scenarios.ja.md#claims) の判定のためにページを読み取った時点の内容です。

scenario には `final.png` も残ります。
これは scenario 終了時のページのスクリーンショットです。
各フィールドの詳細は、[spec](spec.ja.md#records) の「Records」を参照してください。

config の `browser` で別の指定をしないかぎり、ブラウザは headless モードで動作します。
ブラウザの動作を目視したい場合は、`nuka run` に `--headed` を渡します。
[`--step`](commands.ja.md#nuka-step) での walk では、walk の開始時に指定してください。
walk の途中からウィンドウを開くことはできず、新しく walk をやり直すと書き込みを行う step がもう一度実行されてしまいます。

## secret と env file

config の `envFiles` には、読み込む env file を指定します。
たとえば `envFiles: [".env"]` のように設定します。
キー名はどちらのエンジンでも `envFiles` です。
ここでは `.env` に次の 1 行が記述されており、git ではこのファイルを追跡していないものとします。

```text
API_KEY=sekrit123
```

step では `requireEnv`(Ruby では `require_env`)を使って値を読み込みます。
キーが存在しないか値が空の場合、この呼び出しは step を失敗させます。
次の step は redact の動作を示すための例です。
todo のプログラム自体はクエリパラメータを無視します。

```ruby
class ReadWithKey < Nukadoko::Step
  description "GET /todos with the API key from the env files"
  pattern "I read the todo list with the API key"
  returns { number :status }
  mutates false

  def run(request:, require_env:)
    response = request.get("/todos?api_key=#{require_env.("API_KEY")}")
    { status: response.status }
  end
end
```

```ts
import { defineStep, z } from "nukadoko";

export default defineStep({
  description: "GET /todos with the API key from the env files",
  pattern: "I read the todo list with the API key",
  args: z.object({}),
  returns: z.object({ status: z.number() }),
  mutates: false,
  async run({ request, requireEnv }) {
    const response = await request.get(`/todos?api_key=${requireEnv("API_KEY")}`);
    return { status: response.status() };
  },
});
```

nukadoko は、各 env file の git の状態から、どの値が secret かを判定します。
step record の `record.json` と `http.jsonl` では、secret の値は `{{secret.NAME}}` に置き換えて記録されます。
また、`record.json` の `required_env` にはそのキー名が記録されます。

```json
{"method":"GET","url":"http://localhost:45645/todos?api_key={{secret.API_KEY}}","declared_url":"/todos?api_key={{secret.API_KEY}}","status":200,"duration_ms":23,"via":"request","traceparent":"00-7609ab4138ca8597787f0c2f06592ef2-a63b8810c7992935-01","traceparent_sent_to":["http://localhost:45645"],"response_body":{"text":"[]","bytes":2}}
```

env file には step の secret が含まれるため、テスト対象のプログラムには渡されません([env](spec.ja.md#env))。
プログラムに値を渡すには、`program` の `env` フィールドに指定します。
ファイルごとの規則と redact の形式ごとの規則は、[spec](spec.ja.md#environmentsecret) の「Environment、secret」に記載されています。

### プログラムが発行する token

セッションキーや OAuth のアクセストークンのように、scenario の実行中にプログラムが発行する token は env file に含まれないため、ここまでの仕組みでは redact されません。
token を受け取った step は、`secret`(TypeScript では `nukadoko` からの import、Ruby では `Nukadoko.secret`)でその値を登録します。
`secret` は渡された値をそのまま返します。

```ruby
class OpenASession < Nukadoko::Step
  description "Open a session and register the key the program answers as a secret"
  pattern "a session is opened"
  returns { string :key, "The session key the program issued" }
  # Opens a session on the program.
  mutates true

  def run(request:)
    key = JSON.parse(request.post("/session").body).dig("session", "key")
    { key: Nukadoko.secret("SESSION_KEY", key) }
  end
end
```

```ts
import { defineStep, secret, z } from "nukadoko";

export default defineStep({
  description: "Open a session and register the key the program answers as a secret",
  pattern: "a session is opened",
  args: z.object({}),
  returns: z.object({ key: z.string().describe("The session key the program issued") }),
  // Opens a session on the program.
  mutates: true,
  async run({ request }) {
    const body = (await (await request.post("/session")).json()) as { session: { key: string } };
    return { key: secret("SESSION_KEY", body.session.key) };
  },
});
```

この呼び出し以降、run のすべての出力ファイルと stderr では、その値が `{{secret.SESSION_KEY}}` に置き換えて記録されます。
その step の `http.jsonl` も record の出力時にもう一度 redact されるため、キーを返したレスポンスでもその値がこの token に置き換わります。

```json
{"method":"POST","url":"http://localhost:33849/session","declared_url":"/session","status":200,"duration_ms":97,"via":"request","traceparent":"00-635c6505af9ec0b15ced668e5cb55ab0-3b1d0d8eff1b5354-01","traceparent_sent_to":["http://localhost:33849"],"response_body":{"text":"{\"session\":{\"key\":\"{{secret.SESSION_KEY}}\"},\"expires_in\":3600}","bytes":63},"service":"main"}
```

常に同じ名前のフィールドで返される token には、step 側でコードを記述する必要はありません。
config の `secrets.redactFields` に JSON のキーやフォームのフィールド名を指定すると、リクエスト本文やレスポンス本文に含まれる各文字列の値が `{{secret.field:NAME}}` として secret に加わります。

```ruby
# access_token and refresh_token are fields whose values the program
# issues; the session key is one a step registers itself.
Nukadoko.config(
  secrets: { redactFields: %w[access_token refresh_token] },
  program: -> { { serve: { command: "node server.mjs {port}", ready: "/up" } } },
)
```

```ts
import { defineConfig } from "nukadoko";

// access_token and refresh_token are fields whose values the program
// issues; the session key is one a step registers itself.
export default defineConfig({
  secrets: { redactFields: ["access_token", "refresh_token"] },
  program: () => ({ serve: { command: "node server.mjs {port}", ready: "/up" } }),
});
```

```json
{"method":"POST","url":"http://localhost:39019/form-token","declared_url":"/form-token","status":200,"duration_ms":4,"via":"request","traceparent":"00-e49af4cc5bb5f0851dc9cb0c63239b16-48f0d4da39bb646e-01","traceparent_sent_to":["http://localhost:39019"],"response_body":{"text":"refresh_token={{secret.field:refresh_token}}&token_type=bearer","bytes":55},"service":"main"}
```

既定のリストはありません。
まずは `access_token`、`refresh_token`、`id_token`、`client_secret`、`password` あたりから始めるとよいでしょう。
その token がまだ存在しない時点で前の step が出力したファイルは、書き換えられません。

## run ごとに新しいデータ

run のたびに、プログラムは新しい system として、専用のディレクトリ `{dir}` とともに起動し直されます。
データが初期化されるのは scenario ごとではなく run ごとです。
`program` にある次の 3 つのフィールドでデータを準備します。

- `build`: run ごとに 1 回、どの system も起動する前に実行するコマンドです。
- `prepare`: system ごとに 1 回、その system の env のもとで実行するコマンドです。
  `{dir}` へのデータベースマイグレーションなどに使います。
- `setup`: `ready` が応答したあと、最初の scenario の実行前に呼ばれる関数で、system(`url`、`port`、`dir`、`env` など)を受け取ります。

次の `setup` は todo を 1 つ追加するので、最初の scenario からその todo を参照できます。

```ruby
Nukadoko.config(
  program: -> {
    {
      serve: { command: "node app/server.ts --port {port}", ready: "/todos" },
      setup: ->(system) { Net::HTTP.post(URI("#{system.url}/todos"), JSON.generate(title: "Water the plants")) },
    }
  },
)
```

```ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  program: () => ({
    serve: { command: "node app/server.ts --port {port}", ready: "/todos" },
    setup: async (system) => {
      await fetch(`${system.url}/todos`, { method: "POST", body: JSON.stringify({ title: "Water the plants" }) });
    },
  }),
});
```

1 つの system 内の scenario はすべて同じプログラムに対して実行されます。
そのため、ある scenario が変更した状態は次の scenario にも残ります。
状態を読み取る scenario では、先にその状態を作成し、自分が作成したものに対してだけ claim を記述します。
各段階とその持ち時間については、[spec](spec.ja.md#テスト対象のプログラム) の「テスト対象のプログラム」を参照してください。

## Rails アプリでは

この節では Ruby エンジンを使います。
`program` のフィールドは、TypeScript の config でも同じです。
Gemfile の test グループに gem を追加し、`nuka init` を実行します。
`Rakefile` に `scenarios` タスクがない場合、`nuka init` が自動で追加します。

<!-- engine: ruby -->
```ruby
gem "nukadoko", group: :test
```

```sh
bundle install
bundle exec nuka init
```

プログラムは、test 環境で Rails サーバを起動します。
system ごとに、専用のディレクトリ内に新しい SQLite データベースが作成されます。
`prepare` で、サーバ起動前にスキーマを準備します。
`/up` は、新規作成した Rails アプリのヘルスチェック用エンドポイントです。

<!-- engine: ruby -->
```ruby
# nukadoko.config.rb
Nukadoko.config(
  program: -> {
    {
      prepare: ["bin/rails db:prepare"],
      serve: { command: "bin/rails server -p {port}", ready: "/up" },
      env: { RAILS_ENV: "test", DATABASE_URL: "sqlite3:{dir}/test.sqlite3" },
    }
  },
)
```

step では、コントローラが期待する形式でデータを送ります。
たとえば `request.post("/todos", data: { todo: { title: args.title } })` のように記述します。
`bundle exec rake scenarios` を実行すると、実行されるコマンドが表示され、続けて run の進捗が出力されます。

```text
bundle exec nuka run
system default: prepare started: bin/rails db:prepare
system default: serve started: bin/rails server -p 38195, waiting for http://localhost:38195/up
system default: prepare 1.3s, serve 1.6s, http://localhost:38195  (log .nukadoko/runs/run-20261204-001418-pufs/systems/default/main/program.log)
scenario 1/1  features/todos.feature:3  an added todo is in the list
  step 1/2  passed  0.1s  a todo titled "Buy milk" is added
  step 2/2  passed  0.1s  the todo list includes "Buy milk"
```

test 環境では、Rails はリクエストのログを `program.log` ではなく `log/test.log` に出力します。
`bin/rails server` に `-d` フラグを付けないでください。
`-d` を付けると、`ready` が応答する前にコマンドが終了してしまうため、system は `program-start-failed` で失敗し、サーバが run の終了後もバックグラウンドに残ります。

## 複数のサービス

プログラムは、billing サービスを呼び出す shop のように、2 つ以上のサーバで構成されていてもかまいません。
`services` には各サービスを定義し、それぞれの `serve` や `env` などのフィールドに加えて、コマンドを実行するディレクトリを `root` で指定します。
`primary` には、step から `page`、`request`、`baseURL` でアクセスする先のサービスを指定します。
どのサービスのポートも起動前に決まるため、`{service.<name>.url}` を使えば、あるサービスに別のサービスのアドレスを渡せます。

```ruby
# nukadoko.config.rb
Nukadoko.config(program: lambda {
  {
    primary: "shop",
    services: {
      shop: {
        serve: { command: "node relay.mjs --port {port}", ready: "/whoami" },
        env: { NAME: "shop", PEER_URL: "{service.billing.url}" }
      },
      billing: {
        root: "billing",
        serve: { command: "node ../relay.mjs --port {port}", ready: "/whoami" },
        env: { NAME: "billing", PEER_URL: "{service.shop.url}" }
      }
    },
    environments: {
      local: {},
      staging: { services: { shop: { url: "https://shop.staging.acme.example" }, billing: { url: "https://billing.staging.acme.example" } } }
    },
    defaultEnvironments: ["local"]
  }
})
```

```ts
// nukadoko.config.ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  program: () => ({
    primary: "shop",
    services: {
      shop: {
        serve: { command: "node relay.mjs --port {port}", ready: "/whoami" },
        env: { NAME: "shop", PEER_URL: "{service.billing.url}" },
      },
      billing: {
        root: "billing",
        serve: { command: "node ../relay.mjs --port {port}", ready: "/whoami" },
        env: { NAME: "billing", PEER_URL: "{service.shop.url}" },
      },
    },
    environments: {
      local: {},
      staging: { services: { shop: { url: "https://shop.staging.acme.example" }, billing: { url: "https://billing.staging.acme.example" } } },
    },
    defaultEnvironments: ["local"],
  }),
});
```

primary 以外のサービスには、`services` fixture を使って名前でアクセスします。
step 側に URL を直接記述することはありません。

```ruby
def run(request:, services:)
  { name: request.get("#{services[:billing].url}/whoami").json["name"] }
end
```

```ts
async run({ request, services }) {
  const response = await request.get(`${services.billing!.url}/whoami`);
  return { name: ((await response.json()) as { name: string }).name };
},
```

この設定により、`nuka run` は両方のサービスを起動し、`nuka run --env staging` は何も起動せずに同じ scenario と step をデプロイ済みのサービスに対して実行します。
各サービスの `program.log` は `systems/<environment>/<service>/` 配下に出力されます。
各 step record には、各サービスのログからその step の trace id を含む行が切り出され、`program-log.<service>.txt` に保存されます。
shop が `traceparent` ごと billing に転送したリクエストは、billing 側のログでも同じ step の記録として扱われます。
隣に置いた clone を指す `../billing` のように、リポジトリ外を指す `root` はチェックアウトとして扱われます。
`nuka run --base` では、head と base の system で共有するためにチェックアウトを 1 回だけ build し、run サマリにそのチェックアウトのコミットを記録します。
すべての規則は、[spec](spec.ja.md#サービス) の「サービス」に記載されています。

## テスト API

nukadoko が起動する system ではプログラムのコマンドラインが手元にあるため、step から `bin/rails runner` でデータを用意できます。
しかし、デプロイ済みの environment では、scenario を実行するマシン上にプログラムが存在しないため、それはできません。
1 つのスイートを両方の environment で動かすには、`stepsReach: "url"` を宣言して、step がプログラムの URL にだけアクセスできるようにします。

```ruby
# nukadoko.config.rb
Nukadoko.config(program: lambda {
  {
    stepsReach: "url",
    serve: { command: "bin/rails server -p {port}", ready: "/up" },
    env: { RAILS_ENV: "test" },
    setup: ->(system) {
      answer = Net::HTTP.post(URI("#{system.url}/test/tenants"),
                              JSON.generate({ flags: system.conditions }),
                              "content-type" => "application/json")
      { tenant: JSON.parse(answer.body)["tenant"] }
    },
    environments: {
      local: {},
      staging: { url: "https://staging.acme.example" }
    },
    defaultEnvironments: ["local"]
  }
})
```

```ts
// nukadoko.config.ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  program: () => ({
    stepsReach: "url",
    serve: { command: "bin/rails server -p {port}", ready: "/up" },
    env: { RAILS_ENV: "test" },
    setup: async ({ url, conditions }) => {
      const answer = await fetch(`${url}/test/tenants`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ flags: conditions }),
      });
      return { tenant: ((await answer.json()) as { tenant: string }).tenant };
    },
    environments: {
      local: {},
      staging: { url: "https://staging.acme.example" },
    },
    defaultEnvironments: ["local"],
  }),
});
```

`setup` は system ごとに 1 回、`ready` が応答したあと最初の scenario が始まる前に実行され、その戻り値が `setupResult` fixture としてすべての step に渡されます。
こうして 1 つの system が 1 つのテストのテナントになるため、同じ staging の environment に対する 2 つの run が互いのデータを読み込むことはありません。

これまでコマンドラインで行っていた準備処理は、プログラム側で引き受けます。
テナントの作成、データの投入、フラグの切り替えを行う小さな API を、test と staging のビルドだけに組み込み、本番などほかのビルドには含めません。

<!-- engine: neither -->
```ruby
# config/routes.rb
post "/test/tenants" => "test_tenants#create" if Rails.configuration.x.test_api
```

step は `setupResult` からテナントを取得してリクエストごとに送信するため、プログラムはそのテナントのデータだけを返します。

```ruby
def run(request:, setup_result:)
  answer = request.get("/todos", headers: { "x-tenant" => setup_result["tenant"] })
  { titles: answer.json.map { _1["title"] } }
end
```

```ts
async run({ request, setupResult }) {
  const answer = await request.get("/todos", { headers: { "x-tenant": setupResult.tenant } });
  return { titles: ((await answer.json()) as { title: string }[]).map((todo) => todo.title) };
}
```

`"url"` を宣言した system では、`runCommand`(gem では `Nukadoko.run_command`)はどこから呼んでも何も起動せず、例外を投げます。
`nuka check` は、本体でそれを呼び出している step を、何も実行する前に `steps-reach-command` の注記として報告します。
`nuka check --fail-on steps-reach-command` を指定すると、その注記でジョブが失敗します。
チームが手元のマシンで起動する system では、その environment で `stepsReach: "any"` を指定すれば制限を解除できます。
すべての規則は、[spec](spec.ja.md#steps-reachstep-が届く範囲) の「Steps reach(step が届く範囲)」に記載されています。

## 次に読むもの

- [scenario の実行](running.ja.md): 並行度、繰り返し実行、シャッフルした順序、environment、`--base`。
- [レポート](reports.ja.md): run サマリ、Allure の結果、cucumber-messages。
- [CI で nukadoko を実行する](ci.ja.md): すべての pull request で scenario を実行する方法。
  ブラウザを使うプロジェクトも含みます。
- [コマンド](commands.ja.md): すべての `nuka` コマンドとそのフラグ。
- [spec](spec.ja.md): プログラム、サービス、secret、record、`stepsReach` の全規則。
- [scenario と step を書く](writing-scenarios.ja.md): feature の行と claim の書き方。
- [Ruby エンジン](ruby/reference.ja.md) と [TypeScript エンジン](typescript/reference.ja.md): それぞれのエンジンの fixture とプログラムの詳細。

[English](web-app.md)
