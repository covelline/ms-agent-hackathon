# Data Gateway

ガバナンス層の構築コストが高くて Agentic AI を業務導入できないチーム向けの、ガバナンス層そのものを Agentic AI で実装する MCP ミドルウェア。

Microsoft Agent Hackathon 2026 (Zenn × Microsoft主催) 参加プロジェクト。
提出締切 2026-05-25、最終審査 2026-06-18。

## WHY: 解いている課題

中堅規模(従業員数十〜数百名)の組織が Agentic AI を業務導入しようとするとき、ガバナンス層の構築コストが高すぎて導入が詰まる。具体的には:

1. **認証情報の露出リスク**: AIエージェントが外部APIを呼ぶ際、APIキー・OAuthトークンがエージェントのコンテキストに渡され、Prompt Injection等で漏洩する構造的脆弱性がある
2. **高すぎるリテラシー要求**: 安全運用に必要な Sandbox / Gateway / 認証情報秘匿プラグインの設計・運用は、専任エンジニアがいないと現実的に不可能
3. **シャドウAI化と監査不能**: 各メンバーが個別にAIサービスを契約 → アクセスが分散、ログが残らず、コストも管理できない

このボトルネックを解消するミドルウェアが Data Gateway。

## WHAT: 作るもの

社員のAIエージェント(Claude Code、ChatGPT、Copilot等)から MCP 経由で接続させ、外部サービス呼び出しをポリシーベースで判断・プロキシする中継層。

主要機能:
- **MCPサーバ**: 2ツール提供(サービスプロキシ / エスカレーション状態チェック)
- **自然言語ポリシー**: YAMLで `deny` / `escalate` を自然言語で記述、判断はLLM
- **3エージェント協調**: 判断 / エスカレーション / 監査
- **文脈ベース判断**: タスク文脈・環境メタデータ・能動的文脈収集による「Conditional Access for AI Agents」
- **認証情報秘匿**: 外部サービスのトークンはGateway側で保持、エージェントには露出しない
- **Webダッシュボード**: ガバナンス担当者がエスカレーション承認・ログ閲覧

詳細は @SPEC.md 参照。

## HOW: 作り方

### 関連ドキュメント
- @SPEC.md — プロダクト詳細仕様(ポリシーフォーマット / API / データモデル / 認証フロー / デモシナリオ / 攻撃テストケース / KPI)
- @docs/architecture.md — アーキテクチャ図 (作成予定)
- @docs/demo-script.md — デモ動画台本 (作成予定)

### 技術スタック

| 層 | 技術 |
|---|---|
| 言語 | TypeScript (strict mode) のみ |
| API層 | Hono on Node.js |
| フロントエンド | React + Vite |
| DB | PostgreSQL (生SQL、ORM不使用) |
| 検証 | zod |
| LLM | `LLMProvider` インターフェース経由。Phase 1は `@anthropic-ai/sdk`(Claude API直)、Phase 2で Azure OpenAI Service 実装を追加 |
| ビルド | pnpm workspace |
| ローカル実行 | docker-compose |
| 本番デプロイ | Azure Container Apps |
| 可観測性 | OpenTelemetry |
| テスト | Vitest |

### ディレクトリ構造

```
data-gateway/
├── CLAUDE.md
├── SPEC.md
├── docs/
├── docker-compose.yml
├── apps/
│   ├── api/                # Honoアプリケーション
│   │   ├── src/
│   │   │   ├── mcp/        # MCPサーバ + 2ツール
│   │   │   ├── auth/       # API key認証(Phase 1) → OAuth(Phase 2)
│   │   │   ├── policy/     # YAMLパーサ + zodスキーマ
│   │   │   ├── decision/   # 判断エージェント(4段階フロー)
│   │   │   ├── escalation/ # エスカレーション管理 + ポーリング
│   │   │   ├── audit/      # 監査エージェント
│   │   │   ├── llm/        # LLMProviderインターフェース + 実装
│   │   │   ├── proxy/      # サービスプロキシ(Phase 1はGoogle Sheetsアダプタ)
│   │   │   ├── crypto/     # アプリケーション層暗号化
│   │   │   └── db/         # PostgreSQLクライアント、マイグレーション
│   │   └── tests/
│   └── web/                # ガバナンス担当者ダッシュボード
└── packages/
    └── shared/             # 共有型定義
```

### 開発フェーズ

**Phase 1 (今週中、〜5/3)**: MVP動作確認
- API key認証(`Authorization: Bearer dg_xxx`)
- ポリシーYAMLパーサと判断エージェント(構造判定 + 内容判定)
- MCPサーバ + 2ツール
- PostgreSQLでログ・ポリシー・APIキー保存
- ローカル `docker compose up` で動く
- **外部サービスは公開Google Sheetsをデータソースとしてモック**(下記「Phase 1 のデータソース戦略」参照)

**Phase 2 (5/4〜5/17)**: 本実装
- 文脈収集サブグラフ(モックシートからカレンダー風データ・他データを収集)
- エスカレーションUI (Webダッシュボード)
- 監査エージェント(異常検知)
- OpenTelemetry統合
- Azure Container Apps デプロイ
- (時間が許せば)OAuth 2.1 + DCR 実装
- **(本題から外れるためスコープ外)** 実サービス(Slack/Notion等)への接続、ユーザー管理画面、サービス連携設定UI、トークン暗号化保管機能

**Phase 3 (5/18〜5/24)**: 検証・提出
- 攻撃テスト実施(15本、ASR測定)
- ドッグフーディング
- Zenn記事執筆(4,000〜6,000字、@docs/article-draft.md)
- デモ動画撮影(3分以内)
- GitHub整備、提出

### Phase 1 のデータソース戦略

ハッカソン提出版では、Slack/Notion/GitHub 等の実サービス接続は**スコープ外**とする。理由は本プロジェクトの主題が「ガバナンス層の判断ロジック」であり、各サービスへの実接続・ユーザー管理画面・サービス連携設定UI といった付帯機能を実装すると、提出締切までに本題が薄くなるため。

代わりに、**公開された Google Sheets をデータソースとしてモック**する:

- Slack 会話データ風シート(messages-like rows)
- Notion ドキュメント風シート(pages-like rows)
- カレンダーイベント風シート(events-like rows)
- 顧客レコード風シート(rows with name / email / notes 等)

`apps/api/src/proxy/` には Google Sheets アダプタを1つだけ実装し、`service` パラメータの値("slack" / "notion" / "calendar" / "customer-db" 等)に応じて該当シートを読み込む。レスポンス形式は各サービスのAPIに似せておく(Slack APIなら messages 配列、Notion APIなら blocks 配列、等)。

これにより:
- データソースの実装複雑性を最小化、判断ロジックの実装に集中できる
- 公開リポジトリ・公開デモであっても機密情報を扱わない
- 攻撃テストケース(Indirect Prompt Injection等)を再現可能に仕込める
- 審査員が誰でも同じ条件でデモを試せる
- 将来 `ServiceProxy` インターフェース経由で実サービス接続に置換可能な設計を維持

記事およびREADMEには「ガバナンス層の判断ロジックの検証に集中するため、データソースを公開Google Sheetsへのモックに簡略化した。`ServiceProxy` インターフェース経由で実サービス接続に置換可能」と明記する。

### 開発コマンド

```bash
pnpm install              # 依存インストール
pnpm migrate              # DBマイグレーション
docker compose up         # ローカル起動 (api + web + postgres)
pnpm test                 # 全テスト
pnpm test:security        # 攻撃テスト(security/配下)
pnpm typecheck            # 型チェック
pnpm lint                 # Lint
```

## やってはいけないこと

- **Pythonコードを書かない** — 言語はTypeScript一本、PythonライブラリはNodeで等価品があるならそちらを採用
- **LangChain / LangGraphを採用しない** — Anthropicの[Building Effective Agents](https://www.anthropic.com/engineering/building-effective-agents)哲学に従い、Messages API + tool_useを直接使う。フレームワーク非依存であること自体が訴求点
- **平文で機密情報を保存しない** — 暗号化対象が必要になった場合(Phase 2以降の認証情報等)、`crypto/` モジュールで暗号化する。鍵は `POLICY_ENCRYPTION_KEY` 環境変数で注入(本番はAzure Key Vault経由)
- **OAuth認可サーバを Phase 1 で実装しない** — Phase 1は API key 方式のみ。OAuth は Phase 2で別ブランチを切って実装
- **ポリシーに `allow` セクションを復活させない** — `deny` / `escalate` のみ記述、Default-Allow + サービス側RBACが第1関門という設計判断を維持
- **エージェントのコンテキストにAPIトークン等の認証情報を露出させない** — プロキシ層で認証情報を保持、エージェントへのレスポンスには絶対に含めない。これはData Gatewayの存在意義そのもの
- **Microsoft固有APIにロックインする実装を中核に置かない** — Azure OpenAI / Microsoft Graph はあくまで `LLMProvider` / `ServiceProxy` の1実装。Anthropic / Google Workspace 等に差し替え可能を維持
- **実サービス接続(Slack/Notion等の本物API)を Phase 1〜2 で実装しない** — 本題から外れる。Google Sheetsモック1本でデモ完結させる
- **公開リポジトリ・コミットログ・コメント・テストデータに、特定の組織名・実顧客名・実プロジェクト名・社員氏名等の機密情報を含めない** — リポジトリは公開前提

## コーディングスタイル(最低限)

- TypeScript strict mode、`any` 禁止(`unknown` を使う)
- zod スキーマから型を `z.infer` で導出、型と実行時検証を一致させる
- async/await統一、Promise.allで並列化
- `console.log` 禁止、専用logger経由(構造化JSON、PII除外)
- カスタムエラー型で例外を分類(`PolicyViolationError` 等)
- HTTPレスポンスは RFC 7807 Problem Details 形式

詳細スタイルは linter / formatter (eslint, prettier) に任せる。

## ハッカソン提出時の注意

- コミットメッセージは conventional commits、見られる前提で書く
- `main` ブランチは常にデプロイ可能な状態を維持(審査期間 6/2〜6/18 デプロイ必須)
- 提出時のタグを切る(締切前に作成、提出フォームには tag URL を記載)
- README には Zenn記事リンク・デモ動画・アーキテクチャ図 gif を最上部に配置
- ライセンスは MIT