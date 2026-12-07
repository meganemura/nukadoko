# 開発環境のタスク

プロジェクトがシナリオのために書いた step は、URL でプログラムに働きかける方法をすでに知っています。
テナントを作る、フラグを切りかえる、トライアルを終える、アカウントの状態を読み返す、といったことです。
開発環境のタスク(dev task)は、同じ step を開発者がすでに動かしているサーバに対して実行します。
そのため、開発環境での作業はコンソールでの操作ではなく数行の Gherkin になり、エージェントは `nuka steps` が挙げる step を組み合わせてそれを行えます。
ここで扱うものはテストではありません。
dev task は開発者自身のデータを変えます。

## dev environment

dev task には、開発者が動かしているサーバの URL をサービスに持つ environment が要ります。
nukadoko はそこで何も起動せず、何も止めません。
次の config は、テストのためにプログラムを起動する environment の隣に、`dev` という名前の environment を 1 つ足します。

```ruby
# nukadoko.config.rb
Nukadoko.config(
  program: lambda {
    {
      primary: "shop",
      stepsReach: "url",
      services: {
        shop: {
          serve: { command: "bin/rails server -p {port}", ready: "/up" },
          env: { RAILS_ENV: "test", BILLING_URL: "{service.billing.url}" }
        },
        billing: {
          root: "../billing",
          serve: { command: "bin/rails server -p {port}", ready: "/up" },
          env: { RAILS_ENV: "test", SHOP_URL: "{service.shop.url}" }
        }
      },
      environments: {
        local: {},
        dev: {
          services: {
            shop: { url: "http://localhost:3000" },
            billing: { url: "http://localhost:3001" }
          }
        }
      },
      defaultEnvironments: ["local"]
    }
  },
)
```

```ts
// nukadoko.config.ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  program: () => ({
    primary: "shop",
    stepsReach: "url",
    services: {
      shop: {
        serve: { command: "bin/rails server -p {port}", ready: "/up" },
        env: { RAILS_ENV: "test", BILLING_URL: "{service.billing.url}" },
      },
      billing: {
        root: "../billing",
        serve: { command: "bin/rails server -p {port}", ready: "/up" },
        env: { RAILS_ENV: "test", SHOP_URL: "{service.shop.url}" },
      },
    },
    environments: {
      local: {},
      dev: {
        services: {
          shop: { url: "http://localhost:3000" },
          billing: { url: "http://localhost:3001" },
        },
      },
    },
    defaultEnvironments: ["local"],
  }),
});
```

- `defaultEnvironments` は `dev` を含めません。
  そのため、`--env` なしの `nuka run` が開発者のデータに触れることはありません。
- step はプログラムに URL でだけ届く(`stepsReach: "url"`)ので、同じ step がどちらの environment でも動きます([spec](spec.ja.md#steps-reachstep-が届く範囲) の「Steps reach」を参照)。
- テストの run ごとにテナントを作る `setup` は system を受け取り、その `name` は environment の名前です。
  `name` が `dev` のときは、dev task が必要とするものを返すか、何も返さないようにできます。

## タスクは feature

dev task は短い feature です。
シナリオは 1 つで、その行はプロジェクトがすでに持つ step です。
テストとして実行されないように、features ディレクトリの外の `dev-tasks/` に置きます。

```gherkin
# dev-tasks/trial-ending-tomorrow.feature
Feature: A tenant whose trial ends tomorrow

  Scenario: make one
    Given a tenant on the "trial" plan
    When its trial ends in 1 day
```

dev task に Then は要りません。
タスクの目的を読み返す step があるなら、その Then を足す価値があります。
そうすると、タスクが効いたかどうかを run が示します。

チームがまた使うタスクは `dev-tasks/` にコミットし、誰でもコマンド 1 つで実行できる手順にします。
一度きりのタスクは、実行したあと消してかまいません。

## タスクを実行する

```sh
nuka run --env dev dev-tasks/trial-ending-tomorrow.feature
```

`nuka run` は、テストのときと同じく、実行する前に feature を step と照らして検査します。
step が 1 つなら feature は要りません。

```sh
nuka do <step> --env dev --args '{"plan":"trial"}'
```

`nuka do` は step record を出力し、`--use <step_record_id>` はその結果を次の呼び出しに渡します([nuka do](commands.ja.md#nuka-do) を参照)。

## タスクが返したものを読む

各 step の record は、その step が返したものを保ちます。
`--json` を付けると、`nuka run` は run の envelope を出力します。
シナリオの各 step は `record` を挙げます。
これは `run_dir` の下のディレクトリで、その中の `record.json` が step の `args` と `result`(step が返した値)を持ちます。

run の `summary.md` は、テストのときと同じく、実行した step を並べます。

## step でできないとき

step のないタスクの部分は、書くべき step です。
テストが使う steps ディレクトリに書けば、次のシナリオもそれを使えます([シナリオを書く](writing-scenarios.ja.md) を参照)。
その step も、ほかの step と同じくプログラムに URL で届きます。
step が必要とするものにプログラムの URL がないなら、それはプログラムのテスト API に足すエンドポイントです([テスト API](web-app.ja.md#テスト-api) を参照)。
step からコンソールを呼ぶものではありません。

## エージェントに任せる

`nukadoko-dev-tasks` skill は、ほかの skill の隣に同梱されています([nuka skill](commands.ja.md#nuka-skill) を参照)。
この skill は、エージェントに dev task のやり方を伝えます。
`dev` environment を見つけ、依頼を `nuka steps --json` の step に対応づけ、依頼が与えない引数は尋ね、タスクを実行し、各 step の結果を報告します。
step を迂回してプログラムに触れることはしません。
開発者のマシンにない URL に対して変更する step は、開発者の了承を待ちます。
