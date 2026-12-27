# リリースする

npm パッケージは `typescript/` ディレクトリにあります。
このページで `package.json` と書く場合は `typescript/package.json` を指します。
`npm` コマンドはすべて `typescript/` で実行してください。
`ruby/` にある gem のリリース手順は最後の節で説明します。

nukadoko はすでに npm に公開されています。
リリースを構成するのは、npm パッケージと、`package.json` の version に `v` を付けた git tag です。
`package.json` を変更する `main` への push があると、[`.github/workflows/publish.yml`](../.github/workflows/publish.yml) が実行されます。
`check` ジョブは `package.json` の version を読み取り、tag `v<version>` の有無を確認します。
依存関係の更新後のようにその tag がすでにある場合は、何もリリースせずに終了します。
tag がなければ、publish ジョブが push された commit をインストールして `dist/` をビルドし、このリポジトリの CI と同じチェック(`npm run archstrict` を含む)、`npm run pack-check`、skill の作業例を順に実行してから `npm publish` を実行します。
npm の認証には GitHub Actions の OIDC を使います。
リポジトリとパッケージがどちらも公開されているため、npm の provenance は自動で付与されます。
GitHub の Environment `publish` が人による承認ゲートになっており、publish ジョブは承認されるまでここで待機します。

`npm publish` が成功すると、3 つめのジョブがそのバージョンの tag と GitHub release を作成します。
このジョブは publish ジョブと同じ commit を checkout し、`typescript/CHANGELOG.md` から該当バージョンの節だけを抽出したうえで、publish した commit を `--target` に指定して `gh release create` を実行します。
このコマンドが、その commit に対して tag `v<version>` を作成します。
この tag を手動で push することはありません。
release がすでにある場合はそのまま残されるため、ジョブを再実行しても失敗しません。
publish ジョブの権限は `id-token: write` と `contents: read` です。
release ジョブの権限は `contents: write` で、npm の OIDC トークンは渡されません。

パッケージに含まれるのは、`dist/` にコンパイルされた JavaScript(`nuka` の bin は `dist/cli.js`)のほか、`src/`、`docs/`、`skills/`、`CHANGELOG.md`(`typescript/` のもの)、`llms.txt` です。
`dist/` は `.gitignore` に入っており、workflow が push された commit からビルドします。
`README.md`、`README.ja.md`、`LICENSE`、`package.json` は npm によって常に tarball に追加されるため、これらも含まれます。

`package.json` には `prepublishOnly` が宣言されていますが、`.npmrc` に `ignore-scripts=true` が設定されているため、`npm publish` の実行中にこの hook は動きません。
代わりに workflow が `npm run build` を直接実行します。
このビルドを行わずに publish すると、その時点でたまたま残っていた `dist/` がそのまま公開されてしまい、`src/` より古かったり存在しなかったりする恐れがあります。

workflow は `NPM_TOKEN` を参照せず、リポジトリの secrets にも保存していません。
初回だけトークンを使って publish するような手順もありません。
パッケージはすでに公開されており、Trusted Publisher も登録済みです。

## 一度だけの準備

Environment と Trusted Publisher は、2026-09-23 の時点ですでに設定済みです。
どちらも、失われた場合にだけ作り直してください。
以下は手動で行う手順です。
このリポジトリのコードや workflow が、Environment を作成したり Trusted Publisher を登録したりすることはありません。

1. GitHub リポジトリ `meganemura/nukadoko` には、承認者を必須に設定した `publish` という名前の Environment があります。
   workflow のジョブは `environment: publish` を指定しているため、リリースの実行は承認されるまでここで待機します。

   この実行は tag からではなく `main` ブランチから起動されます。
   Environment でデプロイ元のブランチや tag を制限している場合は、一覧で `main` を許可しておく必要があります。
   `v*` の tag だけを許可する設定では、この実行が拒否されてしまいます。
   この設定は、リポジトリ設定の Environments からオーナーが変更します。

   Trusted Publisher を登録しただけでは承認待ちは発生しません。
   承認待ちが現れるのは、リリースの実行が Environment `publish` に入った時点だけです。

   Environment が存在しない場合は、次のリリースまでに作成し、承認者を必須に設定してください。
   設定しないまま実行すると、GitHub が承認者不要の Environment を初回実行時に自動作成し、チェックが通った瞬間に publish が走ってしまいます。

2. npmjs.com の `nukadoko` パッケージには、`npm publish` を許可した GitHub Actions の Trusted Publisher が 1 つ登録されています。
   各フィールドは大文字と小文字を区別します。
   未登録の場合は、次の値で追加してください。

   - Organization or user: `meganemura`
   - Repository: `nukadoko`
   - Workflow filename: `publish.yml` (ファイル名。`.yml` を含む)
   - Environment name: `publish`
   - Allowed action: `npm publish`

   2026-09-03 以降に作成した Trusted Publisher では、初期状態で `npm stage publish` が許可されています。
   `publish.yml` が実行するのは `npm publish` なので、`npm publish` も選択してください。

   `package.json` の `repository.url` には、すでに `git+https://github.com/meganemura/nukadoko.git` が設定されています。
   npm はこの URL と workflow の実行元リポジトリを突き合わせます。

3. Actions からの OIDC による publish が正常に動作したら、パッケージ設定で二要素認証を必須にし、トークンによる publish を禁止できます。
   これは任意のセキュリティ強化であり、Trusted Publisher は引き続き動作します。

## 各バージョン

1. `## Unreleased` の下にあるノートを新しいバージョンの見出しへ移動し、`## Unreleased` は空にします。
   release ジョブは `## <バージョン> ` で始まる見出しの節を抽出するため、見出しの形式は `typescript/CHANGELOG.md` の既存のものに合わせてください。
   `package.json` と `package-lock.json` に同じ version を設定します。
   workflow はこの version から tag を作成します。
   `docs/typescript/upgrading.md` と `docs/typescript/upgrading.ja.md` では、「to the next release」(日本語では「から次のリリースへ」)で終わる見出しを、たとえば `0.14.1 to 0.15.0` のように今回のバージョンを示す見出しへ書き換えます。
   次に、英語と日本語それぞれの古い見出しの文言で `git grep -n "<古い見出しの文言>"` を実行し、その見出しを参照する引用をすべて新しい見出しに書き換えます。
   その節へ案内する箇条書きが見出しを引用しており、`tests/docs-cli-names.test.ts` は存在しない見出しの引用があると失敗します。

2. `npm run archstrict && npm run typecheck && npm test && npm run selftest && npm run pack-check && npm run skill-examples` を実行します。
   `pack-check` は実際の tarball をリポジトリ外の使い捨てのプロジェクトへインストールして CLI を実行します。
   これにより、`bin` が devDependency にしか載っていないパッケージへ依存している問題や、`dist/` と `src/` の不一致を検出できます。
   `skill-examples` は同じ tarball を `examples/acceptance/` 内の各プロジェクトのコピーへインストールし、`nuka check` と `nuka run` を実行した結果を `skills/nukadoko/references/typescript/examples/` の実行記録と比較します。

3. 前回の tag 以降に `skills/` が変更されている場合(`git diff --stat v<previous>..HEAD -- skills/` が何か出力する場合)は、skill の評価を手動で 1 回実施します。
   `skills/nukadoko/references/typescript/examples/` から作業例を 1 つ選びます。
   一時プロジェクトにその例のプログラム(`examples/acceptance/` 配下の該当プロジェクトの `src/`)を配置し、この checkout から作った tarball をインストールします。
   インストール先の `node_modules/nukadoko/skills/nukadoko/references/typescript/examples/` から該当例の Markdown ファイルを削除し、agent にはほかのコピーも渡しません。
   agent にその例の「The ticket」の節を渡し、scenario を書いて実行するよう依頼します。
   agent が書いた feature を、`skills/nukadoko/references/scenario-rules.md` の各ルール S1 から S12 に対して、満たす、満たさない、該当しないのいずれかで採点します。
   その結果の表と、作業例の名前、使用したモデルを `typescript/CHANGELOG.md` の該当バージョン見出しの下に記載し、リリースノートに載るようにします。
   満たさなかったルールは skill の改善点であり、リリースを止めるゲートではありません。
   この評価は 1 つのモデルによる 1 回限りの実行なので、再実行すれば採点は変わりえます。

4. version の更新、changelog、upgrading の見出し変更をまとめて `chore: release <version>` として commit します。
   その commit を `queue` ブランチ経由で `main` にマージします。
   `main` に反映されると workflow が起動します。
   tag は workflow が作成するため、`v*` の tag を手動で push しないでください。
   publish は `publish.yml` からのみ行います。
   手元の checkout から `npm publish` を実行しないでください。

5. Actions の実行画面で Environment `publish` を承認します。
   実行が Environment に入ると承認待ちの状態になります。
   workflow は `ubuntu-latest` 上の Node 24 を使用し、npm の registry URL を設定します。
   GitHub の OIDC トークンを publish 用の資格情報に交換できるバージョンとして、npm 11.5.1 以上を要求します。
   まず `npm ci --ignore-scripts` と `npm run archstrict` を実行します(このチェックはソースを読むだけなので、ビルドもブラウザも不要です)。
   続いて Playwright の Chromium をインストールし(`npm ci` ではブラウザが入らず、テストスイートが起動するため)、`npm run build`、`npm run typecheck`、`npm test`、`npm run selftest`、`npm run pack-check`、`node scripts/skill-examples.ts` を実行して、追跡対象ファイルに変更があれば失敗させます。
   `dist/` は `.gitignore` の対象なので、新しいビルド出力ができるのは想定どおりであり、これがそのまま pack されます。
   そのあと `npm publish` を実行します。
   `ci.yml` と同様、各 action は `uses: action@<40-hex> # vX.Y.Z` の形式で 40 桁のコミット SHA を指定して固定します。
   このリポジトリでは `sha_pinning_required` が有効なため、タグ指定ではジョブの開始前に拒否されます。
   パッケージの `engines` は `>=24` で、publish ジョブと同じ系列です。

6. `npm publish` のあと、workflow の `release` ジョブが GitHub release を作成します。
   `typescript/CHANGELOG.md` は、publish ジョブが checkout した commit から読み取ります。
   `--notes-file CHANGELOG.md` をそのまま渡すと全バージョンのノートが貼り付けられるため、ジョブは `## <バージョン> ` で始まる節だけを抽出してから、publish した commit を `--target` に指定して `gh release create` を実行します。
   このコマンドによって、tag `v<version>` と release の両方が作成されます。

## Ruby の gem

`ruby/` にある gem `nukadoko` は、npm パッケージとは独立したパッケージです。
バージョンは `ruby/lib/nukadoko/version.rb`、変更履歴は `ruby/CHANGELOG.md` で管理します。
2 つのパッケージは別々にリリースします。
どちらのエンジンも同じ `conformance/` のケースを通るため、バージョン番号をそろえる必要はありません。
`ruby/lib/nukadoko/version.rb` を変更する `main` への push があると、[`.github/workflows/release-gem.yml`](../.github/workflows/release-gem.yml) が実行されます。
`package.json` には変更がないため、`publish.yml` は動きません。

workflow の構成は `publish.yml` と同じです。
`check` ジョブは gem のバージョンを読み取り、tag `ruby-v<version>` の有無と `ruby/CHANGELOG.md` の `## [<version>]` で始まる節を確認します。
`test` ジョブは `ci.yml` の `ruby-engine` ジョブと同じチェックを実行します。
`publish` ジョブは GitHub Environment `rubygems` の承認を待ち、gem をビルドして GitHub の OIDC トークンを RubyGems の資格情報に交換し、`gem push` を実行します。
その後、`release` ジョブが tag `ruby-v<version>` と、latest 印を付けない GitHub release を作成します。
これにより、npm パッケージの release が latest のまま維持されます。
`ruby-` の接頭辞により、gem の tag と npm パッケージの `v*` の tag を区別しています。
どちらの tag も手動で push することはありません。

### gem の最初の設定

初回のみ手動で行う手順です。

0. Ruby の workflow が使う GitHub 公式以外の唯一の action `ruby/setup-ruby@*` を、Settings > Actions > General の Actions permissions で許可します。
   このリポジトリでは指定した action しか許可していないため、未許可の action を使う workflow は最初のジョブが始まる前に失敗します(`startup_failure`)。
   この失敗は再実行では直らず、新しい push でやり直す必要があります。
1. `meganemura/nukadoko` に GitHub Environment `rubygems` を作成し、required reviewers を設定して `main` からのデプロイを許可します。
2. rubygems.org の https://rubygems.org/profile/oidc/pending_trusted_publishers で、pending trusted publisher を追加します(この時点では gem はまだ存在しません)。
   - Gem name: `nukadoko`
   - Repository owner: `meganemura`
   - Repository name: `nukadoko`
   - Workflow filename: `release-gem.yml`
   - Environment: `rubygems`
   - Workflow repository owner と name: 両方とも空欄にします(workflow はこのリポジトリにあり、別リポジトリの reusable workflow ではないため)。

   初回 push が終わると、pending publisher がその gem の trusted publisher になります。
3. 最初のバージョンは push ではなく Actions からリリースします。
   `main` ブランチで `release-gem.yml` を手動実行し、入力 `rubygems-owner` に Pending Trusted Publishers のページに表示される数値のアカウント ID を指定します(meganemura の場合は `70209`)。
   RubyGems は、トークン交換時に所有者のアカウント ID が指定された場合だけ新しい gem を作成します。
   2 つ目以降のバージョンは push でリリースでき、入力は不要です。

### gem の各バージョン

1. `ruby/CHANGELOG.md` で、`## [Unreleased]` の下にあるノートを新しい `## [<version>]` の見出しへ移動します。
   同じバージョンを `ruby/lib/nukadoko/version.rb` に設定し、`ruby/` で `bundle install` を実行して `Gemfile.lock` にも反映します。
2. 変更をまとめて `chore: release the gem <version>` としてコミットし、`queue` ブランチ経由で `main` にマージします。
3. 実行が承認を求めたら、Environment `rubygems` を承認します。
