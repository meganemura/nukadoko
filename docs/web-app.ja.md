# Web アプリをテストする

> 原文は web-app.md。

[チュートリアル](tutorial.ja.md) はコマンドラインのプログラムをテストします。
このページは、サーバであるプログラムのためのものです。
HTTP API、ブラウザの中のページ、Rails アプリがそれにあたります。
nukadoko がサーバをどう起動するか、step がどうやってサーバに届くか、各 step record が何を残すかを示します。
step と config の組はどれも、両方のエンジンで実行しました。
Rails の節は Ruby エンジンだけを使います。

## テスト対象のプログラム

このページのテスト対象のプログラムは、小さな todo の API、[typescript/examples/todo/app/server.ts](https://github.com/meganemura/nukadoko/blob/main/typescript/examples/todo/app/server.ts) です。
todo をメモリに持ち、`--port` が指定するポートで待ち受けます。
ほかのルートもありますが、`GET /todos`、`POST /todos`、`GET /todos/<id>`、`PATCH /todos/<id>` に答えます。
また、リクエストごとに 1 行を書きます。
その行は `traceparent` ヘッダで始まります。
これは、step が送る各リクエストに nukadoko が付ける trace id です。

<!-- engine: neither -->
```ts
  return createServer(async (req, res) => {
    console.log(`[${req.headers.traceparent ?? "-"}] ${req.method} ${req.url}`);
```

config の `program` は関数です。
この関数は、プログラムをどう起動するかを nukadoko に伝える表を返します。
ここでのプログラムは、プロジェクトの中の `app/server.ts` です。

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

system は、run が起動するプログラムの 1 つの複製で、自分のポートと自分のディレクトリを持ちます。
run は system を 1 つ起動するか、config の `environments` が挙げる environment ごとに 1 つずつ起動します([System](spec.ja.md#system))。
nukadoko は system ごとに次の手順を踏みます。

1. 空いているポートを見つけ、コマンドの `{port}` の場所に入れます。
2. コマンドを起動します。
   コマンドは空白で分割され、シェルを通さずに動きます。
   シェルが要るコマンドは `["sh", "-c", "..."]` と書きます。
3. 答えが 2xx になるまで `ready` に `GET` を送ります。
   既定は `/` です。
   このプログラムは `/` に 404 を返すので、config は `/todos` を指定しています。
4. scenario を実行します。
   どの step も同じプログラムに届きます。
5. プログラムと、プログラムが起動したプロセスを止めます。

ポートを環境変数から読むプログラムは、`program` の `env` フィールドでポートを受け取ります。
たとえば `env: { PORT: "{port}" }` です。
このフィールドの名前と形は、両方のエンジンで同じです。
nukadoko は、プログラムが求めない変数を何も設定しません。
`nuka run` は URL とプログラムのログを stderr に出します。

```text
system default: serve started: node app/server.ts --port 37139, waiting for http://localhost:37139/todos
system default: serve 0.1s, http://localhost:37139  (log .nukadoko/runs/run-20261203-235017-2z3j/systems/default/main/program.log)
```

`program.log` は、プログラムが出力したものを持ちます。
`ready` が答える前に終了したプログラムは、`program-start-failed` とそのログの末尾で run を失敗させます。
ステージングのデプロイのように nukadoko が起動しないプログラムには、`serve` の代わりに `url` を使います。
[spec](spec.ja.md#テスト対象のプログラム) の「テスト対象のプログラム」に、すべてのフィールド、持ち時間、プレースホルダーがあります。

## リクエストを送る step

`request` fixture は、プログラムにリクエストを送ります。
パスはプログラムの URL につながります。
その URL は `baseURL` fixture が持っています(Ruby では `base_url` で、`baseURL` も受け付けます)。
この step は `todo` の conformance case のものです。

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

TypeScript では、`request` は Playwright 自身の `APIRequestContext` です。
なので、プロジェクトには `playwright` パッケージが要りますが、ブラウザは要りません([ブラウザをインストールする](#ブラウザをインストールする))。
Ruby では、`request` は `Net::HTTP` を使うので、ほかに何も要りません。

step record は `http.jsonl` を残します。
リクエストごとに 1 行で、その行はリクエストの本文とレスポンスの本文を持ちます。

```json
{"method":"POST","url":"http://localhost:37139/todos","declared_url":"/todos","status":201,"duration_ms":5,"via":"request","traceparent":"00-1d8d9d3a57209c5506c4e9241e3497db-e7cefde795943ba6-01","traceparent_sent_to":["http://localhost:37139"],"request_body":{"text":"{\"title\":\"Walk the dog\"}","bytes":24},"response_body":{"text":"{\"id\":\"d6590efc-47bf-43ae-87da-c24b8beb7a4e\",\"title\":\"Walk the dog\",\"done\":false}","bytes":81}}
```

step record は `program-log.main.txt` も残します。
これは `program.log` の行のうち、この step の trace id を持つ行です。
`main` は、プログラムの 1 つだけのサービスの名前です。
ここでは `[00-1d8d9d3a57209c5506c4e9241e3497db-e7cefde795943ba6-01] POST /todos` です。

[`nuka scaffold`](commands.ja.md#nuka-scaffold) に `--request "<METHOD> <path>"` を付けると、リクエストを 1 つ送って `status` と `body` を返す step を、プロジェクトのエンジンの言語で書きます。
パスの中の `{key}` は、args のそのキーの値になります。
`--body <key>` は、args のキーをリクエストの本文として送ります。
scaffold が doc string を見られるように、feature の行を先に書きます。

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

`--from post-todo.status` は、Then の step の args のキーを、`post-todo` が返す `status` で埋めます。
scenario は何も直さずに通ります。
scaffold した step は、mutate すると宣言します。
HTTP メソッドは書き込みの証明ではないので、何も変えないリクエストでは `mutates` を false にします。

step は、言語自身の HTTP クライアントでプログラムを呼ぶこともできます。
Ruby では `Net::HTTP`、TypeScript では `fetch` です。
nukadoko はこれらの呼び出しも `http.jsonl` に記録し、`via` を `net/http` か `fetch` にします。
この step は `http-api` の conformance case のもので、そのプログラムは `/items` で item の一覧を返します。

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

空のディレクトリから、小さなサーバ、scaffold のコマンド、`fetch` を呼ぶ step で同じループをたどる手順は、ガイドの [An HTTP API](guide.ja.md#an-http-api) と [Calling the program with fetch](guide.ja.md#calling-the-program-with-fetch) にあります。

## ブラウザをインストールする

`page` を使う step には、Node の `playwright` パッケージとブラウザが要ります。
`request` を使う TypeScript の step には、パッケージは要りますが、ブラウザは要りません。
2 つのエンジンは、これらを違う方法でインストールします。

TypeScript のプロジェクトでは、nukadoko がテストに使っている版の `playwright` パッケージを足し、Chromium をインストールします。

<!-- engine: typescript -->
```sh
npm install -D -E playwright@1.63.0
npx playwright install chromium
```

パッケージがないと、`nuka check` はそれが要る行ごとに `playwright-missing` を報告し、インストールのコマンドを出します。

Ruby のプロジェクトにも、Node(この Playwright には 20 以降)と同じ Node のパッケージが要ります。
gem は、依存先の `playwright-ruby-client` を通してブラウザを操作します。
そのクライアントは、Node のパッケージのドライバを起動します。
既定では `npx playwright` で起動します。
`package.json` のないプロジェクトでは、`npm install` がそれを書きます。

<!-- engine: ruby -->
```sh
npm install -D -E playwright@1.63.0
npx playwright install chromium
```

Ruby では、`nuka check` はパッケージがないことを見つけません。
そのとき `npx` は別の版の Playwright を動かすので、ページの step はどれも実行時に失敗します。
エラーはたとえば `Executable doesn't exist at .../chromium_headless_shell-1255/...` です。
`PLAYWRIGHT_CLI` は、別のチェックアウトの `node_modules/.bin/playwright` のような、別のドライバのコマンドを指定します。
ブラウザの起動オプションは、config の `browser:` に書きます([Ruby エンジン](ruby/reference.ja.md#設定))。

## ページを操作する step

`page` fixture は、プログラムの URL をベース URL に持つ Playwright のページです。
これらの step は `shopping-list` の conformance case のもので、フォームから item を一覧に足すページです。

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

scenario ごとに新しい browser context ができ、その step はすべて 1 つのページを共有します。
ページの step は、step record にもっと多くを残します。

- `trace.zip`: step の Playwright の trace です。
  `npx playwright show-trace` で開きます。
- `http.jsonl`: ページがプログラムに送ったリクエストです。
  `via` は `page` です。
- `judged/page.png` と `judged/page.aria.yml`: Then の step のためのもので、step が [claim](writing-scenarios.ja.md#claims) のために読んだときのページです。

scenario は `final.png` も残します。
これは scenario が終わったときのページのスクリーンショットです。
[spec](spec.ja.md#records) の「Records」に、各フィールドがあります。

config の `browser` が別のことを言わないかぎり、ブラウザは headless で動きます。
それを見守るには、`nuka run` に `--headed` を渡します。
[`--step`](commands.ja.md#nuka-step) での walk では、walk を始めるときに渡してください。
walk はあとからウィンドウを開けず、新しい walk は書き込む step をもう一度実行します。

## secret と env file

config の `envFiles` は、読み込む env file を指定します。
たとえば `envFiles: [".env"]` です。
キーは両方のエンジンで `envFiles` です。
ここでは `.env` が 1 行を持ち、git はこのファイルを追跡しません。

```text
API_KEY=sekrit123
```

step は `requireEnv`(Ruby では `require_env`)で値を読みます。
キーがないか空のとき、これは step を失敗させます。
この step は redact の様子を見せるだけです。
todo のプログラムはクエリを無視します。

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

nukadoko は、各 env file の git の状態から、どの値が secret かを見つけます。
step record の `record.json` と `http.jsonl` では、secret を `{{secret.NAME}}` と書きます。
そして `record.json` は、そのキーを `required_env` に挙げます。

```json
{"method":"GET","url":"http://localhost:45645/todos?api_key={{secret.API_KEY}}","declared_url":"/todos?api_key={{secret.API_KEY}}","status":200,"duration_ms":23,"via":"request","traceparent":"00-7609ab4138ca8597787f0c2f06592ef2-a63b8810c7992935-01","traceparent_sent_to":["http://localhost:45645"],"response_body":{"text":"[]","bytes":2}}
```

env file は step の secret を持つので、プログラムはそれを受け取りません([env](spec.ja.md#env))。
プログラムに値を渡すには、`program` の `env` フィールドに書きます。
[spec](spec.ja.md#environmentsecret) の「Environment、secret」に、ファイルごとの規則と、redact の形ごとの規則があります。

### プログラムが発行する token

セッションキーや OAuth のアクセストークンのように、scenario の実行中にプログラムが渡す token は、どの env file にもないので、ここまでの仕組みでは redact されません。
token を得た step は、それを `secret`(TypeScript では `nukadoko` からの import、Ruby では `Nukadoko.secret`)で登録します。
`secret` は値をそのまま返します。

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

その呼び出しから後は、run のどのファイルもその値を `{{secret.SESSION_KEY}}` と書き、stderr も同じです。
step 自身の http.jsonl は record を書くときにもう一度 redact されるので、キーを運んだレスポンスも token を持ちます。

```json
{"method":"POST","url":"http://localhost:33849/session","declared_url":"/session","status":200,"duration_ms":97,"via":"request","traceparent":"00-635c6505af9ec0b15ced668e5cb55ab0-3b1d0d8eff1b5354-01","traceparent_sent_to":["http://localhost:33849"],"response_body":{"text":"{\"session\":{\"key\":\"{{secret.SESSION_KEY}}\"},\"expires_in\":3600}","bytes":63},"service":"main"}
```

いつも同じ名前のフィールドで来る token には、step のコードはいりません。
config の `secrets.redactFields` は JSON のキーとフォームのフィールドを名指しし、リクエストかレスポンスの本文にあるそれぞれの文字列の値は `{{secret.field:NAME}}` として secret に加わります。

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
始めるなら `access_token`、`refresh_token`、`id_token`、`client_secret`、`password` がよいでしょう。
token が存在する前に前の step が書いたファイルは、書き直しません。

## run ごとに新しいデータ

run のたびに、プログラムは新しい system で、自分のディレクトリ `{dir}` を持って起動し直します。
データは run ごとに新しくなります。
scenario ごとではありません。
`program` のあと 3 つのフィールドが、データを準備します。

- `build`: run ごとに 1 回、どの system も起動する前に動くコマンドです。
- `prepare`: system ごとに 1 回、その env で動くコマンドです。
  `{dir}` へのデータベースのマイグレーションなどです。
- `setup`: `ready` が答えたあと、最初の scenario の前に、system(`url`、`port`、`dir`、`env` など)を受け取る関数です。

この `setup` は todo を 1 つ足すので、最初の scenario はそれを見つけます。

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

system のすべての scenario は同じプログラムに届きます。
なので、ある scenario が書いた状態は次の scenario まで残ります。
状態を読む scenario は、先にその状態を作り、自分が作ったものにだけ claim を置きます。
[spec](spec.ja.md#テスト対象のプログラム) の「テスト対象のプログラム」に、各段階とその持ち時間があります。

## Rails アプリでは

この節は Ruby エンジンを使います。
`program` のフィールドは、TypeScript の config でも同じです。
Gemfile の test グループに gem を足し、`nuka init` を実行します。
`Rakefile` に `scenarios` タスクがないとき、`init` はそれを足します。

<!-- engine: ruby -->
```ruby
gem "nukadoko", group: :test
```

```sh
bundle install
bundle exec nuka init
```

プログラムは、test 環境で Rails のサーバを起動します。
system ごとに、自分のディレクトリに新しい SQLite のデータベースができます。
`prepare` は、サーバが起動する前にスキーマを作ります。
`/up` は、新しい Rails アプリのヘルスチェックです。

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

step は、コントローラが期待するものを送ります。
たとえば `request.post("/todos", data: { todo: { title: args.title } })` です。
`bundle exec rake scenarios` は、実行するコマンドを出し、続けて run を出します。

```text
bundle exec nuka run
system default: prepare started: bin/rails db:prepare
system default: serve started: bin/rails server -p 38195, waiting for http://localhost:38195/up
system default: prepare 1.3s, serve 1.6s, http://localhost:38195  (log .nukadoko/runs/run-20261204-001418-pufs/systems/default/main/program.log)
scenario 1/1  features/todos.feature:3  an added todo is in the list
  step 1/2  passed  0.1s  a todo titled "Buy milk" is added
  step 2/2  passed  0.1s  the todo list includes "Buy milk"
```

test 環境では、Rails はリクエストのログを `program.log` ではなく `log/test.log` に書きます。
`bin/rails server` に `-d` フラグを付けないでください。
付けると、コマンドは `ready` が答える前に終了し、system は `program-start-failed` で失敗し、サーバは run のあともバックグラウンドに残ります。

## 複数のサービス

プログラムは、billing のサービスを呼ぶ shop のように、2 つ以上のサーバでもかまいません。
`services` はそれぞれを、自分の `serve`、`env` などのフィールドと、コマンドが動くディレクトリ `root` とともに名指します。
`primary` は、step が `page`、`request`、`baseURL` で届くサービスを名指します。
どのポートもサービスが起動する前に決まるので、`{service.<name>.url}` はあるサービスにもう一方のアドレスを渡します:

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

step は、primary 以外のサービスに `services` fixture を通して名前で届き、自分では URL を書きません:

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

そのため、`nuka run` は両方のサービスを起動し、`nuka run --env staging` は同じ scenario と step を、何も起動せずに配備されたサービスに対して走らせます。
各サービスは `systems/<environment>/<service>/` の下に自分の `program.log` を持ちます。
各 step record は、それぞれのうち自分の trace id を持つ行を `program-log.<service>.txt` に残します。
shop が `traceparent` ごと billing へ渡したリクエストは、billing のログでもその step のものです。
隣に置いた clone を指す `../billing` のように、リポジトリの外の `root` はチェックアウトです。
`nuka run --base` はそれを head の system と base の system のために 1 回だけ build し、run のサマリーはそれが持っていたコミットを名指します。
[spec](spec.ja.md#サービス) の「サービス」に、すべての規則があります。

## テスト API

nukadoko が起動する system ではプログラムのコマンドラインが手元にあるので、step は `bin/rails runner` でデータを用意できます。
配備された environment ではそれができません。
scenario を走らせるマシンの上には、プログラムは何もないからです。
1 つのスイートが両方で動く必要があるので、`stepsReach: "url"` を宣言して、step はプログラムの URL だけに届くようにします:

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

`setup` は system ごとに 1 回、`ready` が答えたあと、最初の scenario の前に実行され、返したものは `setupResult` fixture としてすべての step に届きます。
こうして 1 つの system が 1 つのテストのテナントになるので、同じ staging の environment に対する 2 つの run が互いのデータを読むことはありません。

コマンドラインがしていたことは、プログラムが受け持ちます。
テナントを作り、そのデータを用意し、そのフラグを切り替える小さな API を、test と staging のビルドだけに載せ、ほかのどこにも載せません。

<!-- engine: neither -->
```ruby
# config/routes.rb
post "/test/tenants" => "test_tenants#create" if Rails.configuration.x.test_api
```

step はテナントを `setupResult` から読み、リクエストごとに送るので、プログラムはそのテナントだけについて答えます:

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

`"url"` を宣言した system では、`runCommand`(gem では `Nukadoko.run_command`)はどこで呼んでも何も起動せず、代わりに例外を投げます。
`nuka check` は、body がそれを呼ぶ step を、何も実行する前に `steps-reach-command` の注記として報告します。
`nuka check --fail-on steps-reach-command` は、その注記でジョブを失敗させます。
チームが自分のマシンで起動する system のために、environment が `stepsReach: "any"` で扉をもう一度開けられます。
[spec](spec.ja.md#steps-reachstep-が届く範囲) の「Steps reach(step が届く範囲)」に、すべての規則があります。

## 次に読むもの

- [CI で nukadoko を実行する](ci.ja.md): すべての pull request で scenario をどう走らせるか。
  ブラウザを使うプロジェクトも含みます。
- [コマンド](commands.ja.md): すべての `nuka` コマンドとそのオプション。
- [scenario と step を書く](writing-scenarios.ja.md): feature の行と claim をどう言い表すか。
- [Ruby エンジン](ruby/reference.ja.md) と [TypeScript エンジン](typescript/reference.ja.md): それぞれのエンジンの fixture とプログラム。

[English](web-app.md)
