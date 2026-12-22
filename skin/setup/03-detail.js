// ── 詳細の画面（同じタブの中。左に大きな画像・右は同じ欄） ──────
// 一覧の上に重ねて出す。一覧は下に残して、前後へ送るたびに選択の位置へ付いてこさせる（閉じたとき、見ていた画像の所に戻る）

const detail = reactive({ open: false })

// ページの履歴（戻る / 進む）。この口が無い本体でも動かす（Alt+← が効かないだけ）
const _navApi = api.nav && typeof api.nav.push === 'function' ? api.nav : null
// 開くときに履歴に積んだか（積んでいれば、閉じるときは「戻る」で閉じる）
let _navPushed = false

function openDetail() {
  if (selected.value < 0 || detail.open) return
  detail.open = true
  if (_navApi) {
    _navApi.push({ v: 1, detail: true }).then(function () { _navPushed = true }).catch(function () {})
  }
  focusRoot()
}

function closeDetail() {
  if (!detail.open) return
  detail.open = false
  // 一覧を、見ていた画像の所へ
  ensureVisible(selected.value)
  if (_navApi && _navPushed) {
    _navPushed = false
    _navApi.back().catch(function () {})
  }
  focusRoot()
}

// 利用者が戻る / 進む（Alt+← / Alt+→・マウスのボタン）を押した
if (_navApi) {
  _navApi.onChange(function (state) {
    const open = !!(state && state.v === 1 && state.detail)
    if (open === detail.open) return
    if (open && selected.value < 0) return
    detail.open = open
    // 進むで開き直したときは、もう 1 つ先に積まない。閉じるときは「戻る」で閉じる
    _navPushed = open
    if (!open) ensureVisible(selected.value)
  }).catch(function () {})
}

function stepDetail(dir) {
  selectIndex(selected.value + dir)
  focusRoot()
}

const detailPosition = computed(function () {
  return selected.value >= 0 ? tr('detail.position', { index: selected.value + 1, total: provTotal.value }) : ''
})

// ── 元の画像 ───────────────────────────────────────────────────
// 本体のビューアーと同じく ?size=full で元のファイルを出す（書庫の中の画像も本体が取り出して返す。
// 256MB を超える画像だけは本体が L サイズで代える）。生成した画像の細部を見る画面なので、縮小版にはしない。
// 元のファイルは NAS などで読み終わるまで時間がかかることがあるので、読み終わるまでは一覧のサムネイルを
// 下に引き伸ばして出しておき、読めたら上に重ねる（読み込み中に何も出ない・大きさが跳ねる、を避ける）
function fullSrc(mediaId) {
  return 'http://thumb.localhost/media/' + mediaId + '?size=full&v=' + (_thumbVersions.get(mediaId) ?? 0)
}

const detailSrc = computed(function () {
  const id = selectedId.value
  return id && !selectedAbsent.value ? fullSrc(id) : ''
})
const detailThumbSrc = computed(function () {
  const id = selectedId.value
  return id ? thumbSrc(id) : ''
})

// 元の画像を読み終えた ID（その画像を出している間だけ意味を持つ）
const fullLoadedId = ref('')
function onFullLoad(mediaId) { fullLoadedId.value = mediaId }

// 前後に送ったときに待たないよう、隣の 1 枚ずつを先に読んでおく（読んだものはブラウザのキャッシュから出る）
const _preloaded = new Set()
function preloadAround() {
  if (!detail.open || selected.value < 0) return
  for (const d of [1, -1]) {
    const it = itemAt(selected.value + d)
    // ファイルが無い・つながっていないものは読みに行かない
    if (!it || absentKind(it)) continue
    const src = fullSrc(it.media_id)
    if (_preloaded.has(src)) continue
    _preloaded.add(src)
    // 覚えすぎない（古いものから捨てる。捨ててもキャッシュに残っていればすぐ出る）
    if (_preloaded.size > 60) _preloaded.delete(_preloaded.values().next().value)
    const img = new Image()
    img.decoding = 'async'
    img.src = src
  }
}
watch([selectedId, function () { return detail.open }], preloadAround)

// 一覧が空になった・別の一覧になって選択が外れたら、詳細の画面を閉じる
watch(function () { return provTotal.value }, function (n) { if (n === 0 && detail.open) closeDetail() })
