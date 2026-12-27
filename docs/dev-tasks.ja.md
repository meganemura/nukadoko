# 開発環境のタスク

プロジェクトの scenario 用に書いた step には、URL を通じてプログラムを操作する処理がすでに実装されています。
テナントを作る、フラグを切り替える、トライアルを終える、アカウントの状態を読み返す、といった操作です。
開発環境のタスク(dev task)では、その step を開発者が起動済みのサーバに対して実行します。
コンソールで行っていた作業を数行の Gherkin で記述でき、agent は `nuka steps` の一覧から step を組み合わせて実行できます。
ここで扱うものはテストではありません。
dev task は開発者自身のデータを変更します。

## dev environment

dev task には、開発者が起動したサーバの URL をサービスとして登録した environment が必要です。
nukadoko はその environment で何も起動せず、何も停止しません。
次の config では、テスト用にプログラムを起動する environment に加えて、`dev` という名前の environment を定義しています。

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

- `defaultEnvironments` には `dev` を含めません。
  そのため、`--env` を指定しない `nuka run` が開発者のデータに触れることはありません。
- step がプログラムにアクセスする手段を URL だけに制限している(`stepsReach: "url"`)ため、同じ step がどちらの environment でも動作します([spec](spec.ja.md#steps-reachstep-が届く範囲) の「Steps reach」を参照)。
- テストの run ごとにテナントを作成する `setup` は system を引数に受け取り、その `name` には environment 名が入ります。
  `name` が `dev` の場合は、dev task が必要とする値を返すか、何も返さないように分岐できます。

## タスクは feature

dev task は短い feature です。
1 つの scenario で構成し、その各行にはプロジェクトにすでにある step を使います。
テストとして実行されないよう、features ディレクトリの外にある `dev-tasks/` に置きます。

```gherkin
# dev-tasks/trial-ending-tomorrow.feature
Feature: A tenant whose trial ends tomorrow

  Scenario: make one
    Given a tenant on the "trial" plan
    When its trial ends in 1 day
```

dev task に Then は必須ではありません。
ただし、タスクの結果を読み返せる step があるなら、Then を追加しておく価値があります。
そうすれば、タスクが意図どおりに反映されたかどうかを run の結果から確認できます。

チームで再利用するタスクは `dev-tasks/` にコミットし、誰でもコマンド 1 つで実行できるようにします。
一度きりのタスクは、実行したあと削除してかまいません。

## タスクを実行する

```sh
nuka run --env dev dev-tasks/trial-ending-tomorrow.feature
```

`nuka run` は、テスト実行時と同様に、実行前に feature と step の対応を検査します。
実行する step が 1 つだけなら feature は不要です。

```sh
nuka do <step> --env dev --args '{"plan":"trial"}'
```

`nuka do` は step record を出力し、`--use <step_record_id>` を付けるとその結果を次の呼び出しに渡せます([nuka do](commands.ja.md#nuka-do) を参照)。

## タスクが返したものを読む

各 step record には、その step の戻り値が保存されます。
`--json` を付けると、`nuka run` は run の envelope を出力します。
scenario の各 step には `record` フィールドが含まれます。
これは `run_dir` 配下のディレクトリを指しており、その中の `record.json` に step の `args` と `result`(step が返した値)が記録されます。

run の `summary.md` には、テスト実行時と同様に、実行された step が一覧で出力されます。

## step でできないとき

既存の step ではまかなえない処理は、新しい step として実装します。
テストで使っている steps ディレクトリに追加すれば、以降の scenario でも再利用できます([シナリオを書く](writing-scenarios.ja.md) を参照)。
その step も、ほかの step と同じくプログラムに URL でアクセスします。
step が必要とする操作に該当する URL がプログラムにない場合は、プログラムのテスト API にエンドポイントを追加してください([テスト API](web-app.ja.md#テスト-api) を参照)。
step からコンソールを直接呼び出すべきではありません。

## エージェントに任せる

`nukadoko-dev-tasks` skill は、ほかの skill とあわせて同梱されています([nuka skill](commands.ja.md#nuka-skill) を参照)。
この skill は、agent に dev task の進め方を説明します。
具体的には、`dev` environment を見つけ、依頼内容を `nuka steps --json` の step に対応づけ、依頼に含まれていない引数は確認し、タスクを実行して各 step の結果を報告します。
step を迂回してプログラムを直接操作することはありません。
開発者のマシン上にない URL に対して変更を加える step は、実行前に開発者の了承を待ちます。
