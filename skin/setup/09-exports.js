// ── テンプレートへ渡すもの ──────────────────────────────────────
// ここに無い関数をテンプレートから呼ぶと、その行を描いた時点で画面が消える（エラーは iframe の中にしか出ない）
return {
  // 表示用
  thumbSrc, rootStyle, notice,
  // <media-provider> とのつなぎ・一覧
  SIZE_MIN, SIZE_MAX, sizeStep, onSizeInput, onSizeChange,
  GAP_MIN, GAP_MAX, GAP_STEP, gap, onGapInput,
  bindProvider, mountRoot, mountScroll, onScroll, provTotal,
  cells, totalH, selected, selectedItem, selectedId, selectedAbsent,
  // 操作
  onKey, onCellClick, onCellDblClick, onCellContextMenu, openInViewer,
  // 右の欄
  reader, view, showNegative, showParams, copy, copyTag, copied, filterByModel, promptMode, setPromptMode,
  // 詳細の画面
  detail, closeDetail, stepDetail, onDetailWheel, detailPosition, detailSrc, detailThumbSrc, fullLoadedId, onFullLoad,
}
