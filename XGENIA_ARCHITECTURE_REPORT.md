# XGENIA 程式架構分析報告

> 分析日期：2026-07-13  
> 分析範圍：目前工作區的原始碼、套件設定、建置與啟動腳本；不包含 `node_modules`、產出檔與外部服務的動態行為。  
> 專案版本線索：根目錄 Lerna `2.7.0`、Editor `2.1.0`。

## 1. 執行摘要

XGENIA 是一個以 **Electron 桌面編輯器**為中心的低程式碼／視覺化節點開發平台。它將「設計工具」、「節點圖執行引擎」與「應用呈現層」拆成不同套件，並透過 npm workspaces + Lerna 管理。整體不是典型前後端二分架構，而是由以下五個主要執行域構成：

1. **Editor Desktop**：Electron 主程序與 React Renderer，負責專案、節點編輯、版本控制、AI/MCP、預覽與桌面整合。
2. **Runtime**：解譯並執行 XGENIA 的節點圖、元件、資料模型與事件。
3. **Viewer**：把 Runtime 連接到 React UI，註冊視覺、控制、導覽與資料節點。
4. **Cloud Runtime**：以相同 Runtime 執行 `/#__cloud__/` 範圍內的 Cloud Function 節點圖。
5. **Integration Services**：Git、平台抽象、MCP、Parse Dashboard，以及獨立的 ML coordinator。

架構的正面特徵是 Runtime 與 Viewer 有清楚的概念分層，Web／Node／Electron 也已有平台抽象；主要問題則是 Editor 已成為大型整合單體，並透過套件內部路徑直接引用 Runtime 與 Git 實作。Electron 的安全設定也為了相容性大幅放寬，應視為最高優先級的技術風險。

## 2. 技術與儲存庫輪廓

| 面向 | 現況 |
|---|---|
| Monorepo | npm workspaces、Lerna 8；根目錄另提供 Nx dependency graph 指令 |
| 主要語言 | TypeScript、JavaScript、TSX／JSX；新舊模組並存 |
| 桌面平台 | Electron 31、electron-builder |
| UI | React 19、Sass、Tailwind、Storybook；部分舊元件仍為 JavaScript／jQuery |
| 建置 | Webpack 5 為主，部分 UI／Storybook 使用 Vite |
| Runtime | 自有節點圖執行引擎，CommonJS 為主 |
| AI／工具整合 | OpenAI、Google GenAI、Fal、MCP SDK、Playwright CDP |
| Cloud／資料 | Supabase、Parse Dashboard、S3；Cloud Runtime 以節點圖執行函式 |
| 版本控制 | Dugite + desktop-trampoline 封裝本機 Git |
| 測試 | Jest、Electron 測試與少量 package tests；整體自動化測試密度偏低 |

根目錄 `package.json` 宣告 `packages/*`、`MainModules/*`、`private/*` 為 workspace，但目前工作區未見 `MainModules`，`private` 也沒有可分析的子目錄。部分程式以條件式方式載入 `@xgenia/pro-nodes`、`@xgenia/agent-nodes` 或私有 AI 功能，因此本報告對這些能力只能描述整合點，不能驗證其內部設計。

## 3. 高階架構

```mermaid
flowchart LR
    User["使用者"] --> EditorUI["Editor Renderer<br/>React 編輯器"]
    EditorUI <--> IPC["Electron IPC / Remote Bridge"]
    IPC <--> Main["Electron Main<br/>視窗、檔案、服務、更新"]

    EditorUI --> Git["@xgenia/git"]
    EditorUI --> Platform["@xgenia/platform"]
    Main --> PlatformElectron["@xgenia/platform-electron"]
    PlatformElectron --> Platform
    PlatformElectron --> PlatformNode["@xgenia/platform-node"]

    EditorUI <--> Preview["Viewer Frame / Preview"]
    Preview --> Viewer["@xgenia/xgenia-viewer-react"]
    Viewer --> Runtime["@xgenia/runtime"]
    Cloud["@xgenia/cloud-runtime"] --> Runtime

    EditorUI --> MCP["@xgenia/mcp"]
    Runtime --> MCP
    MCP --> Proxy["Local MCP Proxy :3001"]
    MCP --> Remote["Remote / stdio MCP Servers"]

    Main --> LocalServices["Local Web、OAuth、Cloud Function、Import Server"]
    CDP["Playwright MCP Server"] -. "CDP :9223（預期）" .-> Main
```

核心依賴方向大致正確：Viewer 與 Cloud Runner 都依賴 Runtime，而 Runtime 不依賴 Viewer；平台實作依賴平台介面。然而 Editor 同時依賴多個基礎套件並直接觸及其內部檔案，使它成為系統中耦合度最高的模組。

## 4. 套件職責

### 4.1 `xgenia-editor`

桌面產品本體，也是最大套件。約有 668 個 TS／JS／TSX／JSX 原始檔，其中 `views` 約 348 個、`utils` 約 92 個、`models` 約 57 個。

- `src/main/main.js`：Electron 主入口，建立應用與主視窗、單例鎖、protocol handler、IPC、更新器與本機服務。
- `src/main/src/`：Web server、Cloud Function sandbox、OAuth callback、Design Tool Import、Floating Window、Storage API 等主程序能力。
- `src/editor/index.ts`：Renderer bundle 入口。
- `src/editor/src/views/`：編輯器主要畫面與各類面板，包括節點屬性、版本控制、Cloud Service、AI 設定等。
- `src/editor/src/models/`：專案與編輯器狀態模型。
- `src/frames/viewer-frame/`：Editor 與預覽 Viewer 之間的承載／橋接層。
- `src/stubs/`：私有或可選模組不存在時的替代介面。

此套件同時包含 UI、應用協調、原生能力、本機 HTTP 服務與部分 domain logic，實際上是「模組化單體」。

### 4.2 `@xgenia/runtime`

平台的核心節點圖引擎，約 129 個原始檔。主要概念如下：

- `xgenia-runtime.js`：Runtime facade 與生命週期協調。
- `GraphModel`：載入與維護專案圖模型。
- `NodeContext`／`NodeScope`：節點建立、執行範圍、元件實例與資源清理。
- `Node`／`NodeDefinition`／`NodeRegister`：節點定義、實例與註冊。
- `Model`／`Collection`：應用資料模型。
- `EditorConnection`：執行中的 Viewer 與 Editor 間的同步及除錯連線。
- `src/nodes/`：內建邏輯節點。
- `src/api/`：CloudStore、Supabase、MCP、節點轉換器等外部能力。

Runtime 採用 CommonJS 舊核心加上部分 TypeScript 新功能，具備高度動態性，但型別邊界相對薄弱。

### 4.3 `@xgenia/xgenia-viewer-react`

瀏覽器／Electron 預覽的 UI Runtime adapter，約 266 個原始檔。

- 初始化全域 `window.XGENIA`。
- 建立 React Viewer、Error Boundary、Inspector、Highlighter 與 Styles。
- 註冊視覺節點、控制元件、導覽節點、資料節點與 deprecated nodes。
- 將 React component definition 轉成 Runtime node。
- 支援 Viewer、Deploy 與 SSR 等不同 Webpack target。

它不是單純的 React component library，而是 Runtime 與 DOM／React 生態之間的完整適配層。

### 4.4 `@xgenia/cloud-runtime`

以 Node 環境執行 Cloud Function 節點圖。`CloudRunner` 建立 `type: 'cloud'` 的 Runtime，只載入名稱以 `/#__cloud__/` 開頭的 component。每次請求建立獨立 `NodeScope` 與 `Model.Scope`，從 request node 注入請求，再由第一個 response callback 回傳結果並清理 scope。

這個設計重用了視覺應用的 Runtime 語意，是架構上一致性很高的部分；但 request／response 型別仍非常寬鬆，逾時與取消也沒有在核心流程中清楚呈現。

### 4.5 平台抽象

- `@xgenia/platform`：定義 `IPlatform`、`IFileSystem`、`IStorage`，預設為 Web 實作。
- `@xgenia/platform-node`：Node filesystem、storage 與 platform 實作。
- `@xgenia/platform-electron`：在 import 時呼叫 setter，以 Electron／Node 實作替換全域 platform singleton。

此設計讓共用程式可跨 Web、Node、Electron 執行，但以 mutable singleton + import side effect 注入，會增加測試隔離及初始化順序風險。長期可改為顯式 dependency injection 或 app context。

### 4.6 `@xgenia/git`

包裝 Git CLI／Dugite，涵蓋 clone、status、diff、commit、branch、merge、rebase、stash、fetch、pull、push、credentials 與 progress parsing。Editor 的版本控制面板大量直接引用 `@xgenia/git/src/core/...`，顯示 public API 尚未完整覆蓋 UI 需求。

### 4.7 MCP 與自動化

- `@xgenia/mcp`：MCP client/service，支援 SSE、HTTP、Streamable HTTP、stdio，以及 API key、Bearer、Basic、OAuth2；預設經本機 `:3001` proxy。
- `@xgenia/mcp-server`：透過 Playwright CDP 操作 XGENIA Editor，提供 screenshot、click、type、UI tree 等工具。
- Runtime 另包含 MCP client/proxy 實作，顯示 MCP 邏輯目前分散於 package 與 Runtime 內。

### 4.8 其他套件

- `@xgenia/xgenia-core-ui`：共用 UI 元件與 Storybook，檔案量大，但目前未呈現為 Editor 的唯一 UI 基礎。
- `@xgenia/xgenia-parse-dashboard`：內嵌／包裝 Parse Dashboard。
- `@xgenia/types`：Runtime 型別宣告，規模很小，尚未形成完整跨套件契約層。
- `xgenia-external-external-mcps`：多個外部 MCP 整合。
- `xgenia-ml-server`：Docker 化 ML coordinator，與 Hugging Face ML service 協作；相對獨立於主要桌面啟動鏈。

## 5. 主要執行流程

### 5.1 開發啟動

根目錄 `npm run dev` 走 `scripts/dev-launcher.ts`；簡化啟動與正式來源啟動則由 `scripts/start.ts` 協調：

1. 啟動 `@xgenia/cloud-runtime`。
2. 啟動 Runtime 內的 MCP Proxy，預設 port `3001`。
3. 建置 `@xgenia/xgenia-viewer-react`。
4. Viewer build 成功後啟動 `xgenia-editor`。
5. Editor 的 Webpack dev server 在 `localhost:8080` 啟動，再 spawn Electron `dev-main.js`。
6. `dev-main.js` 將 production config 的 require cache 替換為 dev config，再載入 Electron 主入口。

此流程將「build prerequisite」與「long-running services」混在單一腳本，錯誤處理與 Windows 跨平台行為需要注意。例如 `scripts/start.ts` 的 port 清理使用 `lsof`／`kill -9`，與專案主要 Windows 開發情境不一致。

### 5.2 Editor 啟動與預覽

1. Electron Main 設定命令列旗標、CDP `9223`、單例鎖與 `xgenia://` protocol。
2. Main 建立 Editor BrowserWindow，啟動本機服務並註冊 IPC。
3. Renderer 載入專案資料，編輯器模型維護元件與節點圖。
4. Viewer Frame 載入已建置 Viewer bundle。
5. Viewer 建立 Runtime、註冊節點／模組、注入 project data。
6. Runtime 建立 root component 與 NodeScope，沿連線傳遞 property、signal、event。
7. EditorConnection／IPC 將選取、高亮、Inspector、更新訊息在 Editor 與預覽間同步。

### 5.3 建置與封裝

`npm run build:editor` 會清理 Lerna package 與 `dist`，先建置 Viewer，再建置 Editor，最後由 electron-builder 產出 macOS DMG/ZIP、Windows NSIS 或 Linux DEB。Dugite 與 desktop-trampoline 會以 `asarUnpack` 保留，讓內嵌 Git 可執行。

## 6. 狀態、資料與通訊邊界

| 邊界 | 機制 | 用途 |
|---|---|---|
| Electron Main ↔ Renderer | IPC、`@electron/remote`、preload/global API | 檔案、視窗、儲存、Editor API |
| Editor ↔ Viewer | Viewer frame、IPC／message、EditorConnection | 預覽更新、節點選取、高亮、除錯 |
| Viewer ↔ Runtime | 直接函式與 context | 註冊節點、載入 graph、render React |
| Runtime node ↔ node | property、signal、event、scope | 執行視覺程式 |
| Editor ↔ Git | 直接 package API 與 core imports | diff、commit、branch、remote、stash |
| MCP client ↔ servers | HTTP/SSE/stdio，必要時經 `:3001` proxy | AI tools 與外部服務 |
| Cloud HTTP ↔ CloudRunner | request/response nodes | 執行節點式 Cloud Function |

目前最需要改善的是 Main／Renderer 邊界：`nodeIntegration: true`、`contextIsolation: false`、`sandbox: false` 與 `webSecurity: false` 使 Renderer 幾乎等同可信 Node 程式，preload 也直接寫入 `window`。這雖降低舊架構整合成本，卻使任何 XSS、遠端內容或供應鏈問題能升級為本機程式碼執行。

## 7. 架構優點

1. **Runtime 可重用性高**：同一套節點語意同時支援 React Viewer 與 Cloud Function。
2. **呈現層與執行引擎有概念分層**：Runtime 不依賴 React，Viewer 才處理 DOM／React。
3. **平台差異已有抽象**：Web、Node、Electron filesystem/storage/platform 有明確介面。
4. **Git 能力完整**：不是簡單 shell wrapper，已有模型、進度、認證與高階 actions。
5. **擴充性強**：module、node registration、MCP、optional pro/agent nodes 提供多種擴充點。
6. **部署形式多元**：桌面、Viewer、Deploy、SSR、Cloud Runtime 都有獨立 build target。

## 8. 主要風險與技術債

### P0：Electron 信任邊界過寬

主視窗與 Floating Window 使用 `nodeIntegration: true`、`contextIsolation: false`、`sandbox: false` 或 `webSecurity: false`；另有忽略 certificate error、開放式 CSP 與允許 insecure content 的程式。若 Viewer、外部資源、Markdown、AI 回應或專案內容可注入 HTML／script，影響可能從 UI 層擴大為檔案系統或任意程序存取。

**建議**：先盤點 Renderer 真正需要的原生 API，建立 typed `contextBridge` allowlist；將遠端／專案內容放入 sandboxed webview；逐步關閉 remote、Node integration、certificate bypass 與廣域 CSP。這需要分階段遷移，不宜一次切換。

### P1：Editor 是高耦合整合單體

Editor 的 views、models、utils 數量大，且 UI 直接 import `@xgenia/git/src/core/...`、`@xgenia/runtime/src/api/...`。內部檔案移動會直接破壞 Editor，package semantic versioning 也無法真正保護消費端。

**建議**：為 Git、Runtime、MCP 建立穩定 public facade；禁止跨 package `/src/` import；按 Project、Graph Editing、Preview、Version Control、AI、Cloud 等 feature boundary 重組 Editor。

### P1：來源與編譯產物可能漂移

`@xgenia/mcp-server/src/index.ts` 連線 `9222`，但 Electron Main 與同目錄 `index.js` 使用 `9223`。實際 package `start` 指向 `dist/index.js`，不同 build／執行方式可能得到不同結果。repo 中也存在多個預先 bundle 的大型 JS 檔，容易與 source 不同步。

**建議**：以單一常數或環境變數管理 port；不提交可重建 bundle，或由 CI 驗證 generated files 與 source 一致；package 的 dev/start 全部指向同一 build pipeline。

### P1：測試密度與架構保護不足

粗略掃描約 1,600 個原始檔，但只辨識到十多個 test/spec 檔；最大三個套件 Editor、Core UI、Viewer 的自動化測試尤其稀少。現有測試數不是覆蓋率本身，但顯示回歸保護不足。

**建議**：優先補 Runtime graph semantics、project serialization、Editor↔Viewer protocol、CloudRunner lifecycle、Git error mapping 與 Electron security contract；再以 Playwright 建立少量關鍵 end-to-end journeys。

### P2：模組與型別系統混雜

CommonJS、ESM、JavaScript、TypeScript 混用；root target 為 ES2019/CommonJS，部分 package 又依賴 `.js` extension 的 ESM SDK。大量 `any`、dynamic require、全域 `window.XGENIA` 與 mutable singleton，使編譯器較難保護跨模組協定。

**建議**：不必全面重寫；先把跨執行域訊息、project schema、node definition、MCP config 與 Cloud request/response 建成共享 schema/types package。

### P2：啟動編排脆弱

根啟動腳本硬編碼 ports，啟動前直接清理 port，並混用 Unix 指令；服務 readiness 多依賴子程序退出或文字訊息。MCP proxy failure 又被視為非致命，UI 可能進入部分可用但不透明的狀態。

**建議**：建立統一 service supervisor，使用跨平台 port 檢查、health endpoint、結構化 readiness 與清楚的 degraded-state UI。

### P2：功能重複與邊界模糊

MCP proxy/client 同時出現在 `@xgenia/mcp` 與 Runtime；Electron preload 在根目錄與 Editor assets 皆有相關實作；Viewer 存在 current 與 deprecated node tree。這些都增加維護與診斷成本。

**建議**：為每項能力指定單一 owner package，留下相容 adapter，並設定 deprecated node 的量測與移除策略。

## 9. 建議的目標架構

```mermaid
flowchart TB
    Shell["Desktop Shell<br/>Electron Main + 安全 Bridge"] --> Features["Editor Feature Modules"]
    Features --> Contracts["Typed Contracts / Schemas"]
    Features --> GitAPI["Git Public API"]
    Features --> MCPAPI["MCP Public API"]
    Features --> PreviewAPI["Preview Protocol"]

    PreviewAPI --> Viewer["React Viewer"]
    Viewer --> RuntimeAPI["Runtime Public API"]
    Cloud["Cloud Runner"] --> RuntimeAPI

    RuntimeAPI --> Graph["Graph / Scope / Node Core"]
    RuntimeAPI --> Adapters["Data & Service Adapters"]
    Adapters --> MCPAPI

    Contracts --> Shell
    Contracts --> Viewer
    Contracts --> Cloud
```

目標不是拆成大量微服務，而是保留 monorepo 與模組化單體的部署效率，同時建立三道清楚邊界：

1. **安全邊界**：Renderer 只能經由 allowlisted bridge 使用桌面能力。
2. **套件邊界**：跨 package 只能引用 public API 與 shared contracts。
3. **執行邊界**：Editor、Viewer、Cloud 以明確版本化 protocol／schema 交換資料。

## 10. 建議改善路線圖

### 0～30 天：建立基線

- 修正 CDP port `9222/9223` 漂移，集中管理所有 ports。
- 建立 package dependency rule，CI 禁止新的跨 package `/src/` imports。
- 對 Electron BrowserWindow、webview、CSP、certificate bypass 做 threat model。
- 記錄主要啟動服務與 health status，讓部分失敗可被 UI 看見。
- 為 Runtime graph load/execute 與 project open/save 建立 smoke tests。

### 1～3 個月：收斂邊界

- 建立 `@xgenia/contracts` 或擴充 `@xgenia/types`，收納 project schema、IPC、Preview、Cloud、MCP 型別。
- 將 Git core 深層引用提升至 `@xgenia/git` public exports。
- 把 MCP client/proxy owner 收斂至單一 package。
- 以 feature folder 重組新開發的 Editor 功能，舊功能採漸進搬移。
- 新增 Editor↔Viewer integration tests 與 CloudRunner lifecycle tests。

### 3～6 個月：降低桌面風險

- 建立 `contextBridge` typed API，逐視窗移除 Node integration 與 remote。
- 將不可信 Viewer／專案內容隔離到 sandbox。
- 收緊 CSP、TLS certificate policy 與 navigation/window-open handler。
- 將 generated bundles 從 source ownership 中分離，CI 可重現並驗證 build。

### 6 個月以上：核心現代化

- 逐步把 Runtime 核心公共表面轉為 TypeScript，不要求一次重寫內部。
- 以顯式 app context 取代 platform mutable singletons。
- 定義 deprecated nodes 的轉換工具、遙測與移除版本。
- 依實際效能資料拆分 Editor bundle，改善啟動時間與記憶體占用。

## 11. 建議優先建立的架構決策紀錄（ADR）

1. Electron Renderer 的信任模型與可用原生 API。
2. Runtime、Viewer、Editor 之間的版本相容規則。
3. Project JSON 與 node definition schema 的版本策略。
4. MCP client／proxy 的唯一 ownership。
5. Generated bundles 是否進版控及其一致性驗證方式。
6. Platform abstraction 採 singleton 或 dependency injection。

## 12. 結論

XGENIA 的核心競爭力集中在「節點圖 Runtime 可同時驅動 React 應用與 Cloud Function」以及「Editor 內建完整整合能力」。目前最大的限制並非缺少模組，而是模組之間的契約、桌面安全邊界與回歸保護尚未跟上功能規模。

短期最值得投入的三件事是：

1. 收斂 Electron 權限與不可信內容邊界。
2. 建立跨 package public API／typed contracts，停止新增深層 imports。
3. 用少量高價值 integration tests 保護 Project → Editor → Viewer → Runtime 的主路徑。

完成這三項後，後續拆分 Editor、整併 MCP、Runtime 型別化等工作會更安全，也更容易以小步驟持續交付。

---

## 附錄 A：本次檢視的關鍵檔案

- 根目錄：`package.json`、`lerna.json`、`tsconfig.json`、`README.md`
- 啟動／建置：`scripts/start.ts`、`scripts/start-app.ts`、`scripts/build-editor.ts`
- Electron：`packages/xgenia-editor/src/main/main.js`、`src/main/src/*`、`webpackconfigs/webpack.renderer.dev.js`
- Runtime：`packages/xgenia-runtime/xgenia-runtime.js`、`src/nodescope.js`、`src/models/graphmodel.js`
- Viewer：`packages/xgenia-viewer-react/index.viewer.js`、`src/viewer.jsx`
- Cloud：`packages/xgenia-viewer-cloud/src/index.ts`、`src/bridge.ts`
- 平台：`packages/xgenia-platform/src/index.ts`、`packages/xgenia-platform-electron/src/index.ts`
- MCP：`packages/xgenia-mcp/src/mcp-service.ts`、`packages/xgenia-mcp-server/src/index.ts`

## 附錄 B：分析限制

- 報告是靜態架構分析，未啟動完整 Editor、外部 MCP、Supabase、Parse 或 ML 服務。
- 原始檔數量為依副檔名的粗略統計，排除 `node_modules`、`dist`、`static`，不等同程式碼行數或測試覆蓋率。
- 工作樹在分析開始前已有多個 Editor 檔案的未提交修改；本次沒有改動那些檔案，只新增本報告。
