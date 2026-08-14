# Xgenia Slot Engine 技術概要

文件來源：

- Xgenia Slot Template 文件：https://docsapp.xgenia.com/docs/getting-started/template-slot-xgenia/
- 原始 HackMD 匯出的 Xgenia slot Engine 技術概要

## 1. Template 定位

Xgenia Slot Engine Template 是建立在 XGENIA Visual Node Graph 平台上的 slot game 範例。它將 Reel Strip 生成、Spin、得獎判定、彩金、Free Spins、統計與結果顯示拆成可重用的元件與節點。

整體執行可分為四層：

    Xgenia Editor
          ↓ 編輯 Component、Node 與 Connection
    project.json / Runtime Export JSON
          ↓ 載入與重建執行圖
    Xgenia Runtime
          ↓ 執行 Slot Nodes
    React Viewer / Reel Visualizer
          ↓ 顯示操作介面與 Spin 結果

## 2. 架構分析

### 2.1 Component 與 Node Graph

Template 以 Component 組織功能。每個 Component 可同時包含：

- Logic nodes：產生權重、建立 Reel Strips、Spin、判定中獎與計算獎金。
- Visual nodes：按鈕、文字、盤面、結果面板與視覺化圖表。
- Signal connections：觸發動作，例如 Do、Done、Reset。
- Data connections：傳遞 numbers、arrays、objects，例如 reels、payout、paytable。

Editor 中的按鈕只是 UI 入口；Spin 是否真正執行，取決於 signal connection、data connection 及對應的 Slot Node 是否已註冊。

### 2.2 project.json 資料模型

project.json 是 Editor 儲存專案圖形、Runtime 重建執行圖的主要資料來源。其結構可概略表示為：

    project
     ├─ components[]
     │   ├─ name
     │   └─ graph
     │      ├─ roots[]
     │      ├─ visualRoots[]
     │      └─ connections[]
     └─ settings / metadata

每條 connection 會描述來源節點、來源 port、目標節點與目標 port：

    fromId
    fromProperty
    toId
    toProperty

Editor 與 Runtime 依這些欄位重建執行圖。修改後若 Editor 開啟的是另一份 project.json，或 Runtime 尚未重新載入，畫面不會反映修改。

### 2.3 Runtime、Viewer 與資料流責任

- Editor：編輯 Component、Node、Properties 與 Connections。
- Runtime：載入圖形資料、建立 NodeContext、註冊節點並執行 signal/data flow。
- Viewer：將 Runtime 輸出轉成 UI、Reel Visualizer 與結果圖表。
- Slot Nodes：提供 Reel Strip、Weighted Reels、Win、Payout、Free Spins 與統計運算。

Runtime Export JSON 是由 Editor 將專案模型轉成 Runtime 可載入的格式。它可能透過 Preview WebSocket、Frontend Deploy 或 Cloud Function 傳遞；因此編輯原始 project.json 後，仍須重新 Preview 或重新建置，才能看到新圖形。

## 3. Template 核心元件

### 3.1 Generate Reel Strips

    Generate Symbol Weights
            ↓
    Reel Strips Generator
            ↓
    Init Free Spins

- Generate Symbol Weights：依 Weight Formula 產生 symbol 相對權重。
- Reel Strips Generator：依權重、column size 與 random seeds 產生各 reel strip。
- Init Free Spins：依設定調整 Free Spins symbol 與 blocked reels。

### 3.2 Spin the Reels

    Weighted Reels
            ↓
    Calculate Free Spins States
            ↓
    Reels / Stop Position List

- Weighted Reels：從 Reel Strip 選擇 stop position，建立可視 reels matrix。
- Calculate Free Spins States：更新 capital、total bets、free spins 與 free-spin symbol count。

### 3.3 Check Spin Winnings

一般 Payline 模式：

    Check Wins → Calculate Winnings

Reel Ways 模式：

    Reel Ways Check Wins → Reel Ways Calculate Winnings

### 3.4 Spin Result 與狀態管理

- Spin Result：封裝 reels、stop positions、winning lines、spin payout 與結果物件。
- Spin Calculate：更新 capital、total bets、total winnings、spin count 與 hits。
- State Manager：保存跨 Spin 的遊戲狀態。
- Audit Trail Generator：保存 Reel Strip、seed、stop positions 與測試資料。
- Export Game Metrics：輸出遊戲統計與結果。

## 4. 主要教學與操作流程

### 4.1 啟動 Template

1. 啟動 Xgenia Editor。
2. 開啟 slotEngine/project.json。
3. 確認 Editor 載入的是正在修改的專案，而不是舊的複本或匯出檔。
4. 進入 Preview / Viewer，確認 Capital、Free Spins、Jackpot 與 Spin 介面已顯示。

### 4.2 設定遊戲參數

依 Template 提供的節點或 UI 設定：

- symbol 數量與 symbol index
- reel columns、rows 與 column size
- Weight Formula
- Payout Formula / paytable multiplier
- Min Consecutive Symbols
- Wild symbol 與 Free Spins symbol
- blocked reels
- bet amount

Weight Formula 變更後，必須重新執行 Generate Reel Strips；只修改參數而不重新生成 Reel Strips，不會改變目前已建立的 reel data。

### 4.3 產生 Reel Strips

頁面載入或初始化時執行：

    Generate Symbol Weights
      → Reel Strips Generator
      → Init Free Spins

確認 Reel Strips、symbol weights 及 blocked reels 輸出不是空值。若 Template 有初始化 Relay，應確認 Page.didMount 或等效初始化 signal 已連到 Generate Reel Strips 的輸入。

### 4.4 執行一次 Spin

1. 確認 Reel Strips 已成功生成。
2. 確認 Capital 足夠支付 bet amount。
3. 按下 Spin，或觸發 Spin button 的 Do signal。
4. 確認 Weighted Reels 輸出 reels 與 stop positions。
5. 確認 Check Wins / Calculate Winnings 取得盤面資料。
6. 確認 Spin Result、Spin Calculate 與 State Manager 更新。
7. 由 Reel Visualizer 或結果面板檢查盤面。

### 4.5 查看與驗證結果

- Spin Result：單次 reels、stop positions、winning lines 與 payout。
- Reel Visualizer：各軸停止位置與符號盤面。
- Simulation Result：大量 Spin 的統計結果。
- Audit Trail：seed、Reel Strip、stop positions 與可重現資料。
- Game Metrics：hit frequency、payout distribution 與 volatility。

若 Spin Result 是空陣列，或只有 Capital / Jackpot 改變而 Reel 不動，應依第 7 節排查 Slot Node 註冊與 connection，而不是只檢查 Spin 按鈕。

## 5. Spin 資料流

    Spin button / Do signal
      → Spin the Reels
      → Weighted Reels
      → Reels + Stop Positions
      → Check Spin Winnings
      → Spin Winnings
      → Spin Result
      → Spin Calculate
      → State Manager

Spin Result 同時輸出至 Volatility Estimator；Reels 與 Stop Positions 輸出至 Reel Visualizer。

XGENIA 使用兩種主要連線：

- Signal port：觸發動作，例如 Do、Done、Reset。
- Data port：傳遞 numbers、arrays、objects，例如 reels、payout、paytable。

排查時應逐段確認 signal、stop positions、reels matrix、winning lines、payout、state update 與 viewer refresh 是否有輸出。

## 6. 主要數學規則

### 6.1 Weight Formula

x 是 symbol index，從 1 開始。公式輸出的是相對權重，Runtime 會自動 normalization，因此不需要所有權重總和等於 1。

    Math.exp(-x / 15)

若以權重 w_i 表示，正規化後可理解為：

    P(symbol i) = w_i / Σ w_j

權重越高，symbol 在 Reel Strip 中出現的機率越高。所有權重應為有限且非負；若全部為 0，便無法形成有效分布。

### 6.2 Payline Hit

一般中獎需要：

1. 從左側 reel 開始連續匹配。
2. 達到 Min Consecutive Symbols，預設通常是 3。
3. Wild symbol 可以替代其他 symbol。
4. 不接受全 Wild 或全 Free Spins symbol 的一般 payline win。

### 6.3 Payout

有效 winning line 會依下列資料計算：

    bet amount
    payline count
    winning symbol
    sequence length
    paytable multiplier

### 6.4 Hit Frequency

    hitFrequency = hits / spinCount × 100%

目前 hits 在 spinWinnings > 0 時增加，因此它代表有正獎金的 Spin 比例，不等於 RTP。

### 6.5 Volatility Distribution

Spin Result.spinResults.totalPayout 會傳給 Volatility Estimator。Estimator 累積每次 payout，計算 mean、variance、standard deviation 與 amplitude。

Distribution Chart 再用 mean 與 standard deviation 產生 normal PDF 曲線，X 軸範圍約為：

    mean - 4 × standardDeviation
    到
    mean + 4 × standardDeviation

實際波動仍取決於 Reel Strip、Weight Formula、Hit Conditions、Payout Formula、Free Spins 與模擬次數。

## 7. Bug Fix：Spin 沒有驅動 Reel Strips

### 7.1 問題現象

- 按下 Spin 後 Reel Strips 沒有動，或沒有新的 stop positions。
- Capital / Jackpot 可能有變化，但 Spin Result 沒有完整 reels 資料。
- Spin Result 可能顯示空陣列 []。
- Console 可能出現 unknown node、invalid connection 或 setParameter is not a function。

### 7.2 根本原因

Slot Engine Template 原始設計預期使用私有 @xgenia/pro-nodes。若該模組不存在，未知的 slot node 會被建立成 fallback node。Fallback node 可能讓部分一般狀態更新繼續執行，但沒有正確的 Slot ports、signal handlers 或 Reel calculation，因此 Spin signal 不會真正驅動 Reel Strips。

這是節點註冊與 Runtime 相容性的問題，不只是 Reel 動畫或 Viewer refresh 問題。

### 7.3 修復 Template 的步驟

#### 步驟 1：確認初始化流程

確認頁面載入時先執行 Generate Reel Strips：

    Page.didMount / Page Mounted
      → Generate Symbol Weights
      → Reel Strips Generator
      → Init Free Spins

若初始化 signal 缺失，補上對應 Relay 或 connection。Spin 必須在 Reel Strips 有效之後才執行。

#### 步驟 2：確認 Slot Node 是否註冊

檢查 Runtime 與 Viewer 是否能找到 Template 使用的 Slot Node type。正式環境應確認 @xgenia/pro-nodes package 版本與 Template 相容，並重新安裝、建置及啟動 Editor。

#### 步驟 3：開源環境使用 local compatibility module

沒有私有 Pro package 時，使用本機相容模組：

    packages/xgenia-runtime/src/nodes/slot-games.js
    packages/xgenia-viewer-react/src/local-pro-nodes.js
    packages/xgenia-viewer-react/src/dummy-pro-nodes.js

這些節點需提供 Template 所需的主要 ports 與 calculation，包括 Symbol Weights、Reel Strips Generator、Weighted Reels、Check Wins、Calculate Winnings、Free Spins 與結果輸出。

dummy-pro-nodes.js 不應再只回傳 null；它應轉載 local-pro-nodes.js，讓 Runtime 能建立實際的相容 Slot Nodes。

#### 步驟 4：重新建置並重啟

    npm run build --workspace=@xgenia/xgenia-viewer-react

完成後：

1. 完整關閉 Xgenia Editor。
2. 確認背景的 Editor、Viewer 或 Runtime 程序也已結束。
3. 重新開啟正確的 slotEngine/project.json。
4. 重新執行 Preview，讓 Runtime 重新載入 node registry 與 project graph。

### 7.4 修復驗證

1. Page Mounted 後 Reel Strips 為非空資料。
2. Spin signal 能抵達 Weighted Reels。
3. Weighted Reels 輸出 stop positions 與 reels matrix。
4. Check Wins 與 Calculate Winnings 收到盤面資料。
5. Spin Result 不再是 []。
6. Reel Visualizer 顯示新的 stop positions。
7. 連續執行多次 Spin，結果會改變且 Console 沒有 unknown node / invalid connection。

### 7.5 修復範圍

Local compatibility module 只保證 Template 主要資料流可執行，不代表完整的 Pixi / Pro 節點與商業版行為。若要使用完整 Pixi 動畫、官方 Slot Nodes 或正式遊戲數學，應改用相容版本的 @xgenia/pro-nodes，並重新驗證 RNG、Free Spins、Jackpot、Audit Trail 與統計結果。

## 8. 重要檔案

    packages/xgenia-editor/       Editor 與 Electron 應用程式
    packages/xgenia-runtime/      Runtime、NodeContext、GraphModel 與節點
    packages/xgenia-viewer-react/ React Viewer 與視覺節點
    slotEngine/project.json       Slot Engine Template 專案圖形

Slot Engine 修復相關檔案：

    packages/xgenia-runtime/src/nodes/slot-games.js
    packages/xgenia-viewer-react/src/local-pro-nodes.js
    packages/xgenia-viewer-react/src/dummy-pro-nodes.js

---

本 revised 版本以原始 HackMD 匯出的 Slot Engine 章節為基準，保留原有節點名稱、資料流與數學定義，並整合 project.json 架構、補充操作流程，以及將 Runtime / slot nodes 內容改寫為可執行的 Bug Fix 與 Template 修復說明。

