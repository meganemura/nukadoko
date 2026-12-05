# scenario と step を書く

> 原文は writing-scenarios.md。
> 相違があれば原文が正。

このページは、feature ファイルと、その裏にある step の書き方を示します。
どちらのエンジンでも、両方を手で書く人のためのページです。
ページ全体を通して 2 つの小さなプロジェクトを使います。
CI はどちらも、両方のエンジンで実行します。

- **todo**: todo を追加し、一覧にし、完了にする HTTP API です。
  キャプチャ、テーブル、サーバを読む Then を示します。
- **tally**: CSV ファイルの金額をカテゴリごとに合計するコマンドラインのプログラムです。
  doc string、一時ディレクトリ、ある step から次の step へ渡る値を示します。

コードの例はどれも対になっています。
先に Ruby の step、次に TypeScript の step を置きます。
2 つの step は同じことをします。
本文ではコマンドを `nuka` と書きます。
プロジェクトは、自分のランチャーを通してそれを実行します。

<!-- engine: ruby -->
```sh
bundle exec nuka check
```

<!-- engine: typescript -->
```sh
npx nuka check
```

## 1 つの scenario に 1 つのふるまいを、頼んだ人の言葉で

feature ファイルは、1 つの feature の受け入れ基準を持ちます。
`Feature:` の下に、その基準を頼んだ人が書いたとおりに書きます。
次に、ふるまいごとに 1 つの scenario を、その人が読める言葉で書きます。

```gherkin
Feature: tally sums amounts per category

  Acceptance criteria (from the request):
  - Given a CSV of category,amount lines, tally prints one "category: total" line per category, sorted by name
  - --json prints the same totals as one JSON object
  - A file that cannot be read is an error with exit code 2
  - A line that is not category,amount is an error with exit code 3

  Scenario: a file that cannot be read
    Given an empty directory
    When I run tally with "missing.csv"
    Then it exits with 2
    And the error says "tally: cannot read missing.csv"
```

scenario が正しい理由でだけ失敗するように、次の規則に従います。

- **文は、使う人に見えることについて書きます。**
  `When I run tally with "missing.csv"` は、使う人がプログラムで何をするかを名指しし、プログラムの中でどう動くかは名指ししません。
  ハンドラ、テーブル、変数についての文は実装を名指しするので、実装が変わると文も変わります。
- **値はすべて行に書きます。**
  ファイル名、終了コード、メッセージは scenario の中にあるので、レビューする人は scenario が頼る値を 1 つずつ見られます。
  step のコードに隠れた値は、誰もレビューしない値です。
- **期待する値は、run からではなく基準から取ります。**
  プログラムを実行して、出力をそのまま貼らないでください。
  基準に例がないときは、書く前にその人に聞いてください。
- **失敗する道筋には、専用の scenario を書きます。**
  「読めないファイル」はそれだけで 1 つの scenario で、その Then は正確なメッセージを述べます。
- **どの scenario も何もないところから始めます。**
  1 回の run のすべての scenario は、同じプログラムと話します。
  todo を読む scenario は、その todo を自分で作ります。
- **Then の 1 行に claim を 1 つ書きます。**
  `Then it exits with 2` と `And the error says ...` は別の 2 行なので、失敗したときにはそのどちらか 1 つが名指しされます。

Scenario Outline は、`Examples` のテーブルの行ごとに 1 回実行されます。
名前に列を入れておくと(`Scenario Outline: greets <name>`)、[run サマリ](spec.ja.md#records) で行ごとに別の名前が付きます。
Background には、ファイルのすべての scenario が共有する Given を置き、それ以外は置きません。

## Given、When、Then

キーワードは、その行が何をするかを読む人に伝えます。

- **Given** は、すでに成り立っていることを用意します。
- **When** は、テストする操作です。
- **Then** は、操作のあとに人が見られることを述べます。

system とは、テスト対象のプログラムと、それが持つデータやファイルなどのすべてです。
Given や When の step は `run` の本体を持ちます。
本体は system に働きかけます。
本体は、あとの step が読める値を返します。

Then の step は `run` を持ちません。
代わりに **claim** を宣言します。
claim は、読む値、比べ方、期待する値の出どころを名指しします。
nukadoko がその 2 つの値を比べます。
system を読むために、Then の step は `observe` の本体を宣言します。
この本体は、claim が読む値を返します。
Then の step は、自分ではアサーションを実行しません。

次の When の step は todo を完了にし、サーバが答えたとおりの todo を返します。

```ruby
class CompleteTodo < Nukadoko::Step
  pattern "the todo titled {title:string} is completed"
  description "Find a todo by title and PATCH it to done: true"
  args { string :title, "The title of the todo to complete; must already exist" }
  returns do
    string :id, "The id of the todo that was completed"
    string :title, "Its title, as the server returned it"
    boolean :done, "true after the PATCH"
  end
  mutates true

  def run(request:, args:)
    match = request.get("/todos").json.find { _1["title"] == args.title }
    raise %(no todo titled "#{args.title}" to complete) unless match

    request.patch("/todos/#{match["id"]}", data: { done: true }).json
  end
end
```

```ts
import { defineStep, z } from "nukadoko";

export default defineStep({
  pattern: "the todo titled {title:string} is completed",
  description: "Find a todo by title and PATCH it to done: true",
  args: z.object({ title: z.string().describe("The title of the todo to complete; must already exist") }),
  returns: z.object({
    id: z.string().describe("The id of the todo that was completed"),
    title: z.string().describe("Its title, as the server returned it"),
    done: z.boolean().describe("true after the PATCH"),
  }),
  mutates: true,
  async run({ request }, args) {
    const listRes = await request.get("/todos");
    const todos = (await listRes.json()) as Array<{ id?: string; title?: string }>;
    const match = todos.find((todo) => todo.title === args.title);
    if (!match) {
      throw new Error(`no todo titled "${args.title}" to complete`);
    }
    const res = await request.patch(`/todos/${match.id}`, { data: { done: true } });
    return res.json();
  },
});
```

次の Then の step はタイトルの一覧を読み、行のタイトルがその中にあるという claim を述べます。

```ruby
class TodoListIncludes < Nukadoko::Step
  pattern "the todo list includes {title:string}"
  description "A todo with this title is present in GET /todos"
  args { string :title, "The title expected to be present" }
  claims [{ actual: "titles", compare: "has-item", expected: "title" }]

  def observe(request:, args:)
    { titles: request.get("/todos").json.map { _1["title"] } }
  end
end
```

```ts
import { defineStep, z } from "nukadoko";

export default defineStep({
  pattern: "the todo list includes {title:string}",
  description: "A todo with this title is present in GET /todos",
  args: z.object({ title: z.string().describe("The title expected to be present") }),
  async observe({ request }) {
    const res = await request.get("/todos");
    const todos = (await res.json()) as Array<{ title?: string }>;
    return { titles: todos.map((todo) => todo.title) };
  },
  claims: [{ actual: "titles", compare: "has-item", expected: "title" }],
});
```

行は pattern によって step に合います。
claim を持つ step に合うのは Then の行だけです。
規則の全体は spec の [キーワードの意味論](spec.ja.md#キーワードの意味論) にあり、間違った位置にある行についての所見は [nuka check](commands.ja.md#nuka-check) が示します。

操作によっては拒否されることがあります。
たとえば、短いパスワードでの登録です。
そういう操作の Given や When は、成否を返し、例外を出しません。
すると Then の行で、拒否されたことと、その理由について claim を述べられます。
[conformance/cases/workflow](https://github.com/meganemura/nukadoko/tree/main/conformance/cases/workflow) のサインアップのプロジェクトがこれをしています。

## キャプチャ、テーブル、doc string

行は、3 つのやり方で step に値を渡します。

**キャプチャ**は、pattern の中の `{key:type}` の部分です。
args のキー `key` を埋めます。
`{title:string}` は二重引用符か一重引用符で囲まれた値に合い、引用符は値に含まれません。
`{code:int}` は、`it exits with {code:int}` のように整数に合います。
`{state:word}` は、引用符のない 1 語に合います。
名前のない `{string}` は拒否されます。
キャプチャはどれもキーを名指しします。

**データテーブル**は行の下に置き、キャプチャも `from` も埋めない 1 つの args のキーを、行のリストとして埋めます。
(`from` は前の step から値を運びます。
[step の間で値を渡す](#step-の間で値を渡す) を見てください。)
テーブルの各行はセルのリストです。

```gherkin
  Scenario: Adding several todos at once
    Given the following todos are added
      | Water the plants |
      | Read a book      |
    Then the todo list includes "Water the plants"
    And the todo list includes "Read a book"
```

```ruby
class AddTodosFromTable < Nukadoko::Step
  pattern "the following todos are added"
  description "POST /todos once per table row and return the titles created"
  args { table :todos, "The data table's rows, one todo per row, the title in the first cell" }
  returns { strings :created, "The titles the server stored, in row order" }
  mutates true

  def run(request:, args:)
    { created: args.todos.map { |row| request.post("/todos", data: { title: row.first }).json["title"] } }
  end
end
```

```ts
import { defineStep, z } from "nukadoko";

export default defineStep({
  pattern: "the following todos are added",
  description: "POST /todos once per table row and return the titles created",
  args: z.object({
    todos: z
      .array(z.array(z.string()))
      .describe("The data table's rows, one todo per row, the title in the first cell"),
  }),
  returns: z.object({ created: z.array(z.string()).describe("The titles the server stored, in row order") }),
  mutates: true,
  async run({ request }, args) {
    const created: string[] = [];
    for (const row of args.todos) {
      const res = await request.post("/todos", { data: { title: row[0] } });
      const todo = (await res.json()) as { title?: string };
      created.push(todo.title as string);
    }
    return { created };
  },
});
```

**doc string** は、行の下の 2 つの `"""` の行にはさまれたテキストです。
キャプチャも `from` も埋めない 1 つの args のキーを、1 つの文字列として埋めます。
tally の Given は、doc string をファイルに書き込みます。

```gherkin
    Given a file "input.csv" with these lines
      """
      rent,100
      food,3
      food,2.5
      """
```

この step は `name` をキャプチャするので、doc string は `lines` を埋めます。
次が、その step の pattern、args、本体です(`returns` は `dir` と `bytes` を返すと宣言しています)。

```ruby
pattern "a file {name:string} with these lines"
args do
  string :name, "The file name, relative to the scratch directory"
  string :lines, "The file's contents, verbatim"
end

def run(scratch:, args:)
  dir = scratch.dir
  body = args.lines.end_with?("\n") ? args.lines : "#{args.lines}\n"
  File.write(File.join(dir, args.name), body)
  { dir: dir, bytes: body.bytesize }
end
```

```ts
pattern: "a file {name:string} with these lines",
args: z.object({
  name: z.string().describe("The file name, relative to the scratch directory"),
  lines: z.string().describe("The file's contents, verbatim"),
}),
run({ scratch }, { name, lines }) {
  const dir = scratch.dir();
  const body = lines.endsWith("\n") ? lines : lines + "\n";
  writeFileSync(join(dir, name), body);
  return { dir, bytes: Buffer.byteLength(body) };
},
```

`nuka check` は、pattern と args を両方向から照らし合わせます。
args のキーがないキャプチャはエラーで、行の何も埋めない必須の args のキーもエラーです。
キャプチャも `from` も埋めないキーを 2 つ以上持つ step の行の下にあるテーブルや doc string も、エラーです(`table-docstring-key-mismatch`)。
nukadoko には、それがどのキーを埋めるのか分からないからです。

## step の契約

step のフィールドは、その step の契約です。
ほかの人やツールは、step を実行せずに契約を読みます。

- **`pattern`**: その step が合う文です。
  同じ step の別の言い回しは `patterns` に入れ、どの言い回しも同じキーをキャプチャします。
- **`description`**: step が何をするかを 1 文で書きます。
- **`args`**: step が受け取る値の 1 つずつを、型と説明とともに書きます。
- **`returns`**: step があとの step に渡す値の 1 つずつを、型と説明とともに書きます。
  何も返さない step は省きます。
- **`mutates`**: あとの scenario が読む system を変える Given や When は、`mutates` を `true` と言います。
  書かなかったときの値もこれです。
  読むだけの Given や When、あるいは自分の一時ディレクトリにだけ書く Given や When は、`false` と言います。
  Then は `mutates` も `returns` も宣言しません。
  claim の step は読むだけだからです。

どのフィールドにも説明があるのは、語彙を読む人に見える step の部分が契約だけだからです。
次の scenario を書く人や、使い回せる step を探す agent は、step のファイルではなく `nuka steps` と `nuka describe` を読みます。
`nuka steps` は、各 step をその pattern、説明、claim とともに並べます。
`nuka describe <step>` は、1 つの step の契約の全体を、`args` と `returns` を JSON Schema にして出します。
出力は [nuka steps and nuka describe](commands.ja.md#nuka-steps-and-nuka-describe) を見てください。

新しい step を書く前に、語彙を読んでください。
基準が言っていることをすでに言っている step があれば、それを使います。

## Claims

claim は、nukadoko が Then の行のために行う 1 つの比較です。
次の部分からなります。

- **`actual`**: 読む値のパスです。
  最初の区切りは、`observe` が返すキー、`from` が埋めるキー([step の間で値を渡す](#step-の間で値を渡す) を参照)、または step が `files` や `events` で宣言するキーです(spec の [前の step が変えたファイル](spec.ja.md#前の-step-が変えたファイル) と [実行イベントの数についての claim](spec.ja.md#実行イベントの数についての-claim) を参照)。
- **`compare`**: 2 つの値の比べ方です。
  たとえば `equal` や `has-item` です。
- **`expected`**: 期待する値の出どころです。
  ふつうは、行が埋める args のキーです。
  つまり、キャプチャ、テーブル、doc string です。
- **`view`**: 比べる前に、実際の値をどう読むかです。
  たとえば `text` として、あるいは `lines` として読みます。
  そのあと `at` が 1 つの項目を選びます。

tally の Then は 3 つの claim を示します。
終了コードは、キャプチャ `code` と等しいです。
出力は、テキストとして読むと、doc string と等しいです。
stderr の最初の行は、キャプチャ `text` と等しいです。

```ruby
# exits_with.rb: "it exits with {code:int}"
claims [{ actual: "exitCode", compare: "equal", expected: "code" }]
# output_is.rb: "the output is", with a doc string
claims [{ actual: "stdout", view: "text", compare: "equal", expected: "expected" }]
# error_says.rb: "the error says {text:string}"
claims [{ actual: "stderr", view: "lines", at: "0", compare: "equal", expected: "text" }]
```

```ts
// exits-with.ts: "it exits with {code:int}"
claims: [{ actual: "exitCode", compare: "equal", expected: "code" }],
// output-is.ts: "the output is", with a doc string
claims: [{ actual: "stdout", view: "text", compare: "equal", expected: "expected" }],
// error-says.ts: "the error says {text:string}"
claims: [{ actual: "stderr", view: "lines", at: "0", compare: "equal", expected: "text" }],
```

`each` を持つ claim は、リストの項目を判定します。
todo の step `the todo titled {title:string} is marked {state:word}` がその 1 つを持ちます。
その `where` がキャプチャしたタイトルの todo を選び、その中の claim が、それぞれの `state` をキャプチャした状態と比べます。

claim が成り立たないと、失敗した step は両方の値と、それぞれの出どころを出します。
次は、tally の最初の scenario(`features/tally.feature` の 9 行目)の期待する出力で `rent: 100` を `rent: 101` に変えてから実行したものです。
どちらのエンジンも同じ行を出します。
run ごとに変わるのは、run の id と時間だけです。

```text
scenario 1/1  features/tally.feature:9  totals per category, sorted by name
  step 1/4  passed  0.0s  a file "input.csv" with these lines
  step 2/4  passed  0.1s  I run tally with "input.csv"
  step 3/4  passed  0.0s  it exits with 0
  step 4/4  failed  0.0s  the output is
      claim broken: "food: 5.5\nrent: 100" (from:run-tally@16.stdout as text) equal "food: 5.5\nrent: 101" (sentence:expected); first difference at line 2: actual "rent: 100", expected "rent: 101"
      record  .nukadoko/runs/run-20261203-234629-yxy8/steps/step-20261203-234629-w9sm
```

期待する値は行から来るので、feature ファイルを読む人には基準が見えます。
claim はリテラルの値を取ることもできます。
ただしそれは、pattern の固定の言葉がその値を述べているときだけです。
`the command exits 0` は `0` という claim を述べてよく、`the command succeeds` は述べてはいけません。
規則の全体、出どころの一覧、それぞれの compare は、spec の [Claims](spec.ja.md#claims) にあります。

## step の間で値を渡す

tally の When は、Given が作ったディレクトリでプログラムを実行します。
Then は、プログラムが出したものを読みます。
こうした値の 1 つずつを `from` が運びます。
`from` は、args のキー、前の step、その結果のキーを名指しします。
nukadoko は、step が実行される前に args のキーを埋めます。

When は `dir` を、2 つの Given のどちらかから読みます。
scenario の中で、そのちょうど 1 つが先に来なければなりません。
両方が先に来ると、`nuka check` がそれを報告します(spec の [step の連鎖](spec.ja.md#step-の連鎖) を参照)。
args のキー `dir` は、Given が返す `dir` のキーと同じ型を持ちます。
次が、それをする step の部分と、その本体です(`returns` は `exitCode`、`stdout`、`stderr` を返すと宣言しています)。

```ruby
pattern "I run tally with {argv:string}"
args do
  string :argv, "Arguments after `tally`, separated by spaces"
  field :dir, ACsvFileWith.returns[:dir]
end
from dir: [[ACsvFileWith, :dir], [AnEmptyDirectory, :dir]]

def run(args:) = Nukadoko.run_command("node", [File.expand_path("src/cli.ts"), *args.argv.split], cwd: args.dir)
```

```ts
pattern: "I run tally with {argv:string}",
args: z.object({
  argv: z.string().describe("Arguments after `tally`, separated by spaces"),
  dir: aCsvFileWith.returns.shape.dir,
}),
from: {
  dir: [[aCsvFileWith, "dir"], [anEmptyDirectory, "dir"]],
},
async run({}, { argv, dir }) {
  return await runCommand(process.execPath, [cli, ...argv.split(/\s+/).filter((part) => part !== "")], { cwd: dir });
},
```

本体が呼ぶコマンド実行のヘルパーは、終了コードと出力を返し、終了コードが 0 でなくても例外を出しません。
また、そのプロセスを step record に書き込みます。
step record とは、nukadoko が実行した step ごとに書く record です。

Then の `it exits with {code:int}` は、同じやり方で When から `exitCode` を読み、それをキャプチャと比べます。

```ruby
from exitCode: [RunTally, :exitCode]
```

```ts
from: {
  exitCode: [runTally, "exitCode"],
},
```

なぜ、2 つの step が共有する変数ではなく `from` なのでしょうか。
`from` が契約の一部だからです。
`nuka check` はそれを読み、値を作る step が先に来ていない scenario を、何も実行する前に見つけます。
step record は、それぞれの値がどの行から来たかを示します。
共有する変数は何も示さず、順番の間違いは scenario を実行したときにしか失敗しません。
同じ step が 1 つの scenario で 2 回実行されると、`from` はいちばん新しい結果を読みます。
そういう step を 1 つだけ実行するには、[nuka do](commands.ja.md#nuka-do) を見てください。

## step が求めることのできる Fixtures

fixture は、nukadoko が step に渡す値です。
step は、`run` や `observe` の引数として名前を挙げることで fixture を求めます。
上の todo の step が `request` を挙げているのがその例です。
nukadoko は step が挙げた fixture だけを作るので、ブラウザの fixture を挙げない step はブラウザを起動しません。

| 渡すもの | Ruby のキーワード | TypeScript の名前 |
|---|---|---|
| プログラムのベース URL を持つ HTTP クライアント | `request` | `request` |
| 新しいブラウザコンテキストの中のブラウザのページ | `page` | `page` |
| そのページのブラウザコンテキスト(2 つ目のタブのため) | `context` | `context` |
| 名前の付いた人のための、専用のブラウザコンテキストの中のページ | `page_as` | `pageAs` |
| scenario が終わると消される一時ディレクトリ | `scratch` | `scratch` |
| 設定された環境変数(読み取り専用) | `env` | `env` |
| 必須の変数 1 つ(ないときや空のときは例外を出す) | `require_env` | `requireEnv` |
| テスト対象のプログラムのベース URL(サービスが複数なら `main` の URL) | `base_url` | `baseURL` |
| 名前ごとの各サービスの URL([複数のサービス](web-app.md#several-services)を参照) | `services` | `services` |
| プログラムの `setup` が system ごとに 1 回返したもの([テスト API](web-app.md#a-test-api)を参照) | `setup_result` | `setupResult` |
| record の中の、step の名前付きの段階 | `section` | `section` |
| 関数が値を返すまでの、時間の上限つきの待ち | `poll` | `poll` |
| step record に添付する、自分のファイル | `evidence` | `evidence` |
| `from` で読み方を表せないときの、前の step の結果 | `result_of` | `resultOf` |
| この step の part の呼び出し([Parts、タグ、environment](#partsタグenvironment) を参照) | `call` | `call` |

fixture でない名前は、`nuka check` が報告します。
詳しくは spec の [Context API](spec.ja.md#context-api) にあります。
プロジェクトは、自分の fixture を config ファイルで足します。
[conformance/cases/workflow](https://github.com/meganemura/nukadoko/tree/main/conformance/cases/workflow) のサインアップのプロジェクトは、scenario ごとに新しい `store` を渡します。

<!-- engine: ruby -->
```ruby
require_relative "src/signup"

Nukadoko.fixture(:store) { |use| use.(Signup::Store.new) }
```

<!-- engine: typescript -->
```ts
import { defineConfig, defineFixtures } from "nukadoko";
import { createStore, type Store } from "./src/signup.ts";

export default defineConfig({
  fixtures: defineFixtures({
    store: async ({}, use) => { await use(createStore()); },
  }),
});

declare module "nukadoko" {
  interface StepFixtures {
    store: Store;
  }
}
```

`use` のあとのコードが後片付けです。
scenario が終わったときに、失敗したあとでも実行されます。
スコープと後片付けは、[Fixtures(Ruby)](ruby/reference.ja.md#fixtures) と [Fixtures(TypeScript)](typescript/reference.ja.md#fixtures) にあります。

## Parts、タグ、environment

step は、ほかの step を自分の **part** として呼べます。
それらを `parts` に並べ、1 つずつ `call` の fixture を通して実行します。
nukadoko は、呼び出しごとに args と結果を検査し、呼び出しのそれぞれを呼んだ step の record に書きます。
2 つ目の scenario が、ある step の半分だけを必要とするときに part を使います。
step は自分の pattern を保つので、feature ファイルは変わりません。
spec の [Parts](spec.ja.md#parts) と、[Ruby](ruby/reference.ja.md#parts) と [TypeScript](typescript/reference.ja.md#parts) のリファレンスの Parts の節を見てください。

scenario の上の `@smoke` のようなタグで、scenario を選べます。
`nuka run --tag @smoke` はそのタグの付いた scenario だけを実行し、`--tag "not @smoke"` はそれ以外を実行します。

`@with:<condition>` と `@without:<condition>` のタグは、feature flag のような、プログラムのスイッチを名指しします。
config の `program` の environment が、自分が実行するときの condition を宣言します。
`--env` のない `nuka run` は、`defaultEnvironments` が名指す environment を実行し、それがなければ `conditions` を宣言している environment をそれぞれ実行します。
`--env <name>` は 1 つを選びます。
タグがそれぞれの environment で scenario をどうするかは、spec の [Environment](spec.ja.md#environment) と [断定](spec.ja.md#断定) にあります。
config がプログラムをどう起動するかは [テスト対象のプログラム](web-app.ja.md#テスト対象のプログラム) が示します。
[CI のガイド](ci.ja.md#チームがその上に足すもの) は、スイッチの両側を 1 つの CI の job で示します。

## nuka check が見つける間違い

`nuka check` は、feature ファイルと step のファイルを読みます。
何かを実行する前に、間違いを 1 つずつ報告します。
`nuka run` は最初に同じチェックを行い、エラーを見つけると始まりません。
[nuka check](commands.ja.md#nuka-check) は実例を示し、`nuka check --codes` はすべての所見コードを並べます。

---

English: [writing-scenarios.md](writing-scenarios.md)
