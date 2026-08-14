# XGENIA 技術報告（改善版）

> 分析日期：2026-07-24  
> 範圍：XGENIA 基本介紹、Editor 操作、部署流程、程式架構與 Slot Engine 分析

## 摘要

XGENIA 是以視覺化節點圖建立應用程式的低程式碼平台。Editor 負責編輯 Project Model，Viewer/Runtime 負責執行節點圖，部署工具則把 Runtime、匯出的專案資料、Component Bundles 與 Assets 組合成前端網站。需要後端能力時，Viewer 透過 Supabase API 或 Edge Functions 存取驗證、資料庫、Storage、Realtime 與 Cloud Functions。

本報告特別釐清三個容易混淆的概念：

1. `project.json` 是 Editor 可編輯的專案來源，不等於部署後唯一使用的檔案。
2. Runtime Export 會把必要資料嵌入前端入口資料，元件內容通常拆成 `xgenia_bundles/*.json`。
3. Slot Engine 的 Reel Strips、Spin 結果與 Pixi 視覺元件必須逐層轉送；任一層缺少 connection，畫面就會顯示空資料。

---

## 第一部分：基本介紹

### 1.1 產品定位與執行模式

XGENIA 的核心執行鏈如下：

```text
Editor Node Graph
    ↓
Project Model / project.json
    ↓
Runtime Export / Component Bundles
    ↓
XGENIA Runtime（GraphModel、NodeScope、NodeRegister）
    ↓
React Viewer 或 Cloud Runtime
    ↓
Browser UI、Supabase API、Edge Functions
```

Editor 不直接把每個節點轉成獨立 JavaScript 函式；它保存節點、Port、Component 與 connection，Runtime 再依圖執行資料流與 signal。

### 1.2 核心名詞

| 名詞 | 說明 |
|---|---|
| Project Model | Editor 內部的專案、元件、節點與連線模型。 |
| `project.json` | 可攜式、可重新開啟的 Editor 專案來源。 |
| Runtime Export | 給 Viewer/Runtime 載入的執行資料，可能位於 `window.projectData` 或 bundle。 |
| Component Bundle | 延遲載入的元件 JSON，部署時通常位於 `xgenia_bundles/`。 |
| Node | 一個有 inputs、outputs、signals 與方法的執行單位。 |
| Connection | `{fromId, fromProperty, toId, toProperty}`，描述 Port 之間的資料或 signal 流向。 |
| Viewer | 將 Runtime 的節點狀態呈現為 React/DOM/Pixi 畫面。 |
| Cloud Function | 以 HTTP 呼叫的後端 Workflow；可由本機 Cloud Runtime、Parse 或 Supabase Edge Function 執行。 |

---

## 第二部分：使用教學

### 2.1 安裝與啟動

```bash
git clone <repository-or-fork>
cd XGENIA
npm install
npm start
```

啟動前請確認 Node.js、npm 與 Git 已安裝。若只修改 Viewer，使用對應 workspace 的 build 指令即可，不必重新建立整個 Editor。

### 2.2 Editor 基本操作

建議操作順序：

1. 開啟或匯入專案資料夾。
2. 在 Project/Component Tree 選擇 Page 或 Component。
3. 在 Canvas 放置節點，設定 parameters。
4. 以 connection 連接資料 Port 與 signal Port。
5. 使用 Preview 執行 Runtime，透過 Inspector 檢查輸入、輸出與 signal。
6. 儲存專案，再進行 Runtime Export 或部署。

### 2.3 節點的共同運作方式

#### 2.3.1 Data Port 與 Signal Port

- Data Port 傳遞 `string`、`number`、`boolean`、`object` 或 `array`。
- Signal Port 表示一次事件，例如 `Do`、`Fetch`、`Call`、`Success` 或 `Done`。
- Data connection 解決「值從哪裡來」；Signal connection 解決「什麼時候執行」。兩者缺一不可。

典型流程：

```text
Button.Click ──signal──> REST.Fetch
Input.Value  ──data────> REST.in-keyword
REST.out-name ──data───> Text.Text
REST.Success ──signal──> State.Success
```

#### 2.3.2 UI、Visual 與資料節點

UI Controls 包含 Button、Text Input、Checkbox、Dropdown、Slider；Visual 節點包含 Group、Columns、Text、Image、Video、Loader。資料與流程節點則包含 Variable、Array、Condition、Relay、Timer、REST、Database 與 Cloud Function。

Visual 節點通常會共用 Dimensions、Transform、Margin/Padding、Align、Border/Shadow 等 shared ports。實作位置主要在：

```text
packages/xgenia-viewer-react/src/nodes/
packages/xgenia-viewer-react/src/node-shared-port-definitions/
```

#### 2.3.3 Component 與 Dynamic Ports

Component Inputs/Outputs 是元件對外 API。Dynamic Ports 則依 parameters 或 Project metadata 動態建立；因此修改節點名稱或 Port 名稱後，必須同步檢查既有 connections，否則 Runtime 可能建立空值或 fallback node。

### 2.4 Vercel + Supabase + Edge Functions 部署

> 適用架構：XGENIA 靜態 Frontend 部署到 Vercel，資料、驗證與後端 Workflow 使用 Supabase。

#### 2.4.1 目標架構

```mermaid
flowchart TD
    User[使用者瀏覽器] --> Vercel[Vercel Static Frontend]
    Vercel --> Runtime[XGENIA Viewer + Runtime]
    Runtime --> Project[Runtime Export / Bundles / Assets]
    Runtime --> API[Supabase Auth / Database / Storage / Realtime]
    Runtime --> Edge[Supabase Edge Functions]
    Edge --> API
```

Vercel 只負責靜態檔案與前端入口；XGENIA Runtime 在瀏覽器執行節點圖，Supabase 則負責需要驗證、持久化或伺服器權限的流程。

#### 2.4.2 XGENIA 輸出資料夾

典型部署輸出如下：

```text
index.html
index-<hash>.js          # window.projectData 與啟動程式
xgenia.deploy.js         # Viewer / Runtime
xgenia_bundles/*.json    # Component bundles
xgenia_modules/          # 外部模組
fonts/、images、videos   # 靜態資產
```

`project.json` 是 Editor 來源，不是完整的部署網站。流程應為：

```text
Editor project.json
→ Deploy to Folder / Runtime Export
→ index-<hash>.js + xgenia_bundles + Assets
→ Vercel
```

#### 2.4.3 Vercel SPA 路由

若 `navigationPathType` 設定為 `"path"`：

```text
開啟首頁             → 正常
導航到 /start-page   → 正常
重新整理 /start-page → 404（沒有 rewrite 時）
```

在輸出資料夾根目錄加入 `vercel.json`：

```json
{
  "rewrites": [
    {
      "source": "/(.*)",
      "destination": "/index.html"
    }
  ]
}
```

若使用 hash routing，例如 `/#start-page`，通常不需要 SPA rewrite。兩種路由策略應擇一，並實際測試首頁、子頁導航與重新整理。

#### 2.4.4 部署到 Vercel：Git Repository

將輸出資料夾作為獨立 repository：

```bash
git init
git add .
git commit -m "Deploy XGENIA frontend"
git branch -M main
git remote add origin <repository-url>
git push -u origin main
```

Vercel 建議設定：

| 設定 | 值 |
|---|---|
| Framework Preset | Other |
| Root Directory | Repository root |
| Build Command | 留空 |
| Output Directory | `.` 或留空 |
| Install Command | 留空 |

更新流程：

```text
XGENIA 重新 Deploy to Folder
→ 確認 vercel.json、bundles、Assets 都存在
→ Commit / Push
→ Vercel 自動部署
```

#### 2.4.5 部署到 Vercel：CLI

在輸出資料夾執行：

```bash
npx vercel
npx vercel --prod
```

先用 Preview Deployment 驗收，再發布 Production。若從錯誤的父資料夾執行 CLI，可能造成 `index.html`、bundles 或 Assets 沒有被上傳。

#### 2.4.6 Environment 切換

XGENIA 靜態輸出通常已將 Supabase endpoint 與 publishable/anon key 寫入 `window.projectData` 或 `index-*.js`。因此只修改 Vercel Dashboard 的環境變數，不會自動改寫已生成的靜態 JavaScript。

```text
在 XGENIA 選取 environment
→ 重新 Deploy to Folder
→ 確認新的 endpoint / key
→ 重新發布 Vercel
```

#### 2.4.7 Supabase 安全邊界

可以出現在 Frontend：

- Supabase Project URL
- publishable/anon key
- 公開 Asset URL

不可出現在 Frontend：

- Service Role Key
- Supabase Personal Access Token
- Database password
- 第三方 API private key
- JWT signing secret

需要私密 API key 的流程應為：

```text
Frontend
→ Supabase Edge Function
→ 第三方 API
```

Edge Function 透過 secrets 讀取：

```ts
const apiKey = Deno.env.get("THIRD_PARTY_API_KEY");
```

#### 2.4.8 Supabase 與 Edge Function 檢查

- Database tables 已啟用 RLS。
- SELECT、INSERT、UPDATE、DELETE 都有明確 policy。
- Storage buckets 具有適當 policies。
- 受保護 Functions 使用 `verify_jwt: true`。
- Edge Function 驗證輸入、使用者與資源 ownership。
- Browser request 的 Origin、Authorization 與 Content-Type 符合 function 設定。
- Edge Function slug 與 XGENIA 產生的 `xgenia_...` 名稱一致。

#### 2.4.9 建議發布順序

```text
1. Database migration / RLS policies
2. Edge Functions
3. 測試 Edge Function endpoint
4. XGENIA Frontend export
5. Vercel Preview
6. End-to-end 測試
7. Vercel Production
```

先發布 Edge Functions，可避免新版 Frontend 呼叫尚未存在的 function。

#### 2.4.10 驗收清單

- [ ] Vercel 首頁能正常開啟。
- [ ] 直接開啟及重新整理子路由不會 404。
- [ ] `xgenia.deploy.js`、`index-*.js`、bundles 與 Assets 都是 200。
- [ ] Supabase Login/Logout 正常。
- [ ] Database 查詢符合 RLS。
- [ ] Cloud Function 回傳 Success 與預期 outputs。
- [ ] 未登入者無法呼叫受保護 Function。
- [ ] Browser Console 沒有 CORS、mixed content 或 missing bundle 錯誤。
- [ ] Edge Function logs 沒有未處理 exception。
- [ ] Frontend source 沒有 access token、service role key 或 private API key。

#### 2.4.11 常見問題

| 現象 | 可能原因 | 處理方式 |
|---|---|---|
| 子頁重新整理 404 | Vercel 不知道 SPA route | 加入 `vercel.json` rewrite，或改用 hash routing。 |
| JS、圖片或 bundle 404 | Base URL、大小寫或資產未上傳 | 確認 Root Directory、資產路徑與 Network status。 |
| Edge Function 404 | Slug 不一致或尚未部署 | 確認 `xgenia_...` 名稱並重新部署。 |
| Edge Function 401 | 沒有有效 JWT session | 先登入，確認 request 帶 user access token。 |
| CORS error | Origin、headers 或 OPTIONS 不符 | 更新 CORS metadata 並重新部署 function。 |
| Database 401/403 或空結果 | RLS 不允許目前使用者 | 檢查 `auth.uid()` 與 owner 欄位。 |
| 修改 Vercel env 沒有效果 | 設定已寫進靜態 JS | 回 XGENIA 選 environment，重新 export。 |
| Preview 正常、Production 失敗 | CORS 只允許其中一個 domain | 同時設定 Preview 與 Production origins。 |

#### 2.4.12 對應程式碼

```text
Frontend export
packages/xgenia-editor/src/editor/src/utils/compilation/build/deployer.ts

Cloud Function browser call
packages/xgenia-viewer-react/src/nodes/std-library/data/cloudfunction2.js

Edge Function code generation
packages/xgenia-runtime/src/api/supabase-converter.ts

Supabase deployment integration
packages/xgenia-runtime/src/api/supabase-integration.ts

Cloud Runtime
packages/xgenia-viewer-cloud/src/index.ts
```

---
## 第三部分：架構分析

### 3.1 分層架構與責任

```mermaid
flowchart TD
    Editor[Electron Editor] --> Model[ProjectModel / ComponentModel]
    Model --> Source[project.json]
    Editor --> Export[ViewerConnection._doExport]
    Export --> RuntimeData[Runtime Export]
    RuntimeData --> Viewer[React Viewer]
    RuntimeData --> Cloud[Cloud Runtime / CloudRunner]
    Viewer --> Runtime[XGENIA Runtime]
    Cloud --> Runtime
    Viewer --> Backend[Supabase API / Edge Functions]
    Cloud --> Backend
```

| 層 | 主要責任 |
|---|---|
| Editor | 編輯 Page、Component、Node、Port、參數與 connections。 |
| Project Model | 保存可編輯的專案結構與元件階層。 |
| Runtime | 依匯出資料建立 Node Graph、傳遞資料、觸發 signals 與管理更新迴圈。 |
| Viewer | 將 Runtime 狀態呈現為 DOM、React 或 Pixi 畫面。 |
| Cloud Runtime | 執行 Cloud Component 與伺服器端 Workflow。 |
| Supabase/Edge Functions | 提供 Auth、Database、Storage、Realtime 與後端函式。 |

### 3.2 從 Editor 到 Viewer 的生命週期

```text
開啟專案資料夾
  → projectFromDirectory()
  → ProjectModel / ComponentModel
  → NodeGraphModel
  → 儲存 project.json
  → ViewerConnection._doExport()
  → window.projectData + xgenia_bundles/*.json
  → Runtime.setData()
  → GraphModel.importEditorData()
  → NodeScope 建立節點
  → Runtime update loop
  → Viewer render
```

這裡有兩個不同的資料階段：

1. **編輯階段**：Editor 修改的是 Project Model，儲存結果通常是 `project.json`。
2. **執行階段**：Viewer 使用 Runtime Export；部署資料夾中的 bundle 不會回寫 Editor 專案。

所以修改專案後，必須重新載入、Preview 或 Export；只替換舊的部署 bundle 不代表 Editor 內容已更新。

### 3.3 `project.json` 的角色與 connection 模型

`project.json` 是可重新開啟的 Editor 專案來源，通常包含：

```text
project
├─ components[]
│  ├─ name
│  └─ graph
│     ├─ roots[]
│     ├─ visualRoots[]
│     └─ connections[]
├─ settings
└─ metadata
```

每條 connection 都以來源節點、來源 Port、目標節點與目標 Port 表示：

```json
{
  "fromId": "source-node-id",
  "fromProperty": "Output Port",
  "toId": "target-node-id",
  "toProperty": "Input Port"
}
```

手動修復 JSON 時，至少要驗證：

- `fromId` 與 `toId` 仍存在。
- Port 名稱符合目前 Node metadata，包含大小寫與空格。
- Data Port 沒有誤接到 Signal Port。
- Component instance 的輸入/輸出有正確轉送到內部節點。
- JSON 可以正常解析，且沒有 dangling connection。

### 3.4 Runtime Export 與部署產物

Runtime Export 不是單純複製 `project.json`，而是整理 Viewer 執行所需的資料，並將大型元件拆成 bundle：

```text
ProjectModel.toJSON()/toDirectory()
  → ViewerConnection._doExport()
  → Exporter.exportToJSON()
  → index-<hash>.js / window.projectData
  → xgenia_bundles/*.json
```

典型部署資料夾如下：

```text
index.html
index-<hash>.js
xgenia.deploy.js
xgenia_bundles/*.json
xgenia_modules/
fonts/、images/、videos/
```

`project.json`、Runtime Export、bundle、Viewer build 與 Assets 必須是同一版本；只更新其中一項可能造成缺少元件、Port 不一致或資產 404。

### 3.5 Runtime 如何重建並執行 Node Graph

```text
JSON.parse()
  → Runtime.setData()
  → GraphModel.importEditorData()
  → ComponentModel / NodeModel
  → NodeScope.setComponentModel()
  → NodeRegister.createNode()
  → 套用 input values
  → 建立 output/input connections
  → 觸發 signals
  → flag dirty outputs
  → Viewer re-render
```

- `NodeRegister` 依 type 找到 Node constructor。
- `NodeScope` 管理 Component 內的節點與生命週期。
- Data output 變更會標記 dirty，讓下游節點與 Viewer 更新。
- Signal input 會啟動 `Do`、`Fetch`、`Call`、`Done` 等流程。
- 找不到 Node type 或 Port 時，可能建立 fallback node；畫面可能只呈現空白，不一定立即停止整個 App。

### 3.6 Editor、Viewer 與 Cloud Runtime 的邊界

```mermaid
flowchart LR
    Main[Electron Main Process] <--> Renderer[React Editor Renderer]
    Renderer <--> Preview[Viewer Preview]
    Preview --> Runtime[XGENIA Runtime]
    Runtime --> UI[DOM / React / Pixi]
    Runtime --> Cloud[CloudRunner]
    Cloud --> Function[Cloud Function / Edge Function]
```

- Electron Main 負責視窗、檔案、IPC 與本機服務。
- React Renderer 負責 Editor UI 與 Project Model。
- Viewer Preview 使用同一套 Runtime 核心，但資料通常來自 Editor 即時 Export。
- Cloud Runtime 透過 `/#__cloud__/` 執行 Cloud Component，不是一般 UI Component 的替代品。
- Browser Cloud Function 會發出 HTTP request；Edge Function 在 Supabase 端執行伺服器邏輯。

### 3.7 建議 Code Trace

| 階段 | 程式位置 | 應觀察的內容 |
|---|---|---|
| Electron 啟動 | `packages/xgenia-editor/dev-main.js`、`src/main/` | Main process、IPC、本機 Server |
| Editor Renderer | `packages/xgenia-editor/src/editor/index.ts` | Editor 與 Viewer 連線 |
| Project 讀寫 | `src/editor/src/models/projectmodel.ts`、`componentmodel.ts` | `projectFromDirectory()`、`toJSON()`、`toDirectory()` |
| Node Graph | `src/editor/src/models/nodegraphmodel/` | roots、visualRoots、connections |
| Preview Export | `src/editor/src/ViewerConnection.ts` | `_doExport()` 與匯出資料 |
| Runtime | `packages/xgenia-runtime/src/` | Runtime、GraphModel、NodeScope |
| Node Registry | `packages/xgenia-runtime/src/noderegister.js` | constructor、alias、fallback |
| React Viewer | `packages/xgenia-viewer-react/src/` | Visual nodes、external module loader |
| Cloud Runtime | `packages/xgenia-viewer-cloud/src/index.ts` | `CloudRunner` |
| Edge Functions | `packages/xgenia-runtime/src/api/supabase-converter.ts` | Workflow 到 Deno TypeScript |
| 部署 | `packages/xgenia-editor/src/editor/src/utils/compilation/` | Frontend、bundle、cloud deployment |

### 3.8 本機與遠端整合的排查順序

1. **Project**：確認 Editor 開啟的資料夾與修改的 `project.json` 是同一份。
2. **Export**：確認 Preview/Deploy 產生新的 `window.projectData` 與 bundles。
3. **Runtime**：檢查 unknown node、invalid connection、missing bundle 等錯誤。
4. **Network**：確認 bundles、Assets 與 Cloud Function request 是否成功。
5. **Auth/API**：確認 Supabase URL、publishable key、JWT、CORS 與 RLS。
6. **Viewer**：最後確認視覺節點是否收到非空 props。

這個順序能區分「資料沒有產生」、「資料沒有沿 connection 傳遞」與「資料已到達但 UI 沒有呈現」三種不同問題。

### 3.9 部署與維護風險

1. **版本不一致**：`project.json`、Runtime Export、bundle、Viewer build 與 Assets 必須同步更新。
2. **Port 漂移**：Port 改名會造成 unresolved connection；Dynamic Ports 需重新產生 metadata。
3. **私有節點缺失**：`@xgenia/pro-nodes` 未載入時，slot/Pixi 節點可能變成 fallback node。
4. **路由錯誤**：`navigationPathType: "path"` 的 SPA 需要 Vercel rewrite，否則深層路由重新整理會 404。
5. **安全錯誤**：Service Role Key、Personal Access Token 與第三方 private key 不得進入前端 bundle。
6. **資料流誤判**：有 Spin signal 不代表畫面收到 Reel Data；必須逐層檢查 Component Outputs、Page inputs 與 visual node inputs。

### 3.10 架構結論

XGENIA 不是直接把 JSON 畫成頁面，而是先匯出 Project Model，再由 Runtime 重建 Node Graph，最後透過 connections、signals 與 dirty-output 更新 Viewer。最有效的除錯方法是沿著「來源資料 → connection → Node input → Node output → Viewer props」追蹤，而不是只看最後的畫面。

---
## 第四部分：XGENIA Slot Engine 技術概要

### 4.1 Template 定位

Slot Engine Template 是一個以節點圖實作的 slot game 骨架，包含 Reel Strip 產生、加權停輪、得分、Free Spins、Spin Result、統計與視覺化。它不是單一函式，而是由多個 Component 以 Port/Signal 串接而成。

### 4.2 核心元件

#### 4.2.1 Generate Reel Strips

```text
Generate Symbol Weights
  → Reel Strips Generator
  → Init Free Spins
  → Reel Strips
```

輸出是每一欄的完整 strip；`rows` 只決定初始可見資料，不代表 strip 長度。

#### 4.2.2 Spin the Reels

```text
Reel Strips + Symbol Weights + Nonce
  → Weighted Reels
  → Reels + Stop Position List
```

`Reels` 是目前可見的欄列矩陣；`Reel Strips` 是完整循環資料；`Stop Position List` 是每一欄的停輪索引，三者不可混用。

#### 4.2.3 Check Spin Winnings

一般 payline 使用 `Check Wins → Calculate Winnings`；ways game 使用 `Reel Ways Check Wins → Reel Ways Calculate Winnings`。這些節點只應在 `Weighted Reels.Done` 之後執行。

#### 4.2.4 Spin Result 與狀態管理

Spin Result 彙整 reels、stop positions、winning lines、payout、Free Spins 與 metrics；Spin Calculate 更新 capital、total bets、total winnings、spin count 與 hits。

### 4.3 主要教學與操作流程

1. **設定參數**：欄數、列數、symbol 數量、Weight Formula、Payout Formula、wild/free-spins symbol、bet amount。
2. **初始化**：Page/Component 的 `didMount` 觸發 Reel Strips 產生流程。
3. **確認資料**：檢查 Generate Reel Strips 的 `Reel Strips` 是否是非空的 2D array。
4. **執行 Spin**：Button/Receiver 的 Spin signal 依序觸發 nonce、Weighted Reels、得分與狀態更新。
5. **更新畫面**：將完整 `Reel Data`、`Stop Pos List` 與 `Final Results` 傳給 Reel Controller。
6. **驗證結果**：檢查 `Reels` 是 5×3（或設定尺寸）、stop positions 數量等於欄數，並確認 payout 與 balance 更新。

### 4.4 數學規則

#### 4.4.1 Weight Formula

令 `x` 為 symbol index，公式輸出正權重 `wᵢ`，最後正規化：

```text
P(symbol i) = wᵢ / Σwⱼ
```

例如：

```js
Math.exp(-x / 15)
```

不要求使用者直接輸入總和為 1；Runtime 會把正權重正規化。若要直接指定機率，請輸入比例權重，例如 `1, 2, 4`，而不是假設每個 symbol 必須平均。

#### 4.4.2 Hit Conditions

Hit 通常需要：

1. 同一 payline 上 symbol 連續出現。
2. 連續數量達到 `Min Consecutive Symbols`。
3. Wild 依遊戲規則替代一般 symbol。
4. Free Spins symbol、blocked reels 與 jackpot 規則另行判斷。

#### 4.4.3 Payout

常見 payout 由 bet amount、payline 數、symbol、連續長度與 paytable multiplier 決定。實際公式應以 `Get Paytable` 與 `Calculate Winnings` 的設定為準，不要只從 UI 標籤推測。

#### 4.4.4 Hit Frequency 與 Volatility

```text
hitFrequency = hits / spinCount × 100%
```

Volatility Estimator 以每次 spin 的 `totalPayout` 累積樣本，計算 mean、variance、standard deviation 與 amplitude。它是樣本統計，不等同於 RTP；RTP 應使用 total winnings / total bets 計算。

### 4.5 Bug Fix：Spin 沒有驅動 Reel Strips

#### 4.5.1 問題現象

- Reel Controller 顯示 `No reel data`。
- Spin button 可能有 signal，但 reel 畫面沒有移動。
- `Reel Strips` 或 `Stop Position List` 在 Inspector 中為空。
- Console 出現 unknown node、invalid connection 或未註冊的 pro node。

#### 4.5.2 根本原因

實際資料流必須是：

```text
Generate Reel Strips.Reel Strips
  → Slot Engine Parent.Reel Data
  → Bet Configuration Component.Reels Data
  → Main Pixi Slot Game.Reel Data
  → PixiReelController.reelStrips
```

常見錯誤包括：

1. 只把 `Spin the Reels.Reels` 接到 UI，初始化時沒有完整 strip。
2. Slot Engine Parent 有輸出，但外層 Component 沒有轉送 `Reel Data`。
3. `Do Spins` 與 nonce/generation 的順序平行觸發，導致 Spin 先於 Reel Strips 完成。
4. 私有 pro node 未載入，Viewer 使用 fallback node，因而沒有正確的 slot ports 或 visual node。

#### 4.5.3 修復 Template

1. 在 Slot Engine Parent 中，將 `Generate Reel Strips.Reel Strips` 連到 `Component Outputs.Reel Data`。
2. 在 Bet Configuration Component 中，將 Parent 的 `Reel Data` 及 `Stop Pos List` 連到外層 Component Outputs。
3. 保持順序：

```text
Do Spins
  → Reel Strips Nonce
  → Generate Reel Strips
  → Spin Nonce
  → Spin the Reels
```

4. 確認 Main Pixi Slot Game 的 inputs：

```text
Reel Data   → PixiReelController.reelStrips
Stop Pos List → PixiReelController.stopPositions
Final Results → PixiReelController.spinResult
```

5. 若缺少私有 pro package，使用相容節點並重新 build：

```text
packages/xgenia-runtime/src/nodes/slot-games.js
packages/xgenia-viewer-react/src/local-pro-nodes.js
packages/xgenia-viewer-react/src/nodes/proprietary/pixi-compat.js
```

```bash
npm run build --workspace=@xgenia/xgenia-viewer-react
```

#### 4.5.4 修復驗證

- `project.json` 可被 JSON.parse 讀取。
- 所有 connection 的 fromId/toId 都存在。
- `Reel Data` 是非空 2D array，欄數等於設定的 columns。
- `Reels` 的欄列尺寸正確，`Stop Position List` 長度等於欄數。
- Viewer 能載入 `PixiReelController`，初始畫面不再顯示 `No reel data`。
- 連續按 Spin 時，下一次 Spin 會等待前一次的生成/停止流程完成。

### 4.6 重要檔案

```text
packages/xgenia-runtime/src/nodes/slot-games.js
packages/xgenia-viewer-react/src/local-pro-nodes.js
packages/xgenia-viewer-react/src/nodes/proprietary/pixi-compat.js
packages/xgenia-editor/src/editor/src/ViewerConnection.ts
```

Template 專案的 `project.json` 應視為資料與連線來源；修改後要重新載入 Editor 或重新 Export，避免使用舊 bundle。

### 4.7 官方文件

- [XGENIA Slot Engine Template](https://docsapp.xgenia.com/docs/getting-started/template-slot-xgenia/)
- [XGENIA GitHub](https://github.com/XgeniaORG/XGENIA)

---

## 結論

XGENIA 的可靠排查順序是：先確認 Project Model 與 Port/Signal connection，再確認 Runtime 是否註冊節點，最後檢查 Viewer 資料呈現與 Cloud/API。對 Slot Engine 而言，最重要的不是單一 Spin 函式，而是完整的初始化、生成、停輪、結算、狀態更新與視覺輸出鏈。任何一層沒有轉送資料，都可能讓畫面看起來像「Spin 沒有執行」。
