# CI で nukadoko を実行する

ここで紹介するのは CI の設定例です。
この構成をそのまま使う必要はありません。
`nuka check` と `nuka run` は通常の CLI コマンドです。
すべての条件を満たすと `0` で終了し、問題があればその時点で 0 以外の終了コードを返します([README.md](../README.ja.md#running-this-in-ci) と [docs/spec.ja.md](spec.ja.md#cli-summary) の「CLI summary」を参照)。
このため、どの CI システムからでも呼び出せます。
このページが埋めるのは 2 行の抜粋には書けないものです。
すなわち、丸ごと 2 つの workflow ファイル(CLI や API のプロジェクトのための 1 つの job と、ブラウザのプロジェクトの workflow)、CircleCI の config にした Ruby のブラウザの workflow、そのうち 3 行が存在する理由、そして `npx playwright test` から来たプロジェクトが自分の手で足す必要があり、`nuka run` が自分では決してやらない 4 つのことです。

## CLI や API のプロジェクト: job は 1 つ

`nuka init` で準備したプロジェクトには、`nuka run` を実行するコマンドが既に 1 つあります。
Ruby のプロジェクトでは `Rakefile` の `scenarios` タスク、TypeScript のプロジェクトでは `package.json` の `test:scenarios` スクリプトです。
対象を渡さない `nuka run` は `featuresDir` を実行します。
何かを実行する前に、その scenario について `nuka check` が報告する内容を報告し、error が 1 つでもあれば何も実行せずに `2` で終了します。
失敗した scenario があれば `1` で終了します。
この 2 つを区別する必要がある job の step は `$?` を読みます。
`2` は、実行できるようになる前に呼び出し方か suite を直すこと(不正なフラグ、不正な config、存在しない対象、`check` のエラー)を意味します。
`1` は、実行されて何かが red になったことを意味します。
そのため、step がブラウザを開かないプロジェクトでは、1 つの job がゲートのすべてです。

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

`node-version` には nukadoko が動くどのリリースでも指定できます。
22 系なら 22.18 以降、それ以外は 23.6 以降で、フラグなしで `.ts` ファイルを読み込めるリリースです。
これらのファイルでは長期サポートの系列である 24 を使います。
`ruby-version` には、gem が動く 3.4 以降のリリースを指定できます。
`bundler-cache: true` は `bundle install` を実行し、インストールした gem を workflow の実行をまたいでキャッシュします。

ここではブラウザも Playwright 自体もインストールしません。
Ruby の job は Node をまったく必要としません。
gem の `request` fixture は Playwright を使わずにリクエストを送るからです。
TypeScript の job では、`playwright` は nukadoko の optional な peer dependency なので、`npm ci` がそれを入れるのは、自分の `devDependencies` にそれを書いたプロジェクトだけです。
それを書いていないプロジェクトにそれを必要とする step があれば、この job はどの scenario も実行する前に、check で `playwright-missing` として止まります。

単独の `nuka check` には、まだ 2 つの使い道があります。
1 つは `additionalFeatureDirs` で、これを辿るのは `nuka check` だけです。
もう 1 つは、run が数秒で終わらないときにも数秒で終わらなければならないゲートです。
このゲートは run と同じ対象、つまりファイルやディレクトリ(`nuka check features/checkout`)を受け、それについて run が止まるはずの error を報告します。

## ブラウザのプロジェクト: そのままコピーできる workflow

これは 1 つのファイル、`.github/workflows/nukadoko.yml` です。
すべての push と pull request で `nuka check` を実行し(数秒、ブラウザ不要)、それが通ったら `nuka run` を実行します(実際に実行するゲート)。
pull request では、pull request の基点に対して `nuka run --base` を実行するので、run は変更が各受け入れ基準に何をしたかを断定します。
対象を指定しない `nuka check` は、壊れているものではなく腐りつつあるものについての注記も出力します。
注記は、`--fail-on` がその code を名指さない限り job を失敗させません。
2 つのコマンドを 2 つの job に分けているので、check が失敗すればブラウザをインストールする前に止まります。
`nuka run` も実行の前に自分の scenario を改めて check します。
その費用は step の discovery 1 回分で、ブラウザは要りません。

ブラウザのプロジェクトは、nukadoko がテストしているバージョンの `playwright` を自分の `devDependencies` に書きます(`npm install -D -E playwright@1.63.0`)。
nukadoko はそれを optional な peer dependency として宣言しており、インストールはしません。
すると下の `npm ci` の行がどの job でもそのパッケージを入れ、ブラウザをダウンロードするのは `run` job だけです。

Ruby のブラウザのプロジェクトにも Node が要ります。
ただし要るのは `run` job だけです。
gem は依存する `playwright-ruby-client` を通してブラウザを動かし、このクライアントは Node の `playwright` パッケージの driver を、既定では `npx playwright` で起動します。
プロジェクトは自分の `package.json` に同じバージョンの `playwright` を書きます(`package.json` の無いプロジェクトでは、同じ `npm install` がそれを書きます)。
`run` job は Node を準備してそのパッケージを入れ、Ruby エンジンが起動する唯一のブラウザである Chromium をインストールします。
`check` job に要るのは Ruby だけです。
Ruby エンジンの `nuka check` はそのパッケージを探さないからです。
Ruby エンジンは `$GITHUB_STEP_SUMMARY` に書かないので、Ruby の `run` job は最後の step で、`nuka report --format markdown` を使ってサマリをそこへ書きます。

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

`pull_request` イベントでは、checkout はブランチと基点のブランチの先端から GitHub が作った merge コミットです。
そのため `origin/<base branch>` と比べると、pull request が変えたものをちょうど比べます。
そのような merge コミットではない checkout(手元のマシンや `push` イベントで、ブランチをそのまま checkout したもの)は、代わりに merge base と比べます。
`nuka run --base "$(git merge-base HEAD origin/main)"` です。
ブランチを始めてから先へ進んだ基点のブランチの先端と比べると、そこで足された受け入れ基準は `removed` と読まれ、そこで変わった受け入れ基準はブランチが変えたものと読まれます。
ブランチがどちらにも触れていなくても、そう読まれます。
新しいか変わった受け入れ基準は基点のコードに対しても走り、run はそれを基点自身の config から、run ディレクトリの下の tree で build します。
変わっていない受け入れ基準は、step が変わったとき基点の step のもとで走ります。
そのため job には基点の build に要るものが必要です。
TypeScript では、基点はこの checkout の `node_modules` からパッケージを解決します。
base や old の system を要する行だけがそこで走るので、増える時間は 1 回の build と変わった scenario、そして step ファイルが変わったときは変わっていないすべての scenario です。
fetch が無ければ、`nuka run` は `base-shallow` で拒否し、同じ `git fetch` を `do:` の行に出します。

## 上の workflow が action を固定し、インストールスクリプトを止め、権限を絞る理由

2026 年 8 月、広く使われている npm パッケージ群が複数、侵害されました。
攻撃の経路は `package.json` の `preinstall` フックから始まりました。
これは `npm install` を実行した瞬間に npm が自動で実行するもので、誰もそのパッケージ自身のコードを 1 行も読まないうちに動きます。
このフックは 200 を超えるファイルパスを走査して、AWS の認証情報、GitHub の個人アクセストークン、npm のトークン、SSH 鍵を探し、見つけたものをプロジェクトの外のサーバへ送りました。
盗んだ GitHub トークンを使って、同じ攻撃はさらに `.github/workflows/` へ workflow を注入しました。
その workflow は `toJSON(secrets)` でリポジトリのシークレットをすべて読み、その結果をビルドの artifact へ書き込むものでした。

上の workflow の 3 行が、その経路の 3 つの部分にそれぞれ答えます。

- **`uses:` はタグではなくコミットを名指しします。**
  `@v4` のようなタグは動きます。
  侵害されたメンテナのアカウントは、読み手が workflow ファイルで目にする文字列を変えないまま、そのタグを別のコードへ付け替えられます。
  コミット SHA は同じようには動かないので、上の workflow は SHA を名指しています。
  上の 2 つの SHA は、この文章を書いている時点でそれぞれの action の最新リリースでもあります(`checkout` は v7.0.1、`setup-node` は v7.0.0)。
  これはこのファイルが以前に使っていた `v4` の系列から 3 メジャー先で、固定をやり直すこの機会がそこへ移る潮時でした。
  SHA へ固定することは、動くタグが運んでいた自動の更新と引き換えです。
  ここに書かれたものは自分からピンを進めません。
  誰かが手で進めるか、そのために作られた道具に進めさせる必要があります。
  Dependabot は SHA のピンを更新できます。
  それはいくつかある選択肢の 1 つであって、このレシピが求めるものではありません。
  Ruby の job も `ruby/setup-ruby` を同じように、このリポジトリ自身の CI が使うリリースである v1.338.0 のコミットに固定します。
- **`npm ci --ignore-scripts` は上の攻撃が使ったフックを止めます。**
  このリポジトリ自身の `.npmrc` はすでに `ignore-scripts=true` を設定しているので、CI の行に無くてもこの効果はすでにここで効いています。
  それでもこのフラグを行そのものに書くのは、このレシピを別のプロジェクトへコピーする読み手が持っていくのが YAML であって、このリポジトリの `.npmrc` ではないからです。
  行そのものにフラグが無ければ、そのプロジェクトはすべての依存のインストールスクリプトを既定で実行します。
  それは上の攻撃が頼った、まさにその既定です。
  Ruby の workflow では、Playwright の driver を入れる `run` job の `npm ci` の行が、同じ理由でこのフラグを持ちます。
- **`permissions: contents: read` は job の中のトークンにできることを絞ります。**
  step が GitHub 自身のトークンで何をできるかは `permissions:` ブロックが決めるものであって、その場その場で決まるものではありません。
  job レベルの `permissions: contents: read` はそのトークンをリポジトリの内容を読むことだけに絞るので、すでに侵害された step であっても、それを使ってコミットを push したり新しい workflow ファイルを書いたりはできません。
  このリポジトリ自身の既定の workflow permission はすでに `read` で、リポジトリのシークレットも 0 件です。
  ですが、このレシピをコピーする読み手が持っていくのは YAML であって、このリポジトリのアカウントレベルの設定ではありません。
  既定が違うリポジトリでは、同じ行をファイル自身に書き込む必要があります。

## `npx playwright test` に対してこれが加える 4 つのこと

すでに動いている Playwright Test の CI 構成から来たチームは、上の大部分をすでに持っています。
変わるのはこの 4 つです。

- **ブラウザのインストール行がエンジンを名指しします。**
  新しいランナー上で `npx playwright test` は `npx playwright install --with-deps` だけで済みます。
  Playwright 自身が、どのブラウザをインストールするかをプロジェクト自身の `playwright.config.ts` から読むからです。
  nukadoko には読み込む先の `playwright.config.ts` がありません。
  代わりに `nukadoko.config.ts` の `browserType` がエンジンを選びます(既定は `"chromium"`)。
  だから上のインストールコマンドはそれを明示的に名指しています。
  firefox と webkit もそれぞれ自分自身のバイナリを必要とします(docs/spec.ja.md の「Environment、secret」を参照)。
  `browserType`(や、それを渡り歩く test matrix)が実際に必要とするものを足してください。
  Ruby エンジンは `browserType` を読まず、Chromium だけを起動します。
  だからそのインストール行は `chromium` だけを名指します。
- **テスト対象のアプリは `webServer` ではなく config のプログラムから起動します。**
  `nuka run` と `nuka do` は `playwright.config.ts` を一切読みません([docs/typescript/migration-playwright-test.ja.md](typescript/migration-playwright-test.ja.md) を参照)。
  だからその `webServer` フィールドは何も起動しません。
  その役目はプログラムの `build`、`prepare`、`serve` が果たします。
  起動しなかったプログラムは、`page` や `request` に触れる最初の step の `ECONNREFUSED` ではなく、`program-start-failed` とログの末尾で run を失敗させます(docs/spec.ja.md の「テスト対象のプログラム」を参照)。
- **run が残すものには上限があり、それ以外にはありません。**
  `nuka run` は最新 `retention.runs` 回分の run を保ち、それより古い run を毎回の run の終わりに自分で消します(docs/spec.ja.md の「成果物」を参照)。
  だから永続するランナーでも、`.nukadoko/runs/` と export の出力はその回数ぶんの大きさに留まります。
  決して消さないのは、nukadoko が run ごとのファイル一覧を残すようになる前に書かれた `allure-results/` です。
  GitHub がホストするランナーはジョブごとに新しい仮想マシンなので、そこでは問題になりません。
  セルフホストや、それ以外の理由で永続するランナーでは、それに対して手当てが 2 つあります。
  ジョブの先頭で `rm -rf .nukadoko` するか、`nuka clean`(自身の `--help` を参照)を叩くかです。
  後者は同じことをより狭く行います。

## チームがその上に足すもの

上の workflow がチームに委ねているものが 5 つあります。
どれも小さいものです。

- **pull request のコメントとしての run サマリ。**
  ジョブのサマリページにはすでに表示されますが、レビュアーが読むのは pull request です。
  差分の中の feature と、その横のサマリを読みます。
  サマリは、その commit で何が走ったかの証跡です。
  上の `--base` の run からは、pull request の基点に対して各受け入れ基準がどうなったかも分かります。
  承認をどこに記録するか(pull request のレビューなど)はチームのプロセスで、nukadoko が記録するのは証跡であり承認ではありません(docs/spec.ja.md の「レビュー」を参照)。
  `nuka report --format markdown --out <path>` は最新の run の同じ Markdown をファイルに書き、もう 1 つの step がそれを投稿します。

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

  `if: always()` があるのは、レビュアーが最も読む必要があるのが赤い run だからです。
  `--edit-last` は、push のたびにコメントを足すのではなく、前の push が残したコメントを更新します。
  どのサマリも `<!-- nukadoko:run -->` という行で始まるので、ほかのコメントも投稿する step は、代わりにこの目印でこのコメントを見つけられます。
  サマリは何が走ったかを名指しします。
  断定の表(受け入れ基準ごとに 1 行で、その断定と environment ごとのセルを持ちます)、コミット、environment、ブラウザ、失敗した step のエラーの 1 行目(secret はすでに伏せてあります)、そしてそれを再実行するコマンドです(docs/spec.ja.md の「Records」を参照)。
  サマリの `seen` のリンクは、run のディレクトリからの相対パスです。
  リンク先は、Then が読んだ各ページを claim を判定した読み取りの直後に撮ったスクリーンショット、またはページを読まない Then が送ったリクエストです。
  GitHub はそれを run のディレクトリではなく自分の URL に対して解決するので、ジョブのサマリページとこのコメントでは、どこにもつながりません。
  それでも各リンクの行き先は `steps/<id>/judged/page.png` のような run のディレクトリの中のパスで終わるので、レビュアーはアップロードした run のディレクトリ(次の項目)でそれを開きます。
  代償は `pull-requests: write` の権限です。
  suite を走らせるジョブが pull request に書き込めるようになります。
  fork からの pull request は読み取り専用のトークンを受け取るので、そこではこの step は失敗します。
  fork からの pull request を受け付けるチームは、この step を別のジョブに移します。
- **build artifact としての run ディレクトリ。**
  1 回の `nuka run` が計測したものは、すべて 1 つのディレクトリ `.nukadoko/runs/<run_id>/` にあります。
  `run.json`、`summary.md`、そして trace、screenshot、`http.jsonl` を持つ各 step record です(docs/spec.ja.md の「State directory」を参照)。
  `run.json` の中のパスはそのディレクトリからの相対パスなので、ダウンロードした写しもランナーの上のものと同じように読めます。
  `run` ジョブにもう 1 つ step を足すと、それをアップロードできます。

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

  `if: always()` があるのは、コメントの step と同じ理由です。
  誰かがダウンロードするのは赤い run です。
  GitHub がホストするランナーでは、このディレクトリはこのジョブの run だけを持ちます。
  永続するランナーでは、retention が保ったすべての run を持ちます。
  展開したディレクトリの `summary.md` では、`seen` のリンクが開けます。
  どれも隣にあるファイルを指すからです。
  `nuka do` の record は、その外の `.nukadoko/do/` にあります。
  CI のジョブは `nuka do` を走らせないからです。
  trace はブラウザの cookie を持ち、screenshot は画面に出ていたものを持つので、最初のアップロードの前に誰が artifact を開いてよいかを決めてください(下の「このページが主張しないこと」を参照)。
- **run の結果に基づいて動くスクリプト。**
  失敗した scenario ごとに issue を作る step や、それらを再実行する step は、stderr ではなく `run.json` を読みます。
  `nuka run features/ --json > run.json` がそれを出力し、run はどちらの場合も同じファイルを `.nukadoko/runs/<run_id>/run.json` に書きます。
  その `scenarios` のエントリは、各 scenario の status と、行、status、step record、エラーを持つ step を持ち、失敗した scenario はそれを再実行する `do` コマンドを持ちます(docs/spec.ja.md の「Scenario(スクリプト化された経路)」を参照)。
  その `table` は、受け入れ基準ごとの断定(`held`、`proven`、`failed`)とその理由を持ちます(docs/spec.ja.md の「断定」を参照)。
- **matrix ではなく 1 つの job で、機能のスイッチの両側。**
  フラグの値ごとに同じ job を走らせていたスイート(`CHECKOUT_V2: ["", "1"]` に対する `strategy.matrix`)は、代わりに各値を config のプログラムの environment として宣言し、その側を `conditions` に名指します(docs/spec.ja.md の「断定」を参照)。
  step は `nuka run features/` のままです。
  `--env` の無い run がそれらの environment をそれぞれ 1 つの job の 1 回の run で走らせ、サマリの表が各 scenario を両側で示します。
  `@with:checkout_v2` の tag を付けた scenario は、フラグが入っているところで必須、切れているところで対照で、そこで Then が成り立たなければ、その行は `proven` です。
  2 つの job が言えるのは、それぞれの側が green だったことです。
  1 回の run は、scenario が 2 つを見分けたことを言えます。
  job は、対照が赤にすることのない `nuka run` の終了コードでゲートします。
  `nuka report --format messages` から作る JUnit のレポートは対照を外すので、対照がそれを赤にすることもありません。
  ただし `--base` のもとでは `unproven` や `moved` の行を失敗として示さないので、ゲートにはなりません。
  Allure のレポートは、失敗した対照を `<scenario> (control)` という名前の失敗した result として、設計どおり示します。
  その失敗こそが証明だからです。
- **ランナー自身の速さに合わせた `retention.runs`。**
  既定は最新 20 回の run を残します。
  merge のたびと毎晩に走る永続ランナーは数日で 20 に達し、`nuka report` と `nuka do --use` は保持された run しか読みません。
  数字を決める前に、1 週間の速さを測ってください。

## CircleCI での Ruby のプロジェクト

上のブラウザの workflow を、`nukadoko.config.rb` に program を持つ Ruby のプロジェクトのための 1 つの `.circleci/config.yml` にしたものです。
job は 1 つです。
`nuka check` はブラウザをインストールするどの step よりも先に走り、error があれば `1` で終了して、そこで job を止めます。
`nuka run` は、scenario か受け入れ基準が失敗すると `1` で、拒否して何も実行しなかったときは `2` で終了します。
CircleCI は `0` 以外の終了で job を失敗にします。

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

- **image はダイジェストで名指しします。**
  cimg のタグは付け替えられることがあります。
  `3.4` は 2026-11-19 に新しいビルドへ移りました。
  ダイジェストは動きません。
  GitHub の workflow がタグではなくコミットを名指しするのと同じ理由です。
  `-node` の版には、Playwright の driver が動く Node が入っています。
  この config は orb を使いません。
  orb はリポジトリの外から来て job の中で動くコードで、上の step はどれもそれを必要としないからです。
- **secret は context かプロジェクトの環境変数から、env file を通して渡します。**
  `env` fixture はプロセスの環境変数を決して読みません([docs/spec.ja.md](spec.ja.md#environmentsecret) の「Environment、secret」を参照)。
  そのため job は、step が読む値を env file に書き出します。
  config がそのファイルを `Nukadoko.config(envFiles: [".env.ci"], program: ...)` のように名指しし、`.gitignore` がそれを載せます。
  無視される env file は secret の出どころなので、その中の値はすべて記録から伏せられます。
  プログラムは job の環境変数をそのまま受け取ります([env](spec.ja.md#env))。
- **`--base` は merge base と比べます。**
  CircleCI はブランチを merge コミットとしてではなく、そのまま checkout します。
  そのため run は、上の `push` イベントのときと同じく、ブランチが `main` から分かれたコミットと比べます。
  pull request の merge 先のブランチを `main` の代わりに書いてください。
- **run ディレクトリが artifact です。**
  `.nukadoko/runs/<run_id>/` は、`run.json`、run サマリの `summary.md`、そして trace を持つ各 step record を持ちます。
  Ruby エンジンはサマリをそこにしか書きません。
  trace は伏せられません(次の節を参照)。

## このページが主張しないこと

上のどの workflow も、GitHub Actions の中で実際に実行してはいません。
このリポジトリの中では、それを実行する手段が無いからです。
代わりに確かめたのは次のことです。
`npm run test:scenarios` は、本パッケージの tarball を新しくインストールした CLI のプロジェクトで、green と red の両方を実行しました。
この YAML は妥当な YAML としてパースできること、そして TypeScript の workflow にある `nuka` コマンドはすべて(上で使っているディレクトリ形式の `nuka run features/` も、1 つの feature ファイルだけでなく)、実際に `npm install` した本パッケージのコピーに対して実行したことです。
Ruby の workflow については、このリポジトリの `ruby/` ディレクトリから作った gem を Gemfile の `path:` で入れ、CLI のプロジェクトで `rake scenarios` を green と red の両方で実行し、そこに出てくる `nuka` コマンドを `--base` も含めてそれぞれ実行しました。
ブラウザの scenario も Ruby エンジンで走らせました。
`package.json` が固定した `playwright` を `npm ci --ignore-scripts` で入れたあと、driver は `npx playwright` から起動しました。
「チームがその上に足すもの」にある pull request のコメント step も実行していません。
その `gh pr comment` のフラグは `gh` 自身のヘルプから読んだもので、実際の pull request に対して試してはいません。
`npx playwright install --with-deps chromium` は自身の `--dry-run` で確かめただけで、最後まで実行してはいません。
`--with-deps` は Linux ランナーの外では何もしないため(このリポジトリには Linux ランナーがありません)、ダウンロード自体はここでは試していません。
上の `uses:` 行にある 2 つのコミット SHA は、GitHub 自身の API に照らして確かめました。
`repos/actions/checkout/git/ref/tags/v7.0.1` と `setup-node` の同等のエンドポイントをそれぞれ 1 回ずつ呼び、それぞれがコメントの主張どおりのコミットを名指ししていて、他の何も指していないことを確かめました。
`ruby/setup-ruby` の SHA は、`git ls-remote https://github.com/ruby/setup-ruby` で確かめました。
タグ `v1.338.0` はそのコミットを名指ししています。
これはこのリポジトリ自身の CI が使う固定先で、最新のリリースではありません。
「チームがその上に足すもの」にある `upload-artifact` の SHA は、`git ls-remote https://github.com/actions/upload-artifact` で確かめました。
タグ `v7.0.2` はそのコミットを名指ししており、これを書いた時点で最新のリリースタグです。
そこにある `action.yml` は、この step が使う入力をすべて宣言しています。
アップロードの step そのものは実行していません。
この workflow は、実際のランナー上で green になるのを見届けたファイルとしてではなく、手を加えるための出発点として読んでください。

CircleCI の config も、CircleCI の上では実行していません。
その `run` の step は、`bash -eo pipefail` のもとで順に、Ruby 3.4.10 で、`origin` を持つ使い捨ての git リポジトリの中で実行しました。
gem は `ruby/` から作って Gemfile の `path:` で入れ、ブラウザの scenario を使いました。
`main` では、run は `0` で終了しました。
受け入れ基準を 1 つも変えないブランチでは、`--base` の run では 2 つの受け入れ基準が成り立ち(`held`)、`0` で終了しました。
基点がすでに通る scenario を足したブランチでは、`criterion-unproven` で `1` で終了しました。
gem は `#` を含む secret を env file から欠けずに読み、run はそれを `http.jsonl` で伏せました。
image、`checkout`、context、`store_artifacts` は試していません。
ダイジェストはタグ `3.4.13-node` について Docker Hub のレジストリから読み、`checkout` と `store_artifacts` のキーは CircleCI の設定リファレンスから読みました。

`nuka report --format allure` で Allure の出力を描き出すプロジェクトについて、ジョブの後でそれがどこへ行くかも、このページは何も言いません(run 自身は何も書きません)。
trace と screenshot は伏せられません(docs/spec.ja.md の「Environment、secret」を参照)。
隣の `http.jsonl` は秘密を置き換えてありますが、trace はブラウザ自身の状態を cookie ごと持ち、screenshot は画面に出ていたものをそのまま持ちます。
artifact としてアップロードした run ディレクトリや `allure-results/`、チャットに貼った生成済みレポートは、そのすべてを運びます。
ランナーの中に留めるか、最初のアップロードの前に誰が開いてよいかを決めてください。
