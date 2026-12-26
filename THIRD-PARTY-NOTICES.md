# Futtobe 授權與原創性清單

本專案的自製程式與素材採用 [MIT](LICENSE)，Copyright (c) 2026 Tingwei。第三方項目保留各自授權。

| 項目 | 版本與用途 | 授權檔 |
| --- | --- | --- |
| [Three.js](https://github.com/mrdoob/three.js/tree/r180) | npm three 0.180.0，原封裝的 three.module.min.js 及 three.core.min.js，© 2010–2025 three.js authors | [MIT](public/vendor/three-LICENSE.txt) |
| [Barlow](https://github.com/jpt/barlow) | @fontsource/barlow 5.3.1，Latin 700 normal WOFF2，Copyright 2017 The Barlow Project Authors | [OFL 1.1](public/vendor/barlow-LICENSE.txt) |
| [Barlow Condensed](https://github.com/jpt/barlow) | @fontsource/barlow-condensed 5.3.1，Latin 800 italic WOFF2，Copyright 2017 The Barlow Project Authors | [OFL 1.1](public/vendor/barlow-condensed-LICENSE.txt) |

字型由 Fontsource 套件原樣取用，保留 [SIL OFL 1.1](https://openfontlicense.org/open-font-license-official-text/) 與著作權聲明。請隨檔分發 public/vendor 中的授權文字。執行 npm run check:assets 可比對三方檔案與鎖定版本的 npm 套件，包括授權全文。

## 開發工具

Wrangler 4.177.0 (MIT OR Apache-2.0) 僅負責開發及部署，Playwright 1.61.1 (Apache-2.0) 僅負責測試。package-lock.json 記錄開發依賴與套件授權。部分平台的 sharp 與 libvips 相依項含 LGPL-3.0-or-later，這些二進位檔與測試瀏覽器都沒有打包進 public 或 Worker。若另行散布工具鏈或 node_modules，須另外檢查其授權條件。

## 原創性檢查

* 自行設計頭盔、感應器、雙尾圍巾、重槌、浮島、樹木、震波、雷擊與旋風特效、角色動作、粒子和競技場標線。模型由 public/view/models.js 的幾何資料建構，介面圖案與標題由專案內 SVG 路徑繪製。音效由 Web Audio 振盪器短音合成，無外部音檔、音樂或取樣。
* 清查 public 與 Worker 的輸入檔，只使用表列的外部素材。沒有使用商業遊戲檔案、重製既有角色、外部 CDN 或未列明的圖庫。
* 檢查範圍為本次開發來源、套件申報與發布檔案。尚未進行商標資料庫檢索、全市場近似設計調查或獨立法律審查，無法保證名稱在所有地區皆可註冊。
