# CI で nukadoko を実行する

ここで紹介するのは CI の設定例です。
この構成をそのまま使う必要はありません。
`nuka check` と `nuka run` は通常の CLI コマンドです。
すべての条件を満たすと `0` で終了し、問題があればその時点で 0 以外の終了コードを返します([README.md](../README.ja.md#running-this-in-ci) と [docs/spec.ja.md](spec.ja.md#cli-summary) の「CLI summary」を参照)。
このため、どの CI システムからでも呼び出せます。
このページでは、2 行の抜粋では収まらない内容を扱います。
具体的には、2 つの workflow ファイル全体(CLI や API のプロジェクト向けの 1 job 構成と、ブラウザを使うプロジェクト向けの workflow)、Ruby のブラウザ構成を CircleCI の config に書き起こしたもの、その中の 3 行が必要な理由、そして `npx playwright test` から移行してきたプロジェクトで通常は手動で追加する必要があり、`nuka run` が自動では決して行わない 4 つの点です。

## CLI や API のプロジェクト: job は 1 つ

`nuka init` で初期化したプロジェクトには、`nuka run` を実行するコマンドがすでに用意されています。
Ruby のプロジェクトでは `Rakefile` の `scenarios` タスク、TypeScript のプロジェクトでは `package.json` の `test:scenarios` スクリプトです。
対象を指定しない `nuka run` は `featuresDir` 配下を実行します。
実行前には、対象の scenario に対する `nuka check` の結果を報告し、error が 1 つでもあれば何も実行せずに終了コード `2` で終了します。
失敗した scenario があれば終了コード `1` で終了します。
この 2 つを区別する必要がある場合は、job の step で `$?` を参照します。
`2` は、実行前に呼び出し方やスイートを直す必要があること(不正なフラグ、不正な config、存在しない対象、`check` のエラー)を意味します。
`1` は、実行された結果として失敗したことを意味します。
したがって、step がブラウザを開かないプロジェクトでは、1 つの job だけでゲートを構成できます。

<!-- engine: ruby -->
```yaml
jobs:
  scenarios:
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - uses: ruby/setup-ruby@b3aaceaef7e0ee231b499e7b5f49c03fc1d32199 # v1.338.0
        with:
          ruby-version: "3.4"
          bundler-cache: true
      # The Rakefile's `scenarios` task; `bundle exec nuka run` when the
      # project has no such task.
      - run: bundle exec rake scenarios
```

<!-- engine: typescript -->
```yaml
jobs:
  scenarios:
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - uses: actions/setup-node@820762786026740c76f36085b0efc47a31fe5020 # v7.0.0
        with:
          node-version: 24
      - run: npm ci --ignore-scripts
      - run: npm run test:scenarios
```

`node-version` には、nukadoko が動作する 24 以降の任意のリリースを指定できます。
上記のファイルでは、長期サポート系列である 24 を使っています。
`ruby-version` には、gem が動作する 3.4 以降のリリースを指定できます。
`bundler-cache: true` を設定すると、`bundle install` が実行され、インストールした gem が workflow の実行をまたいでキャッシュされます。

ここではブラウザも Playwright 本体もインストールしません。
gem の `request` fixture は Playwright を使わずにリクエストを送るため、Ruby の job では Node がまったく不要です。
TypeScript の job では、`playwright` は nukadoko の optional な peer dependency なので、プロジェクトの `devDependencies` に明記されている場合にのみ `npm ci` でインストールされます。
`devDependencies` に記載がないのに `playwright` を必要とする step がある場合、この job はどの scenario も実行する前に、check の段階で `playwright-missing` により停止します。

`nuka check` を単独で実行することにも、次の 2 つの使い道があります。
1 つは `additionalFeatureDirs` で、このディレクトリを走査するのは `nuka check` だけです。
もう 1 つは、run が数秒で終わらない環境でも数秒以内に終えたいゲートとして使う場合です。
このゲートには run と同じ対象、つまりファイルやディレクトリ(`nuka check features/checkout`)を渡すことができ、run が停止する原因となる error が事前に報告されます。

## ブラウザのプロジェクト: そのままコピーできる workflow

以下は、`.github/workflows/nukadoko.yml` にそのまま置ける 1 ファイルの構成です。
すべての push と pull request で `nuka check` を実行し(数秒で終わり、ブラウザ不要)、それが通ったら実際に実行するゲートとして `nuka run` を実行します。
pull request では、pull request の基点に対して `nuka run --base` を実行し、変更によって各受け入れ基準に何が起きたかを断定します。
対象を指定しない `nuka check` は、壊れている箇所だけでなく、腐敗しつつある箇所についての注記も出力します。
注記は、`--fail-on` でそのコードを指定しない限り job を失敗させません。
2 つのコマンドを別々の job に分けているため、check が失敗した場合はブラウザをインストールする前に停止します。
`nuka run` も実行前に、対象の scenario を改めて check します。
そのコストは step の discovery 1 回分で、ブラウザは不要です。

ブラウザを使うプロジェクトでは、nukadoko がテストに使用しているバージョンの `playwright` を `devDependencies` に追加します(`npm install -D -E playwright@1.63.0`)。
nukadoko は `playwright` を optional な peer dependency として宣言しているため、自動ではインストールしません。
こうしておくと、下の `npm ci` で各 job にパッケージがインストールされ、ブラウザ本体のダウンロードは `run` job だけで行われます。

Ruby でブラウザを使うプロジェクトでも Node が必要です。
ただし、必要なのは `run` job だけです。
gem は依存先の `playwright-ruby-client` を通してブラウザを操作し、このクライアントは Node の `playwright` パッケージの driver を既定では `npx playwright` で起動します。
プロジェクトの `package.json` にも同じバージョンの `playwright` を追加します(`package.json` がないプロジェクトでは、この `npm install` によって作成されます)。
`run` job では Node をセットアップしてパッケージをインストールし、Ruby エンジンが起動する唯一のブラウザである Chromium をインストールします。
Ruby エンジンの `nuka check` は `playwright` パッケージを参照しないため、`check` job に必要なのは Ruby だけです。
Ruby エンジンは `$GITHUB_STEP_SUMMARY` への出力を行わないため、Ruby の `run` job では最後の step で `nuka report --format markdown` を実行して run サマリを書き出します。

<!-- engine: ruby -->
```yaml
name: nukadoko

on:
  push:
    branches: [main]
  pull_request:

jobs:
  check:
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - uses: ruby/setup-ruby@b3aaceaef7e0ee231b499e7b5f49c03fc1d32199 # v1.338.0
        with:
          ruby-version: "3.4"
          bundler-cache: true
      # PR gate: static, seconds, no browser and no Node. Put this on
      # every PR; it can fail before anything runs. Its notes (what is
      # rotting rather than what is broken) leave the exit code alone; add
      # `--fail-on <code>` for each note the team has agreed to gate on.
      - run: bundle exec nuka check

  run:
    needs: check
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - uses: ruby/setup-ruby@b3aaceaef7e0ee231b499e7b5f49c03fc1d32199 # v1.338.0
        with:
          ruby-version: "3.4"
          bundler-cache: true
      # The gem drives the browser through playwright-ruby-client, which
      # starts the driver of the Node `playwright` package with
      # `npx playwright`. These two lines bring in Node and that package,
      # at the version the project's own package.json pins.
      - uses: actions/setup-node@820762786026740c76f36085b0efc47a31fe5020 # v7.0.0
        with:
          node-version: 24
      - run: npm ci --ignore-scripts
      # `nuka run` opens a browser; install it here, not on the `check`
      # job above, which never launches one. The Ruby engine launches
      # Chromium only. `--with-deps` is a Linux-runner requirement: without
      # it, Playwright's own browser binary is present but missing the
      # system libraries it needs to actually launch.
      - run: npx playwright install --with-deps chromium
      # No step starts the app under test: `nuka run` builds and starts
      # it from the program in nukadoko.config.rb, on a port of its own,
      # waits until its ready path answers, and stops it after the
      # scenarios (docs/spec.md "Program").
      # Merge/deploy gate: executes, writes step records.
      - if: github.event_name != 'pull_request'
        run: bundle exec nuka run features/
      # On a pull request, compare with its base (docs/spec.md
      # "Verdicts"). The checkout is shallow, so fetch the base's one
      # commit first. The branch name goes through env, never straight
      # into the script.
      - if: github.event_name == 'pull_request'
        env:
          BASE_REF: ${{ github.base_ref }}
        run: |
          git fetch --no-tags --depth=1 origin "$BASE_REF:refs/remotes/origin/$BASE_REF"
          bundle exec nuka run features/ --base "origin/$BASE_REF"
      # The Ruby engine does not append to $GITHUB_STEP_SUMMARY, so this
      # step puts the newest run's Markdown summary on this job's summary
      # page, a red run's too.
      - if: always()
        run: bundle exec nuka report --format markdown >> "$GITHUB_STEP_SUMMARY"
```

<!-- engine: typescript -->
```yaml
name: nukadoko

on:
  push:
    branches: [main]
  pull_request:

jobs:
  check:
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - uses: actions/setup-node@820762786026740c76f36085b0efc47a31fe5020 # v7.0.0
        with:
          node-version: 24
      - run: npm ci --ignore-scripts
      # PR gate: static, seconds, no browser. Put this on every PR; it can
      # fail before anything runs. Its notes (what is rotting rather than
      # what is broken) leave the exit code alone; add `--fail-on <code>`
      # for each note the team has agreed to gate on.
      - run: npx nuka check

  run:
    needs: check
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - uses: actions/setup-node@820762786026740c76f36085b0efc47a31fe5020 # v7.0.0
        with:
          node-version: 24
      - run: npm ci --ignore-scripts
      # `nuka run` opens a browser; install it here, not on the `check`
      # job above, which never launches one. `chromium` is
      # `browserType`'s own default (docs/spec.md "Environments and
      # secrets"); add `firefox`/`webkit` too if `browserType` names one
      # of them. `--with-deps` is a Linux-runner requirement: without it,
      # Playwright's own browser binary is present but missing the system
      # libraries it needs to actually launch.
      - run: npx playwright install --with-deps chromium
      # No step starts the app under test: `nuka run` builds and starts
      # it from the program in nukadoko.config.ts, on a port of its own, waits until its
      # ready path answers, and stops it after the scenarios
      # (docs/spec.md "Program"). `nuka run` never reads
      # playwright.config.ts, so its `webServer` field starts nothing.
      # Merge/deploy gate: executes, writes step records. Its Markdown
      # run summary appears on this job's summary page by itself, since
      # `nuka run` appends to $GITHUB_STEP_SUMMARY whenever it is set.
      - if: github.event_name != 'pull_request'
        run: npx nuka run features/
      # On a pull request, compare with its base (docs/spec.md
      # "Verdicts"). The checkout is shallow, so fetch the base's one
      # commit first. The branch name goes through env, never straight
      # into the script.
      - if: github.event_name == 'pull_request'
        env:
          BASE_REF: ${{ github.base_ref }}
        run: |
          git fetch --no-tags --depth=1 origin "$BASE_REF:refs/remotes/origin/$BASE_REF"
          npx nuka run features/ --base "origin/$BASE_REF"
```

`pull_request` イベントでは、checkout されるのは作業ブランチと基点ブランチの先端から GitHub が作成した merge コミットです。
そのため、`origin/<base branch>` と比較すれば、pull request による変更分だけを正確に比較できます。
このような merge コミットではない checkout(手元のマシンや `push` イベントでブランチをそのまま checkout した場合)では、代わりに merge base と比較します。
その場合は `nuka run --base "$(git merge-base HEAD origin/main)"` のように指定します。
ブランチ作成後に前進した基点ブランチの先端と比較してしまうと、基点側で追加された受け入れ基準が `removed` 扱いになり、基点側で変更された受け入れ基準がこのブランチの変更として扱われます。
作業ブランチがどちらにも手を加えていなくても、そのように判定されます。
新規または変更された受け入れ基準は基点のコードに対しても実行され、run はそれを基点側の config から run ディレクトリ配下の tree で build します。
変更のない受け入れ基準は、step が変わった場合に基点の step のもとで実行されます。
そのため、job には基点の build に必要なものを用意しておく必要があります。
TypeScript では、基点側もこの checkout の `node_modules` からパッケージを解決します。
base や old の system を必要とする行だけがそこで実行されるため、増える時間は build 1 回分と変更された scenario 分、および step ファイルが変わった場合は変更のないすべての scenario 分だけです。
fetch が済んでいない場合、`nuka run` は `base-shallow` で拒否し、同じ `git fetch` コマンドを `do:` 行に出力します。

## 上の workflow が action を固定し、インストールスクリプトを止め、権限を絞る理由

2026 年 8 月、広く使われている複数の npm パッケージが侵害されました。
攻撃の起点は `package.json` の `preinstall` フックでした。
これは `npm install` を実行した瞬間に npm が自動で実行するもので、パッケージのコードを 1 行も読まないうちに動作します。
このフックは 200 を超えるファイルパスを走査して、AWS の認証情報、GitHub の個人アクセストークン、npm のトークン、SSH 鍵を探し、見つけたものを外部のサーバへ送信しました。
さらに盗み出した GitHub トークンを使って `.github/workflows/` に workflow を注入しました。
その workflow は `toJSON(secrets)` でリポジトリのシークレットをすべて読み取り、その結果をビルドの artifact へ書き込むものでした。

上記の workflow にある 3 行が、この攻撃経路の 3 つの段階にそれぞれ対処します。

- **`uses:` はタグではなくコミットを指定します。**
  `@v4` のようなタグは付け替えが可能です。
  侵害されたメンテナのアカウントから、workflow ファイル上の文字列を一切変えずにタグの向き先を別のコードへ差し替えられてしまいます。
  コミット SHA は付け替えられないため、上記の workflow では SHA を指定しています。
  これら 2 つの SHA は、執筆時点で各 action の最新リリースでもあります(`checkout` は v7.0.1、`setup-node` は v7.0.0)。
  以前このファイルで使っていた `v4` 系列から 3 メジャー進んでおり、固定し直すこの機会に移行しました。
  SHA で固定すると、動くタグによる自動更新のメリットはなくなります。
  ここで固定した SHA が自動で更新されることはありません。
  手動で上げるか、専用のツールで更新する必要があります。
  Dependabot は SHA の更新に対応していますが、あくまで選択肢の 1 つであり、この設定例として必須ではありません。
  Ruby の job でも同様に、このリポジトリの CI で使っているリリース v1.338.0 のコミットに `ruby/setup-ruby` を固定しています。
- **`npm ci --ignore-scripts` は、上記の攻撃で使われたフックを無効にします。**
  このリポジトリの `.npmrc` にはすでに `ignore-scripts=true` が設定されているため、CI 側にフラグがなくても同じ効果が得られます。
  それでもこの行にフラグを明記しているのは、この設定例を別のプロジェクトへコピーしたときに引き継がれるのが YAML だけで、このリポジトリの `.npmrc` ではないからです。
  フラグがなければ、コピー先のプロジェクトは既定ですべての依存パッケージのインストールスクリプトを実行してしまいます。
  それこそが、上記の攻撃が突いた既定の動作です。
  Ruby の workflow でも、Playwright の driver をインストールする `run` job の `npm ci` 行に同じ理由でこのフラグを付けています。
- **`permissions: contents: read` は、job 内のトークンの権限を制限します。**
  step が GitHub のトークンで何を行えるかは、個別の処理ではなく `permissions:` ブロックで決まります。
  job レベルで `permissions: contents: read` を指定すると、トークンはリポジトリの内容の読み取りだけに制限されるため、万一侵害された step があってもコミットの push や新しい workflow ファイルの作成はできません。
  このリポジトリでは既定の workflow 権限がすでに `read` であり、リポジトリのシークレットも 0 件です。
  しかし、この設定例をコピーしたときに引き継がれるのは YAML だけで、アカウントレベルの設定ではありません。
  既定が異なるリポジトリでも同じ制限を効かせるには、ファイル内にこの行を明記する必要があります。

## `npx playwright test` に対してこれが加える 4 つのこと

すでに Playwright Test の CI 構成が稼働しているチームでは、上記の大半はすでに整っています。
変わるのは次の 4 つです。

- **ブラウザのインストール行でエンジンを指定します。**
  クリーンなランナー上で `npx playwright test` を実行する場合は `npx playwright install --with-deps` だけで足ります。
  Playwright がプロジェクトの `playwright.config.ts` からインストール対象のブラウザを自動で読み取るからです。
  nukadoko は `playwright.config.ts` を読み込みません。
  代わりに `nukadoko.config.ts` の `browserType` でブラウザエンジンを選びます(既定は `"chromium"`)。
  そのため、上記のインストールコマンドではブラウザを明示的に指定しています。
  Firefox と WebKit にもそれぞれ専用のバイナリが必要です(docs/spec.ja.md の「Environment、secret」を参照)。
  `browserType`(や複数のブラウザを回す test matrix)で実際に使うものを追加してください。
  Ruby エンジンは `browserType` を参照せず Chromium だけを起動するため、インストール行には `chromium` だけを指定します。
- **テスト対象のアプリは `webServer` ではなく config のプログラムから起動します。**
  `nuka run` と `nuka do` は `playwright.config.ts` を一切読み込まないため([docs/typescript/migration-playwright-test.ja.md](typescript/migration-playwright-test.ja.md) を参照)、`webServer` フィールドからは何も起動されません。
  その役割は、プログラムの `build`、`prepare`、`serve` が担います。
  プログラムが起動しなかった場合、`page` や `request` を最初に使う step で `ECONNREFUSED` になるのではなく、`program-start-failed` とログの末尾を出力して run が失敗します(docs/spec.ja.md の「テスト対象のプログラム」を参照)。
- **run の出力には上限がありますが、それ以外には上限がありません。**
  `nuka run` は最新 `retention.runs` 回分の run を保持し、それより古い run は毎回の終了時に自動で削除します(docs/spec.ja.md の「成果物」を参照)。
  そのため、永続ランナー上でも `.nukadoko/runs/` と export の出力はその回数分のサイズに収まります。
  ただし、run ごとのファイル一覧を残す前のバージョンで出力された `allure-results/` ディレクトリは削除されません。
  GitHub ホスト型ランナーはジョブごとに新しい仮想マシンが割り当てられるため問題になりません。
  セルフホストランナーなど永続する環境では、次のいずれかで対処できます。
  ジョブの先頭で `rm -rf .nukadoko` を実行するか、`nuka clean`(`--help` を参照)を実行してください。
  後者は対象をより絞って削除します。

## チームがその上に足すもの

上記の workflow でチーム側に委ねている設定が 5 つあります。
どれも小さな追加です。

- **pull request のコメントとしての run サマリ。**
  ジョブのサマリページにはすでに表示されますが、レビュアーが通常目を通すのは pull request の画面です。
  差分内の feature とその横のサマリを並べて確認します。
  サマリは、その commit で何が実行されたかの証跡になります。
  上記の `--base` を付けた run からは、pull request の基点に対して各受け入れ基準がどうなったかも分かります。
  承認をどこに記録するか(pull request のレビューなど)はチームのプロセスに委ねられており、nukadoko が記録するのは証跡であって承認ではありません(docs/spec.ja.md の「レビュー」を参照)。
  `nuka report --format markdown --out <path>` で最新の run の同じ Markdown をファイルに出力し、次の step でコメントとして投稿します。

  <!-- engine: ruby -->
  ```yaml
  # in the `run` job, which then needs `pull-requests: write` beside
  # `contents: read`, after its `nuka run` steps
  - run: bundle exec nuka report --format markdown --out nukadoko-summary.md
    if: always()
  - name: Comment the run summary on the pull request
    if: always() && github.event_name == 'pull_request' && hashFiles('nukadoko-summary.md') != ''
    env:
      GH_TOKEN: ${{ github.token }}
    run: >-
      gh pr comment ${{ github.event.pull_request.number }}
      --body-file nukadoko-summary.md --edit-last --create-if-none
  ```

  <!-- engine: typescript -->
  ```yaml
  # in the `run` job, which then needs `pull-requests: write` beside
  # `contents: read`, after its `nuka run` steps
  - run: npx nuka report --format markdown --out nukadoko-summary.md
    if: always()
  - name: Comment the run summary on the pull request
    if: always() && github.event_name == 'pull_request' && hashFiles('nukadoko-summary.md') != ''
    env:
      GH_TOKEN: ${{ github.token }}
    run: >-
      gh pr comment ${{ github.event.pull_request.number }}
      --body-file nukadoko-summary.md --edit-last --create-if-none
  ```

  `if: always()` を付けているのは、レビュアーが最も確認する必要があるのが失敗した run だからです。
  `--edit-last` を指定すると、push のたびに新しいコメントを追加するのではなく、前回の push で投稿したコメントを更新します。
  どのサマリも `<!-- nukadoko:run -->` という行で始まるため、ほかのコメントも投稿する運用では、代わりにこの目印でサマリコメントを特定できます。
  サマリには、何が実行されたかが一覧で記録されます。
  具体的には、断定の表(受け入れ基準ごとに 1 行で、その断定と environment ごとのセルで構成されます)、コミット、environment、ブラウザ、失敗した step のエラーの 1 行目(secret は redact 済み)、そして再実行コマンドです(docs/spec.ja.md の「Records」を参照)。
  サマリ内の `seen` のリンクは、run ディレクトリからの相対パスです。
  リンク先は、Then の step が読み取った各ページについて claim を判定した読み取りの直後に撮影したスクリーンショット、またはページを読まない Then が送信したリクエストです。
  GitHub は相対パスを run ディレクトリではなく GitHub 上の URL を基準に解決するため、ジョブのサマリページやこのコメント上ではリンクが機能しません。
  それでも各リンクの末尾は `steps/<id>/judged/page.png` のような run ディレクトリ内のパスになっているため、レビュアーはアップロードした run ディレクトリ(次の項目)から該当ファイルを開けます。
  注意点として、`pull-requests: write` の権限が必要になるため、スイートを実行するジョブに pull request への書き込み権限が付与されます。
  fork からの pull request には読み取り専用のトークンしか渡されないため、そこではこの step が失敗します。
  fork からの pull request を受け付ける場合は、この step を別のジョブへ切り出してください。
- **build artifact としての run ディレクトリ。**
  1 回の `nuka run` が計測した内容は、すべて `.nukadoko/runs/<run_id>/` という 1 つのディレクトリに収まります。
  ここには `run.json`、`summary.md`、および trace、スクリーンショット、`http.jsonl` を含む各 step record が入ります(docs/spec.ja.md の「State directory」を参照)。
  `run.json` 内のパスはそのディレクトリからの相対パスなので、ダウンロードしたコピーでもランナー上と同じように参照できます。
  `run` ジョブに次の step を追加すると、このディレクトリをアップロードできます。

  ```yaml
  - name: Upload the run directory
    if: always()
    uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
    with:
      name: nukadoko-runs
      path: .nukadoko/runs/
      # `.nukadoko` starts with a dot, and upload-artifact skips every
      # file inside such a directory unless this is set.
      include-hidden-files: true
      if-no-files-found: ignore
      retention-days: 14
  ```

  `if: always()` を付けているのは、コメント投稿の step と同じ理由です。
  ダウンロードして確認されるのは主に失敗した run です。
  GitHub ホスト型ランナーでは、このディレクトリにこのジョブの run だけが入ります。
  永続ランナーでは、retention によって保持されているすべての run が入ります。
  展開したディレクトリ内の `summary.md` では、各リンクが同じディレクトリ配下のファイルを指しているため、`seen` のリンクをそのまま開けます。
  `nuka do` の record はこのディレクトリ外の `.nukadoko/do/` に保存されますが、CI ジョブで `nuka do` を実行することはありません。
  trace にはブラウザの cookie が含まれ、スクリーンショットには画面の表示内容がそのまま写っているため、最初にアップロードする前に、誰に artifact の閲覧を許可するか決めておいてください(下の「このページが主張しないこと」を参照)。
- **run の結果に応じて処理するスクリプト。**
  失敗した scenario ごとに issue を作成する step や、失敗分を再実行する step では、stderr ではなく `run.json` を読み込みます。
  `nuka run features/ --json > run.json` で標準出力に書き出せ、`--json` の有無にかかわらず同じ内容が `.nukadoko/runs/<run_id>/run.json` に保存されます。
  `scenarios` の各要素には、scenario の status、各 step の情報(行番号、status、step record、エラー)、および失敗した scenario を再実行するための `do` コマンドが含まれます(docs/spec.ja.md の「Scenario(スクリプト化された経路)」を参照)。
  `table` には、受け入れ基準ごとの断定(`held`、`proven`、`failed`)とその理由が記録されます(docs/spec.ja.md の「断定」を参照)。
- **matrix を使わず 1 つの job で機能フラグの両側をテストする。**
  フラグの値ごとに同じ job を走らせていた構成(`CHECKOUT_V2: ["", "1"]` に対する `strategy.matrix`)では、代わりに各値を config のプログラムの environment として宣言し、`conditions` にそれぞれの側を指定します(docs/spec.ja.md の「断定」を参照)。
  step のコマンドは `nuka run features/` のままでかまいません。
  `--env` を付けずに実行すると、1 つの job 内の 1 回の run で各 environment が実行され、run サマリの表に各 scenario の両側の結果が並びます。
  `@with:checkout_v2` タグを付けた scenario は、フラグが有効な側では必須、無効な側では対照となり、無効な側で Then が成り立たなければその行は `proven` になります。
  2 つの job に分けた場合に分かるのは各側が green だったことだけですが、1 回の run にまとめれば scenario が両側の違いを判別できたことまで示せます。
  job の成否は `nuka run` の終了コードで判定しますが、対照の失敗でこの終了コードが赤になることはありません。
  `nuka report --format messages` から生成する JUnit レポートは対照を除外するため、こちらも対照によって赤になることはありません。
  ただし、JUnit レポートは `--base` 実行時の `unproven` や `moved` の行を失敗として扱わないため、ゲートには使えません。
  Allure レポートでは、失敗した対照が `<scenario> (control)` という名前の失敗 result として表示されます。
  これはその失敗自体が証明であるため、意図された挙動です。
- **ランナーの実行頻度に合わせて `retention.runs` を調整する。**
  既定では最新 20 回分の run が保持されます。
  merge ごとと毎晩実行される永続ランナーでは数日で 20 回に達してしまい、`nuka report` と `nuka do --use` は保持されている run しか参照できません。
  上限値を決める前に、1 週間あたりの実行回数を測ってください。

## CircleCI での Ruby のプロジェクト

上記のブラウザ向け workflow を、`nukadoko.config.rb` に program を定義した Ruby プロジェクト用の 1 つの `.circleci/config.yml` にまとめたものです。
構成は 1 job です。
`nuka check` はブラウザをインストールするどの step よりも先に実行され、error があれば終了コード `1` で終了してその時点で job を止めます。
`nuka run` は、scenario または受け入れ基準が失敗すると `1`、拒否して何も実行しなかった場合は `2` で終了します。
CircleCI では、`0` 以外の終了コードが返ると job が失敗扱いになります。

<!-- engine: ruby -->
```yaml
version: 2.1

jobs:
  scenarios:
    docker:
      # cimg/ruby:3.4.13-node, named by its digest
      - image: cimg/ruby@sha256:2b3e8e5d16b1e1f223977665a939b192f96b08318e201a47cd97f041d0924398
    steps:
      # A full clone: the default blobless clone leaves out the files of
      # older commits, and `--base` builds the base commit's tree.
      - checkout:
          method: full
      - run: bundle install
      # A step reads secrets from env files only, never from the job's
      # environment. `envFiles` names this file and .gitignore lists it,
      # so every value in it is redacted from the records. The single
      # quotes keep a `#` in a value.
      - run: printf "API_KEY='%s'\n" "$API_KEY" > .env.ci
      # Static, seconds, no browser: an error stops the job here.
      - run: bundle exec nuka check
      # playwright-ruby-client starts the driver of the Node `playwright`
      # package with `npx playwright`, at the version package.json pins.
      # The Ruby engine launches Chromium only.
      - run: npm ci --ignore-scripts
      - run: npx playwright install --with-deps chromium
      # `nuka run` starts the program in nukadoko.config.rb itself. On a
      # branch, it compares each criterion with where the branch left main.
      - run: |
          if [ "$CIRCLE_BRANCH" = main ]; then
            bundle exec nuka run features/
          else
            git fetch --no-tags origin "main:refs/remotes/origin/main"
            bundle exec nuka run features/ --base "$(git merge-base HEAD origin/main)"
          fi
      # store_artifacts runs after a failed step too: a red run is the one
      # somebody opens.
      - store_artifacts:
          path: .nukadoko/runs
          destination: nukadoko-runs

workflows:
  nukadoko:
    jobs:
      - scenarios:
          context: nukadoko-secrets
```

- **image はダイジェストで指定します。**
  cimg のタグは付け替えられることがあります。
  実際、`3.4` は 2026-11-19 に新しいビルドへ切り替わりました。
  ダイジェストは変わらないため、GitHub の workflow でタグではなくコミットを指定するのと同じ理由で使います。
  `-node` バリアントには、Playwright の driver を動かすための Node が含まれています。
  また、この config では orb を使っていません。
  orb はリポジトリ外から読み込まれて job 内で実行されるコードであり、上記の step には不要だからです。
- **secret は context またはプロジェクトの環境変数から、env file 経由で渡します。**
  `env` fixture はプロセスの環境変数を一切読み込みません([docs/spec.ja.md](spec.ja.md#environmentsecret) の「Environment、secret」を参照)。
  そのため job 内で、step が参照する値を env file に書き出しています。
  config でそのファイルを `Nukadoko.config(envFiles: [".env.ci"], program: ...)` のように指定し、`.gitignore` に登録します。
  git で無視される env file は secret として扱われるため、その中の値はすべて記録から redact されます。
  テスト対象のプログラムには、job の環境変数がそのまま渡されます([env](spec.ja.md#env))。
- **`--base` は merge base と比較します。**
  CircleCI はブランチを merge コミットとしてではなくそのまま checkout します。
  そのため run では、上記の `push` イベント時と同じく、ブランチが `main` から分岐したコミットと比較します。
  pull request の merge 先が異なる場合は、`main` をそのブランチ名に書き換えてください。
- **run ディレクトリが artifact になります。**
  `.nukadoko/runs/<run_id>/` には、`run.json`、run サマリの `summary.md`、および trace を含む各 step record が入ります。
  Ruby エンジンが run サマリを出力するのはこの場所だけです。
  trace は redact されません(次の節を参照)。

## このページが主張しないこと

上記の workflow はいずれも、GitHub Actions 上で実際に実行したわけではありません。
このリポジトリ内からは実行する手段がないためです。
代わりに確認したのは次の内容です。
まず、YAML として正しくパースできることを確認しました。
`npm run test:scenarios` は、本パッケージの tarball を新規インストールした CLI プロジェクトで成功と失敗の両方を実行しました。
また、TypeScript の workflow にある `nuka` コマンドはすべて(単一の feature ファイルだけでなく、上記で使っているディレクトリ形式の `nuka run features/` を含む)、実際に `npm install` した本パッケージのコピーに対して実行しました。
Ruby の workflow については、`ruby/` ディレクトリからビルドした gem を Gemfile の `path:` で導入し、CLI プロジェクトで `rake scenarios` の成功と失敗の両方を実行したほか、`--base` を含む各 `nuka` コマンドを実行しました。
ブラウザの scenario も Ruby エンジンで実行しました。
`package.json` で固定した `playwright` を `npm ci --ignore-scripts` でインストールしたうえで、driver は `npx playwright` から起動しました。
「チームがその上に足すもの」にある pull request のコメント投稿 step も実行していません。
`gh pr comment` のフラグは `gh` のヘルプで確認したのみで、実際の pull request に対しては試していません。
`npx playwright install --with-deps chromium` は `--dry-run` で確認したのみで、最後まで実行していません。
`--with-deps` は Linux ランナー以外では何もしないため(このリポジトリには Linux ランナーがありません)、ダウンロード自体はここでは試していません。
上記の `uses:` 行にある 2 つのコミット SHA は、GitHub の API で確認しました。
`repos/actions/checkout/git/ref/tags/v7.0.1` と `setup-node` の対応するエンドポイントをそれぞれ 1 回ずつ呼び出し、コメントに記載のコミットだけを指していることを確認しました。
`ruby/setup-ruby` の SHA は `git ls-remote https://github.com/ruby/setup-ruby` で確認しました。
タグ `v1.338.0` がそのコミットを指しています。
これはこのリポジトリの CI で使っている固定先であり、最新リリースではありません。
「チームがその上に足すもの」にある `upload-artifact` の SHA は、`git ls-remote https://github.com/actions/upload-artifact` で確認しました。
タグ `v7.0.2` がそのコミットを指しており、執筆時点の最新リリースタグです。
そのコミットにある `action.yml` では、この step が使う入力がすべて宣言されています。
アップロードの step 自体は実行していません。
この workflow は、実際のランナー上で成功を確認済みのファイルとしてではなく、調整して使うための出発点として読んでください。

CircleCI の config も、CircleCI 上では実行していません。
その `run` の各 step は、`bash -eo pipefail` のもとで順に、Ruby 3.4.10 と `origin` を設定した使い捨ての git リポジトリを使って実行しました。
gem は `ruby/` からビルドしたものを Gemfile の `path:` で導入し、ブラウザの scenario で試しました。
`main` では、run は `0` で終了しました。
受け入れ基準を 1 つも変更していないブランチでの `--base` 実行では、2 つの受け入れ基準が成り立ち(`held`)、`0` で終了しました。
基点ですでに通る scenario を追加したブランチでは、`criterion-unproven` で `1` で終了しました。
gem は `#` を含む secret を env file から欠落なく読み込み、run はそれを `http.jsonl` で redact しました。
image、`checkout`、context、`store_artifacts` は試していません。
ダイジェストはタグ `3.4.13-node` について Docker Hub のレジストリから取得し、`checkout` と `store_artifacts` のキーは CircleCI の設定リファレンスから確認しました。

`nuka report --format allure` で Allure レポートを生成する場合、ジョブ終了後にその出力をどこへ送るかについても、このページでは扱いません(run 自体は Allure の出力を作成しません)。
trace とスクリーンショットは redact されません(docs/spec.ja.md の「Environment、secret」を参照)。
同じディレクトリにある `http.jsonl` では secret が置き換えられていますが、trace には cookie を含むブラウザの状態がそのまま保存され、スクリーンショットにも画面の表示内容がそのまま写ります。
artifact としてアップロードした run ディレクトリや `allure-results/`、チャットに貼り付けた生成済みレポートには、そのすべてが含まれます。
ランナー内に留めるか、最初にアップロードする前に誰に閲覧を許可するか決めておいてください。
