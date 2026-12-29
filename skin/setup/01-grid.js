// ── 一覧（マソンリーの仮想スクロール） ──────────────────────────
// 番号 i の画像は、列 i % 列数 の、その列でいちばん下に置く（本体のマソンリーと同じ置き方。左右は ±1、上下は ±列数）。
// 位置と高さは件数ぶんの数値の配列で持ち、描くのは見えている分とその上下の少しだけ（何十万件でも DOM は増えない）

const COLS_MIN = 2
const COLS_MAX = 12
const COLS_DEFAULT = 5
// セルどうしの間隔（px）。上のバーのスライダーで変えられる（本体のデフォルト表示の「間隔」と同じ 0〜32・2 刻み）
const GAP_MIN = 0
const GAP_MAX = 32
const GAP_STEP = 2
const GAP_DEFAULT = 14
// 一覧の外側の余白は、間隔より少し広くする（間隔 0 でも、窓の縁に画像がくっつかないように）
const PAD_EXTRA = 4
// 極端に細長い画像で列が崩れないように、縦横比（高さ ÷ 幅）を収める範囲
const RATIO_MIN = 0.4
const RATIO_MAX = 2.6
// 見えている範囲の上下に余分に描く高さ（px）
const BUFFER = 600

const scrollTop = ref(0)
const viewH = ref(0)
const listW = ref(0)
let _scrollEl = null
let _rootEl = null
let _resizeObserver = null
let _scrollRaf = 0

// 一覧の列の数。上のバーのスライダーと設定「一覧の列の数」のどちらでも変えられ、あとから変えたほうが効く。
// スライダーで決めた数は api.storage に置く（どのタブでも同じ・起動し直しても残る）。置いていなければ設定の値
const COLS_STORAGE_KEY = 'columns'
const GAP_STORAGE_KEY = 'gap'

// セルどうしの間隔。スライダーで決めた値は列の数と同じく api.storage に置く（設定の画面には無い）
const gap = ref(GAP_DEFAULT)
function validGap(v) {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  if (!Number.isFinite(n)) return null
  return Math.min(GAP_MAX, Math.max(GAP_MIN, Math.round(n / GAP_STEP) * GAP_STEP))
}
let _gapSaveTimer = null
function onGapInput(ev) {
  const g = validGap(ev.target.value)
  if (g === null || g === gap.value) return
  gap.value = g
  clearTimeout(_gapSaveTimer)
  _gapSaveTimer = setTimeout(function () {
    api.storage.set(GAP_STORAGE_KEY, String(g)).catch(function (e) { console.error('[skin-prompt] 間隔を保存できませんでした:', e) })
  }, 300)
}
const _colsUser = ref(null)
function validCols(v) {
  if (v === null || v === undefined || v === '') return null
  const n = Math.round(Number(v))
  return Number.isFinite(n) && n >= COLS_MIN && n <= COLS_MAX ? n : null
}
function settingCols() {
  return Math.round(clampSetting(skinSettings.columns, COLS_MIN, COLS_MAX, COLS_DEFAULT))
}
// スライダーの数は「列の数:そのときの設定の値」の形で置く。設定はスキンを適用したときにしか読まれず、
// 外している間に設定を変えると下の watch が動かないため、読んだときに設定の値が変わっていれば、設定のほうを効かせる
function parseColsUser(v) {
  if (typeof v !== 'string' || v === '') return null
  const parts = v.split(':')
  const n = validCols(parts[0])
  if (n === null) return null
  if (parts.length > 1 && validCols(parts[1]) !== settingCols()) return null
  return n
}
// 位置の復元（restoreViewState）はこれを待つ。列の数が変わると、覚えた位置の画像が別の所に行くため
const _colsLoaded = Promise.all([
  api.storage.get(COLS_STORAGE_KEY).then(function (v) { _colsUser.value = parseColsUser(v) }).catch(function () {}),
  api.storage.get(GAP_STORAGE_KEY).then(function (v) { const g = validGap(v); if (g !== null) gap.value = g }).catch(function () {}),
])

const cols = computed(function () {
  if (_colsUser.value !== null) return _colsUser.value
  return settingCols()
})

// 設定の画面で列の数を変えたら、そちらを効かせる（スライダーで覚えた数は捨てる）
watch(function () { return skinSettings.columns }, function () {
  _colsUser.value = null
  api.storage.set(COLS_STORAGE_KEY, '').catch(function () {})
})

// スライダーは「右ほどサムネイルが大きい」。列の数とは逆向きなので、値は COLS_MAX + COLS_MIN - 列の数
const SIZE_MIN = COLS_MIN
const SIZE_MAX = COLS_MAX
const sizeStep = computed(function () { return COLS_MAX + COLS_MIN - cols.value })
let _colsSaveTimer = null
function onSizeInput(ev) {
  const n = validCols(COLS_MAX + COLS_MIN - Number(ev.target.value))
  if (n === null || n === cols.value) return
  _colsUser.value = n
  // 動かしている間は何度も書かない（止まってから 1 回）
  clearTimeout(_colsSaveTimer)
  _colsSaveTimer = setTimeout(function () {
    api.storage.set(COLS_STORAGE_KEY, n + ':' + settingCols()).catch(function (e) { console.error('[skin-prompt] 列の数を保存できませんでした:', e) })
  }, 300)
}
// 離したらキー操作（矢印で選ぶ）を一覧に戻す
function onSizeChange() { focusRoot() }

// 列の数を変えたら、選んでいる画像が見える所にあるようにする（大きさが変わると画面の外へ行くことがある）
watch([cols, gap], function () { if (selected.value >= 0) ensureVisible(selected.value) }, { flush: 'post' })

const layout = computed(function () {
  provTick.value
  const total = provTotal.value
  const w = listW.value
  if (!w || total <= 0) return null
  const n = cols.value
  const GRID_GAP = gap.value
  const GRID_PAD = GRID_GAP + PAD_EXTRA
  const colW = Math.max(40, (w - GRID_PAD * 2 - (n - 1) * GRID_GAP) / n)
  const ys = new Float64Array(total)
  const hs = new Float64Array(total)
  const colH = new Float64Array(n).fill(GRID_PAD)
  // 番号で 1 つずつ読むと番号ごとに依存が付くので、配列の反復で読む。まだ読み込んでいない所は正方形として置く
  let i = 0
  for (const item of provItems.value) {
    if (i >= total) break
    let ratio = 1
    if (item && item.width > 0 && item.height > 0) ratio = Math.min(RATIO_MAX, Math.max(RATIO_MIN, item.height / item.width))
    const h = Math.round(colW * ratio)
    const c = i % n
    ys[i] = colH[c]
    hs[i] = h
    colH[c] += h + GRID_GAP
    i++
  }
  for (; i < total; i++) {
    const h = Math.round(colW)
    const c = i % n
    ys[i] = colH[c]
    hs[i] = h
    colH[c] += h + GRID_GAP
  }
  let bottom = 0
  for (let c = 0; c < Math.min(n, total); c++) bottom = Math.max(bottom, colH[c] - GRID_GAP)
  return { total: total, cols: n, colW: colW, ys: ys, hs: hs, totalH: bottom + GRID_PAD, pad: GRID_PAD, gap: GRID_GAP }
})
const totalH = computed(function () { return layout.value ? layout.value.totalH : 0 })

// 縦の範囲 [top, bottom] に一部でもかかる番号を、小さい順に返す。列の中では位置が番号の順に並ぶので、列ごとに二分探索する
function indicesIn(lay, top, bottom) {
  const found = []
  for (let c = 0; c < lay.cols && c < lay.total; c++) {
    const inColumn = Math.floor((lay.total - 1 - c) / lay.cols) + 1
    let lo = 0
    let hi = inColumn
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      const i = c + mid * lay.cols
      if (lay.ys[i] + lay.hs[i] < top) lo = mid + 1
      else hi = mid
    }
    for (let k = lo; k < inColumn; k++) {
      const i = c + k * lay.cols
      if (lay.ys[i] > bottom) break
      found.push(i)
    }
  }
  return found.sort(function (a, b) { return a - b })
}

const cells = computed(function () {
  const lay = layout.value
  if (!lay) return []
  return indicesIn(lay, scrollTop.value - BUFFER, scrollTop.value + viewH.value + BUFFER).map(function (index) {
    const item = itemAt(index)
    const absent = absentKind(item)
    return {
      index: index,
      item: item,
      id: item ? item.media_id : null,
      x: Math.round(lay.pad + (index % lay.cols) * (lay.colW + lay.gap)),
      y: lay.ys[index],
      w: Math.round(lay.colW),
      h: lay.hs[index],
      absent: absent,
      absentLabel: absent ? absentLabel(item) : '',
    }
  })
})

function mountRoot(el) {
  _rootEl = el
  // iframe の中のキー操作を受けるためにフォーカスを持つ
  el.focus({ preventScroll: true })
}
function focusRoot() {
  if (_rootEl) _rootEl.focus({ preventScroll: true })
}

function mountScroll(el) {
  _scrollEl = el
  if (_resizeObserver) _resizeObserver.disconnect()
  _resizeObserver = new ResizeObserver(function () {
    viewH.value = el.clientHeight
    listW.value = el.clientWidth
    scheduleLoad()
  })
  _resizeObserver.observe(el)
  viewH.value = el.clientHeight
  listW.value = el.clientWidth
  // 一覧の枠は読み込み中の間は画面から外れて作り直される。覚えている位置へ戻す
  if (scrollTop.value > 0) el.scrollTop = scrollTop.value
  restoreViewState()
  scheduleLoad()
}

function onScroll() {
  if (_scrollRaf) return
  _scrollRaf = requestAnimationFrame(function () {
    _scrollRaf = 0
    if (!_scrollEl) return
    scrollTop.value = _scrollEl.scrollTop
    scheduleLoad()
    scheduleSaveViewState()
  })
}

// 見えている範囲（と前後の少し）の中身を <media-provider> に頼む。スクロール中は間引く
let _loadTimer = null
function scheduleLoad() {
  if (!_requestItemRange) return
  clearTimeout(_loadTimer)
  _loadTimer = setTimeout(function () {
    const lay = layout.value
    if (!lay || !_requestItemRange) return
    const visible = indicesIn(lay, scrollTop.value - BUFFER, scrollTop.value + viewH.value + BUFFER)
    if (visible.length === 0) return
    const margin = lay.cols * 4
    _requestItemRange(Math.max(0, visible[0] - margin), Math.min(lay.total - 1, visible[visible.length - 1] + margin))
  }, 80)
}

// いちばん上に見えている番号（位置の保存に使う）
function firstVisibleIndex() {
  const lay = layout.value
  if (!lay) return 0
  const visible = indicesIn(lay, scrollTop.value, scrollTop.value + 1)
  return visible.length > 0 ? visible[0] : 0
}

// ── 選択 ───────────────────────────────────────────────────────
// 選ぶのは 1 枚だけ。右の欄は、選んだ 1 枚のプロンプトを出す（02-reader.js）
const selected = ref(-1)
const selectedItem = computed(function () { return itemAt(selected.value) })
const selectedId = computed(function () { return selectedItem.value ? selectedItem.value.media_id : null })
const selectedAbsent = computed(function () { return absentKind(selectedItem.value) })

// 別の一覧になった（検索・並びを変えた）ら先頭へ。選択は外し、先頭の 1 枚を選び直す（下の watch）
function onNewList() {
  _released.value = false
  selected.value = -1
  if (_restoring) return
  scrollTop.value = 0
  if (_scrollEl) _scrollEl.scrollTop = 0
}

// 画面の状態を戻し終わったか（戻す前に先頭を選ぶと、戻した選択を上書きしてしまう）
const _restoredFlag = ref(false)
// 利用者が Esc で選択を外したか（外した直後に、先頭の 1 枚を選び直さないため）
const _released = ref(false)

// 何も選んでいないときは先頭の 1 枚を選ぶ（開いてすぐ右の欄にプロンプトが出るように）
watch(function () { return [provTotal.value, selected.value, _restoredFlag.value] }, function () {
  if (_restoredFlag.value && !_released.value && selected.value < 0 && provTotal.value > 0) selected.value = 0
})

function selectIndex(index, opts) {
  if (index < 0 || index >= provTotal.value) return
  _released.value = false
  selected.value = index
  if (!opts || opts.reveal !== false) ensureVisible(index)
  scheduleSaveViewState()
}

function ensureVisible(index) {
  const lay = layout.value
  if (!_scrollEl || !lay || index >= lay.total) return
  const top = lay.ys[index] - lay.pad
  const bottom = lay.ys[index] + lay.hs[index] + lay.pad
  if (top < _scrollEl.scrollTop) _scrollEl.scrollTop = Math.max(0, top)
  else if (bottom > _scrollEl.scrollTop + viewH.value) _scrollEl.scrollTop = bottom - viewH.value
}

function onCellClick(cell) {
  // 見えているセルを押したときは、一覧を動かさない（押した場所から画像が逃げないように）
  selectIndex(cell.index, { reveal: false })
  focusRoot()
}
function onCellDblClick(cell) {
  if (!cell.item) return
  selectIndex(cell.index, { reveal: false })
  openDetail()
}
function onCellContextMenu(cell, ev) {
  if (!cell.item) return
  selectIndex(cell.index, { reveal: false })
  api.ui.showContextMenu({ mediaId: cell.item.media_id, x: ev.clientX, y: ev.clientY }).catch(function () {})
}

// 本体のビューアーで開く。前後へ送れるように、読み込み済みの前後の ID も渡す
function openInViewer() {
  const index = selected.value
  const item = itemAt(index)
  if (!item || absentKind(item)) return
  const ids = []
  let cur = 0
  const from = Math.max(0, index - 200)
  const to = Math.min(provTotal.value, index + 200)
  for (let i = from; i < to; i++) {
    const it = itemAt(i)
    if (!it) continue
    if (i === index) cur = ids.length
    ids.push(it.media_id)
  }
  api.media.openViewer(item.media_id, ids, cur).catch(function (e) {
    console.error('[skin-prompt] 開けませんでした:', e)
    showNotice(tr('openFailed'))
  })
}

function onKey(ev) {
  // 入力欄（検索欄）の中のキーは取らない
  const tag = ev.target && ev.target.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || (ev.target && ev.target.isContentEditable)) return
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return
  const total = provTotal.value
  if (total <= 0) return
  const n = cols.value
  const cur = selected.value < 0 ? 0 : selected.value
  const move = function (to) {
    selectIndex(Math.max(0, Math.min(total - 1, to)))
    ev.preventDefault()
  }
  // 選択を外したあとの矢印は、見えている先頭から選び直す
  if (selected.value < 0 && ev.key.indexOf('Arrow') === 0) { move(firstVisibleIndex()); return }
  // 詳細の画面では上下も前後の 1 枚（列が見えていないので）
  const vertical = detail.open ? 1 : n
  switch (ev.key) {
    case 'ArrowRight': move(cur + 1); break
    case 'ArrowLeft': move(cur - 1); break
    case 'ArrowDown': if (cur + vertical < total) move(cur + vertical); else ev.preventDefault(); break
    case 'ArrowUp': if (cur - vertical >= 0) move(cur - vertical); else ev.preventDefault(); break
    case 'Home': if (!detail.open) move(0); break
    case 'End': if (!detail.open) move(total - 1); break
    case 'Enter':
      if (selected.value >= 0) {
        if (detail.open) openInViewer()
        else openDetail()
        ev.preventDefault()
      }
      break
    case 'Escape':
      if (detail.open) { closeDetail(); ev.preventDefault() }
      else if (selected.value >= 0) { _released.value = true; selected.value = -1 }
      break
  }
}

// ── 画面の状態をタブに預ける（起動し直したとき・保存したビューから開いたときに戻す） ──
let _saveTimer = null
let _restoring = false
let _restored = false

function scheduleSaveViewState() {
  if (!_restored) return
  clearTimeout(_saveTimer)
  _saveTimer = setTimeout(function () {
    api.tab.setViewState({ v: 1, top: firstVisibleIndex(), sel: selected.value }).catch(function () {})
  }, 600)
}

function restoreViewState() {
  if (_restored || _restoring) return
  _restoring = true
  _colsLoaded.then(function () { return api.tab.getViewState() }).then(function (saved) {
    // 版が違う・形が違う値、もう無い位置は捨てる
    if (!saved || saved.v !== 1) return
    const lay = layout.value
    if (typeof saved.top === 'number' && saved.top > 0 && lay && saved.top < lay.total && _scrollEl) {
      _scrollEl.scrollTop = Math.max(0, lay.ys[saved.top] - lay.pad)
      scrollTop.value = _scrollEl.scrollTop
    }
    if (typeof saved.sel === 'number' && saved.sel >= 0 && saved.sel < provTotal.value) selected.value = saved.sel
  }).catch(function () {}).then(function () {
    _restoring = false
    _restored = true
    _restoredFlag.value = true
    scheduleLoad()
  })
}
