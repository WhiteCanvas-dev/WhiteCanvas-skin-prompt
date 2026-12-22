// ── 表示用の小さな関数 ─────────────────────────────────────────
// t() は Skin 自身の翻訳（locales/*.json）。テンプレートではコアが同じ t を渡している

function tr(key, params) { return api.i18n.t('promptview.' + key, params) }

// 設定の数値を範囲に収める（数値の欄は範囲の外も打てるので、ここで丸める）
function clampSetting(raw, min, max, fallback) {
  const n = Number(raw)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

// サムネイルが作り直されたら URL を変えて読み直させる
const _thumbVersions = reactive(new Map())
api.events.onThumbGenerated(function (mediaId) {
  _thumbVersions.set(mediaId, (_thumbVersions.get(mediaId) ?? 0) + 1)
}).catch(function () {})
function thumbSrc(mediaId) {
  return 'http://thumb.localhost/media/' + mediaId + '?v=' + (_thumbVersions.get(mediaId) ?? 0)
}

function formatBytes(n) {
  if (typeof n !== 'number' || n <= 0) return ''
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let v = n
  let u = 0
  while (v >= 1024 && u < units.length - 1) { v /= 1024; u++ }
  return (u === 0 ? String(v) : v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)) + ' ' + units[u]
}

// 不在の理由（デフォルト表示と同じ優先順）
function absentKind(item) {
  if (!item) return null
  if (item.presence_status === 'unmounted') return 'unmounted'
  if (item.presence_status === 'absent') return 'file'
  if (item.presence_status === 'source_removed') return 'sourceRemoved'
  return null
}
function absentLabel(item) {
  const kind = absentKind(item)
  return kind ? tr('absent.' + kind) : ''
}

// 画面の下に少しの間だけ出す知らせ（コピーできなかった等）
const notice = ref('')
let _noticeTimer = null
function showNotice(text) {
  notice.value = text
  clearTimeout(_noticeTimer)
  _noticeTimer = setTimeout(function () { notice.value = '' }, 3200)
}

// ── <media-provider> とのつなぎ ─────────────────────────────────
// 一覧はタブの検索・並び・左パネルの絞り込みに従う <media-provider> から受け取る（manifest の mediaFilter で画像だけ）。
// スロットの値はテンプレートの外から見えないので、スロットの中の要素の vnode フックで受け取って覚える
const provItems = ref([])
const provTotal = ref(0)
// 一覧が入れ替わった・件数が変わったことを配置の計算に伝える
const provTick = ref(0)
let _requestItemRange = null
let _headId = null

function bindProvider(items, totalCount, requestItemRange) {
  _requestItemRange = requestItemRange
  if (provItems.value !== items) {
    // 一覧が丸ごと入れ替わった（検索・並びの変更、ライブラリの更新）。先頭が変わっていれば別の一覧として先頭に戻し、
    // 同じなら位置を保つ（取り込みの知らせのたびに先頭へ飛ばないように）
    const head = items && items[0] ? items[0].media_id : null
    const isNewList = head !== _headId
    _headId = head
    provItems.value = items
    provTotal.value = totalCount
    if (isNewList) onNewList()
    provTick.value++
  }
  if (provTotal.value !== totalCount) {
    provTotal.value = totalCount
    provTick.value++
  }
  scheduleLoad()
}

function itemAt(index) {
  const arr = provItems.value
  return arr && index >= 0 && index < arr.length ? arr[index] : null
}
