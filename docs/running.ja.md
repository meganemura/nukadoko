# scenario の実行と断定

> 原文は running.md。
> 相違があれば原文が正。

このページでは、`nuka run` が scenario をどう判定するか、何を書き出すか、environment と `--base` が断定の表をどう決めるか、そして並列実行、繰り返し、シャッフル、1 step ずつの walk を扱います。
個々のコマンドのフラグと終了コードは [commands.ja.md](commands.ja.md) を参照してください。

## run はどう判定されるか

run は 3 つの層で断定に達します。
どの層も agent の報告ではなく、nukadoko 自身が記録したものです。

1. **何かが走る前の静的検査。**
   `nuka run` はまず、選択した scenario に対して `nuka check` と同じ検査を行い、エラーがあれば何も実行する前に停止します。
   未定義の step、あいまいな pattern、scenario の前方でまだ束ねられていない step を読む `from` がここで検出されます。
   検査エラーを越えて意図的に実行したいときだけ `--no-check` を指定します。
2. **型付きの `Then` の claim。**
   型付きの `Then` はアサートするコードを実行しません。
   どの値を読み、どう比べ、期待値がどこから来るかを宣言し、比べるのは nukadoko です。
   成り立たなかった claim は、両方の値とそれぞれの出所を報告します。
   [Claims](spec.ja.md#claims) を参照してください。
3. **断定の表の行。**
   `run.json` と `summary.md` は 1 つの断定の表で終わります。
   受け入れ基準(scenario または Examples の行)ごとに 1 行、system と environment ごとに 1 列、行ごとに 1 つの断定が記録されます。
   [断定](spec.ja.md#断定) を参照してください。

| 断定 | 区分 | 意味 |
| --- | --- | --- |
| `proven` | 緑 | 必須のセルがすべて通り、振る舞いが無い側のセル(対照のセル、または `new` か `changed` の受け入れ基準の `base` system のセル)が、すべての証明の実行で同じ行の `Then` で失敗しました。 |
| `held` | 緑 | 必須のセルがすべて通り、それ以上を求められませんでした(対照が失敗ではなく通った場合、`unchanged` が `old` で通った場合、`@held` の行が `base` で通った場合を含みます)。 |
| `removed` | 緑 | `--base` のもとで、基点のコミットにあり head に無い受け入れ基準です。行には消えた内容が引用されます。 |
| `failed` | 赤 | `head` の必須のセルが通らなかったか、行に必須のセルがありません(`--no-check` でのみ到達します)。 |
| `unproven` | 赤 | `--base` のもとで、`new` または `changed` の受け入れ基準が `head` で通りましたが、`base` も対照もすべての証明の実行で `Then` が失敗して証明することがありませんでした(`@held` の行が `base` で通らなかった場合を含みます)。 |
| `moved` | 赤 | `--base` のもとで、`unchanged` の受け入れ基準が `head` で通ったものの、対応づけの変化(または tag や名前の変更)により `old` system で通りませんでした。 |

終了コードは実行結果とこの表に従います。

- `0`: 選択したすべての scenario が通り、`failed`、`unproven`、`moved` の行がありません。
- `1`: scenario が失敗したか、`--tag` で 1 件も選ばれなかった(`nothing-selected`)か、すべての scenario が通っても `failed`、`unproven`、`moved` の行があります。
- `2`: 何かが実行される前に拒否されました(`check-errors`、存在しない対象、未知の environment、`--repeat 0`、display の無い Linux での `--headed` など)。
- `130`: SIGINT で停止しました(ほかのシグナルは `128` にシグナル番号を加えた値です)。

`nuka verdict` は新たな run を開始せず、最新の完了した run が現在の作業ツリーをそのまま判定し、赤の行が残っていないかを返します。
[nuka verdict](commands.ja.md#nuka-verdict) を参照してください。

## 出力ストリームと成果物

`nuka run` は実行中に、進捗と書き出したパスを stderr に出力します。
stdout や stderr が端末かどうかで出力は変わりません。

- **stderr:** scenario と step の進捗、run ディレクトリに書き出したパス、件数のサマリです。
  失敗した step は、進捗行の下にエラーの 1 行目と step record のパスを出力します。
  失敗した step が、プログラムが 0 以外で終わった連鎖元の step から値を読んでいた場合は、その 2 行の間に `used` 行が入り、その step、終了コード、stderr の 1 行目を示します。
  空の stdout に対して claim した `Then` は、たいていそこで成り立たなくなっています。
  件数行のあと、失敗した各 scenario は再実行用の `do:` コマンドが付いた `scenario-failed` の所見を出力します。
- **stdout:** 指定しない限り空です。
  `--records` は、scenario が終わるたびにその `run.json` のエントリを 1 行 1 件の JSON で出力します。
  `--json` は、`run.json` の envelope 全体(`{ schema_version, nukadoko, command, verdict, findings, ... }`)を 1 つの文書として出力します。
  `--json` のとき stderr は空になり、警告は JSON 文書の中の所見として入ります。

```text
  step 2/2  failed  0.0s  the sum is 5
      claim broken: 4 (from:add@4.sum) equal 5 (sentence:expected)
      record  .nukadoko/runs/<run_id>/steps/<id>
...
failed	scenario-failed	features/sum.feature:3	two and two: claim broken: 4 (from:add@4.sum) equal 5 (sentence:expected)
  do: nuka run features/sum.feature:3
```

フラグにかかわらず、各 run は記録を `.nukadoko/runs/<run_id>/` 配下に書き出します。

- `run.json`: コミット、作業ツリーが dirty かどうか、environment、選択範囲(`full` か `partial`)、件数、断定の表、scenario、step、claim、失敗、再実行コマンドです。
- `summary.md`: `run.json` だけから描画した Markdown の run サマリです。
  1 行目は `<!-- nukadoko:run -->` なので、CI の step は既存の pull request コメントを見つけて更新できます。
  [reports.ja.md](reports.ja.md) を参照してください。
- `sources.json`: run が解析した feature のテキストです。
- `steps/`: 実行した step ごとのディレクトリで、`record.json` と取得したファイルが入ります。
- `systems/`: プログラムを設定している場合の environment ごとのディレクトリで、各サービスの `program.log` が入ります(Ruby エンジンはプログラムが無いときも `systems/<environment>/` を作成します)。

## environment、condition、対照

`nuka run --env a --env b` は、選択したすべての scenario を 1 つの run id のもとで各 environment で 1 回ずつ実行します。
まず `a` をすべて実行し、次に `b` をすべて実行します。
それぞれの environment には、独自の env file、secret、version の probe、プログラム、`BeforeAll` と `AfterAll` の hook、process スコープの fixture が割り当てられます。
`run.json` が記録するトップレベルの environment を含めるには `--env default` を指定します(`--env default --env staging` など)。

environment では、プログラムのスイッチを `conditions` に宣言できます。

```ruby
env: { BANNER: "{condition.banner}" },
environments: {
  "banner-off": { conditions: { banner: false } },
  "banner-on": { conditions: { banner: true } },
},
```

```ts
env: { BANNER: "{condition.banner}" },
environments: {
  "banner-off": { conditions: { banner: false } },
  "banner-on": { conditions: { banner: true } },
},
```

scenario は必要な condition を `Feature:`、`Rule:`、`Scenario:`、`Examples:` の tag で指定します。

- `@with:<condition>`: `true` または宣言された任意の値を必要とします。
- `@with:<condition>=<value>`: その値ちょうどを必要とします。
  `@with:x=true` と `@with:x=false` は不正な形式なので、`@with:x` または `@without:x` と書いてください。
- `@without:<condition>`: `false` または未宣言を必要とします。

行の condition の tag をすべて満たす environment のセルは必須(`required`)、それ以外は対照(`control`)です。
condition の tag が無い scenario は、すべての environment で必須です。
対照はほかのセルと同じように実行されますが、run を赤にしません。
`--proof-runs` 回(既定は `2`)の証明の実行すべてで同じ行の `Then` が失敗すれば、その行は `proven` になり、スイッチの両側を見分けられることが示されます。
対照が通った場合は `held` のままとなり、`Then` がスイッチによる変化を見ていない行として読み手が確認できます。

`--env` を省いたとき、`nuka run` は `defaultEnvironments` に挙げた environment を選びます。
未設定なら `conditions` を宣言するすべての environment を選び、どれも宣言していなければ `default` を選びます。
`--env` を付けた場合、選んだどの environment でも条件がそろわない scenario は `nuka check` の `condition-unmet` にはならず、実行から外されます。

`conditions` は nukadoko が信頼する宣言であり、プログラム本体との突合は行いません。
`{condition.banner}` をプログラムの `env` に渡すことで、宣言から設定を導き、両者を一致させたままにできます。

## 基点コミットとの比較

`nuka run --base <git ref>`(`origin/main` など)は、選択した各受け入れ基準を ref が指すコミットと比べ、必要な行に `base` と `old` の system を加えます。

- **同一性と中身。**
  受け入れ基準の同一性は feature ファイルと名前です。
  中身は人が承認したもの、すなわち `Background` を含む step の並び、Examples の行、condition の tag、`@held`、`@expects:` の tag です。
  ほかの tag、名前、ファイル内の位置は中身に入りません。
- **変化の種類。**
  ref に対する各受け入れ基準は、`unchanged`(同一性と中身が同じか、別の名前・ファイルで一意に一致)、`changed`(同一性は同じだが中身が違う)、`new`(head のみ)、`removed`(ref のみ)のどれかです。
- **`base` system。**
  `new` または `changed` の受け入れ基準は、基点のコミットのコードに対しても head の受け入れ基準と step で実行されます。
  証明の実行(`--proof-runs`、既定は `2`)のそれぞれで `Then` が失敗すれば `proven`、そうでなければ `unproven` です。
  基点にすでにその振る舞いがある受け入れ基準には `@held` を付けます。
  `@held` の行は `base` のセルが通ることを求め、通らなければ(振る舞いが無い側のセルが証明しない限り) `unproven` になります。
- **`old` system。**
  対応づけ(features ディレクトリ配下の step ファイルや補助ファイル、config の fixture や parameter type、environment の `conditions`、`defaultEnvironments`)が変わった場合、または `unchanged` の受け入れ基準で tag や名前が変わった場合は、基点の受け入れ基準と step を使って head のコードに対しても実行します。
  通らない場合(または基点の対応づけを head に対して読み込めないか検査できない場合)、その行は `moved` です。

追加の system は `.nukadoko/runs/<run_id>/trees/` 配下の tree でその tree のプログラムからビルドされ、パッケージは head のプロジェクトから解決します。
`removed` の行にはセルがなく、消えた受け入れ基準が引用されます。
浅いクローンでは先に基点のコミットを取得してください。
拒否メッセージに実行するコマンドが表示されます。

`failed`、`unproven`、`moved` の行はどれも終了コード `1` になります。
`unproven` と `moved` の所見の `do:` 行は、動き得る ref 名ではなく解決済みのコミットハッシュを固定するので、再実行したときも必ず同じ基点と比較されます。

## 並列実行、繰り返し、シャッフルした順序

- **並列実行(`--concurrency <n>`)。**
  最大 `n` 個の worker プロセスを並列に走らせます(既定は `1`)。
  配る単位は feature ファイル全体なので、1 ファイル内の処理は分割できません。
  少数の大きなファイルより多数の小さなファイルに分けたスイートの方が効果が出ます。
  単独で実行する必要がある feature には `@nukadoko:serial` を付けてください。
  並行度を上げるほど所要時間は短くなりますが、マシンの余力が尽きると止まります。
  推測より実測が有効です(ある 10 コアのマシンでは、worker 4 個が 8 個より速くなりました)。
  1 つのスイートを別々の呼び出しに分けるシャーディングは、record が複数の run id にまたがり 1 つの run サマリで記述できなくなるため提供されていません。
  並列実行は `nuka run` を速くしますが、ブラウザの起動コストは残るため、[ci.ja.md](ci.ja.md) の分け方(あらゆる pull request で `nuka check`、merge、deploy、夜間ビルドで `nuka run`)はそのまま維持します。
- **繰り返し(`--repeat <n>`)。**
  間欠的な失敗を調べるために、選択したすべての scenario を 1 回の呼び出しで `n` 回実行します。
  各試行は 1 つの run id の下でそれぞれ自分の record を残し、1 回でも失敗した scenario はサマリのあとに `<passed> of <n> passed` と集計されます。
- **シャッフルした順序(`--order shuffled[:<seed>]`)。**
  前の scenario が残したデータのおかげで通る scenario を見つけるために、seed に基づく順序で実行します。
  最初に feature ファイルを並べ、次に各ファイルの scenario を並べるので、どの `--concurrency` でもファイルは分割されません。
  seed は stderr、`run.json`、`summary.md` に記録され、`--order shuffled:<seed>` で同じ順序を再現できます。
  失敗した scenario の `do:` 行はその前に同じ実行で走った scenario を再生するので、単独で走らせれば通る順序への依存でも同じ失敗が再現されます。
  既定はファイル順(`--order file`)です。

## record を捨てるリトライを対象外とする理由

失敗した step を再実行して失敗側の試行を捨てるリトライは、未実装なのではなく恒久的に対象外です。
green な scenario は、待ちが正しい場所にある証拠にはなりません。
もっと下流で偶然供給された待ちによって壊れやすい scenario が通ることがあり、そうした偶然を通らない経路だけが待ちの本来の位置を示します。
step record の `polls` フィールドはすでにこれを正直に保っており、即座に返った 1 回の試行と、20 秒待った 40 回の試行を区別します。
Playwright の `retries` や `testInfo.retry` のように勝った試行だけを最終レポートに残す形は、green な実行を買うためにその区別を消してしまいます。
`--repeat <n>` で scenario を複数回実行するのは別の形です。
すべての試行がそれぞれの record を残し、どの試行が通ったかが明示されます。

record を捨てるリトライを対象外にしても、それが見えなくしていたはずの flake 自体は消えません。
サードパーティのスクリプトや CI ランナー上の資源競合は、待ちが正しく置かれた scenario でも失敗させて run を赤くすることがあります。
`nuka run` を merge ゲートに置くスイートでは、その失敗を人がトリアージする必要があります。
直す対象が常に待ちの置き場所だとは限らないためです。

## scenario を 1 step ずつ進める

system、ブラウザ、fixture を開いたまま各 step を確認するには、1 つの scenario を対話的に walk します。

```sh
nuka run features/greet.feature:3 --step    # run in another terminal or background
nuka step wait
nuka step next 1 --walk 1
nuka step stop 2 --walk 1
```

walk に指定できるのは、1 つの scenario(`<file>:<line>`、または scenario を 1 つだけ含むファイル)、1 つの environment、`1` を超えない `--repeat`、`--base` なしの場合だけです。
プロジェクト内で同時に走らせられる walk は 1 つです。
ブラウザのウィンドウを見たい場合は、開始時に `--headed` を付けてください。
headless で起動したブラウザはあとからウィンドウを開けず、Linux では `DISPLAY` も `WAYLAND_DISPLAY` も無いと `headed-no-display` で拒否されます。

各 step が完了して step record が書かれると、run は一時停止し、開いている各ページのスクリーンショットと ARIA スナップショットを `pauses/<n>/` に保存します。
`nuka step wait` は現在の位置と答えるためのコマンドを出力します。
`nuka step next <n> --walk <w>` は次の step を実行し、`nuka step stop <n> --walk <w>` はそこで walk を中止します(After hook と teardown は実行され、scenario は `stopped` として記録されます)。

step の合間はプログラムが外部からの操作を受け付けられる状態にあるため、walk した run のサマリにはその旨が記されます。
これは scenario を理解するための実行であり、承認に使う run ではありません。
`nuka verdict` も `run-partial` と報告します。
[人と一緒の walk](spec.ja.md#人と一緒の-walk) と [nuka step](commands.ja.md#nuka-step) を参照してください。

---

English: [running.md](running.md)
