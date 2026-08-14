# Xgenia Slot Engine Template 技術概要

## 1. Template 定位

Xgenia Slot Engine Template 是以視覺化節點圖組成的老虎機遊戲範例。專案的主要用途是示範如何在 Xgenia Editor 中設定遊戲參數、產生 Reel Strips、執行 Spin、判定中獎，以及顯示或匯出模擬結果。

Template 將遊戲拆成數個可重用 Component，並透過 signal 與 data port 連接。Editor 負責編輯節點圖；Runtime 讀取 `project.json`、建立節點實例並執行圖；Viewer 則負責呈現操作介面及結果。

## 2. 架構分析

### 2.1 執行層級

```text
Xgenia Editor
  └─ 開啟並編輯 slotEngine/project.json
       └─ Xgenia Runtime
            ├─ 建立 Component 與 Node
            ├─ 綁定 signal / data connections
            └─ 執行 Slot Game Nodes
                 └─ React Viewer 顯示按鈕、數值與視覺化結果
```

- **Editor**：Electron、React、TypeScript 組成的視覺化編輯器。
- **Project Model**：以 `project.json` 儲存 Component、Node、屬性及 Connections。
- **Runtime**：使用 `GraphModel` 與 `NodeContext` 載入並執行節點圖。
- **Viewer**：將 Page、Group、Button、Text 及其他視覺節點轉成實際介面。
- **Slot Nodes**：提供 Reel Strips、Spin、Win、Payout、Free Spin、Simulation 等遊戲邏輯。

### 2.2 `project.json` 資料模型

`project.json` 是 Editor 與 Runtime 共同使用的專案來源，不只是 Editor 自動產生的快取。若修改了另一份同名檔案，Editor 已開啟的專案不會跟著改變；必須確認 Editor 實際載入的是同一路徑，並重新開啟專案或重新啟動 Editor。

主要結構如下：

```json
{
  "name": "slotEngine",
  "components": [
    {
      "name": "Component Name",
      "graph": {
        "roots": [],
        "visualRoots": [],
        "connections": []
      }
    }
  ]
}
```

- `components`：專案中的功能模組與頁面。
- `graph.roots`：邏輯節點根節點。
- `graph.visualRoots`：畫面節點根節點。
- `graph.connections`：節點之間的 signal 或 data connection。
- Node 常見欄位：`id`、`type`、`label`、`properties`、`children`。
- Connection 以 `fromId`、`fromProperty`、`toId`、`toProperty` 指定來源與目標。

### 2.3 節點執行模型

Xgenia 的連線主要分成兩類：

1. **Signal connection**：控制執行順序，例如按下 Spin 後觸發下一個節點。
2. **Data connection**：傳遞 Reel Strips、Bet、Stop Positions、Spin Result 等資料。

只有畫面上存在按鈕並不代表遊戲流程一定完整。若節點型別未載入、port 名稱不符，或 signal connection 缺失，按鈕仍可能被點擊，但後續 Reel Strips 不會執行。

## 3. Template 核心元件

### 3.1 Generate Reel Strips

用途是依照符號權重產生每一軸的 Reel Strip，典型流程為：

```text
Generate Symbol Weights
  → Reel Strips Generator
  → Init Free Spins
```

輸入通常包含符號數量、每軸長度、Weight Formula、Wild/Free Spin 符號及 Blocked Reels；輸出是供 Spin 使用的 Reel Strips。

### 3.2 Spin the Reels

用途是依 Reel Strips 抽出停止位置與盤面，典型流程為：

```text
Spin Trigger
  → Weighted Reels
  → Calculate Free Spins States
  → Spin Result
```

`Weighted Reels` 依各 Reel Strip 的長度選擇停止位置，再依 Rows 與 Columns 建立盤面。

### 3.3 Check Spin Winnings

用途是比對 Paylines 或 Reel Ways，計算命中與獎金：

```text
Check Wins
  → Calculate Winnings
```

若遊戲使用 Ways 機制，會改用相對應的 Reel Ways 判定節點。

### 3.4 Spin Result 與狀態管理

- **Spin Result**：保存目前盤面、停止位置、命中資料與 payout。
- **Spin Calculate**：整合下注、獎金與 Jackpot 等計算。
- **State Managers**：管理 Capital、Free Spins、Jackpot 等跨次 Spin 狀態。
- **Audit Trail**：記錄可供 Replay 或檢查的執行資料。
- **Export Game Metrics**：輸出模擬統計資料。

## 4. 主要教學與操作流程

### 4.1 啟動 Template

1. 啟動 Xgenia Editor。
2. 選擇 **Open Project**，開啟 `slotEngine/project.json`。
3. 確認載入的是目前正在修改的專案路徑，而不是複製檔或舊的匯出版本。
4. 進入 Preview 或 Run 畫面，確認 Capital、Free Spins、Jackpot 與 Spin 按鈕正常顯示。

### 4.2 設定遊戲參數

依 Template 介面或相關節點設定：

- Number of Symbols
- Rows / Columns
- Reel Strip Length
- Weight Formula
- Payout Formula
- Minimum Consecutive Symbols
- Wild Symbol / Free Spin Symbol
- Blocked Reels
- Bet

修改後若 Runtime 已經建立節點實例，建議重新執行 Preview；涉及 `project.json` 結構或 Runtime 程式碼時，應完整關閉並重開 Editor。

### 4.3 產生 Reel Strips

頁面載入時應由 `Page.didMount` 觸發 **Generate Reel Strips**。確認流程完成後，Reel Strips 才會有可供 Spin 抽樣的內容。

若 Template 未自動初始化，可檢查 `project.json` 是否有以下 signal connection：

```text
Page.didMount
  → Generate Reel Strips Relay.input
```

### 4.4 執行 Spin

1. 確認 Reel Strips 已產生。
2. 設定 Bet，並確認 Capital 足以支付下注。
3. 按下 **Spin**。
4. Runtime 依序產生 Stop Positions、盤面、Hit Conditions 及 Payout。
5. Capital、Free Spins 與 Jackpot 依 Spin 結果更新。

### 4.5 查看結果

- **Show Spin Result**：查看單次 Spin 的原始結果。
- **Show Simulation Result**：查看多次模擬統計。
- **Visualize Reel Strips Stop Positions**：檢視各軸停止位置。
- **Visualize Spin Results**：以盤面方式查看符號結果。

若畫面只顯示 `[]`，通常表示 Spin Result 沒有收到盤面資料，不應只檢查按鈕本身。

### 4.6 Simulation 與 Replay

1. 設定模擬次數、初始資金、下注與遊戲參數。
2. 執行 Simulation，等待所有 Spin 完成。
3. 查看 Hit Frequency、RTP、Payout Distribution、Volatility 等指標。
4. 使用 Audit Trail 保存特定 Spin 的輸入、停止位置及結果。
5. Replay 時使用相同參數及停止位置，以重現問題。

## 5. Spin 執行資料流

```text
Page.didMount
  → Generate Symbol Weights
  → Generate Reel Strips
  → Reel Strips Ready

Spin Button
  → Validate Bet / State
  → Spin the Reels
  → Stop Positions + Symbol Matrix
  → Check Hit Conditions
  → Calculate Payout
  → Update Capital / Free Spins / Jackpot
  → Store Spin Result / Audit Trail
  → Refresh Viewer
```

排查 Spin 問題時，建議按照此順序確認每一段是否有輸出，而不是只確認 Button click event。

## 6. 主要數學規則

### 6.1 Weight Formula

Weight Formula 用來建立符號的相對權重，不要求每個符號的輸入值加總為 1。Runtime 會以總權重正規化：

```text
P(symbol i) = weight(i) / Σ weight(all symbols)
```

例如權重 `[50, 30, 15, 5]` 的總和是 100，對應機率為 50%、30%、15%、5%；`[10, 6, 3, 1]` 會得到相同分布。

可使用的公式取決於 Formula 節點提供的變數與語法，常見概念包括：

```text
constant:       w(i) = 1
linear decay:   w(i) = max(1, N - i)
exponential:    w(i) = a × r^i
inverse:        w(i) = 1 / (i + c)
```

所有輸出權重應為有限且非負的數值；若全部為 0，便無法形成有效分布。

### 6.2 Hit Conditions

Hit Conditions 是判定一次盤面是否中獎的規則，通常包含：

- 符號是否由指定方向連續出現。
- 連續數量是否達到 `Minimum Consecutive Symbols`。
- 是否位於同一條 Payline，或符合 Reel Ways 規則。
- Wild 是否可以代替一般符號。
- Scatter / Free Spin 符號是否使用獨立計數規則。
- Blocked Reels 或特殊 Reel 是否排除特定命中。

### 6.3 Payout Formula

Payout Formula 將命中資料轉成獎金。常見模型為：

```text
Payout = Bet × Symbol Multiplier × Match Multiplier
```

也可依連續數量建立倍率表，例如三連、四連、五連分別對應不同倍率。公式輸入必須與 Template 實際暴露的變數一致，不能假設任意 JavaScript 變數都可使用。

### 6.4 Hit Frequency

```text
Hit Frequency = Winning Spins / Total Spins
```

它描述有獎 Spin 的比例，不等於 RTP；高 Hit Frequency 也可能由大量小獎構成。

### 6.5 Volatility Distribution

Volatility 描述獎金相對平均回報的波動程度。可用 payout 的變異數或標準差表示：

```text
μ  = Σ payout / N
σ² = Σ (payout - μ)² / N
σ  = √σ²
```

Template 的 distribution 通常會把模擬 payout 分桶，再統計各區間次數或比例。低波動代表獎金較集中；高波動代表大多數 Spin 可能沒有獎或只有小獎，但少數 Spin 出現較大獎金。實際結果同時受 Reel Strips、Weight Formula、Hit Conditions、Payout Formula、Bet 與 Free Spins 影響。

## 7. Bug Fix：Spin 沒有驅動 Reel Strips

### 7.1 問題現象

- 按下 **Spin** 後 Reel Strips 沒有更新或沒有停止位置。
- Capital 或 Jackpot 可能變動，表示按鈕事件有執行，但主要 Spin 資料流沒有完成。
- **Show Spin Result** 顯示空陣列 `[]`。
- Console 可能出現 unknown node、invalid connection 或 `setParameter is not a function`。

### 7.2 根本原因

此 Template 使用 `@xgenia/pro-nodes` 提供的 Slot Game Nodes。開源工作區若沒有安裝該 private package，Viewer 會把它導向 `dummy-pro-nodes.js`。原本 dummy module 回傳 `null`，導致 Runtime 只能建立沒有正確 ports 與行為的 fallback node。

因此問題並非單純的 Reel 動畫未播放，而是 Slot Node 根本沒有被正確註冊。部分一般狀態節點仍可執行，所以畫面會呈現「數字有變但 Reel 沒動」的混合狀態。

另外，若頁面載入後沒有先觸發 Reel Strips Generator，即使 Spin Node 已存在，也沒有有效的 Reel Strips 可供抽樣。

### 7.3 Template 修復方式

#### 步驟 1：補上 Reel Strips 自動初始化

在 `slotEngine/project.json` 中加入 signal connection：

```text
Page.didMount
  → Generate Reel Strips Relay.input
```

連線的來源與目標欄位應使用實際 node ID 以及正確的 `fromProperty` / `toProperty`。完成後要確認 Editor 開啟的就是這一份 `project.json`。

#### 步驟 2：提供本機 Slot Nodes 相容實作

新增：

```text
packages/xgenia-runtime/src/nodes/slot-games.js
```

此模組註冊 Template 使用的 Slot Node 型別，並實作必要 ports 及基本行為，例如 Symbol Weights、Reel Strips Generator、Weighted Reels、Check Wins、Calculate Winnings、Free Spins、Simulation 與結果輸出。

#### 步驟 3：建立 Viewer 的本機 Pro Nodes 入口

新增：

```text
packages/xgenia-viewer-react/src/local-pro-nodes.js
```

由此入口載入本機相容 Slot Nodes，使 Viewer 建立 graph 時可以找到 Template 所引用的 node types。

#### 步驟 4：替換空的 Dummy Module

修改：

```text
packages/xgenia-viewer-react/src/dummy-pro-nodes.js
```

不要再輸出 `null`，而是轉載本機的 `local-pro-nodes.js`。如此一來，缺少 private `@xgenia/pro-nodes` 時，Template 仍能使用相容實作完成主要資料流。

#### 步驟 5：重新建置 Viewer

```powershell
npm run build --workspace=@xgenia/xgenia-viewer-react
```

建置成功後，完整關閉所有 Xgenia Editor 視窗與背景程序，再重新啟動。只重新整理 Preview 不一定會清除 Electron、module bundler 或 Runtime 的舊模組快取。

### 7.4 修復驗證

1. 開啟 `slotEngine/project.json`。
2. 確認頁面載入時已產生非空 Reel Strips。
3. 按下 Spin，確認每軸產生有效 Stop Position。
4. 確認 Spin Result 不再是 `[]`，並包含盤面資料。
5. 確認 Check Wins 與 Calculate Winnings 有收到輸入。
6. 確認 Capital、Free Spins、Jackpot 與畫面顯示一致。
7. 連續執行多次 Spin，確認結果會改變且沒有 unknown node / invalid connection 錯誤。

### 7.5 修復範圍與限制

本機 Slot Nodes 是為開發與 Template 驗證提供的相容層，不保證與商業版 `@xgenia/pro-nodes` 或 Pixi Reel 動畫完全一致。若要投入正式遊戲，仍應使用官方 package，並逐項核對 RNG、數學模型、Free Spin、Jackpot、Audit Trail 與法規要求。

## 8. 開發、建置與重要檔案

### 8.1 常用指令

```powershell
npm install
npm run build --workspace=@xgenia/xgenia-viewer-react
```

實際啟動指令以根目錄 `package.json` 的 scripts 為準。若修改 Runtime、Viewer alias 或 node registration，應重新建置並完整重啟 Editor。

### 8.2 重要檔案

```text
slotEngine/project.json
packages/xgenia-runtime/src/nodelibraryexport.js
packages/xgenia-runtime/src/nodes/slot-games.js
packages/xgenia-viewer-react/src/local-pro-nodes.js
packages/xgenia-viewer-react/src/dummy-pro-nodes.js
packages/xgenia-editor/src/editor/src/models/componentmodel.ts
packages/xgenia-editor/src/editor/src/models/nodegraphmodel/NodeGraphNode.ts
```

### 8.3 排查順序

遇到 Template 無法執行時，依序確認：

1. Editor 是否開啟正確的 `project.json`。
2. `Page.didMount` 是否觸發 Reel Strips 初始化。
3. Slot Node type 是否已註冊，而不是 fallback unknown node。
4. Signal connection 與 data connection 的 port 名稱是否正確。
5. Reel Strips、Stop Positions、Symbol Matrix 是否逐段有輸出。
6. Viewer 是否已重新建置，Editor 是否已完整重啟。
7. Spin Result、Console 與 Audit Trail 是否顯示可定位的錯誤。

---

本文件描述的是 Xgenia Slot Engine Template 的架構、使用流程與開源環境相容修復。數學結果與正式商業版一致性仍須以實際使用的 Slot Nodes package、專案設定及大量模擬驗證為準。
