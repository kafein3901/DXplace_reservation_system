# 設計で定めた値

要件で「設計で定める」とされた値と、設計で決めた数値の一覧。理由は「決めた文書」にある。値を変えるときは、決めた文書とこの表の両方を直す。

| 値 | 内容 | 要件 | 決めた文書 |
|---|---|---|---|
| 管理者の ID の形式 | 3〜32文字。半角の英小文字・数字・ハイフン・アンダースコアで、先頭は英字。全角は半角に、英字は小文字にそろえて比べる | ADM-2 | [auth.md#value-rules](auth.md) |
| 共有された情報の条件 | 台帳が作るランダムな32バイト（base64url 43文字）。QR コードで渡し、人は値を決めない | SEC-3 | [auth.md#shared-info-qr](auth.md), [auth.md#value-rules](auth.md) |
| 管理者のパスワードの条件 | 15〜128文字。空白を除く表示できる ASCII。そろえない | SEC-3 | [auth.md#value-rules](auth.md) |
| 試行の制限：共有された情報 | 同じ相手（IP。IPv6 は /64）からの失敗が、10分ごとに200回まで。10分は、時刻を10分で切り捨てた固定の区切り | SEC-3 | [auth.md#attempt-limits](auth.md) |
| 試行の制限：管理者の認証 | 同上、10分ごとに10回まで | SEC-3 | [auth.md#attempt-limits](auth.md) |
| 試行の制限：保守用の API | 同上、10分ごとに5回まで | SEC-3 | [auth.md#attempt-limits](auth.md) |
| 保守用の鍵（`MAINT_KEY`）の長さ | 43文字以上（32バイトを base64url にした長さ）。短ければ未設定とみなし、保守用の API はすべて `AUTH_MAINT_DISABLED` で断る | ADM-2, SEC-3 | [api.md#maint-key](../detailed/api.md) |
| 管理者の認証の期限 | なし（認証を解く操作と ADM-2 の操作でだけ止まる） | ADM-2 | [auth.md#proof](auth.md) |
| Cookie の期限 | 400日。使うたびに延ばして渡し直す（利用を始めた証明、管理者の認証とも） | USR-2, ADM-2 | [auth.md#proof](auth.md) |
| PBKDF2 の反復回数（管理者のパスワード） | 100,000 回（workerd の上限） | SEC-4 | [auth.md#secret-storage](auth.md)、[platform-selection.md#pbkdf2-iterations](platform-selection.md) |
| 機器の名前の上限 | 前後の空白を除いて30文字（コードポイント）まで。改行と制御文字は断る。全角・大小はそろえずに比べる | MNG-1 | [rules/devices.md#name](../detailed/rules/devices.md)、[rules/devices.md#create-rename-delete](../detailed/rules/devices.md) |
| 自己紹介の文字の数え方 | コードポイントで数える（名前と同じ）。改行の CR LF と CR は LF にそろえる。前後の空白（改行を含む）を除いて200文字まで。行の数に上限は置かない | USR-11 | [screens-and-api.md#requirement-notes](screens-and-api.md) |
| 確保を解かれた予約を表示する期間の範囲と時刻の秒 | 現在から「日数×24時間」さかのぼった時刻以降で、その境界の時刻を含む。解かれた時刻は、操作によるものは秒を含む実際の時刻、自動の変化はルール上の時刻で持ち、画面は分まで出す | VIW-6 | [screens-and-api.md#requirement-notes](screens-and-api.md) |
| 開こうとしていた機器を古いとみなす時間 | 端末に控えてから30分 | VIW-5 | [architecture.md#client-storage](architecture.md) |
| API の本文の上限 | 16 KiB。超えたら読まずに `INPUT_BODY` | RSV-27 | [api.md#request](../detailed/api.md) |
| 失敗の記録の持ち方 | 入口・相手・10分の区切りごとに1行にまとめる。上限に達した後の試行は書かない。全体で10,000行を超えたら古いものから消す | LOG-4 | [logging.md#auth-failures](logging.md) |
| 利用がなかった時間の長さ | 24時間 | OPN-1 | [platform-selection.md#idle-time](platform-selection.md) |
