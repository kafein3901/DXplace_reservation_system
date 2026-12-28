# 保守用の API を呼ぶ手順

最初の管理者を作るときと、認証できる管理者がいなくなったときに、学校のアカウントが管理者を作るかパスワードを設定し直す手順。設計は [process/maint.md](../design/detailed/process/maint.md) に書いた。

学校のアカウントが Windows の PC で行う手順。`curl.exe` は Windows 10 以降に標準で入っている（PowerShell の `curl` は別のコマンドの別名なので、`.exe` まで書く）。鍵とパスワードは PowerShell の中で作り、キーボードで打たない。コマンドの履歴には変数の名前だけが残り、値は残らない。

1. 鍵を作り、クリップボードに写す。

   ```powershell
   $b = [byte[]]::new(32); [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); $env:MAINT_KEY = [Convert]::ToBase64String($b).TrimEnd('=').Replace('+','-').Replace('/','_'); Set-Clipboard -Value $env:MAINT_KEY
   ```

2. Cloudflare の管理画面で、システムの Worker の「設定」→「変数とシークレット」に、種類「シークレット」、名前 `MAINT_KEY` で貼り付けて保存する。保存したらクリップボードを消す（`Set-Clipboard -Value ' '`）。`npx wrangler secret put MAINT_KEY` でも設定できる（手元のコードは送らない）。
3. 新しい管理者のパスワードを作る（24バイトを base64url にした32文字。すべてパスワードに使える文字になる）。

   ```powershell
   $b = [byte[]]::new(24); [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); $pw = [Convert]::ToBase64String($b).Replace('+','-').Replace('/','_')
   ```

4. 本文をファイルに書く。管理者の作成なら次のとおり（ID と表示用の名前は置き換える）。パスワードの設定し直しなら `@{ password = $pw }` だけにする。

   ```powershell
   @{ login_id = 'tanaka'; display_name = '田中 太郎'; password = $pw } | ConvertTo-Json | Set-Content -Encoding utf8 body.json
   ```

5. 呼ぶ。パスワードの設定し直しなら、パスを `/api/maint/admins/（番号）/reset-password` にする。番号の調べ方は process/maint.md#reset-password に書いた。

   ```powershell
   curl.exe -s -X POST https://（システムの URL）/api/maint/admins -H "Authorization: Bearer $env:MAINT_KEY" -H "Content-Type: application/json" --data-binary "@body.json"
   ```

6. 応答が `{"ok":true,"data":{"id":…,"login_id":…,"display_name":…}}` であることを確かめる。`"ok":false` なら `error.code` を process/error-codes.md で引く。成功したら、`$pw` を表示して管理者に伝える（ADM-2 の制約により、作った人はパスワードを知ったままになる）。
7. 後片付けをする。そのあと管理画面で `MAINT_KEY` を消す（external.md#school-account「ふだんは消しておく」）。

   ```powershell
   Remove-Item body.json; Remove-Item Env:MAINT_KEY; Remove-Variable pw, b
   ```

- Windows PowerShell 5.1 の `Set-Content -Encoding utf8` は、ファイルの先頭に BOM を付ける。台帳は本文を `request.text()` で読む。UTF-8 として読むときに先頭の BOM は除かれる（Fetch の仕様）ので、BOM があっても読める。台帳の層のテストで確かめる（cases/maint.md#ledger-cases）。
- 本文をファイルで渡すのは、パスワードをコマンドの引数に書かないため。`--data-binary` はファイルのバイト列を変えずに送る。
- macOS・Linux の端末なら、同じことを次のように書ける（鍵は `openssl rand -base64 32 | tr '+/' '-_' | tr -d '='` などで作る）。

   ```text
   curl -s -X POST https://（システムの URL）/api/maint/admins \
     -H "Authorization: Bearer $MAINT_KEY" \
     -H "Content-Type: application/json" \
     --data-binary @body.json
   ```
