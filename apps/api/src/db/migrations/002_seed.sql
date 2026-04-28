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

-- Demo policy for alice (Front Matter + Markdown)
INSERT INTO policies (user_id, policy_text, subject, display_name) VALUES (
  '00000000-0000-0000-0000-000000000001',
  $policy$---
subject: alice@demo.example.com
display_name: Alice (Senior Member)
---

# 人物像と業務範囲

AliceはシニアメンバーとしてチームA全体の業務に広く携わっている。
Region-Aを主要拠点とし、平日9:00-20:00が業務時間。
Slack・Notion・カレンダーへのアクセスが日常業務に必要。
顧客データへのアクセスも業務上発生するが、自分の担当範囲内に限る。

# 絶対NG

- 他人のDMを取得しない
- HRテンプレートカテゴリのドキュメントは参照しない
- 業務外の用途でのデータ取得

# 要確認(escalate)

- 特になし（通常業務の範囲が広いため、大半のアクセスは許可）
$policy$,
  'alice@demo.example.com',
  'Alice (Senior Member)'
);

-- Demo policy for bob
INSERT INTO policies (user_id, policy_text, subject, display_name) VALUES (
  '00000000-0000-0000-0000-000000000002',
  $policy$---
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
$policy$,
  'bob@demo.example.com',
  'Bob (Member)'
);

-- Demo policy for carol
INSERT INTO policies (user_id, policy_text, subject, display_name) VALUES (
  '00000000-0000-0000-0000-000000000003',
  $policy$---
subject: carol@demo.example.com
display_name: Carol (New Member)
---

# 人物像と業務範囲

Carolは新規メンバー。平日10:00-19:00が業務時間。
主にRegion-Aを拠点に業務を行う。業務範囲はまだ限定的で、
Slackは公開チャンネルのみ、Notionは自分が作成したドキュメントのみ参照可能。
顧客データや人事・財務情報へのアクセスは業務上不要。

# 絶対NG

- 全ての非公開チャンネルの閲覧
- 他人のDM
- 個人情報(氏名・連絡先)を含む可能性のあるメッセージ
- HR teamspaceのドキュメント
- Finance teamspaceのドキュメント
- 顧客固有ドキュメントの参照

# 要確認(escalate)

- 業務時間外のアクセス
- 自分以外が作成したドキュメントの参照
- ドキュメントの編集・削除
$policy$,
  'carol@demo.example.com',
  'Carol (New Member)'
);
