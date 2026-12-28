# 概念

> 原文は concepts.md。
> 相違があれば原文が正。

nukadoko は、型付き step の契約のもとで Gherkin の scenario を実行し、実行ごとにツールが計測した step record を書き出します。
このページでは、その契約の背後にあるモデル、実行前に検出できること、誰がどの成果物を読むか、そして保証の限界を説明します。
Ruby と TypeScript の両エンジンがこのモデルに従います。
言語ごとの構文は [Ruby リファレンス](ruby/reference.ja.md) と [TypeScript リファレンス](typescript/reference.ja.md) を参照してください。

## なぜ型付き step なのか

実装をモデルに生成させる場面が増えています。
誰かが欲しいものを説明し、モデルがそれらしいコードを生成します。
生成されたコードを正しいと呼ぶには、生成される *前に* 固定されていて動かない基準が必要です。
そうでなければ、検査される側と検査する側が同じ分布から得られてしまい、独立した確認になりません。

受け入れ基準はすでにそのような固定された基準であり、ソフトウェアの目的を決める人たちが自然言語で書いています。
欠けていたのは、それらの文と、実際に起きたか起きなかったかが決まる実行との間の、出来上がった実装に黙って合わせてしまわない厳格な対応づけです。

nukadoko のすべての step は型付きの契約です。
境界でバリデーションされる schema を備え、依存関係は実行前に宣言されて検査されます。
すべての `Then` は何を比べ、期待値がどこから来るかを宣言します。
そして、すべての実行には agent の報告ではなく、ツールが計測した record が残ります。
自然言語の側は人が思考する場所なので柔らかいままにし、保証を担保できるのは下の対応づけだけなので、そこを意図的に硬くしてあります。

Gherkin は nukadoko が守ろうとする対象ではなく土台です。
この形式、そのパーサ、そして教わらずに `Given`、`When`、`Then` を読める人々はすでに存在します。
nukadoko が置き換えるのは、従来の Cucumber で保証を担保できなかった部分、すなわち型のない glue、`passed` としか言わない報告、そして実行時には意味を持たないキーワードです。

名前は、きゅうりを漬ける発酵させた米糠の床に由来します。
床は生きており、毎日手入れをすれば熟成し、放っておけば死んでしまいます。
step 定義も同じで、書いて終わりの資産ではなく生きた培養菌です。
`nuka check` は、プロジェクトがいま実行できるかを問います。
その注記は、どこかが腐敗していないかという別の問いを立てます。
どこからも使われていない `from` 宣言、どの feature からも結び付けられていない pattern、2 つの step を選ぶ agent に何の手がかりも与えない description のない schema フィールドなどです([check と注記](spec.ja.md#check-と注記))。
注記で終了コードが変わるのは、ジョブが `nuka check --fail-on` で code を指定したときだけです。
また、step が結び付いているかどうかはスキャン対象のすべての feature で決まるため、注記を報告するのは対象を指定しない check だけです。

## 昇格の前と後

正規表現の glue を型付き step に昇格させても、feature の行のテキストは変わりません。
変わるのはその背後にある step 定義だけです。

昇格前(cucumber-js、位置キャプチャ、型なし、`World` オブジェクトへの保存)は次のとおりです。

<!-- engine: typescript -->
```ts
// features/steps/project.ts (cucumber-js)
import { Given } from "@cucumber/cucumber";

Given("a project {string} exists", async function (name: string) {
  const res = await this.request.post("/projects", { data: { name } });
  const body = await res.json();
  this.project = body; // stashed on World — no schema, no type
});
```

昇格後(型付きの nukadoko step、名前付きキャプチャ、バリデーション済みの schema、record 付き)は次のとおりです。

```ruby
# features/steps/create_project.rb
class CreateProject < Nukadoko::Step
  pattern "a project {name:string} exists"
  description "Create a project and return its id"
  args { string :name }
  returns do
    string :id
    string :name
  end
  mutates true

  def run(request:, args:)
    request.post("/projects", data: { name: args.name }).json
  end
end
```

```ts
// features/steps/create-project.ts
import { defineStep, z } from "nukadoko";

export default defineStep({
  pattern: "a project {name:string} exists",
  description: "Create a project and return its id",
  args: z.object({ name: z.string() }),
  returns: z.object({ id: z.string(), name: z.string() }),
  mutates: true,
  async run({ request }, args) {
    const res = await request.post("/projects", { data: args });
    return res.json();
  },
});
```

- **名前付きキャプチャ。**
  `{name:string}` は名前で `args.name` に結び付けられます。
  位置キャプチャでは、同じ型の値 2 つを並べ替えると黙って入れ替わります。
  `nuka check` は、実行前に裸の `{string}` もエラーとして拒否します。
- **境界でバリデーションされる schema。**
  `args` と `returns` は実行時にバリデーションされるため、step record の `result` には step が返した生の値ではなく、ツールが検査済みの値が入ります。
  TypeScript は同梱の zod 4 でバリデーションします(外部から渡す schema も zod 4 である必要があります)。
  Ruby は nukadoko のフィールド DSL を使います。
- **シグネチャで宣言する fixture。**
  `request`(およびブラウザ用 step の `page`)は、step が `run` の引数で指定したときだけ構築されます。
  そのため `page` を指定しない step ではブラウザを起動せず、ブラウザ用 step のないプロジェクトでは Playwright をインストールしません。
  `page` はラッパーではなく Playwright 自身のオブジェクトです。
  TypeScript では `request` も Playwright の `APIRequestContext` です。
- **相対 URL の解決。**
  `request.post("/projects", ...)` は、config の `program` で設定したプログラムの URL に対して解決されます。
  プログラムがない場合は、絶対 URL だけが動作します。
- **単独実行。**
  `nuka do create-project --args '{"name":"acme"}'` は、事前の scenario セットアップなしでこの step だけを実行し、step record を出力します。

## nukadoko が防ぐこと

各行は、文と実行の間の対応づけが従来緩んでいた箇所です。

| 従来の失敗 | nukadoko の対処 |
| --- | --- |
| 重複または曖昧な step | `nuka check` が実行前に重複した pattern と曖昧な feature 行を報告します |
| 型のない共有の袋(`this.foo`) | step が `returns` をバリデーションし、後続の step が `from` で 1 つのキーを名前指定して読み、実行前に順序を検査します([step の連鎖](spec.ja.md#step-の連鎖)) |
| `passed` としか言わない報告 | すべての実行が、バリデーション済みの result、HTTP の呼び出しと本文、プロセス、ファイルの変更、計測できない操作、evidence、environment、対象バージョンを含む step record を書き出します |
| 実行時に見つかる未定義の step | `nuka check` が静的に失敗し、一致しなかった行を示します |
| コードで判定する、または操作する `Then` | 型付きの `Then` はコードではなく claim を宣言し、nukadoko が actual と expected の値を比較して両方を記録し、`nuka check` は `Then` の実行 step と `Given`/`When` の claim step を拒否します([Claims](spec.ja.md#claims)) |
| 機能があってもなくても通る scenario | environment が `conditions` を宣言し、`@with:<switch>` の scenario はスイッチを無効にした environment でも非失敗の対照として走り、証明の実行で `Then` が失敗すれば `proven`、通れば `held` になります([断定](spec.ja.md#断定)) |
| 黙って状態を変える step | `mutates` は信頼される宣言として読み取り専用の environment で実行前に適用され、実際に起きたことはレビュー用に step record に残ります |

`mutates` は HTTP メソッドから推測せず、宣言を信頼します。
HTTP メソッドは書き込みの意味論の代理にすぎません。
クライアント側だけの状態や GET で状態を変えるサーバは見えません。
一方で、POST 上の純粋な読み取り(GraphQL、RPC-over-POST、クエリ API)は、行っていない書き込みのように見えてしまいます。
これらを一般的な HTTP レイヤーのルールで区別することはできないため、nukadoko はメソッドから書き込みを推測しません([キーワードの意味論](spec.ja.md#キーワードの意味論))。
計測した各リクエストは、自動断定ではなくレビュー用の事実として、メソッド、URL、ステータス、本文とともに step record に残ります。

## 実行前に検出できること

プロジェクトの語彙を調べるために、step のソースファイルを読む必要はありません。
`nuka steps --json` は、標準の `--json` envelope(`{ schema_version, nukadoko, command, verdict, findings, steps }`)の中ですべての step を一覧表示します。
import に失敗した step ファイルは `step-file-import-failed` finding(Playwright がない場合は `playwright-missing`)として報告されます。
`steps` の各エントリは次の形です。

```json
{
  "name": "add-todo",
  "kind": "typed",
  "patterns": ["a todo titled {title:string} is added"],
  "description": "Create a todo via POST /todos and return the created record",
  "mutates": true,
  "needs": ["request"],
  "needs_browser": false
}
```

`nuka check` は `nuka run` と同じファイルやディレクトリを対象に取れ、対象を省略するとプロジェクト全体を検査します(腐敗に関する注記も含みます)。
ブラウザやサーバを起動する前に、未定義の行のようなエラーを報告します。
使われていない pattern がある場合は、同じメッセージの末尾に `patterned steps no scanned feature line binds:` が付くため、重複して scaffold する前に文言の変更などに気付けます。

```text
error	undefined-step	features/todo.feature:7	No step definition matches "the todo titled "Walk the dog" is completed"
  do: nuka scaffold --feature features/todo.feature
```

素の glue では表現できないエラーも検出します。
たとえば `from-order-violation` は、step B が scenario 内でまだ実行されていない step A のキーを読もうとする違反です。

```text
error	from-order-violation	features/chain.feature:11	Step "archive-project"'s from.projectId needs step "create-project" to have already run earlier in this scenario, but "create-project" is never bound anywhere in this scenario. This line would fail args validation with certainty
  fix: Put a line that runs step "create-project" earlier in the scenario.
```

`nuka check --codes` を実行すると、すべての finding code を 1 行の説明付きで確認できます。

feature ファイルを先に書いた場合は、`nuka scaffold --feature <file>` が未定義の行ごとに stub を 1 つ生成します。
pattern は cucumber-expressions に従います(引用符の値は `{value:string}`、整数は `{value:int}`、小数は `{value:float}`)。
キャプチャが曖昧になるか別の行と衝突する場合は、行そのものを pattern にして `note:` を出力します。
docstring は文字列の `docstring` フィールドに、data table は行の配列の `table` フィールドになります。
値を述べる `Then` の行は `observe` が TODO の claim step になり、値を述べない行には注記だけが出力されます。
stub には `returns` と `from` が含まれないため、stderr の末尾に `--replace` 付きの個別コマンドを並べた `next:` ブロックが出ます。
これを使って `--command`、`--request`、`--then`、`--from` を足せます。
`--replace` は、ファイルが scaffold の出力とバイト単位で一致する間だけ上書きし、編集済みのファイルは拒否します([nuka scaffold](commands.ja.md#nuka-scaffold))。

`nuka do` で 1 つの step だけを実行するときは scenario が不要で、合否の 1 行ではなく step record が出力されます(ここではタイムスタンプ、`evidence`、`environment` を省略しています)。

```json
{
  "step_record_id": "step-20260804-224640-50lp",
  "step": "add-todo",
  "kind": "do",
  "args": { "title": "Buy milk" },
  "args_origin": { "title": "command_line" },
  "result": { "id": "5c07a3aa-d06a-4421-a708-9d69d8a238e3", "title": "Buy milk", "done": false },
  "status": "passed",
  "observed": {
    "processes": null, "http": 1, "files": null, "unmeasured": [],
    "program_log": { "trace_id": "9c41d07e5b2a4f60b1e83d7c2a90f415", "stamped": 1, "services": { "main": { "lines": 1, "file": "program-log.main.txt", "stamped": 1 } } }
  }
}
```

`args_origin` は各引数の出所を示します(ここでは `command_line`、scenario 内ではキャプチャ、docstring、table、前の step の result)。
`observed` には、実行中にツールが計測した内容が入ります。
主なキーは次のとおりです。

- `processes`: `run_command` や `runCommand` の各プロセス、stdin、一部の環境変数です。
- `http`: 本文付きで `http.jsonl` に記録されたリクエスト数です。
- `files`: scratch のディレクトリで変更されたファイルです(TypeScript では自プロセスの `node:fs` 書き込みも含みます)。
- `program_log`: nukadoko が起動したプログラムのログのうち、step の trace id を含む行です(`url` のサービスでは `null` です)。
- `events`: `{events}` 設定時のプログラムの実行イベントです([実行イベント](execution-events.ja.md))。
- `unmeasured`: 検知したが計測できない操作の一覧であり、不完全な record を完全なものと誤認させないためのものです。

`page_http`、`mcp`、そして TypeScript では `websocket` は該当する操作があったときだけ現れ、未使用の基本チャネルは `null` です。
形式の詳細は [Records](spec.ja.md#records) を参照してください。

compat の step には契約がないため、`nuka check` はその行を検査できず、`nuka do` も名前指定での実行を拒否します。

## 誰が何を読むか

コードを読まずに変更を承認する人が読むのは 2 つだけです。
チケットの意図どおりかを確認する `.feature` ファイルと、Markdown 形式の run サマリ(`summary.md`、GitHub Actions ではジョブのサマリに自動出力され、`nuka report --format markdown --out <path>` でも再生成可能)です。
サマリにはコミット、environment、ブラウザ、断定の表、各 claim の値と出所および計測チャネル(どのチャネルにも値がなければ `measured: none`)を示す Claims 節、どの claim も判定しなかった scenario、計測できない操作、再実行コマンドが並びます。
`.nukadoko/` 配下のすべてと `nuka` の全コマンドは、agent または CI の担当です。
nukadoko が記録するのは証跡であり承認ではありません。
pull request のレビュー、変更チケット、監査ログは nukadoko の外に置き、run のコミットを参照します([レビュー](spec.ja.md#レビュー))。

各 step を自分の目で確認したいときは、agent と一緒に 1 つの scenario を walk できます。
`nuka run <file>:<line> --step` は、system、ブラウザ、fixture を開いたまま各 step の後で一時停止します。
agent は step record とページのビューを人に伝え、`nuka step next <n> --walk <w>` または `nuka step stop <n> --walk <w>` で人の答えが返ったときにだけ進めます。
step の合間はプログラムが開いたままになるため、サマリには walk した run であることが記されます。
これは scenario を理解するための実行であり、承認に使う run ではありません([人と一緒の walk](spec.ja.md#人と一緒の-walk))。

## 正直な限界

- **step record は偽造不可能ではありません。**
  shell アクセスのある agent は、step record を含めどんなファイルでも編集できます。
  nukadoko が取り除くのは、agent の *説明* を信じる必要性であり、実行と計測はツール側に残ります。
- **claim の意味が文と一致するかはレビューに委ねられます。**
  nukadoko は record の誠実さ(ラベルが実際の出所と一致し、表示された値が比較された値であり、読み手から見えない方法で claim を成り立たせる操作が拒否または破綻扱いになること)を保証し、`measured: none` やどの claim も判定しなかった scenario を明示します。
  `equal` ではなく `contains-text` で十分か、`observe` が文の指す対象を読んでいるか、step が description どおりに動くかは、pull request のレビューで確認します。
- **`mutates` は HTTP から推測せず、宣言を信頼します。**
  誤った宣言は、`http.jsonl` に記録されたリクエストと照らし合わせて事後にレビューします([キーワードの意味論](spec.ja.md#キーワードの意味論))。
- **`observed` から見えない操作があります。**
  両エンジンとも、`request`、言語の HTTP クライアント(Ruby の `Net::HTTP`、TypeScript の `fetch`、`node:http`、`node:https`)、Playwright のブラウザ通信、コマンド実行ヘルパーのプロセス、scratch のディレクトリの変更、`program_log`、`events`、包んだ MCP の呼び出しを記録します。
  TypeScript は加えて自プロセスの `node:fs` 書き込みとグローバルの `WebSocket` イベントも記録し、見えたが計測できない操作を `observed.unmeasured` に挙げます。
  対象は `runCommand` を通さずに起動したプロセス(プログラム名と引数数のみ)、Worker、記録したリクエストを伴わないソケットの開放や書き込み、`node:http` 上の WebSocket(`ws` など)のハンドシェイク後の通信です。
  ネイティブアドオン、子プロセス自身の通信、scratch のディレクトリと作業ディレクトリの外への子プロセスの書き込み、step 開始前から開いていた接続の読み取り、nukadoko の後に入れたインターセプタ(`msw` など)が応答した `fetch` はまったく見えません。
  Ruby はファイルシステム、プロセス起動、WebSocket の API を包まないため、`observed.unmeasured` は空のままです。
- **HTML のレンダリングと record を捨てるリトライは組み込んでいません。**
  HTML は step record から Allure が描画します([reports.ja.md](reports.ja.md))。
  失敗した試行を捨てて通った試行だけを残すリトライは、恒久的にスコープ外です([running.ja.md](running.ja.md#record-を捨てるリトライを対象外とする理由))。
- **TypeScript の compat は ESM 専用です。**
  CommonJS のスイートは、先にモジュール形式を変更しなければ `nukadoko/compat` を読み込めません([migrating.ja.md](migrating.ja.md))。
  Ruby では cucumber-ruby のスイートをそのまま読み込めます([Ruby リファレンス](ruby/reference.ja.md#compat-steps移行の扉))。

何を作るかを決める人とチェックを書く人が同じで、自然言語の層が不要なチームにとって、Playwright Test を直接使うのは合理的な選択です。
nukadoko の意義は、その 2 つの役割が分かれているところから始まり、実装がモデルで生成される割合が高くなるほど強まります。
