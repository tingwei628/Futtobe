# Futtobe

3D 浮島生存戰。每人從 **100 HP** 開始，最後一名還有血量的玩家獲勝。血量歸零即淘汰，最後幾名同時歸零則平手。三分鐘後若還有兩人以上，會進入延長賽，每秒全員扣 5 HP，最多持續 20 秒。結算的 KO 數只供參考，單人主畫面記錄累計勝場。

頭頂和左上角會顯示血量。普通揮槌與圓形波每次命中扣 2 HP，直線波扣 3 HP。反向移動能減少滑行距離。跌落扣 10 HP，還有血量就會在 1.4 秒後帶著剩餘血量回場，出招會提前解除保護。單人被淘汰後可以觀戰，或點 Play again 直接重開。

競技場依開場人數調整，2 至 4 人直徑 33 公尺，8 人 39 公尺，16 人 51 公尺。角色沿圓周等距出場。直線跑速每秒 7.32 公尺。普通揮槌範圍 3.5 公尺、前方約 150 度。空白鍵可邊後退邊打，角色會轉向附近可攻擊的對手。滑鼠靠近對手時有瞄準輔助，腳下金圈標示目前目標，扇形顯示實際攻擊方向。目標離開範圍仍會揮空。

**Z 和 X 是兩種全場大招，C 是防禦。** 按鍵不分英文大小寫。按住 Z 或 X 會立即發出第一波，接著每 0.6 秒發一波，可一直連放，不用集氣或等冷卻。可以立即換招。放開按鍵後停止發出新波，已出手的波仍會繼續前進。

金色圓形波從腳下向外掃過整座島。藍色直線波沿出手時的方向傳到場邊，寬 2.7 公尺，可貫穿多名對手。每一波對同一人最多命中一次。敵方攻擊顯示為紅色，可以橫移閃開直線波，或在波抵達前按 C 格擋。

按住 C 可全速移動並防止攻擊造成擊退。前 0.2 秒完美格擋不扣血，之後每次受到攻擊只扣 1 HP。防禦期間無法攻擊，若持續按著大招鍵，放開 C 即會恢復連放。防禦不抵消墜落或延長賽的扣血。

## 在 Windows 玩單人

1. 安裝 [Node.js](https://nodejs.org/) 22.19.0 以上版本。遊戲需要支援 WebGL 2 的桌面瀏覽器、鍵盤和滑鼠。
2. 雙擊專案根目錄的 **Play-Futtobe.cmd**。瀏覽器會自動開啟 [本機遊戲](http://127.0.0.1:4173/)。請保留啟動視窗，結束時按 Ctrl+C。若 4173 已被其他程式占用，啟動器會顯示替代網址。
3. 在 Fighters 選 2、4、6、8、12 或 16 人，再按 Single Player。總人數包含自己，其餘由電腦控制。預設 4 人，會記住上次選擇。單人模式完全由本機執行，不需登入或安裝 npm 套件。也可在專案根目錄執行 `npm run solo` 後開啟顯示的網址。

直接開 public/index.html 時，瀏覽器的 file 協定會阻擋 ES 模組。該頁會顯示啟動說明。此單人啟動器只供應本機靜態檔案，沒有提供房間服務。

| 操作 | 功能 |
| --- | --- |
| WASD 或方向鍵 | 移動。方向鍵同時控制面向，放開後維持朝向 |
| 空白鍵 | 自動朝近身對手揮槌，按住連續揮擊 |
| 滑鼠左鍵 | 朝游標揮擊，點對手的頭盔也能瞄準。按住連續揮擊 |
| Z 或滑鼠右鍵 | Ring Wave 圓形波，按住向四周連續擴散 |
| X | Line Wave 直線波，按住向前連續貫穿 |
| C | Guard 防禦，按住持續格擋 |
| Esc | 單人暫停或開啟多人離開選單 |
| F3 | 效能與同步資訊 |

單人獲勝才會累計 SOLO WINS，結算會顯示新總數與 +1。設定與勝場分開保存在目前網站的 LocalStorage。舊版勝場會自動轉入，儲存失敗時會提示紀錄只在本分頁有效。不同網址、連接埠或瀏覽器各自保存。暱稱支援英數字、空格、底線及連字號，最多 12 字元。

## 提交與部署前

請將本機機密放在專案根目錄的 `.dev.vars` 或 `.env`。部署會公開 `public/` 內的資源，請勿把金鑰、房間邀請或對戰紀錄放進去。提交前用 `git status --short` 和 `git diff --cached` 確認檔案與內容。`.gitignore` 無法保護已追蹤的檔案或寫進原始碼的密鑰。

## 部署至 Cloudflare Workers

在 Windows PowerShell 開啟專案目錄，確認 Cloudflare 帳戶使用 Workers Free。先執行以下指令完成安裝、登入與部署預演。

```powershell
npm ci
npx wrangler login
npx wrangler whoami
npx wrangler deploy --dry-run
```

登入時在瀏覽器完成 Cloudflare 授權，再回到 PowerShell。若無法自動開啟，可複製終端機提供的登入連結。若 npm 遇到憑證驗證問題，可先執行 `$env:NODE_USE_SYSTEM_CA = '1'`，讓 Node 在當前工作階段使用系統信任的 CA，再重試。

確認帳戶、專案名稱 futtobe 與 ROOMS 綁定無誤後，再執行下列公開部署指令。如果同帳戶已有同名 Worker，先確認可以更新該服務。

```powershell
npx wrangler deploy
```

第一次使用 Workers 時，若系統要求，請建立免費的 workers.dev 子網域。成功後開啟終端機輸出的 HTTPS 網址，格式為 `https://futtobe.<帳戶子網域>.workers.dev`。本專案的 wrangler.jsonc 已指定 public 靜態資源、Worker、ROOMS 與 SQLite 類別遷移。無需前端建置、手動建立資料庫或上傳 Pages。若出現付費升級提示，請停止並檢查所選帳戶與方案。日後更新可在同目錄再次部署。

參閱 Cloudflare 的 [登入說明](https://developers.cloudflare.com/workers/wrangler/commands/general/)、[部署選項](https://developers.cloudflare.com/workers/wrangler/commands/workers/) 與 [workers.dev 設定](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/)。

### 上線後測試多人

房主在 Multiplayer → Max players 選 2、4、6 或 8 人上限，按 Create room → Copy invite link。其他人開啟邀請連結後點 Join room，也可手動輸入 16 碼。至少 2 人即可開局，不補電腦。等預期的玩家都進房並顯示 Connected 再各自點 Ready，全員準備後立即開打。使用 F3 確認每端對手數等於實際人數減一，建議先測 2 人再逐步加到 8 人。對戰時保持分頁在前景。結算時各端可儲存輸入紀錄以比對結果。請只邀請信任的對象。

## 免費額度與網路風險

2026-12-25 查閱官方文件。實際額度由帳戶共同使用，部署前請核對最新條件。

* [Workers Free](https://developers.cloudflare.com/workers/platform/limits/) 每天 100,000 次動態請求，每次 10 ms CPU。靜態檔案上限每版 20,000 個、每檔 25 MiB。[靜態資源請求](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) 免費，僅 /api/* 指定 Worker 優先。
* [SQLite Durable Objects Free](https://developers.cloudflare.com/durable-objects/platform/pricing/) 每天 100,000 次請求、13,000 GB-s，讀取 500 萬列、寫入 10 萬列，總儲存 5 GB。入站 WebSocket 訊息按 20 比 1 計算請求用量。使用 [休眠 API](https://developers.cloudflare.com/durable-objects/best-practices/websockets/) 保存連線附件，沒有常駐輪詢或戰鬥迴圈。
* 房間服務驗證來源、訊息結構、簽發的連線身分及人數。每條信令連線每秒最多 64 包、全程 400 包，每包最多 16 KiB。沒有自動重試。不保證惡意流量無法耗盡額度。服務異常時建房可能失敗，單人模式與已完成連線的 P2P 對戰不再需要信令。
* [WebRTC 直連可能暴露網路位址](https://www.rfc-editor.org/rfc/rfc8828.html)。僅使用 [stun.cloudflare.com:3478](https://developers.cloudflare.com/realtime/turn/) 的 STUN，未使用 TURN。部分 NAT 或防火牆會導致連線失敗。私人代碼不是帳號驗證，遊戲不保證防作弊。

## 開發與驗證

使用 `npm ci` 安裝鎖定版本，`npx wrangler dev` 以本機模式開啟完整服務。日常單人開發也可以使用 `npm run solo`。執行 `npx playwright install chromium firefox` 安裝測試瀏覽器。

| 指令 | 內容 |
| --- | --- |
| npm test | Node 模擬、Bot 與同步邏輯 |
| npm run check:assets | 靜態檔案與第三方來源比對 |
| npx playwright test local.spec controls.spec gait.spec solo.spec sizes.spec perf.spec replay.spec | 啟動器提示、完整單人、人數切換、效能、跨引擎重播 |
| npx playwright test mesh.spec | 本機 WebRTC 對戰，透過測試程式交換 SDP / ICE |
| npx playwright test room.spec | 本機 Wrangler 端到端測試，需另開 Wrangler 並設定 TEST_ROOM=1 |

Playwright 預設使用隨附 Chromium。PowerShell 可設定 `$env:USE_CHROME = '1'` 改用本機 Chrome。效能結果取決於瀏覽器的硬體加速與當下負載。

* [模擬規則](docs/simulation.md) 和 [多人架構](docs/network.md) 分別說明 public/game 與 public/net。public/view 管理 Three.js、插值、幾何和音效，public/app.js 管理 UI、操作與時間排程。worker/index.js 只處理私人房間及信令。
* [驗證紀錄與限制](docs/validation.md)
* [MIT License](LICENSE) 與 [第三方授權和原創性檢查](THIRD-PARTY-NOTICES.md)
