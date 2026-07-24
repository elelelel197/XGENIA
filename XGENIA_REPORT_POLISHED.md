# XGENIA 程式架構與 Runtime 分析

> 分析日期：2026-07-24  
> 範圍：XGENIA monorepo 原始碼、Electron、Runtime Export、Cloud Runtime 與部署流程

## 1. 執行摘要

XGENIA 是一套以 **Electron 桌面編輯器**為中心的節點式 Low-Code 平台。它不是「把每個 Workflow 編譯成一個獨立原生執行檔」，而是採用接近虛擬機／直譯器的模式：

```text
Workflow / Nodes
      ↓
Project Model
      ↓
Runtime Export（JSON 資料）
      ↓
XGENIA Runtime 解譯
      ↓
Viewer、Cloud Function 或部署產物
```

核心結論：

| 問題 | 結論 |
|---|---|
| Runtime Export 是 JSON 檔嗎？ | 格式是 JSON，但不一定以 `.json` 檔存在；預覽時可透過 WebSocket 傳送 JSON 字串，部署時也可能被注入 JavaScript 或包在 HTTP body 中。 |
| XGENIA Runtime 在哪裡？ | 核心位於 `packages/xgenia-runtime/`，主要入口為 `xgenia-runtime.js`。 |
| 部署前是否會生成可執行檔？ | 一般不會生成專案專屬的 `.exe`。前端部署是「預建 Runtime + 專案 JSON + Assets」；Supabase Edge Function 則會轉成 Deno TypeScript。 |
| Cloud Runtime 在哪裡？ | `packages/xgenia-viewer-cloud/src/index.ts`，核心類別為 `CloudRunner`。 |
| XGENIA Server 在哪裡？ | 本機開發流程的同步與 Cloud Function HTTP server 都在 Electron 主程序內；遠端 Parse／Supabase server 位址由環境設定提供，其服務端實作不在此 repo。 |

---

## 2. 高階架構

XGENIA 使用 npm workspaces 與 Lerna 管理多個套件，主要執行域如下：

1. **Editor Desktop**：Electron 主程序與 React Renderer，負責專案編輯、檔案、視窗、預覽及桌面整合。
2. **Runtime**：解譯節點圖、元件、資料模型與事件。
3. **Viewer**：把 Runtime 接到 React UI，呈現視覺元件並執行互動。
4. **Cloud Runtime**：以相同 Runtime 執行 `/#__cloud__/` 範圍內的 Cloud Function。
5. **Integration Services**：Git、MCP、Parse、Supabase 與平台抽象層。

```mermaid
flowchart LR
    User["使用者"] --> Editor["Electron Editor<br/>React Renderer"]
    Editor <--> Main["Electron Main<br/>視窗、檔案、Local Servers"]
    Editor <--> Preview["Viewer Preview"]
    Preview --> Viewer["@xgenia/xgenia-viewer-react"]
    Viewer --> Runtime["@xgenia/runtime"]
    Editor --> Export["Runtime Export<br/>JSON"]
    Export --> Runtime
    Export --> Cloud["@xgenia/cloud-runtime"]
    Cloud --> Runtime
    Main --> Local["Local WS :8574<br/>Cloud HTTP :8577"]
    Editor --> Remote["Parse / Supabase<br/>由環境 URL 決定"]
```

---

## 3. 建議 Trace Code 路徑

若要快速理解專案，建議依序閱讀：

| 順序 | 目的 | 入口 |
|---|---|---|
| 1 | Electron 如何啟動 | `packages/xgenia-editor/dev-main.js` |
| 2 | 主視窗、IPC、Local Server | `packages/xgenia-editor/src/main/main.js` |
| 3 | React Editor 入口 | `packages/xgenia-editor/src/editor/index.ts` |
| 4 | 專案如何從目錄載入 | `packages/xgenia-editor/src/editor/src/models/projectmodel.editor.ts` 的 `projectFromDirectory()` |
| 5 | Project 如何序列化 | `packages/xgenia-editor/src/editor/src/models/projectmodel.ts` 的 `toJSON()`、`toDirectory()` |
| 6 | Preview 如何匯出 Runtime JSON | `packages/xgenia-editor/src/editor/src/ViewerConnection.ts` 的 `_doExport()` |
| 7 | Runtime 如何載入資料 | `packages/xgenia-runtime/xgenia-runtime.js` 的 `setData()` |
| 8 | Cloud Function 如何執行 | `packages/xgenia-viewer-cloud/src/index.ts` 的 `CloudRunner` |
| 9 | 部署流程 | `packages/xgenia-editor/src/editor/src/utils/compilation/` |

最短主線：

```text
dev-main.js
→ src/main/main.js
→ src/editor/index.ts
→ projectFromDirectory()
→ ViewerConnection._doExport()
→ Runtime.setData()
→ GraphModel.importEditorData()
→ NodeScope 建立並執行 Nodes
```

---

## 4. Electron 整合位置

Electron 的主要整合點位於：

- `packages/xgenia-editor/dev-main.js`：開發模式啟動入口。
- `packages/xgenia-editor/src/main/main.js`：Electron Main Process。
- `packages/xgenia-editor/src/editor/`：React Renderer。
- `packages/xgenia-platform-electron/`：Electron 平台功能封裝。

主要職責：

- `app`：管理桌面程式生命週期。
- `BrowserWindow`：建立 Editor、浮動預覽與隱藏 Cloud Runtime 視窗。
- `ipcMain`／`ipcRenderer`：Main 與 Renderer 間通訊。
- `dialog`、`shell`：檔案對話框與作業系統整合。
- Local servers：在使用者電腦上提供同步與 Cloud Function 測試端點。

開發模式下，主視窗通常載入：

```text
http://localhost:8080/src/editor/index.html
```

正式版則改為載入封裝內的本機 `index.html`。

---

## 5. 從 Workflow / Nodes 到 Project Export

XGENIA 有兩種容易混淆的 JSON：

### 5.1 可編輯專案格式：`project.json`

這是 Editor 保存並再次開啟的資料，序列化順序為：

```text
NodeGraphNode.toJSON()
→ NodeGraphModel.toJSON()
→ ComponentModel.toJSON()
→ ProjectModel.toJSON()
→ ProjectModel.toDirectory()
→ project.json
```

對應檔案：

- `models/nodegraphmodel/NodeGraphNode.ts`
- `models/nodegraphmodel/NodeGraphModel.ts`
- `models/componentmodel.ts`
- `models/projectmodel.ts`

### 5.2 Runtime Export

這是給 Viewer／Runtime 執行的扁平化資料，不等同於原始 `project.json`：

```text
ViewerConnection._doExport()
→ Exporter.exportToJSON()
→ exportComponent() / exportNode()
→ JSON.stringify()
→ 傳給 Viewer 或部署流程
```

主要檔案：

- `packages/xgenia-editor/src/editor/src/ViewerConnection.ts`
- `packages/xgenia-editor/src/editor/src/utils/exporter/json.ts`

Runtime Export 的載體依情境不同：

- Editor Preview：WebSocket 中的 JSON 字串。
- Frontend Deploy：Root Component 資料可能被注入 `index.js`。
- Component Bundles：可能輸出為 `xgenia_bundles/*.json`。
- Parse 部署：JSON 字串放在 HTTP request body。

因此，較精確的說法是：**Runtime Export 是 JSON 資料格式，不保證一定是一個獨立 `.json` 檔案。**

---

## 6. XGENIA Runtime 如何解譯 JSON

Runtime 原始碼位於：

```text
packages/xgenia-runtime/
└─ xgenia-runtime.js
```

主要解譯流程：

```text
JSON.parse()
→ Runtime.setData()
→ GraphModel.importEditorData()
→ ComponentModel.createFromExportData()
→ NodeModel.createFromExportData()
→ NodeScope.setComponentModel()
→ NodeRegister.createNode()
→ Runtime update loop
```

Viewer 端會建立 Runtime：

- React Viewer：`packages/xgenia-viewer-react/xgenia-viewer-react.js`
- Cloud Runtime：`packages/xgenia-viewer-cloud/src/index.ts`

換句話說，真正「執行 Workflow」的是 `xgenia-runtime`，Viewer 與 Cloud Runtime 是不同的宿主環境。

---

## 7. Cloud Runtime 與本機 Server

### 7.1 Cloud Runtime 的位置與用途

`packages/xgenia-viewer-cloud/src/index.ts` 的 `CloudRunner`：

- 建立 `type: "cloud"` 的 Runtime。
- 只載入名稱符合 `/#__cloud__/` 的 Component。
- 每次 HTTP request 建立獨立的 `NodeScope` 與資料 scope。
- Request Node 注入請求；Response Node 將結果回傳並清理 scope。

### 7.2 本機如何連線

本機開發流程主要使用兩個服務：

| Port | 位置 | 用途 |
|---|---|---|
| `8574` | `xgenia-editor/src/main/src/web-server.js` | Editor 與 Viewer／Cloud Runtime 間的專案資料同步（WebSocket）。 |
| `8577` | `xgenia-editor/src/main/src/cloud-function-server.js` | 接收本機 Cloud Function HTTP request。 |

本機 Cloud Function 呼叫流程：

```text
POST localhost:8577/functions/{name}
→ Electron Main 的 HTTP Server
→ IPC：xgenia-cf-request
→ 隱藏的 Cloud Runtime BrowserWindow
→ CloudRunner.run()
→ Request Node → Workflow Nodes → Response Node
→ IPC response
→ HTTP response
```

### 7.3 會傳什麼到 Server？

- Preview／Cloud Runtime 同步：Project Runtime Export 的 JSON。
- Cloud Function 呼叫：function name、HTTP request 資料與執行結果。
- Parse 部署：project ID、function name、deploy JSON、Runtime version 等。
- Supabase 部署：生成的 Deno TypeScript 與部署設定。

目前 repo 中沒有證據顯示所有專案都必須先送到一個中央 XGENIA Server 才能生成 Source Code。`api.xgeniacloud.com` 雖出現在設定中，但在上述 Runtime 主路徑內沒有找到必要的直接呼叫。遠端 Parse／Supabase server 的實際位置由 Environment URL 決定，server-side 實作不在本 repo。

---

## 8. 部署前如何產生可執行內容

### 8.1 Frontend

Frontend 不是先生成新的原生執行檔，而是組合：

```text
預建 xgenia.deploy.js
+ Runtime Export JSON
+ Assets
+ Component Bundles
= 可部署的靜態 Web App
```

相關入口：

- `utils/compilation/build/deployer.ts`
- `utils/compilation/`

### 8.2 Parse Cloud Functions

Cloud Components 會先匯出為 JSON，再 POST 到：

```text
{environment.url}/functions-admin/deploy
```

Client 端實作位於：

```text
packages/xgenia-editor/src/editor/src/utils/compilation/passes/deploy-cloud-functions.ts
```

接收此 API 的 server implementation 不在目前 repo，因此不能直接斷言 server 最後如何編譯或儲存。

### 8.3 Supabase Edge Functions

Supabase 路徑會把節點圖轉成 Deno TypeScript：

```text
SupabaseEdgeFunctionsPanel
→ syncToSupabase()
→ CloudFunctionConverter.generateSupabaseFunction()
→ 產生 index.ts
→ Supabase Management API
```

相關檔案：

- `packages/xgenia-runtime/src/api/supabase-converter.ts`
- `packages/xgenia-runtime/src/api/supabase-integration.ts`
- `packages/xgenia-editor/src/editor/src/views/panels/CloudFunctionsPanel/SupabaseEdgeFunctionsPanel.tsx`

---

## 9. 安裝與啟動

前置需求：

- Node.js
- Git
- VS Code（建議）

```bash
git clone <你的 Fork 網址>
cd XGENIA
npm install
npm start
```

官方 repository：<https://github.com/XgeniaORG/XGENIA>

`npm start` 會啟動 Viewer build、Editor、Cloud Runtime 與相關本機服務；實際程序以根目錄 scripts 為準。

---

## 10. Editor UI 基本概念

![登入後畫面](https://hackmd.io/_uploads/r1OkuyCQGl.png)

![Editor 介面](https://hackmd.io/_uploads/S1n8wCZVMx.png)

Editor 主要分為：

1. 工具列
2. 節點畫布
3. Viewer 預覽

![新增節點](https://hackmd.io/_uploads/SkfSu0-VGe.png)

![Component 列表](https://hackmd.io/_uploads/rJOXF0-4zx.png)

節點之間主要有兩類關係：

- **Hierarchy**：例如 Page 包含 Page Container，Container 再包含 Hero Section 與 Title。
- **Data Flow**：節點之間傳遞輸入、輸出與事件資料。

![Hierarchy 節點](https://hackmd.io/_uploads/B13O9C-4Ml.png)

![Data Flow 節點](https://hackmd.io/_uploads/BJdPoA-4zx.png)

![節點屬性](https://hackmd.io/_uploads/HylkUfM4Gg.png)

---

## 11. 維護風險與建議

### 主要風險

- Electron 設定包含 `nodeIntegration: true`、`contextIsolation: false`、`sandbox: false` 與 `webSecurity: false`，需要優先檢視安全邊界。
- Editor、Viewer、Runtime 之間存在跨套件深層 import，重構成本較高。
- Runtime graph semantics、Editor ↔ Viewer protocol 與 CloudRunner lifecycle 的測試覆蓋不足。
- 部署流程因 Parse 與 Supabase 採用不同機制，文件若統稱「Server 生成程式碼」容易造成誤解。

### 建議

1. 先補齊 Runtime Export JSON schema 與版本策略。
2. 為 Project serialization、Runtime import、CloudRunner request lifecycle 建立 integration tests。
3. 明確區分「可編輯 Project JSON」、「Runtime Export JSON」與「部署生成的 TypeScript」。
4. 若要評估平台移轉能力，優先驗證 Runtime Export 是否能由獨立 Runtime 完整執行，而不是只追查是否能下載 Source Code。

---

## 12. 尚待官方確認

以下項目無法只靠此 repo 完整確認：

- 付費方案是否提供 Prompt-to-App 或 Source Code 下載。
- Hosted XGENIA Cloud 的 server-side 部署實作與資料保存政策。
- `functions-admin/deploy` 在遠端 server 的實際編譯、版本與隔離機制。

這些資訊應以官方文件、合約或產品 Demo 為準。

---

## 13. 節點使用指南

### 13.1 節點的共同運作方式

XGENIA 節點主要透過兩種 Port 連接：

| Port 類型 | 用途 | 範例 |
|---|---|---|
| Data Port | 持續傳遞值；上游資料更新後，下游重新計算 | `string`、`number`、`boolean`、`object`、`array` |
| Signal Port | 代表一次事件或動作，不保存業務資料 | `Click`、`Fetch`、`Success`、`Failure` |

常見 Port 群組：

- **General**：節點主要設定與資料。
- **Actions**：觸發節點執行的 Signal input。
- **Events**：執行完成或狀態改變時送出的 Signal output。
- **States**：目前狀態，例如 `Checked`、`Value`、`Is Empty`。
- **Style / Layout**：視覺節點的尺寸、間距、字型、邊框及陰影。

基本使用模式：

```text
事件來源的 Signal
→ 節點 Action input
→ 節點讀取 Data inputs
→ 執行
→ 更新 Data outputs
→ 發出 Success / Changed / Finished Signal
```

> 有些節點會在 Data input 改變時立即運算；有些則必須收到 `Fetch`、`Do`、`Call` 等 Signal 才執行。判斷時要查看該 input 是否實作 `valueChangedToTrue()`。

### 13.2 UI Controls

| 節點 | 使用方式 | 主要輸入 | 主要輸出／事件 |
|---|---|---|---|
| Button | 顯示可點擊按鈕；將 `Click` 接到 Workflow 的第一個動作 | Label、Icon、Enabled、Style | `Click` 與 Pointer／Focus events |
| Text Input | 接收文字、Email、Password 等輸入 | Value、Placeholder、Input Type、Enabled | Value、`Changed`、Focus events |
| Checkbox | 顯示布林選項，可由 Signal 主動勾選／取消 | Checked、`Check`、`Uncheck`、`Toggle` | Checked、`Changed` |
| Radio Button / Group | 從互斥選項中選擇一項 | Value、Selected Value、Label | Selected Value、`Changed` |
| Dropdown | 從 Array 選項中選值 | Items、Value、Label | Value、`Changed` |
| Slider | 在最小值與最大值間輸入數字 | Min、Max、Step、Value | Value、`Changed` |
| Sound | 載入並控制音訊 | Source、Volume、`Play`、`Pause`、`Stop` | 播放狀態與完成事件 |

UI Control 通常同時具有資料、事件與樣式 Port。例如：

```text
Text Input.Value
→ REST.in-keyword

Button.Click
→ REST.Fetch
```

主要程式位置：

```text
packages/xgenia-viewer-react/src/nodes/controls/
```

### 13.3 Visual 與版面節點

| 節點 | 用途 | 使用重點 |
|---|---|---|
| Group | 通用容器，可包含子節點 | 用於 Row／Column 排版、Padding、Margin、背景與邊框。 |
| Columns | 多欄版面容器 | 適合 Dashboard 或左右分欄。 |
| Text | 顯示動態文字 | 將 String Format、Variable 或 API output 接到 Text。 |
| Image | 顯示圖片 | Source 可接 Asset、URL 或 Cloud File。 |
| Icon | 顯示圖示 | 適合放在 Button 或導航項目內。 |
| Circle | 圓形視覺元件 | 常用於 Avatar 背景、狀態指示器。 |
| Video | 顯示與控制影片 | 注意 Browser autoplay 限制。 |
| Loader | 顯示應用程式載入狀態 | 可配合非同步初始化流程。 |
| Line / Histogram / Distribution Chart | 將 Array 資料視覺化 | 先把資料整理為節點預期的欄位結構。 |
| Object Viewer / Debug Panel | 顯示 Object 或除錯資訊 | 建議只用於開發及診斷畫面。 |
| Drag | 提供拖曳互動 | 將位置或拖曳事件傳給其他節點。 |

多數 Visual 節點透過 `NodeSharedPortDefinitions` 共用：

- Dimensions
- Align
- Transform
- Margin / Padding
- Border / Shadow
- Shared Visual States

主要程式位置：

```text
packages/xgenia-viewer-react/src/nodes/visual/
packages/xgenia-viewer-react/src/node-shared-port-definitions/
```

### 13.4 基本資料與狀態

| 節點 | 用途 | 使用方式 |
|---|---|---|
| Number / String / Boolean | 保存單一常數或轉接型別化資料 | 適合設定預設值或讓值在圖上更容易閱讀。 |
| Variable | 依 Name 讀寫 Runtime variable | 設定 `Name`；接入 `Value` 會寫入，`Fetch` 會重新讀取；輸出 `Changed`／`Fetched`。 |
| Set Variable | 在收到 Signal 時寫入 Variable | `Value` 接資料，Action 接事件。 |
| Object | 依 ID 保存物件屬性 | 動態 Port 通常由設定的 properties 產生。 |
| New Object | 建立新的本機 Object | 將欄位 inputs 接妥後，以 Action 建立。 |
| Set Object Properties | 更新指定 Object | 適合表單暫存，不一定寫入遠端 Database。 |
| Show Value | 將任意值暴露在 Editor inspect 資訊 | 用於除錯 Data Flow。 |

Variable 使用範例：

```text
Text Input.Value
→ Set Variable.Value

Button.Click
→ Set Variable.Do

Variable.Value
→ Text.Text
```

### 13.5 Array 與清單處理

| 節點 | 用途 | 注意事項 |
|---|---|---|
| Array | 依 Collection ID 保存 Array | `Items` 可覆寫內容；`Fetch` 重新取得；輸出 Count、First Item ID。 |
| Static Array | 在 Editor 內定義固定資料 | 適合選單、測試資料與常數設定。 |
| Create New Array | 建立空 Array | 後續可接 Insert／Remove。 |
| Insert / Remove / Clear Array | 修改 Array | 這些是有副作用的 Action 節點，需 Signal 觸發。 |
| Get Object from Array | 依 Index 或 ID 取得元素 | 要處理索引超出範圍與空 Array。 |
| Array Filter | 依欄位與條件篩選 | 適合 UI 搜尋及本機資料整理。 |
| Array Map | 將每一項轉成新結構 | 用於 API response 轉 UI 所需格式。 |
| Sort Collection | 依欄位排序 | 確認數字與字串欄位的排序型別。 |
| Concatenate / Copy Array | 合併或複製 Array | Copy 可避免直接修改原集合。 |
| Extract Values | 從每個 Object 抽取欄位 | 常用於圖表資料或 Dropdown options。 |
| Iterator | 逐項處理 Array | 以 Signal 控制 next／reset，適合非同步逐筆流程。 |
| Repeater | 為 Array 中每一項建立 Visual 子樹 | UI 清單優先使用 Repeater，不要用同步 Loop 建大量 UI。 |
| Repeater Item | 在 Repeater 子元件內取得目前項目 | 連接目前 item 的欄位至 Text、Image、Button。 |

Repeater 典型流程：

```text
Query Records.Items
→ Repeater.Items
→ Repeater Item.Current Item
→ Text / Image / Button
```

### 13.6 Logic、Events 與流程控制

| 節點 | 用途 | 觸發方式 |
|---|---|---|
| Condition | 將 Boolean 分流成 `On True`／`On False` | 若未連接 `Evaluate`，Condition 改變時會立即判斷；連接後由 Signal 控制。 |
| If | 依條件在兩個值中選一個 | 適合資料選擇；若要事件分支，優先用 Condition。 |
| And / Or / Inverter | Boolean 邏輯運算 | Data input 改變時重新計算。 |
| Switch | 依 Value 送出對應 Signal | 適合多分支流程。 |
| Boolean To Signal | Boolean 改變時送出 True／False Signal | 用來把狀態轉成事件。 |
| Relay | 原樣轉送 Signal | 用於整理長連線或建立明確流程節點。 |
| Value Changed | 監測資料變化 | 注意初始化時是否需要觸發。 |
| Counter | 加、減、重設計數 | 適合分頁、步驟或重試次數。 |
| Loop | 同步重複送出迴圈 Signal | 避免用於大量或非同步工作；非同步工作改用 Iterator／Run Tasks。 |
| State Manager | 在多個命名狀態間切換 | 適合 UI 狀態機，如 Idle／Loading／Success／Error。 |
| Array State Manager | 以 Array 描述多重狀態 | 適合清單選取或批次狀態。 |
| Send Event / Receive Event | 透過 Channel 跨 Component 傳遞事件與 payload | Sender 與 Receiver 的 Channel 名稱必須一致。 |
| Input Action | 把鍵盤／輸入動作轉為 Signal | 適合快捷鍵或互動控制。 |

事件跨 Component 範例：

```text
Component A：Button.Click
→ Send Event（Channel = refresh-users）

Component B：Receive Event（Channel = refresh-users）
→ Query Records.Fetch
```

### 13.7 Math 與字串處理

Math 節點包括：

- Addition、Subtraction、Multiplication、Division、Modulo
- Min、Max、Sum、Round、Floor、Ceil
- Equal、Less Than、Less Than Or Equal
- Number Remapper
- Expression、Single Parameter Formula
- Random Number／Random Array generators

常見用途：

```text
Slider.Value
→ Number Remapper
→ Visual.Opacity
```

字串節點：

| 節點 | 用途 |
|---|---|
| String Format | 使用動態 Port 將多個值插入模板字串。 |
| Substring | 擷取指定位置或長度的文字。 |
| String Mapper | 將指定輸入文字映射為另一個值。 |
| Boolean To String | 將布林值轉成顯示文字。 |
| Date To String | 將日期格式化。 |
| Unique Id | 產生唯一 ID。 |

### 13.8 REST 與 Custom Code

#### REST

`REST2` 的核心 Port：

- `Resource`：API URL，可使用 `{parameter}` 建立動態 input。
- `Method`：GET、POST、PUT、PATCH、DELETE。
- `Request Script`：設定 headers、query parameters 與 request content。
- `Response Script`：把 response 轉成動態 outputs。
- `Fetch`／`Cancel`：執行或取消。
- `Success`／`Failure`／`Canceled`：結果事件。

範例：

```text
Resource = https://api.example.com/users/{id}

Variable.UserId
→ REST.in-id

Button.Click
→ REST.Fetch

REST.out-name
→ Text.Text
```

注意：

- 動態 input/output 是由 URL placeholder 與 Script 中的 `Inputs.x`、`Outputs.x` 自動產生。
- Browser 路徑使用 `XMLHttpRequest`，受 CORS 限制。
- Cloud Runtime 使用 `fetch()`；目前 Cloud 路徑不支援取消 request。
- Request／Response Script 透過 `new Function()` 執行，必須視為高權限自訂程式碼。

#### Script、Function、Expression

| 節點 | 適用情況 |
|---|---|
| Script | 需要事件、動態 inputs／outputs 或多步 JavaScript。 |
| Function | 純資料轉換或簡短 JavaScript function。 |
| Expression | 簡單數學與條件公式。 |
| CSS Definition | 定義 Viewer 使用的 CSS。 |

優先使用既有節點；只有無法由標準節點表達時才加入 Custom Code，以降低部署環境差異與維護成本。

### 13.9 Cloud Database、Cloud Function 與 User

#### Database

| 節點 | 用途 | 典型輸入／輸出 |
|---|---|---|
| Config | 選擇 Database／Cloud Service 設定 | Environment、Service 設定。 |
| Query Records | 查詢 Collection | Filters、Sort、Limit、`Fetch` → Items、Count、Success／Failure。 |
| Record | 依 Collection + Record ID 取得單筆資料 | ID、`Fetch` → 動態欄位、Fetched／Failure。 |
| Create Record | 建立新資料 | 動態欄位 + `Do` → Success。 |
| Set Record Properties | 更新指定 Record | Record ID／Object、動態欄位、Store Type、`Do` → Success。 |
| Delete Record | 刪除指定 Record | Record ID + `Do` → Success。 |
| Add / Remove Relation | 更新 Record 關聯 | Source ID、Target ID、Relation name。 |
| Filter Records | 對已取得的 records 再篩選 | Records + filter → filtered records。 |
| Cloud File / Upload File | 表示或上傳遠端檔案 | File、Upload action → URL／Cloud File／Success。 |

典型 CRUD：

```text
Page Mounted
→ Query Records.Fetch
→ Query Records.Items
→ Repeater.Items

Form Submit
→ Create Record.Do
→ Create Record.Success
→ Query Records.Fetch
```

#### Cloud Function

`Cloud Function` 節點用來從前端呼叫已部署的 Cloud Component：

```text
Button.Click
→ Cloud Function.Call

Input values
→ Cloud Function 動態 inputs

Cloud Function 動態 outputs
→ UI

Cloud Function.Success / Failure
→ 後續流程
```

Cloud Component 內則以 Request／Response Nodes 接收與回傳資料，最後由 `CloudRunner` 執行。

#### User

| 節點 | 用途 |
|---|---|
| Sign Up | 建立帳號。 |
| Log In / Log Out | 建立或清除登入 session。 |
| User | 讀取目前使用者及其 properties。 |
| Set User Properties | 更新使用者欄位。 |
| Send / Verify Email | Email 驗證流程。 |
| Request / Reset Password | 密碼重設流程。 |

驗證流程必須處理 Success 與 Failure，且不要把 password、token 或 private key 接到可顯示或可記錄的節點。

### 13.10 Navigation 與 Popup

| 節點 | 用途 | 使用方式 |
|---|---|---|
| Page | 定義可由 Router 顯示的頁面 | 設定 Path，子節點組成頁面內容。 |
| Page Router | 依 URL 顯示對應 Page | 通常放在 App Root。 |
| Navigate To Path | 導航到 URL path | Path 可包含 `{id}`，自動建立參數 inputs；也支援 query parameters。 |
| Page Inputs | 讀取目前頁面的 path/query parameters | 將動態 outputs 接到查詢或 UI。 |
| Component Stack | 管理堆疊式頁面／Component | 適合 Wizard、手機式 push/pop 導航。 |
| Push Component / Pop Component | 對 Component Stack 新增或移除畫面 | 由 Signal 觸發。 |
| Show Popup / Close Popup | 顯示或關閉 Popup Component | 將 Popup Result 接回原流程。 |
| External Link | 開啟外部 URL | 注意新分頁與安全設定。 |

動態路由範例：

```text
Navigate To Path.Path = /users/{id}
Record.Id → Navigate To Path.p-id
Button.Click → Navigate To Path.Navigate

目標 Page：
Page Inputs.id → Record.Id
Page Mounted → Record.Fetch
```

### 13.11 Animation、Utilities 與 System

| 節點 | 用途 |
|---|---|
| Animation Target | 指定被動畫控制的 Visual 節點。 |
| GSAP Animator | 執行 GSAP 動畫；適合較複雜 timeline。 |
| Animate To Value | 在起始值與目標值之間插值。 |
| States | 依 State 切換 Visual properties。 |
| Delay | Start 後等待 Duration，再輸出 Finished；支援 Restart、Stop、Start Delay。 |
| Advanced Timer | 較完整的計時控制。 |
| Timestamp | 取得目前時間。 |
| Screen Resolution | 輸出 Viewer 寬高，建立 responsive logic。 |
| Open File Picker | 讓使用者選擇本機檔案。 |
| Import from JSON file | 從使用者選取的 JSON 讀入資料。 |
| Export to JSON file | 將資料下載成 JSON；這與 Project Runtime Export 不同。 |

### 13.12 Component Utilities

| 節點 | 用途 |
|---|---|
| Component Object | 讀取目前 Component instance 的 properties。 |
| Parent Component Object | 從子 Component 讀取父層 instance。 |
| Set Component Object Properties | 更新目前 Component 對外 properties。 |
| Set Parent Component Object Properties | 從子 Component 回寫父層 properties。 |

這組節點適合封裝可重用 Component，但會增加父子層耦合。一般資料傳遞優先使用 Component inputs／outputs；只有需要存取 instance 狀態時再使用 Component Object。

### 13.13 選擇節點的建議

```text
要顯示內容？
→ Visual / UI Control

要保存本機狀態？
→ Variable / Object / Array

要存取遠端資料？
→ Query / Record / Create / Set / Delete Record

要呼叫外部 HTTP API？
→ REST

要執行後端 Workflow？
→ Cloud Function

要做判斷？
→ If（選值）或 Condition（事件分支）

要處理清單？
→ Filter / Map / Sort / Iterator / Repeater

要跨 Component 通知？
→ Send Event / Receive Event

要切換頁面？
→ Router / Navigate To Path / Page Inputs
```

### 13.14 節點實作位置與限制

節點註冊入口：

```text
packages/xgenia-runtime/xgenia-runtime.js
packages/xgenia-viewer-react/src/register-nodes.js
```

節點原始碼：

```text
packages/xgenia-runtime/src/nodes/
packages/xgenia-viewer-react/src/nodes/
```

分析時需注意：

1. Repo 內約有 150 個非 deprecated 節點定義，但不是每個檔案都一定被目前入口註冊。
2. 同名節點可能同時存在 Runtime 與 Viewer 版本；以實際 `registerNode()` 順序與執行環境為準。
3. `nodes-deprecated/` 只應用於舊專案相容，不建議新 Workflow 使用。
4. REST、Navigation、File Picker、Visual 節點依賴 Browser；Cloud Function 中不可假設 DOM、Window 或完整 Browser API 存在。
5. Dynamic Ports 由 Project metadata、schema、placeholder 或 script 產生，因此單看靜態 `inputs`／`outputs` 不一定能看到全部 Port。
