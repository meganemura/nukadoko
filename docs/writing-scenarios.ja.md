# scenario と step を書く

> 原文は writing-scenarios.md。
> 相違があれば原文が正。

このページでは、feature ファイルと各行に対応する step を自分で書く方法を説明します。
どちらのエンジンでも同じ手順を使えます。
ページ全体を通して 2 つの小さなプロジェクトを使います。
CI では両プロジェクトをそれぞれ両方のエンジンで実行します。

- **todo**: todo を追加、一覧取得、完了にする HTTP API です。
  キャプチャ、テーブル、サーバを読み取る Then の例を示します。
- **tally**: CSV ファイルの金額をカテゴリごとに合計するコマンドラインのプログラムです。
  doc string、一時ディレクトリ、step 間で値を受け渡す例を示します。

各コード例には、同じ処理を行う step を Ruby、TypeScript の順に掲載しています。
本文ではコマンドを `nuka` と表記します。
実行時にはプロジェクトのランチャーを使ってください。

<!-- engine: ruby -->
```sh
bundle exec nuka check
```

<!-- engine: typescript -->
```sh
npx nuka check
```

## 1 つの scenario に 1 つのふるまいを、頼んだ人の言葉で

feature ファイルには、1 つの feature の受け入れ基準を記述します。
`Feature:` の下に、その基準を頼んだ人が書いたとおりに記載します。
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

scenario が本来意図した理由でだけ失敗するように、次の規則に従います。

- **文は、利用者に見えることについて書きます。**
  `When I run tally with "missing.csv"` は、利用者がプログラムに対して何を行うかを表しており、内部の動作には言及しません。
  ハンドラ、テーブル、変数についての文は実装を指しているため、実装が変わると文も変わってしまいます。
- **値はすべて行に書きます。**
  ファイル名、終了コード、メッセージが scenario の行に書かれているため、レビューする人は scenario が依存する値を 1 つずつ確認できます。
  step のコードに隠れた値は、誰にもレビューされません。
- **期待する値は、run からではなく基準から取ります。**
  プログラムを実行した出力をそのまま貼り付けないでください。
  受け入れ基準に具体例がないときは、書く前に頼んだ人へ確認してください。
- **失敗するケースには、専用の scenario を書きます。**
  「読めないファイル」を独立した 1 つの scenario とし、その Then で正確なメッセージを記述します。
- **どの scenario も何もない状態から始めます。**
  1 回の run に含まれるすべての scenario は、同じプログラムに対して実行されます。
  todo を読み取る scenario は、その todo を自身で作成します。
- **Then の 1 行に claim を 1 つ書きます。**
  `Then it exits with 2` と `And the error says ...` を別の行に分けておけば、失敗したときにはそのどちらか 1 つが示されます。

Scenario Outline は、`Examples` のテーブルの行ごとに 1 回実行されます。
名前に列名を含めておくと(`Scenario Outline: greets <name>`)、[run サマリ](spec.ja.md#records) で行ごとに個別の名前が表示されます。
Background には、そのファイル内のすべての scenario で共有する Given だけを書きます。

## Given、When、Then

キーワードは、その行が何をするかを読む人に伝えます。

- **Given** は、前提としてすでに成り立っている状態を用意します。
- **When** は、テストする操作です。
- **Then** は、操作のあとに確認できる結果を述べます。

system とは、テスト対象のプログラムと、それに付随するデータやファイルなどのすべてを指します。
Given や When の step には `run` の本体を記述します。
本体は system に働きかけます。
そして、後続の step が読み取れる値を返します。

Then の step には `run` はありません。
代わりに **claim** を宣言します。
claim では、読み取る値、比較方法、期待する値の出所を指定します。
nukadoko がその 2 つの値を比較します。
system を読み取るために、Then の step では `observe` の本体を宣言します。
この本体は、claim が比較対象として読み取る値を返します。
Then の step 自身はアサーションを実行しません。

次の When の step は todo を完了状態にし、サーバが返したとおりの todo を返します。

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

次の Then の step はタイトルの一覧を読み取り、行で指定したタイトルがその中に含まれるという claim を宣言します。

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

feature ファイルの行は pattern によって step に一致します。
claim を宣言した step に結び付けられるのは Then の行だけです。
規則の全体は spec の [キーワードの意味論](spec.ja.md#キーワードの意味論) を参照してください。
誤った位置に書かれた行に対する所見の例は [nuka check](commands.ja.md#nuka-check) にあります。

操作によっては拒否されることがあります。
たとえば、短いパスワードでの登録です。
こうした操作の Given や When では、例外を投げずに成否を返します。
そうすることで、Then の行で拒否された事実とその理由に対する claim を宣言できます。
[conformance/cases/workflow](https://github.com/meganemura/nukadoko/tree/main/conformance/cases/workflow) のサインアップのプロジェクトがこの方式を使っています。

## キャプチャ、テーブル、doc string

feature ファイルの行から step へ値を渡す方法は 3 つあります。

**キャプチャ**は、pattern 内の `{key:type}` という部分です。
これにより、args のキー `key` が埋まります。
`{title:string}` は二重引用符または一重引用符で囲まれた値に一致し、引用符は値に含まれません。
`{code:int}` は、`it exits with {code:int}` のように整数に一致します。
`{state:word}` は、引用符のない 1 語に一致します。
名前のない `{string}` は拒否されます。
すべてのキャプチャがキー名を指定します。

**データテーブル**は行の下に記述し、キャプチャでも `from` でも埋められない 1 つの args のキーを行のリストとして埋めます。
`from` は前の step から値を引き継ぎます([step の間で値を渡す](#step-の間で値を渡す) を参照)。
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

**doc string** は、行の下で 2 つの `"""` 行に挟まれたテキストです。
キャプチャでも `from` でも埋められない 1 つの args のキーを、単一の文字列として埋めます。
tally の Given は、doc string をファイルに書き込みます。

```gherkin
    Given a file "input.csv" with these lines
      """
      rent,100
      food,3
      food,2.5
      """
```

この step は `name` をキャプチャするため、doc string が `lines` を埋めます。
次はこの step の pattern、args、本体です(`returns` では `dir` と `bytes` を返すよう宣言しています)。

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
対応する args のキーがないキャプチャはエラーになり、行のどの要素からも埋められない必須の args のキーもエラーになります。
キャプチャでも `from` でも埋められないキーが 2 つ以上ある step の行の下に、テーブルや doc string を書いた場合もエラーです(`table-docstring-key-mismatch`)。
どのキーを埋めればよいか nukadoko が判別できないためです。

## step の契約

step のフィールドは、その step の契約です。
ほかの人やツールは、step を実行せずにこの契約を読み取ります。

- **`pattern`**: その step に一致する文です。
  同じ step に別の言い回しを用意する場合は `patterns` に列挙し、すべての言い回しで同じキーをキャプチャします。
- **`description`**: step が何をするかを 1 文で書きます。
- **`args`**: step が受け取る各値を、型と説明とともに定義します。
- **`returns`**: 後続の step に渡す各値を、型と説明とともに定義します。
  何も返さない step では省略します。
- **`mutates`**: 後続の scenario が読み取る system を変更する Given や When では、`mutates` に `true` を指定します。
  省略時の既定値も `true` です。
  読み取り専用の Given や When、あるいは自身の一時ディレクトリにのみ書き込む Given や When では、`false` を指定します。
  Then は `mutates` も `returns` も宣言しません。
  claim を扱う step は読み取り専用だからです。

すべてのフィールドに説明を付ける理由は、語彙を参照する側に見える step の情報が契約だけだからです。
次の scenario を書く人や、再利用できる step を探す agent は、step ファイルではなく `nuka steps` と `nuka describe` の出力を読みます。
`nuka steps` は、各 step の pattern、説明、claim を一覧表示します。
`nuka describe <step>` は、1 つの step の契約全体を出力し、`args` と `returns` は JSON Schema 形式で表示します。
出力例は [nuka steps and nuka describe](commands.ja.md#nuka-steps-and-nuka-describe) を参照してください。

新しい step を書く前に、まず既存の語彙を確認してください。
受け入れ基準の内容をすでに表している step があれば、その step を再利用してください。

## Claims

claim は、Then の行に対して nukadoko が行う 1 つの比較です。
claim は次の要素で構成されます。

- **`actual`**: 読み取る値のパスです。
  最初の区切りは、`observe` が返すキー、`from` が埋めるキー([step の間で値を渡す](#step-の間で値を渡す) を参照)、または step が `files` や `events` で宣言するキーです(spec の [前の step が変えたファイル](spec.ja.md#前の-step-が変えたファイル) と [実行イベントの数についての claim](spec.ja.md#実行イベントの数についての-claim) を参照)。
- **`compare`**: 2 つの値の比較方法です。
  たとえば `equal` や `has-item` です。
- **`expected`**: 期待する値の出所です。
  通常は、行によって埋められる args のキーを指定します。
  具体的には、キャプチャ、テーブル、doc string です。
- **`view`**: 比較の前に、実際の値をどのように解釈するかです。
  たとえば `text` や `lines` として読み取ります。
  さらに `at` を使うと、その中の 1 項目を選択できます。

tally の Then では、3 つの claim の例を示します。
それぞれ、終了コードはキャプチャ `code` と等しいこと、出力をテキストとして読むと doc string と等しいこと、stderr の最初の行はキャプチャ `text` と等しいことを表しています。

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

`each` を指定した claim は、リストの各項目を判定します。
todo の step `the todo titled {title:string} is marked {state:word}` はその一例です。
`where` でキャプチャしたタイトルの todo を絞り込み、内部の claim でそれぞれの `state` をキャプチャした状態と比較します。

claim が成り立たない場合、失敗した step には実際の値と期待値の両方、およびそれぞれの出所が表示されます。
次は、tally の最初の scenario(`features/tally.feature` の 9 行目)で、期待する出力の `rent: 100` を `rent: 101` に書き換えて実行した結果です。
どちらのエンジンでも同じ内容が出力されます。
実行ごとに異なるのは、run の ID と実行時間だけです。

```text
scenario 1/1  features/tally.feature:9  totals per category, sorted by name
  step 1/4  passed  0.0s  a file "input.csv" with these lines
  step 2/4  passed  0.1s  I run tally with "input.csv"
  step 3/4  passed  0.0s  it exits with 0
  step 4/4  failed  0.0s  the output is
      claim broken: "food: 5.5\nrent: 100" (from:run-tally@16.stdout as text) equal "food: 5.5\nrent: 101" (sentence:expected); first difference at line 2: actual "rent: 100", expected "rent: 101"
      record  .nukadoko/runs/run-20261203-234629-yxy8/steps/step-20261203-234629-w9sm
```

期待値は feature ファイルの行から渡されるため、読む人に受け入れ基準がそのまま見えます。
claim にリテラル値を指定することもできます。
ただし、pattern の固定の語句にその値が明示されている場合に限ります。
`the command exits 0` であれば `0` を claim できますが、`the command succeeds` では claim できません。
規則の全体、出所の一覧、各 compare の詳細は、spec の [Claims](spec.ja.md#claims) を参照してください。

## step の間で値を渡す

tally の When は、Given が作成したディレクトリでプログラムを実行します。
Then は、プログラムの出力を読み取ります。
こうした値はそれぞれ `from` で受け渡します。
`from` には、args のキー、先行する step、その結果のキーを指定します。
nukadoko は step の実行前にその args のキーを埋めます。

この When は `dir` を 2 つの Given のどちらかから受け取ります。
scenario の中で、そのうちちょうど 1 つが先に実行されている必要があります。
両方が先に実行されている場合、`nuka check` がそれを報告します(spec の [step の連鎖](spec.ja.md#step-の連鎖) を参照)。
args のキー `dir` は、Given が返す `dir` のキーと同じ型です。
次は該当部分の定義と本体です(`returns` では `exitCode`、`stdout`、`stderr` を返すよう宣言しています)。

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

本体が呼び出すコマンド実行ヘルパーは、終了コードが 0 でなくても例外を投げず、終了コードと出力を返します。
また、実行したプロセスの情報を step record に記録します。
step record とは、実行した step ごとに nukadoko が記録する record です。

Then の `it exits with {code:int}` も同じ方法で When から `exitCode` を受け取り、キャプチャの値と比較します。

```ruby
from exitCode: [RunTally, :exitCode]
```

```ts
from: {
  exitCode: [runTally, "exitCode"],
},
```

step 間で変数を共有せず `from` を使うのはなぜでしょうか。
`from` が step の契約の一部になっているからです。
`nuka check` は `from` の定義を読み取り、値を生成する step が先に置かれていない scenario を実行前に検出します。
step record には、各値がどの行に由来するかが記録されます。
共有変数を使うとこうした由来は残らず、実行順の誤りも scenario を実際に動かすまで見つかりません。
1 つの scenario 内で同じ step が 2 回実行された場合、`from` は最新の結果を読み取ります。
このような step を単体で実行する方法は [nuka do](commands.ja.md#nuka-do) を参照してください。

## step が求めることのできる Fixtures

fixture は、nukadoko が step に渡す値です。
step は、`run` や `observe` の引数として名前を挙げることで fixture を求めます。
上の todo の step が `request` を挙げているのがその例です。
nukadoko は step が指定した fixture だけを構築するため、ブラウザ関連の fixture を使わない step ではブラウザを起動しません。

| 渡すもの | Ruby のキーワード | TypeScript の名前 |
|---|---|---|
| プログラムのベース URL が設定された HTTP クライアント | `request` | `request` |
| 新しいブラウザコンテキスト内のページ | `page` | `page` |
| そのページのブラウザコンテキスト(2 つ目のタブ用) | `context` | `context` |
| 名前を付けた利用者専用のブラウザコンテキスト内のページ | `page_as` | `pageAs` |
| scenario の終了時に削除される一時ディレクトリ | `scratch` | `scratch` |
| 設定された環境変数(読み取り専用) | `env` | `env` |
| 必須の環境変数 1 つ(未設定または空のときは例外を送出) | `require_env` | `requireEnv` |
| テスト対象のプログラムのベース URL(サービスが複数なら `main` の URL) | `base_url` | `baseURL` |
| 名前ごとの各サービスの URL([複数のサービス](web-app.md#several-services)を参照) | `services` | `services` |
| プログラムの `setup` が system ごとに 1 回返した値([テスト API](web-app.md#a-test-api)を参照) | `setup_result` | `setupResult` |
| record 内に記録される、step 内の名前付き段階 | `section` | `section` |
| 関数が値を返すまでの、タイムアウト付きの待機 | `poll` | `poll` |
| step record に添付する独自のファイル | `evidence` | `evidence` |
| `from` では読み取り方を表現できないときの、前の step の結果 | `result_of` | `resultOf` |
| この step の part の呼び出し([Parts、タグ、environment](#partsタグenvironment) を参照) | `call` | `call` |

fixture ではない名前を指定した場合は、`nuka check` が報告します。
詳しくは spec の [Context API](spec.ja.md#context-api) を参照してください。
独自の fixture は config ファイルで追加できます。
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

`use` のあとに記述したコードが後片付けの処理です。
scenario の終了時に、失敗した場合でも実行されます。
スコープと後片付けの詳細は、[Fixtures(Ruby)](ruby/reference.ja.md#fixtures) と [Fixtures(TypeScript)](typescript/reference.ja.md#fixtures) を参照してください。

## Parts、タグ、environment

step から、ほかの step を **part** として呼び出せます。
呼び出す step を `parts` に列挙し、それぞれ `call` fixture 経由で実行します。
nukadoko は呼び出しごとに args と結果を検査し、各呼び出しを呼び出し元 step の record に記録します。
2 つ目の scenario で、ある step の半分だけが必要になったときに part を使います。
step の pattern はそのまま維持されるため、feature ファイルを変更する必要はありません。
詳細は spec の [Parts](spec.ja.md#parts)、ならびに [Ruby](ruby/reference.ja.md#parts) と [TypeScript](typescript/reference.ja.md#parts) の各リファレンスの Parts の節を参照してください。

scenario の上に `@smoke` のようなタグを付けると、実行する scenario を選択できます。
`nuka run --tag @smoke` はそのタグの付いた scenario だけを実行し、`--tag "not @smoke"` はそれ以外を実行します。

`@with:<condition>` や `@without:<condition>` のタグは、feature flag などプログラムのスイッチを表します。
config の `program` 内の各 environment で、実行時に有効・無効となる condition を宣言します。
`--env` を指定せずに `nuka run` を実行すると、`defaultEnvironments` に指定した environment が実行されます。
指定がない場合は、`conditions` を宣言している各 environment がそれぞれ実行されます。
`--env <name>` を指定すると、その 1 つの environment だけが選択されます。
各 environment におけるタグの扱いは、spec の [Environment](spec.ja.md#environment) と [断定](spec.ja.md#断定) を参照してください。
config でプログラムを起動する方法は [テスト対象のプログラム](web-app.ja.md#テスト対象のプログラム) で説明しています。
[CI のガイド](ci.ja.md#チームがその上に足すもの) では、1 つの CI job でスイッチの両側を実行する例を紹介しています。

## nuka check が見つける間違い

`nuka check` は、feature ファイルと step ファイルを読み込みます。
プログラムを実行する前に、誤りを 1 つずつ報告します。
`nuka run` も開始前に同じチェックを実行し、エラーが見つかると実行を開始しません。
実例は [nuka check](commands.ja.md#nuka-check) を参照してください。
`nuka check --codes` を実行すると、すべての所見コードが一覧表示されます。

---

English: [writing-scenarios.md](writing-scenarios.md)
