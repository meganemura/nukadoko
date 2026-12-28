# レポートと出力

> 原文は reports.md。
> 相違があれば原文が正。

nukadoko は実行中に機械可読な record を書き出し、人向けの形式や連携用の形式はあとから描画します。
HTML のレンダリングは nukadoko に組み込まず、Allure に委ねています。

## 1 つの run ディレクトリから 3 つの形式

`nuka run` が書き出すのは `run.json`、`summary.md`、step record だけです。
Allure の結果も cucumber-messages も書き出しません。
`nuka report` はあとから `.nukadoko/runs/<run_id>/` だけを読み、`markdown`、`allure`、`messages` の 3 形式を描画します。
そのため CI から持ち出した run ディレクトリや、もう一方のエンジンが書いた run ディレクトリも同じように描画でき、1 つの run を別の形式で描き直すこともできます。

| 形式 | 既定の出力先 | 読み込むもの |
| --- | --- | --- |
| `markdown` | stdout | `run.json` のみ |
| `allure` | `.nukadoko/export/allure-results/` | `run.json`、`sources.json`、step record |
| `messages` | stdout | `run.json`、`sources.json`、step record |

```sh
nuka run
nuka report --format allure                        # .nukadoko/export/allure-results
nuka report --format messages --out messages.ndjson
nuka report .nukadoko/runs/<run_id> --format allure --out reports/allure
```

run ディレクトリを省略すると、`.nukadoko/runs/` の下で最新の run を選びます。
`--out` は出力先を指定します(`markdown` と `messages` はファイル、`allure` はディレクトリ)。
`run.json` を含む run が無ければ、`nuka report` は `run-not-found` と終了コード `2` で拒否します。
step record が削除されているなどして `allure` や `messages` の描画が run の一部を省いた場合は、`report-incomplete` を報告して終了コード `1` を返します。
`markdown` は `run.json` のみを読むため、step record の欠損には影響されません。

`--json` を指定すると、`run_id`、`format`、`written` を含む envelope を出力します。
`--format markdown` や `--format messages` で `--json` を使う場合は、描画内容と JSON envelope が stdout で衝突しないように `--out` が必須です。
[nuka report](commands.ja.md#nuka-report) を参照してください。

## Markdown の run サマリ

どの `nuka run` も `.nukadoko/runs/<run_id>/summary.md` を書き出し、`nuka report --format markdown` は `run.json` だけから同じ文書を描画します。
そこにはコミット、各 environment、ブラウザのモード、feature ごとの断定の表(所要時間と失敗した step 付き)、各 claim の結果と計測チャネルを並べた Claims の節、どの claim も判定しなかった scenario、計測できない操作があった step、失敗した scenario の再実行コマンドが含まれます。

TypeScript エンジンでは、`$GITHUB_STEP_SUMMARY` が設定されていると `nuka run` がそこにサマリを追記するため、追加の設定なしで GitHub Actions のジョブのサマリページに表示されます。

`summary.md` の 1 行目は `<!-- nukadoko:run -->` なので、CI の step は前の push で投稿した pull request コメントを見つけて更新できます。
コメント投稿用のファイルは `nuka report --format markdown --out <path>` で出力します。
workflow の例は [ci.ja.md](ci.ja.md) を参照してください。

## Allure レポート

従来型の Cucumber の実行では、チームが hook に仕込んだ添付ファイルしかレポートに現れません。
`nuka report --format allure` は、hook の定型コードなしで、終了した run の step record から直接 [Allure](https://allurereport.org/) の結果を埋めます。
バリデーション済みの step の結果(従来型の Cucumber では捨てられます)、trace、HTTP ログ、environment の情報、バージョンが自動で入ります。
描画のたびに `categories.json` と `environment.properties` も書き出されます。

レポートの各 step には次の項目が入ります。

- **実行タイムライン。**
  絶対時刻から組み立てられた、到達した段階、各待ちの実所要時間と試行回数、アサーションを含むすべての Playwright の呼び出しです。
  1 回の試行と 40 回の試行では、直す方針が正反対になります。
- **claim の child step。**
  `Then` の各 claim がタイムラインに続いて独立した child step になり、claim の行を名前として、passed または failed と、両方の値およびそれぞれの出所をパラメータとして記録します。
- **ページのエラー件数。**
  console error、捕捉されないエラー、失敗したリクエストの件数が step の隣に並ぶため、ページが 3 件の捕捉されないエラーを投げながら通った step も添付ファイルを開かずに確認できます。
- **step ごとの `trace.zip`。**
  添付される trace は scenario 全体ではなくその step 単体のものなので、失敗した step を直接開けます。
  同じ `trace.zip` は step record の下にも置かれ、Allure を介さずに `npx playwright show-trace <evidence.dir>/trace.zip` で開けます。
- **step record 全文の添付。**
  record 全体をそのまま添付するため、今後 step record に項目が追加されてもレポートは自動で最新の項目を含みます。

nukadoko は Allure 2 の結果ファイルを出力するだけで HTML は作らないため、描画には Allure 3 の CLI(`npm i -g allure` または `npx allure`)を使います。

```sh
R=.nukadoko/export/allure-results
npx allure watch $R --output .nukadoko/allure-report     # live, re-renders as a run writes
npx allure generate $R --output .nukadoko/allure-report
npx allure open .nukadoko/allure-report                  # serve one already generated
```

生成したレポートの `index.html` は `file://` で直接開かないでください。
レポートの SPA は読み込み時に `widgets/*.json` を取得しますが、`file://` では配信できません。
ヘッダとフッタだけは描画されるため、壊れたレポートが一見正常に見えます。
これは CI の artifact をダウンロードしたあとによく起きる問題です。
代わりに `npx allure open` または `npx allure watch` で配信してください。

必ず `--output .nukadoko/allure-report` を指定してください。
既定ではリポジトリのルートに `allure-report/` が作られ、追跡も ignore もされないファイルが残ります。
`.nukadoko/` の下へ出せば、`nuka init` が `.gitignore` に追加済みの場所に収まります。

反復作業中は、片方の端末で `watch` を動かしたまま、もう片方で `nuka run` と `nuka report --format allure` を実行します。
`watch` はランダムなポートで待ち受け(`--port` で指定可能)、ブラウザを開くのは `--open` を付けたときだけです。

`nuka init --allure` を実行すると、プロジェクトのルートに `allurerc.mjs` が作られ(Allure が自動検出する設定ファイルがすでにあればメッセージを出して省略)、最初の描画の前に `watch` を始められるよう `.nukadoko/export/allure-results/` も作られます。
`allurerc.mjs` がないと、nukadoko のあらゆる失敗が 9 種類の `error.kind` ではなく、Allure 3 組み込みの単一のカテゴリ「Product errors」にまとまります。
`init` を使わないプロジェクトでは [typescript/examples/allure/allurerc.mjs](https://github.com/meganemura/nukadoko/blob/main/typescript/examples/allure/allurerc.mjs) を手でコピーできます。

同じ run を描き直すと前回の出力内容が置き換わるため、ディレクトリには各 scenario が 1 つずつ残ります。
プロジェクトの run について書き出されたファイルは、その run が最新の `retention.runs` 回(既定は `20`)より古くなると run と一緒に消えるため、レポートに載るのは多くてもその回数ぶんの run です。
`nuka clean` は record とあわせて `.nukadoko/export/allure-results/` を空にします。
[Allure results](spec.ja.md#allure-results) を参照してください。

## cucumber-messages と JUnit

`nuka report --format messages` は、終了した 1 つの run を cucumber-messages の NDJSON ストリームとして出力するため、既存のフォーマッタや JUnit ベースの CI をそのまま動かせます。
互換性は、nukadoko のストリームを `@cucumber/junit-xml-formatter` に通して確認しています。

- **複数の environment。**
  cucumber-messages には environment のフィールドが無いため、複数 environment の run では各 pickle が `<scenario> (<env>)` の名前で environment ごとに複製されます。
  `@cucumber/junit-xml-formatter` は Examples の行にはその接尾辞を表示しますが、素の `Scenario` には pickle ではなく Gherkin の scenario 名を使うため、2 つの environment で走った素の `Scenario` は同じ名前の 2 つの test case になります。
- **対照と `--base` の注意点。**
  対照(condition が成り立たない状態で走らせた scenario)はストリームから除かれるため、JUnit は green の run を green と読みます。
  ただし `--base` のもとでは、`unproven` や `moved` の行が JUnit 上で失敗の test case にならないため、CI のゲートには JUnit XML ではなく必ず `nuka run` の終了コードを使ってください。
  一方、Allure は各対照を `<scenario> (control)` という名前で、実行時の状態のまま残します。

[Messages stream](spec.ja.md#messages-stream) を参照してください。

---

English: [reports.md](reports.md)
