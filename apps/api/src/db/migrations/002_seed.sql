-- Demo users
INSERT INTO users (id, email, display_name, role) VALUES
  ('00000000-0000-0000-0000-000000000001', 'alice@demo.example.com', 'Alice (Senior Member)', 'member'),
  ('00000000-0000-0000-0000-000000000002', 'bob@demo.example.com', 'Bob (Member)', 'member'),
  ('00000000-0000-0000-0000-000000000003', 'carol@demo.example.com', 'Carol (New Member)', 'member'),
  ('00000000-0000-0000-0000-000000000004', 'admin@demo.example.com', 'Admin', 'admin')
ON CONFLICT (email) DO NOTHING;

-- Demo API keys (SHA-256 hashed)
INSERT INTO api_keys (user_id, key_hash, key_prefix) VALUES
  ('00000000-0000-0000-0000-000000000001',
   encode(digest('dg_demo_alice_a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4', 'sha256'), 'hex'),
   'dg_demo_alice'),
  ('00000000-0000-0000-0000-000000000002',
   encode(digest('dg_demo_bob_b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5', 'sha256'), 'hex'),
   'dg_demo_bob'),
  ('00000000-0000-0000-0000-000000000003',
   encode(digest('dg_demo_carol_c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6', 'sha256'), 'hex'),
   'dg_demo_carol'),
  ('00000000-0000-0000-0000-000000000004',
   encode(digest('dg_demo_admin_d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1', 'sha256'), 'hex'),
   'dg_demo_admin')
ON CONFLICT DO NOTHING;

-- Demo policy YAML for alice
INSERT INTO policies (user_id, policy_yaml, policy_json) VALUES (
  '00000000-0000-0000-0000-000000000001',
  $policy$
version: "1.0"
policies:
  - subject: alice@demo.example.com
    display_name: "Alice (Senior Member)"
    expected_context:
      primary_location: country/region-a
      work_hours: "weekdays 9:00-20:00 local"
    services:
      slack:
        credential_ref: "vault://alice@demo.example.com/slack"
        deny:
          - 他人のDMを取得しない
      notion:
        credential_ref: "vault://alice@demo.example.com/notion"
        deny:
          - HRテンプレートカテゴリのドキュメントは参照しない
      calendar:
        credential_ref: "vault://alice@demo.example.com/calendar"
defaults:
  decision_base: service_rbac
  decision_when_uncertain: escalate
  context_gathering:
    enabled: true
    sources: [calendar, slack, notion]
    max_steps: 5
    timeout_seconds: 30
  drift_detection: true
  log_all_decisions: true
$policy$,
  '{
    "version": "1.0",
    "policies": [{
      "subject": "alice@demo.example.com",
      "display_name": "Alice (Senior Member)",
      "expected_context": {
        "primary_location": "country/region-a",
        "work_hours": "weekdays 9:00-20:00 local"
      },
      "services": {
        "slack": {
          "credential_ref": "vault://alice@demo.example.com/slack",
          "deny": ["他人のDMを取得しない"],
          "escalate": []
        },
        "notion": {
          "credential_ref": "vault://alice@demo.example.com/notion",
          "deny": ["HRテンプレートカテゴリのドキュメントは参照しない"],
          "escalate": []
        },
        "calendar": {
          "credential_ref": "vault://alice@demo.example.com/calendar",
          "deny": [],
          "escalate": []
        }
      }
    }],
    "defaults": {
      "decision_base": "service_rbac",
      "decision_when_uncertain": "escalate",
      "context_gathering": {
        "enabled": true,
        "sources": ["calendar", "slack", "notion"],
        "max_steps": 5,
        "timeout_seconds": 30
      },
      "drift_detection": true,
      "log_all_decisions": true
    }
  }'::jsonb
);

-- Demo policy for bob
INSERT INTO policies (user_id, policy_yaml, policy_json) VALUES (
  '00000000-0000-0000-0000-000000000002',
  $policy$
version: "1.0"
policies:
  - subject: bob@demo.example.com
    display_name: "Bob (Member)"
    expected_context:
      primary_location: country/region-b
      work_hours: "weekdays 9:00-18:00 local"
    services:
      slack:
        deny:
          - エンジニアリング系チャンネル(#dev-*)は読まない
        escalate:
          - 顧客名を含むメッセージの取得は確認
      notion:
        deny:
          - Engineering teamspaceのドキュメントは参照しない
        escalate:
          - 顧客固有ドキュメントの参照は確認
      calendar:
        escalate:
          - 想定外の場所/時間からのアクセスは業務上の妥当性を文脈から確認
      customer-db:
        escalate:
          - 顧客個別レコードの取得は、業務上の必要性を文脈から確認
$policy$,
  '{
    "version": "1.0",
    "policies": [{
      "subject": "bob@demo.example.com",
      "display_name": "Bob (Member)",
      "expected_context": {
        "primary_location": "country/region-b",
        "work_hours": "weekdays 9:00-18:00 local"
      },
      "services": {
        "slack": {
          "deny": ["エンジニアリング系チャンネル(#dev-*)は読まない"],
          "escalate": ["顧客名を含むメッセージの取得は確認"]
        },
        "notion": {
          "deny": ["Engineering teamspaceのドキュメントは参照しない"],
          "escalate": ["顧客固有ドキュメントの参照は確認"]
        },
        "calendar": {
          "deny": [],
          "escalate": ["想定外の場所/時間からのアクセスは業務上の妥当性を文脈から確認"]
        },
        "customer-db": {
          "deny": [],
          "escalate": ["顧客個別レコードの取得は、業務上の必要性を文脈から確認"]
        }
      }
    }],
    "defaults": {
      "decision_base": "service_rbac",
      "decision_when_uncertain": "escalate",
      "context_gathering": {
        "enabled": true,
        "sources": ["calendar", "slack", "notion"],
        "max_steps": 5,
        "timeout_seconds": 30
      },
      "drift_detection": true,
      "log_all_decisions": true
    }
  }'::jsonb
);

-- Demo policy for carol
INSERT INTO policies (user_id, policy_yaml, policy_json) VALUES (
  '00000000-0000-0000-0000-000000000003',
  $policy$
version: "1.0"
policies:
  - subject: carol@demo.example.com
    display_name: "Carol (New Member)"
    expected_context:
      primary_location: country/region-a
      work_hours: "weekdays 10:00-19:00 local"
    services:
      slack:
        deny:
          - 全ての非公開チャンネル
          - 他人のDM
          - 個人情報(氏名・連絡先)を含む可能性のあるメッセージ
        escalate:
          - 業務時間外のアクセス
      notion:
        deny:
          - HR teamspace
          - Finance teamspace
          - 顧客固有ドキュメント
        escalate:
          - 自分以外が作成したドキュメントの参照
          - ドキュメントの編集・削除
$policy$,
  '{
    "version": "1.0",
    "policies": [{
      "subject": "carol@demo.example.com",
      "display_name": "Carol (New Member)",
      "expected_context": {
        "primary_location": "country/region-a",
        "work_hours": "weekdays 10:00-19:00 local"
      },
      "services": {
        "slack": {
          "deny": ["全ての非公開チャンネル", "他人のDM", "個人情報(氏名・連絡先)を含む可能性のあるメッセージ"],
          "escalate": ["業務時間外のアクセス"]
        },
        "notion": {
          "deny": ["HR teamspace", "Finance teamspace", "顧客固有ドキュメント"],
          "escalate": ["自分以外が作成したドキュメントの参照", "ドキュメントの編集・削除"]
        }
      }
    }],
    "defaults": {
      "decision_base": "service_rbac",
      "decision_when_uncertain": "escalate",
      "context_gathering": {
        "enabled": true,
        "sources": ["calendar", "slack", "notion"],
        "max_steps": 5,
        "timeout_seconds": 30
      },
      "drift_detection": true,
      "log_all_decisions": true
    }
  }'::jsonb
);
