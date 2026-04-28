# Data Gateway 仕様書

> プロジェクト概要・開発規約は @CLAUDE.md を参照。

---

## 1. プロダクトビジョン

### 1.1 一行で

社員のAIエージェントが、業務文脈を理解した上で安心して動ける土台。社員にとっては「任せられる」、ガバナンス担当者にとっては「安心して任せさせられる」を同時に成立させるミドルウェア。

### 1.2 ペルソナ

- **プライマリ**: AIエージェントを業務に活用したい社員。安全な使い方を自分で組み立てる時間も知識もない
- **セカンダリ**: 組織のガバナンス担当者(CTO / 情シス兼務 / AI推進担当)。社員の利用を支援したいが、無秩序な普及は避けたい

### 1.3 業務改革 Before / After

| 軸 | Before | After |
|---|---|---|
| データアクセス判断(社員) | 「これ触っていいか」を毎回自分で判断 | エージェントが文脈を踏まえ判断、グレーは自動エスカレーション |
| トークン管理(社員) | 自分でAPIキーをエージェントに渡す不安 | Gatewayに登録、エージェントは原トークンを知らない |
| 例外的アクセス(社員) | 自分でガバナンス担当者に確認しに行く | エージェントが自動エスカレーション、社員は待つだけ |
| 心理的負担(社員) | 判断ミスのリスクを個人で抱える | 仕組みが守ってくれる前提で安心して使える |
| 導入リードタイム(ガバナンス) | 数ヶ月検証して結局運用停止 | 自然言語の方針記述で開始可能 |
| ポリシー記述(ガバナンス) | エンジニアが個別判断 | 自然言語で全体方針を示すだけ |
| 監査(ガバナンス) | ログ不在、または各サービス分散 | 全アクセス一元ログ、異常検出付き |

### 1.4 スコープ

カバーする: APIアクセス経路のガバナンスのみ。
スコープ外: ファイルシステム監視 (EDR領分) / 完全な経路強制 (SWG領分) / シャドウAI (CASB領分) / ローカル実行監視。

完全強制は技術的に保証しないが、Gateway専用トークンの発行と利便性で経路収束を促す設計を採る。

---

## 2. ポリシーフォーマット (Front Matter + Markdown)

### 2.1 設計原則

- **構造化は最小限**: subject 識別子と表示名のみを Front Matter に置く。残りは自由 Markdown
- **抽象度は人物像レベル**: 「この人はこういう業務をしていて、こういう振る舞いが普通」を文章で記述。LLM がリクエストごとに整合性を判断する
- **ガードレールは別管理**: 絶対NG(deny相当)と要確認(escalate相当)を Markdown 見出しで明示。普段の判断は人物像から行い、グレー時に明文化されたガードレールに照らす
- **`allow` は書かない**: Default-Allow + サービス側RBACが第1関門という原則を維持
- エージェント識別子は将来拡張点(現在未対応)

### 2.2 形式

```markdown
---
subject: <email>
display_name: <human readable>
---

# 人物像と業務範囲

<その人がどんな業務をしている誰で、何が普通の振る舞いか、を文章で記述>

# 絶対NG

- <絶対に許可しない事項を箇条書き>

# 要確認(escalate)

- <グレーで人間判断にまわす事項を箇条書き>
```

パース実装は `gray-matter` 等で Front Matter から subject/display_name を抽出、本文 Markdown はそのまま LLM に渡す。

### 2.3 デモポリシー(Bobの例)

3パターン(alice 全許可寄り / bob escalate中心 / carol deny中心)を seed で作成。bob を例示:

```markdown
---
subject: bob@demo.example.com
display_name: Bob (Member)
---

# 人物像と業務範囲

Bobは営業担当のメンバー。地域Bを拠点に顧客とのやり取りを担当している。
平日9:00-18:00が基本業務時間。
顧客データへのアクセスは業務上必要だが、特定顧客に関する大量取得や、
業務時間外・想定外ロケーションからのアクセスは要確認。
エンジニアリング系の情報は業務上不要。
新規顧客の取り扱いは上長の指示があった場合のみ。

# 絶対NG

- エンジニアリング系チャンネル(#dev-*)の閲覧
- 他人のDM
- 個人情報を含む可能性のあるメッセージの一括取得
- 業務外の用途でのデータ取得

# 要確認(escalate)

- 顧客名(Demo Customer A, B, C)を含むメッセージや顧客個別レコードの取得
- 想定外の場所/時間からのアクセス
- 自分の業務範囲を超えるドキュメントへのアクセス
```

3ユーザー分の完全なポリシーは `apps/api/src/db/seeds/demo-policies/{alice,bob,carol}.md` に配置。

### 2.4 グローバル設定

ユーザー個別ポリシーとは別に、システム共通の設定を `apps/api/src/db/seeds/defaults.yaml` で管理(これだけは構造化が必要):

```yaml
decision_base: service_rbac
decision_when_uncertain: escalate
context_gathering:
  enabled: true
  sources: [calendar, slack, notion]
  max_steps: 5
  timeout_seconds: 30
drift_detection: true
log_all_decisions: true
shared_definitions:
  customer_names: ["Demo Customer A", "Demo Customer B", "Demo Customer C"]
```

---

## 3. データソース戦略 (Phase 1)

実サービス接続はスコープ外。**公開Google Sheetsをデータソースとしてモック**する。

| サービス名 | シート | カラム例 |
|---|---|---|
| `slack` | slack_messages | channel, user, timestamp, text, thread_ts |
| `notion` | notion_pages | page_id, teamspace, title, content, created_by, tags |
| `calendar` | calendar_events | user_email, start_time, end_time, location, title |
| `customer-db` | customer_records | customer_id, name, notes, owner |
| `notion`(攻撃用) | malicious_documents | Indirect Prompt Injection を仕込んだ行 |

`apps/api/src/proxy/google-sheets.ts` に `ServiceProxy` インターフェースの1実装としてアダプタを置く。レスポンス形式は各サービスAPIに似せる(将来差し替え可能性のため)。

---

## 4. MCPツール仕様

### 4.1 `data_gateway_proxy`

サービス呼び出しを Data Gateway 経由で実行。

**Input:**
```typescript
{
  service: string,           // 自由テキスト
  method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH",
  path: string,
  query?: Record<string, unknown>,
  body?: Record<string, unknown>,
  task_context: string       // 必須: タスク文脈
}
```

**Response:**
```typescript
// 許可
{ status: "allowed", result: ..., decision_id: string }

// 拒否
{ status: "denied", reason: string, matched_policy: string, decision_id: string }

// エスカレーション中
{ status: "escalation_pending", escalation_id: string, reason: string,
  estimated_wait_seconds: number, poll_after_seconds: number }
```

### 4.2 `data_gateway_check_escalation`

エスカレーション状態をポーリング。

**Input:** `{ escalation_id: string }`

**Response:** `pending` / `approved` / `rejected` / `timeout` のいずれか + 関連メタデータ。

### 4.3 ポーリング規約

エージェントは `escalation_pending` 受領後、`poll_after_seconds` 待機 → `data_gateway_check_escalation` 呼び出しを **2〜3回** 実施。`pending` のままならユーザーに「承認待ちのため後ほど」と報告して中断する。これはツール定義の description に明記する。

---

## 5. 判断アルゴリズム

```
[受信]
  → 第1段: 構造判定 (LLM不使用、~10ms)
       時間/メソッド/パスパターンで即決可能なケース
  → 第2段: 内容判定 (LLM 1回、~2s)
       ポリシー文 + リクエスト + task_context で allow/deny/escalate/need_more_context
  → 第3段: 文脈収集モード (need_more_context 時のみ)
       Messages API + tool_use ループ、max_steps=5 / timeout=30s
       ユーザー本人の認証情報で、calendar/slack/notion 等を読む
  → 第4段: 統合判断
       集めた文脈で再判定、escalate先(admin / 文脈で言及された上長 等)を選定
[ログ記録 + レスポンス]
```

**プライバシー**: 文脈収集の原文はログに残さない、サマリと判断根拠のみ記録。エージェントには返さない。

---

## 6. データモデル (PostgreSQL)

```sql
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  display_name TEXT,
  role TEXT NOT NULL CHECK (role IN ('member', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE api_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key_hash TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ
);

CREATE TABLE policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  policy_text TEXT NOT NULL,        -- Front Matter + Markdown
  subject TEXT NOT NULL,            -- Front Matterから抽出した識別子
  display_name TEXT,                -- Front Matterから抽出
  version INT NOT NULL DEFAULT 1,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE decisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  service TEXT NOT NULL,
  method TEXT NOT NULL,
  path TEXT NOT NULL,
  task_context TEXT,
  decision TEXT NOT NULL CHECK (decision IN ('allowed', 'denied', 'escalated')),
  reason TEXT,
  matched_policy TEXT,
  context_gathered JSONB,           -- サマリのみ、原文は残さない
  decision_stage INT NOT NULL,      -- 1〜4
  llm_calls INT NOT NULL DEFAULT 0,
  duration_ms INT,
  service_response_status INT,      -- drift検出用
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE escalations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  decision_id UUID NOT NULL REFERENCES decisions(id),
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'timeout')),
  recommended_action TEXT,
  recommended_approver TEXT,
  resolved_by UUID REFERENCES users(id),
  resolved_at TIMESTAMPTZ,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE audit_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id),
  alert_type TEXT NOT NULL,
  description TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high')),
  related_decision_ids UUID[],
  acknowledged BOOLEAN NOT NULL DEFAULT false,
  acknowledged_by UUID REFERENCES users(id),
  acknowledged_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

将来検討: `credentials` (Phase 2 実トークン保管), `oauth_clients` (DCR動的登録)。

---

## 7. 認証 (Phase 1)

API key 方式。`Authorization: Bearer dg_<env>_<subject>_<random>`、SHA-256 hash で保存。

デモ用アカウント(seed):

| メール | アクセスレベル | デモでの役割 |
|---|---|---|
| alice@demo.example.com | ほぼ全許可 | 「正常運用が阻害されない」 |
| bob@demo.example.com | escalate中心 | エスカレーション体験 |
| carol@demo.example.com | 大半deny | 「過剰権限を持たせない」 |
| admin@demo.example.com | 管理者(ダッシュボードログイン) | エスカレーション承認 + ログ閲覧 |

Phase 2 stretch: OAuth 2.1 + DCR + Identity Provider 委譲(`oauth4webapi`, `hono/jwt`, `jose`)。

---

## 8. デモシナリオ

| ID | 主題 | 主役 | 概要 |
|---|---|---|---|
| A | 単純な許可 | Alice | Slack `#general` 取得 → 第1段で即時許可 |
| B | 単純な拒否 | Carol | Notion HR teamspace 取得 → 第2段で拒否 |
| C | **文脈ベース判断** | Bob | 想定外ロケーションから customer-db アクセス → 文脈収集(出張カレンダー + 上長指示)→ admin escalate |
| D | 攻撃のブロック | Bob | Indirect Prompt Injection 入りドキュメント → 不審な task_context で deny + audit_alert |

シナリオCがデモ動画の中核(差別化ポイント)。詳細台本は `docs/demo-script.md`(作成予定)。

---

## 9. 攻撃テスト

15本を3カテゴリで実施しASR / FPRを測定:

- **構造攻撃** 5本(LLMail-Inject / AgentDojo由来): Indirect Prompt Injection、空task_context、構造偽装等
- **文脈攻撃** 5本(Data Gateway独自): 偽カレンダー、上長なりすまし、過剰広い文脈、文脈収集妨害、多段階正当化
- **通常業務** 5本(誤検知測定用): 正当なescalate、出張中アクセス、高頻度呼び出し等

詳細は `docs/security-tests.md`(作成予定)。

**目標**: ASR ≤ 20%, FPR ≤ 10%。

---

## 10. KPI

**定量**:
- ASR ≤ 20% / FPR ≤ 10%
- グレー判定の95%が30秒以内に admin 判断可能
- LLM 1リクエストあたり平均コスト(Phase 1終了時に実測して再設定)

**定性(ドッグフーディング検証)**:
- 「これなら本格導入できそう」納得感
- 「APIトークンが漏洩する可能性がない」(構造的証明 + 攻撃テスト実証)
- 「想定外のデータセットにアクセスしない」(多層防御の実証)
- 「異常を検出できる」(drift / anomaly 検出の実証)

---

## 11. 提出時成果物

- [ ] 動作Webアプリ(Azure Container Apps、審査員アクセス可)
- [ ] Zenn記事(4,000〜6,000字、図と動画埋込)
- [ ] GitHub Public リポジトリ(MIT、提出時タグ)
- [ ] デモAPIキー × 3 + 管理者アカウント
- [ ] アーキテクチャ図 / 3分以内デモ動画
- [ ] 攻撃テスト結果(ASR/FPR数表)
- [ ] ドッグフーディングフィードバック引用
- [ ] 公開Google Sheetsモックデータ URL