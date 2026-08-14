# XGENIA 技術介紹講稿（60 分鐘精簡版）

> 本稿保留報告原本的敘事順序：基本介紹 → 使用教學 → 架構分析 → Slot Engine。  
> 不包含現場示範，適合以簡報和口頭說明完成。

## 講述時間

| 時間 | 對應內容 |
|---:|---|
| 0–5 分鐘 | 開場與報告範圍 |
| 5–12 分鐘 | 第一部分：基本介紹 |
| 12–25 分鐘 | 第二部分：使用教學與部署 |
| 25–43 分鐘 | 第三部分：架構分析 |
| 43–56 分鐘 | 第四部分：Slot Engine |
| 56–60 分鐘 | 總結與問答 |

---

## 0–5 分鐘：開場

今天介紹 XGENIA 的基本概念、操作方式、部署流程與程式架構，最後用 Slot Engine 說明實際的 Node Graph 應用。

本次重點不是逐一介紹所有節點，而是理解 XGENIA 的核心流程：

```text
Editor 編輯 Node Graph
→ 匯出 Project Data
→ Runtime 重建並執行 Graph
→ Viewer 顯示結果
```

報告分成四部分：先介紹產品，再說明使用方式，接著分析 Editor、Runtime 與部署架構，最後說明 Slot Engine 的資料流和修復方法。

---

## 第一部分：基本介紹（5–12 分鐘）

XGENIA 是以視覺化 Node Graph 建立應用程式的低程式碼平台。使用者在 Editor 中建立 Page、Component、Node 和 Connection，Runtime 再依照這些資料執行應用程式。

XGENIA 的主要執行層次是：

```text
Editor
→ Project Model
→ Runtime Export
→ XGENIA Runtime
→ React Viewer
→ Supabase / Edge Functions
```

幾個重要名詞如下：

- **Project Model**：Editor 內部的專案模型。
- **`project.json`**：可重新開啟和編輯的專案來源。
- **Runtime Export**：提供 Viewer 執行的資料。
- **Component Bundle**：需要時載入的元件資料。
- **Node**：執行一項功能的單位。
- **Connection**：連接資料與 signal 的關係。
- **Viewer**：把 Runtime 狀態呈現成網頁畫面。

XGENIA 的特色是把畫面、資料、流程和後端功能放在同一個 Node Graph 模型中。這使得 Editor 可以快速修改流程，但也代表 Port、Signal 和 Component connection 必須保持一致。

---

## 第二部分：使用教學與部署（12–25 分鐘）

### 2.1 安裝與啟動

基本流程是：

```bash
git clone <repository-or-fork>
cd XGENIA
npm install
npm start
```

啟動後，Editor 會提供專案編輯、Preview 和匯出功能。

### 2.2 Editor 基本概念

Editor 的操作重點有四個：

1. 選擇 Page 或 Component。
2. 放置 Node 並設定參數。
3. 連接 Data Port 與 Signal Port。
4. 使用 Preview 檢查結果。

Data Port 傳送值，例如文字、數字、物件或陣列；Signal Port 表示事件，例如 `Click`、`Do`、`Fetch`、`Call` 和 `Done`。

Component Inputs/Outputs 是元件對外的介面。Dynamic Ports 則依照 parameters 或 metadata 動態建立，因此修改 Port 名稱後，需要重新檢查既有 connections。

### 2.3 Project 儲存與匯出

Editor 儲存的是 `project.json`。部署時不能只上傳這個檔案，而要使用 Deploy to Folder 或 Runtime Export 產生完整輸出，例如：

```text
index.html
index-<hash>.js
xgenia.deploy.js
xgenia_bundles/*.json
xgenia_modules/
fonts、images、videos
```

`index-<hash>.js` 通常包含 `window.projectData`；`xgenia_bundles` 則提供元件內容。

### 2.4 Vercel、Supabase 與 Edge Functions

部署架構可以簡化成：

```text
使用者瀏覽器
→ Vercel 靜態 Frontend
→ XGENIA Viewer + Runtime
→ Supabase API / Edge Functions
```

Vercel 主要提供靜態檔案；Runtime 在使用者瀏覽器執行。Supabase 負責 Auth、Database、Storage、Realtime 和需要伺服器權限的流程。

若使用：

```json
"navigationPathType": "path"
```

Vercel 需要將子路由導回 `index.html`：

```json
{
  "rewrites": [
    { "source": "/(.*)", "destination": "/index.html" }
  ]
}
```

發布順序建議是：

```text
Database / RLS
→ Edge Functions
→ Runtime Export
→ Vercel Preview
→ End-to-end 驗證
→ Production
```

前端可以包含 Supabase URL 和 publishable/anon key，但不能包含 Service Role Key、Database password 或第三方 private key。

---

## 第三部分：架構分析（25–43 分鐘）

### 3.1 高階架構

```mermaid
flowchart TD
    Editor[Electron Editor] --> Model[ProjectModel / ComponentModel]
    Model --> Source[project.json]
    Editor --> Export[Runtime Export]
    Export --> Viewer[React Viewer]
    Export --> Cloud[Cloud Runtime]
    Viewer --> Runtime[XGENIA Runtime]
    Cloud --> Runtime
    Viewer --> Backend[Supabase / Edge Functions]
    Cloud --> Backend
```

Editor 負責編輯；Project Model 負責保存結構；Runtime 負責執行；Viewer 負責顯示；Cloud Runtime 和 Supabase 負責後端流程。

### 3.2 從 Editor 到 Runtime

```text
projectFromDirectory()
→ ProjectModel / ComponentModel
→ NodeGraphModel
→ project.json
→ ViewerConnection._doExport()
→ window.projectData / xgenia_bundles
→ Runtime.setData()
→ GraphModel.importEditorData()
→ NodeScope / NodeRegister
→ Runtime update loop
```

`project.json` 是編輯來源，Runtime Export 是執行來源。部署後修改 bundle 不會回寫 Editor 專案；修改專案後必須重新 Export。

### 3.3 Runtime 如何執行 Node Graph

Runtime 不會把每個專案轉成一份新的 JavaScript source code，而是使用通用 JavaScript Runtime：

```text
讀取 JSON
→ 建立 Node instances
→ 設定 inputs
→ 建立 connections
→ 觸發 signals
→ 傳遞 outputs
→ 更新 Viewer
```

`NodeRegister` 依 Node type 找到 implementation；`NodeScope` 管理 Component 內的節點；update loop 負責 dirty output 和後續更新。

因此，瀏覽器仍然執行 `xgenia.deploy.js` 等 JavaScript，只是 Node Graph 以資料形式提供給 Runtime。

### 3.4 Editor、Viewer 與 Cloud Runtime

- Electron Main 處理視窗、檔案、IPC 和本機服務。
- React Renderer 顯示 Editor。
- Viewer Preview 執行 Runtime 並呈現 DOM、React 或 Pixi。
- Cloud Runtime 執行 Cloud Component。
- Supabase Edge Functions 執行伺服器端 Workflow。

### 3.5 部署與排查重點

排查時建議依序確認：

1. 開啟的專案資料夾是否正確。
2. `project.json` 是否已寫入修改。
3. Runtime Export 和 bundles 是否重新產生。
4. Node type、Port 和 connections 是否存在。
5. Network 中的 bundle、Assets 和 API 是否成功。
6. Viewer 是否收到正確的 props。

常見問題包括版本不一致、Port 改名、私有 pro node 缺失、SPA 路由 404、Supabase RLS 或 CORS 錯誤。

---

## 第四部分：XGENIA Slot Engine（43–56 分鐘）

Slot Engine 是用 Node Graph 實作 slot game 的範例，包含 Reel Strips、Spin、Win Calculation、Free Spins、狀態管理和視覺化。

### 4.1 核心資料流

```text
Generate Symbol Weights
→ Generate Reel Strips
→ Weighted Reels
→ Check Wins
→ Calculate Winnings
→ Spin Result
→ Reel Controller
```

初始化時先產生完整 Reel Strips；Spin 時利用 strip、weights 和 nonce 計算 stop positions，再產生可見 reels。

### 4.2 Win Condition

目前 DarkAlice Template 使用 Reel Ways 邏輯：

- Symbol 必須從左側開始出現在連續 reels。
- 每個 reel 可以是不同 row。
- 不要求水平、垂直或對角線排列。
- 達到 `Min Consecutive Symbols` 才算 win。
- 多個 symbol hit 的 payout 會分別計算後相加。

如果改用一般 Payline 模式，則只有設定好的 payline 位置才算 win。

### 4.3 數學規則

Weight Formula 先產生相對權重，再正規化：

```text
P(symbol i) = weight i / 所有 weights 的總和
```

因此輸入不必直接加總為 1，只要權重為有效正數即可。

Payout 則依 bet amount、symbol、連續 reel 數和 paytable 計算。多筆 winning record 會各自算出 payout，再加總為本次 Spin Winnings。

### 4.4 Slot Engine Bug Fix

如果 Spin 有觸發但畫面顯示 `No reel data`，應檢查完整資料流：

```text
Generate Reel Strips.Reel Strips
→ Slot Engine Parent.Reel Data
→ Bet Configuration Component.Reels Data
→ Main Pixi Slot Game.Reel Data
→ PixiReelController.reelStrips
```

另外，Spin 的執行順序必須是：

```text
Do Spins
→ Reel Strips Nonce
→ Generate Reel Strips
→ Spin Nonce
→ Spin the Reels
```

排查時要確認 Reel Data 是非空 2D array、Stop Position List 長度正確，並確認沒有 unknown node 或 invalid connection。

---

## 56–60 分鐘：總結

今天的重點可以整理成四句話：

1. XGENIA 用 Node Graph 描述應用程式。
2. `project.json` 是編輯來源，Runtime Export 是執行來源。
3. Runtime 在瀏覽器中重建並執行 Node Graph，Viewer 負責呈現。
4. Slot Engine 的除錯必須沿著資料、signal、connection 和 Viewer props 逐層檢查。

若要進一步研究，可以從三個方向開始：

- `packages/xgenia-runtime/`：Runtime 與 Node Graph 執行。
- `packages/xgenia-viewer-react/`：Viewer 與視覺節點。
- Slot Engine `project.json`：實際的 Component、Port 與 connection。
