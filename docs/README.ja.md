# nukadoko ドキュメント

> 原文は README.md。
> 相違があれば原文が正。

`docs/` 配下の各ガイドは、パスに `ruby/` か `typescript/` が含まれるものを除き、Ruby と TypeScript の両方のエンジンに等しく当てはまります。
プロジェクト全体の概要とクイックスタートは [README.ja.md](../README.ja.md) にあります。

## はじめに

- [プロジェクトの README](../README.ja.md) は、概要、インストール、クイックスタート、現況をまとめています。
- [concepts.ja.md](concepts.ja.md) は、nukadoko の背景、固定された受け入れ基準、agent-first の設計、読み手の役割、正直な限界を説明します。
- [tutorial.ja.md](tutorial.ja.md) は、空のディレクトリから緑の run まで、Ruby または TypeScript で最初の scenario を作成する手順です。

## 書いて動かす

- [writing-scenarios.ja.md](writing-scenarios.ja.md) は、feature、pattern、claim、`from`、part、fixture、`poll` の書き方を解説します。
- [layout.ja.md](layout.ja.md) は、どのディレクトリとファイルに何を書くかを一覧にしています。
- [web-app.ja.md](web-app.ja.md) は、HTTP API、ブラウザのページ、`program` で起動するサーバをテストする手順です。
- [running.ja.md](running.ja.md) は、静的検査、断定、`--base`、並列実行、environment、secret、`--step` の walk、注記を解説します。
- [reports.ja.md](reports.ja.md) は、Markdown の run サマリ、Allure の結果、cucumber-messages、`nuka report` を解説します。
- [ci.ja.md](ci.ja.md) は、CI の完全な workflow 例です。
- [dev-tasks.ja.md](dev-tasks.ja.md) は、稼働中の開発環境に対する作業に step を組み合わせる方法を説明します。
- [agents.ja.md](agents.ja.md) は、3 つの Agent Skills、`llms.txt`、agent がループを回す手順をまとめています。
- [commands.ja.md](commands.ja.md) は、すべての `nuka` コマンドのフラグ、出力、終了コードを一覧にしています。

## エンジン

- [ruby/reference.ja.md](ruby/reference.ja.md) は、Ruby gem の DSL、fixture、設定、違いをまとめています ([README](https://github.com/meganemura/nukadoko/blob/main/ruby/README.ja.md)、[CHANGELOG](https://github.com/meganemura/nukadoko/blob/main/ruby/CHANGELOG.md))。
- [typescript/reference.ja.md](typescript/reference.ja.md) は、TypeScript npm パッケージの契約、設定、違いをまとめています ([README](https://github.com/meganemura/nukadoko/blob/main/typescript/README.ja.md)、[CHANGELOG](https://github.com/meganemura/nukadoko/blob/main/typescript/CHANGELOG.md))。
- [typescript/upgrading.ja.md](typescript/upgrading.ja.md) は、TypeScript のプロジェクトを nukadoko のリリース間でアップグレードする手順です。
- [conformance/](https://github.com/meganemura/nukadoko/blob/main/conformance/README.md) は、両方のエンジンが同じように判定すべきケースと scenario です。

## 既存のスイートを移行する

- [migrating.ja.md](migrating.ja.md) は、移行の道筋の概要と事前の評価方法を説明します。
- [ruby/migration.ja.md](ruby/migration.ja.md) は、cucumber-ruby のスイートを Ruby エンジンに取り込む手順です。
- [typescript/doors.ja.md](typescript/doors.ja.md) は、compat の扉の監査と Playwright Test の扉について説明します。
- [typescript/migration.ja.md](typescript/migration.ja.md) は、cucumber-js + Playwright のスイートを段階的に移行する手順です。
- [typescript/migration-playwright-test.ja.md](typescript/migration-playwright-test.ja.md) は、Playwright Test と型付き step でコードを共有する手順です。

## リファレンス

- [spec.ja.md](spec.ja.md) は、振る舞いの正本となる設計仕様の全体です。
- [intent.ja.md](intent.ja.md) は、`INTENT.md` と、宣言した変更の意図を実行イベントと比べる仕組みを説明します。
- [execution-events.ja.md](execution-events.ja.md) は、プログラムが出力する実行イベントのバージョン 1 形式です。
- [engines.json](engines.json) は、各エンジンの `--help` と照合するコマンドとフラグの一覧です。

## メンテナ向け

- [releasing.ja.md](releasing.ja.md) は、npm パッケージと gem のリリース手順です。
- [glossary.json](glossary.json) は、確定した英日対訳とファイルごとの見出し規則です。
- [CONTRIBUTING.md](https://github.com/meganemura/nukadoko/blob/main/CONTRIBUTING.md) は、コントリビューションガイドとリポジトリの検査手順です。

---

[English](README.md)
