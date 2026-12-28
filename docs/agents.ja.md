# コーディング agent との利用

> 原文は agents.md。
> 相違があれば原文が正。

nukadoko は、コーディング agent が介助なしでループ全体を完了でき、同時に人がレビューできるようツール計測済みの record が残る設計です。
Ruby と TypeScript の両エンジンが、同じ CLI のループ、同梱の skill、監査証跡を共有します。

## agent の作業ループ

agent-first はスローガンではなく、設計上の制約です。
agent は機械可読なコマンドを次の順で進めます。

1. **`nuka steps --json`** は、型付きと compat を含むプロジェクトの step の語彙を、pattern、description、`mutates`、claim、state の依存関係とあわせて一覧表示します。
2. **`nuka describe <step>`** は、1 つの step の完全な契約を返し、`args` と `returns` の schema を JSON Schema で示します。
3. **`nuka do <step>`** は、1 つの step を単独で実行し、step record を stdout に出力して、成否を表す終了コードを返します。
   agent はバリデーション済みの result を読んで次の step を選びます。
4. **`nuka scaffold`** は、語彙に操作が足りないときに新しい step(`--command`、`--request`、`--then`、`--from`、`--feature`)を生成します。
5. **`nuka check`** は、ブラウザやサーバを起動する前に feature と step を検査し、`fix:` や `do:` 行を含む構造化された finding を返します。
6. **`nuka run`** は、scenario を実行し、pull request で人がレビューする step record と Markdown 形式の run サマリを書き出します。

この制約が、設計の中核を形作っています。

- step は単独で実行できなければならないため、依存関係は隠れた `World` オブジェクトではなくシグネチャに置きます(`this.foo` によるデータフローの隠蔽も防げます)。
- 次の呼び出しが result を読める必要があるため、nukadoko は返り値を捨てずにバリデーションします。
- agent 自身の説明は run の記録にならないため、ツール自身が step record を書き出します。
- E2E の実行にはブラウザと分単位の時間がかかるため、静的に確実に検出できる失敗は `nuka check` に移し、agent が安価なコマンドで誤りを直せるようにします。

agent が動かせるスイートは、人もデバッグできるスイートです。
すべてのコマンドが `--json` に対応し、リッチな HTML レポートは Allure に委ねます([reports.ja.md](reports.ja.md))。

## 同梱されている skill

nukadoko は [Agent Skills specification](https://agentskills.io/specification) に準拠した 3 つの skill を同梱しており、Claude Code、Copilot、Cursor、Codex、Gemini CLI で読み込めます。

- **`nukadoko`**: チケットの受け入れ基準から feature ファイルとその証跡となる run までを進めます。
  語彙の確認、不足する step の scaffold、feature の記述、green な実行、人によるレビューのための引き渡しまでを扱います。
- **`nukadoko-verification`**: プロジェクトの verification skill(control CLI と機能の地図)の下に scenario を置きます。
  地図のどの主張を scenario が証明するか、CLI と step が 1 つのライブラリをどう共有するか、修正前にバグを赤で再現する方法、片付け後も証跡を残す方法を扱います。
- **`nukadoko-dev-tasks`**: 既存の step を短い feature に組み立てて、開発者が起動中の開発環境で実行し、テナントの作成やフラグの切り替えといった作業を行います([開発環境のタスク](dev-tasks.ja.md))。

任意の Agent Skills ホスト向けに 3 つすべてをインストールするか、インストール済みの版に対応するディレクトリを確認できます。

```sh
gh skill install meganemura/nukadoko --all
nuka skill path
```

Ruby gem の 0.7.0 以降では、nukadoko を導入した Rails アプリで `bin/rails hyperdrive:init`([Rails Hyperdrive](https://github.com/rails-hyperdrive/rails-hyperdrive))を実行すると、3 つの skill を `.claude/skills/` にインストールできます。

既存スイートの移行は一度しか起きないため skill を用意していません。
TypeScript では `docs/typescript/migration.ja.md` の [進め方の決まり](typescript/migration.ja.md#進め方の決まり)、cucumber-ruby では [Ruby リファレンス](ruby/reference.ja.md#compat-steps移行の扉) を agent に渡してください。

どの skill も、CLI 自身が出力する事実(語彙、契約、拒否理由)を書き写しません。
書き写した事実は、コマンドが変わった瞬間から古びるためです。
代わりに skill は、放っておくと agent が自分では考案しない 3 つの安全規律を定めています。

- 修復に 3 回失敗したらそこで止め、さらに推測せず状況を報告します(プロンプトで別の上限が指定されている場合はそれに従います)。
- 契約で `mutates` を宣言している step を最初に実行する前には、一度確認を取ります。
- 書き出された step record や run サマリを手で編集せず、きれいな記録を作るために削除することもありません。

こうした規律がないと、green な実行を最適化する agent は最も安価な近道、すなわち弱い assertion を選んでしまいます。

## skill なしで始める場合

skill を読み込まずに動く agent は、`llms.txt` から始めます。
この 1 ファイルに、インストール情報、作業ループ、すべてのコマンド、すべての finding code がまとまっています。

- TypeScript では `node_modules/nukadoko/llms.txt` にあります。
- Ruby では `nuka skill path` が表示する `skills/` ディレクトリの隣にあります。

両パッケージとも `llms.txt` の隣に `docs/` を同梱しているため、spec を引用する finding や skill からのリンクもインストール済みのコピー内で開けます。
`nuka --help` と `nuka init` の末尾でも `llms.txt` を案内しています。

## 監査付きの自己修復

アプリの変更で以前まで有効だった scenario が壊れたとき、nukadoko は逸脱が見える形で修復ループを組み立てます。

1. agent は `nuka do` を使って、各 step record を読みながら 1 step ずつ適応的に目標を再実行します。
   壊れた scenario をそのまま再生するのではなく、いま動く手順を調べます。
2. それらの step record は実際に通った手順を記録しており、定義上、スクリプト化された scenario から逸脱しています。
   これは修復の経緯であり証明ではないため、agent は pull request でその経緯として引用します。
3. pull request は型付き step または feature ファイルを更新します。
   証明となるのは、修復後の scenario が green で走った結果(`run.json` の該当エントリと step record)であり、他の変更と同じようにレビューされます。

手順 2 が決定的な歯止めです。
**監査証跡のない self-healing では、スイートが黙って何もテストしなくなります。**
書き換えられた scenario は通るものの、以前の確認が消えたことは見えません。
ここではレビュアーが逸脱の記録を読め、証明は常に ad-hoc なコマンド列ではなく scenario を通ります([Self-healing(監査付き)](spec.ja.md#self-healing監査付き))。

一方でこのループは、スイートが空洞化する別の経路、すなわち scenario を保ったまま `Then` が弱くなる問題は検出できません。
step record は何が走ったかを示し、claim は何が比較されたかを示しますが、その比較が受け入れ基準の意味を今も保っているかはどちらにも判定できません。
この抜けは、[正直な限界](concepts.ja.md#正直な限界)で述べているとおり pull request のレビューで捕まえる必要があります。
