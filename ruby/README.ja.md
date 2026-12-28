# nukadoko の Ruby 版

[![Gem Version](https://img.shields.io/gem/v/nukadoko?logo=rubygems)](https://rubygems.org/gems/nukadoko)

[nukadoko](../README.ja.md) の Ruby エンジンです。
Gherkin の step に対する型付きの契約を Ruby で記述し、実行前に scenario の誤りを検出します。
TypeScript 版と同じ feature ファイルを読み込み、同じ判定を返すことが求められます。
[`../conformance/`](../conformance/README.md) のテストケースで両者の一致を確認します。
feature、claim、実行、step record、断定などの共通概念は、[プロジェクトの README](../README.ja.md) と[ドキュメントサイト](https://meganemura.github.io/nukadoko/ja/)にまとめています。
このページでは、Ruby エンジンだけに当てはまる内容を説明します。

`conformance/engine/` のすべての scenario と、`conformance/cases/` のすべてのケースを通過します。
TypeScript 版との違いは [../docs/ruby/reference.ja.md](../docs/ruby/reference.ja.md#このエンジンにないもの) と [../llms.txt](../llms.txt) の Ruby の節にあります。

## インストール

Ruby 3.4 以降が必要です。
テスト対象のプロジェクトの Gemfile に gem を追加します。

```ruby
gem "nukadoko", group: :test
```

`bundle install` のあと、`bundle exec nuka init` を実行すると、`nukadoko.config.rb`、空の `features/steps/`、`.nukadoko/` と `.env` 用の `.gitignore` の行が作成されます。
`Rakefile` に `scenarios` タスクがなければ、`bundle exec nuka run` を呼ぶタスクも追加されるため、人も CI も `rake scenarios` を実行できます。

**nukadoko 0.7.0 以降**の gem は skill を同梱し、[Rails Hyperdrive](https://github.com/rails-hyperdrive/rails-hyperdrive) の companion としての導入に対応します。
nukadoko を bundle している Rails アプリでは、`bin/rails hyperdrive:init` が skill を `.claude/skills/nukadoko/SKILL.md`、`.claude/skills/nukadoko-dev-tasks/SKILL.md`、`.claude/skills/nukadoko-verification/SKILL.md` に配置します。

## ステップ

`features/steps/` の下に 1 ファイル 1 step で記述します。
ファイル名が step 名です (`add_todo.rb` は `add-todo`)。

```ruby
class AddTodo < Nukadoko::Step
  pattern "a todo titled {title:string} is added"
  args { string :title, "The title of the todo to create" }
  returns do
    string :id
    string :title
    boolean :done
  end

  def run(request:, args:)
    request.post("/todos", data: { title: args.title }).json
  end
end
```

- フィールドは `null: true`、`enum`、`optional: true`、`default:`、`min:`、`max:`、`positive: true`、`negative: true`、`array`、`strings`、`numbers`、`integers`、`each:` を受け付けます。
  宣言していない返り値のキーは捨てられ、`returns_dropped` に残ります。
- `run` (Then step では `observe`) のキーワード引数が step に必要な fixture を示し、`nuka check` は本体を呼ばずに `Method#parameters` で読み取ります。
  RuboCop 向けに snake_case の別名 (`base_url`、`require_env`、`page_as`、`result_of`) も使えます。
- `from` は、step クラスとキーを指定して、前の step の `returns` から args のキーを埋めます (たとえば `from stdout: [RunGreet, :stdout]`)。
- Then step は `claims` と、system を読む `observe` を宣言します。
  claim の判定は nukadoko が行い、`poll timeout_ms:` と `settled:` はすべての claim が 2 回続けて成り立つまで `observe` を読み直します。
- `nukadoko.config.rb` の `Nukadoko.fixture` がプロジェクトの fixture を追加し、`use` が後片付けの開始位置を示します (`scope: :process` は environment ごとの実行で 1 つの値を共有します)。
  `parts` は `call.` で呼べる step を宣言します。

DSL 全体、`program:`、`envFiles:`、`secrets:`、`parameterTypes:`、`Nukadoko.run_command` は [../docs/ruby/reference.ja.md](../docs/ruby/reference.ja.md) を参照してください。
cucumber-ruby のスイートを取り込む手順は [../docs/ruby/migration.ja.md](../docs/ruby/migration.ja.md) にあります。

## コマンド

コマンドとフラグは TypeScript 版と同じで、加えて gem だけが `nuka sig` (Steep 向けの `sig/nukadoko/steps.rbs` を生成) を備えます。
[プロジェクトの README の表](../README.ja.md#install)と [../docs/commands.ja.md](../docs/commands.ja.md) を参照してください。

## 開発

- このディレクトリで `bundle install` を実行します。
- `bundle exec ruby ../conformance/run-rb.rb` で、すべての conformance ケースをこのエンジンで走らせます。
- `bundle exec bin/test` で単体テストと `test/hegel/` の Hegel の性質テストを走らせます。
  gem には Ruby 3.4 以降が必要です。
- `bundle exec rbs-inline --output=sig/generated lib` で `lib/` の `#:` と `# @rbs` のコメントから型定義を書き出し、`bundle exec steep check` で `lib/` を検査します。
  rbs-inline が書き出したものはコミットします。
  `sig/nukadoko.rbs` には rbs-inline が書けないものを、`sig-deps/` には型定義のない gem の使う部分を記述します。

---

[English](README.md)
