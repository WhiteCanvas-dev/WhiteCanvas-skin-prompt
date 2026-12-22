// ── 右の欄（選んだ 1 枚のプロンプトと生成の情報） ───────────────
// 値は api.media.getAiMeta（AI Meta の Extension が取り込んだもの）から読む。選ぶたびに読むので、
// 続けて送っても待たされないように、読んだものは覚えておき、古い返事は捨てる

const READER_W_MIN = 280
const READER_W_MAX = 720
const READER_W_DEFAULT = 420
const PROMPT_FONT_MIN = 12
const PROMPT_FONT_MAX = 22
const PROMPT_FONT_DEFAULT = 14
// 覚えておく件数（プロンプトの本文は長いので、際限なくは持たない）
const META_CACHE_MAX = 300
// 続けて送っている間は読みに行かない（止まった所だけ読む）
const READ_DELAY_MS = 40
// 「読み込み中」を出すまでの待ち（すぐ返るときにちらつかせない）
const LOADING_DELAY_MS = 180

const showNegative = computed(function () { return skinSettings.show_negative !== false })
const showParams = computed(function () { return skinSettings.show_params !== false })
// スキンの根に渡す CSS 変数（右の欄の幅・プロンプトの文字の大きさ）
const rootStyle = computed(function () {
  return {
    '--pv-reader-w': Math.round(clampSetting(skinSettings.panel_width, READER_W_MIN, READER_W_MAX, READER_W_DEFAULT)) + 'px',
    '--pv-prompt-size': clampSetting(skinSettings.prompt_font_size, PROMPT_FONT_MIN, PROMPT_FONT_MAX, PROMPT_FONT_DEFAULT) + 'px',
  }
})

// mediaId → { meta, details }。Map は入れた順に並ぶので、古いものから捨てる
const _metaCache = new Map()
const reader = reactive({ mediaId: null, loading: false, failed: false, meta: null, details: null })
let _readTimer = null
let _loadingTimer = null
let _readSeq = 0

function showCached(id, entry) {
  reader.mediaId = id
  reader.meta = entry.meta
  reader.details = entry.details
  reader.loading = false
  reader.failed = false
}

function loadReader(id) {
  clearTimeout(_readTimer)
  clearTimeout(_loadingTimer)
  const seq = ++_readSeq
  if (!id) {
    reader.mediaId = null
    reader.meta = null
    reader.details = null
    reader.loading = false
    reader.failed = false
    return
  }
  const cached = _metaCache.get(id)
  if (cached) { showCached(id, cached); return }
  // 前の画像のプロンプトを、別の画像の名前の下に出したままにしない
  reader.mediaId = id
  reader.meta = null
  reader.details = null
  reader.failed = false
  reader.loading = false
  _loadingTimer = setTimeout(function () { if (seq === _readSeq) reader.loading = true }, LOADING_DELAY_MS)
  _readTimer = setTimeout(function () {
    Promise.all([
      api.media.getAiMeta(id),
      // 大きさ（バイト数）は一覧の項目に無いので、あわせて読む。読めなくてもプロンプトは出す
      api.media.getDetails([id]).catch(function () { return [] }),
    ]).then(function (res) {
      const entry = { meta: res[0] || null, details: (res[1] && res[1][0]) || null }
      _metaCache.set(id, entry)
      if (_metaCache.size > META_CACHE_MAX) _metaCache.delete(_metaCache.keys().next().value)
      if (seq !== _readSeq) return
      clearTimeout(_loadingTimer)
      showCached(id, entry)
    }).catch(function (e) {
      console.error('[skin-prompt] 生成の情報を読めませんでした:', e)
      if (seq !== _readSeq) return
      clearTimeout(_loadingTimer)
      reader.loading = false
      reader.failed = true
    })
  }, READ_DELAY_MS)
}

watch(selectedId, function (id) { loadReader(id) }, { immediate: true })

// ライブラリが変わった（読み直し・取り込み）ら、覚えた分を捨てて今の 1 枚を読み直す。続けて届くので間引く
let _libTimer = null
api.events.onLibraryChanged(function () {
  clearTimeout(_libTimer)
  _libTimer = setTimeout(function () {
    _metaCache.clear()
    if (selectedId.value) loadReader(selectedId.value)
  }, 1500)
}).catch(function () {})

// ── プロンプトの塊 ─────────────────────────────────────────────
// デフォルト表示の右パネル（AI Meta）と同じ分け方で、「,」で区切った塊ごとにバッジにする。
// 色も同じ決まり: <lora:…> などを含む塊、( ) の重み付けの塊（「,」をまたぐ括弧の中も含む）、
// \( \) のようにエスケープした括弧だけを含む塊（キャラクター名の一部など）。
// 塊の文字は変えない（押すとその塊だけをコピーする）

// 塊の中の、エスケープされていない ( ) の数を数える（\ の直後の 1 文字は飛ばす）
function countParens(tag) {
  let opens = 0
  let closes = 0
  for (let i = 0; i < tag.length; i++) {
    if (tag[i] === '\\') { i++; continue }
    if (tag[i] === '(') opens++
    else if (tag[i] === ')') closes++
  }
  return { opens: opens, closes: closes }
}

// 重み付けの塊を、括弧・重み（:1.2）・それ以外に分ける。括弧と重みは薄く出す
function weightedParts(tag) {
  const out = []
  let buf = ''
  const flush = function () { if (buf) { out.push({ text: buf, mark: '' }); buf = '' } }
  let i = 0
  while (i < tag.length) {
    const ch = tag[i]
    if (ch === '\\' && (tag[i + 1] === '(' || tag[i + 1] === ')')) {
      buf += ch + tag[i + 1]
      i += 2
      continue
    }
    if (ch === ':') {
      const m = tag.slice(i).match(/^:[\d.]+/)
      const after = m ? tag.slice(i + m[0].length) : null
      // 直後が終わり、または ")" だけなら重みとみなす（"a:b" のような普通のコロンは素通し）
      if (m && (after === '' || /^\)+$/.test(after))) {
        flush()
        out.push({ text: m[0], mark: 'weight' })
        i += m[0].length
        continue
      }
    }
    if (ch === '(' || ch === ')') {
      flush()
      out.push({ text: ch, mark: 'bracket' })
      i++
      continue
    }
    buf += ch
    i++
  }
  flush()
  return out
}

// <lora:名前:0.8> の末尾の重みだけを分ける
function loraParts(tag) {
  const m = tag.match(/^(.*)(:[\d.]+)(>)$/)
  if (!m) return [{ text: tag, mark: '' }]
  return [{ text: m[1], mark: '' }, { text: m[2], mark: 'weight' }, { text: m[3], mark: '' }]
}

function splitTags(text) {
  if (!text) return []
  const tags = text.split(',').map(function (s) { return s.trim() }).filter(function (s) { return s.length > 0 })
  let depth = 0
  return tags.map(function (tag, i) {
    let kind = ''
    if (tag.indexOf('<') !== -1) {
      kind = 'lora'
    } else {
      const c = countParens(tag)
      const weighted = depth > 0 || c.opens > 0
      depth = Math.max(0, depth + c.opens - c.closes)
      if (weighted) kind = 'weighted'
      else if (/\\[()]/.test(tag)) kind = 'escaped'
      else if (tag === 'BREAK') kind = 'break'
    }
    const parts = kind === 'lora' ? loraParts(tag)
      : kind === 'weighted' ? weightedParts(tag)
      : [{ text: tag, mark: '' }]
    return { key: i, tag: tag, kind: kind, parts: parts }
  })
}

// 保存してある一覧（JSON の配列の文字列）を読む。形が違えば空
function parseNets(json, kind) {
  if (!json) return []
  let arr
  try { arr = JSON.parse(json) } catch (_e) { return [] }
  if (!Array.isArray(arr)) return []
  const out = []
  for (const v of arr) {
    if (typeof v === 'string') out.push({ kind: kind, name: v, weight: null })
    else if (v && typeof v.name === 'string') out.push({ kind: kind, name: v.name, weight: typeof v.weight === 'number' ? v.weight : null })
  }
  return out
}

// ファイルの更新日時（年月日と時分。秒までは要らない）。読めない値は空
function formatDateTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  return d.toLocaleString(api.i18n.locale === 'en' ? 'en-US' : 'ja-JP', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function hasValue(v) { return v !== null && v !== undefined && v !== '' }

// 右の欄に出す形にまとめる（テンプレートはこれを並べるだけ）
const view = computed(function () {
  const item = selectedItem.value
  const meta = reader.mediaId === selectedId.value ? reader.meta : null
  const details = reader.mediaId === selectedId.value ? reader.details : null
  const out = {
    hasMeta: !!meta,
    size: item && item.width && item.height ? item.width + ' × ' + item.height : '',
    fileSize: details ? formatBytes(details.fileSize) : '',
    mtime: details ? formatDateTime(details.mtime) : '',
    generator: meta && meta.generator && meta.generator !== 'unknown' ? meta.generator : '',
    positive: [], negative: [], params: [], loras: [],
    positiveText: '', negativeText: '',
    model: '', modelHash: '', tiles: [], details: [],
  }
  if (!meta) return out
  out.positive = splitTags(meta.positivePrompt)
  out.negative = splitTags(meta.negativePrompt)
  out.positiveText = meta.positivePrompt || ''
  out.negativeText = meta.negativePrompt || ''
  const params = []
  const add = function (key, value, action) {
    if (hasValue(value)) params.push({ key: key, label: tr('param.' + key), value: String(value), action: action || null })
  }
  add('model', meta.modelName, 'model')
  add('modelHash', meta.modelHash)
  add('sampler', meta.sampler)
  add('steps', meta.steps)
  add('cfg', meta.cfgScale)
  add('seed', meta.seed, 'seed')
  add('clipSkip', meta.clipSkip)
  // 生成したときの大きさ。高画質化（Hires）のあとは、ファイルの大きさと違う
  if (meta.width && meta.height) add('genSize', meta.width + ' × ' + meta.height)
  if (hasValue(meta.hiresUpscaler) || hasValue(meta.hiresUpscale)) {
    const parts = []
    if (hasValue(meta.hiresUpscaler)) parts.push(meta.hiresUpscaler)
    if (hasValue(meta.hiresUpscale)) parts.push('×' + meta.hiresUpscale)
    if (hasValue(meta.hiresSteps)) parts.push(tr('param.hiresSteps', { steps: meta.hiresSteps }))
    if (hasValue(meta.hiresDenoising)) parts.push(tr('param.hiresDenoising', { value: meta.hiresDenoising }))
    add('hires', parts.join(' / '))
  }
  out.params = params
  // 要点の帯: モデル名を見出しに、数値（Steps・CFG・Seed・Clip skip）はタイルに、残りは下の小さな行に分ける
  const byKey = {}
  for (const p of params) byKey[p.key] = p
  out.model = byKey.model ? byKey.model.value : ''
  out.modelHash = byKey.modelHash ? byKey.modelHash.value : ''
  out.tiles = ['steps', 'cfg', 'seed', 'clipSkip'].filter(function (k) { return byKey[k] }).map(function (k) { return byKey[k] })
  out.details = ['sampler', 'genSize', 'hires'].filter(function (k) { return byKey[k] }).map(function (k) { return byKey[k] })
  // LoRA の重みは横棒でも見せる（1.5 で満杯。マイナスの重みも長さは絶対値で）
  out.loras = parseNets(meta.loraList, 'LoRA').concat(parseNets(meta.embeddingList, 'Embedding')).map(function (l) {
    return Object.assign({}, l, { bar: l.weight === null ? 0 : Math.min(100, Math.round(Math.abs(l.weight) / 1.5 * 100)) })
  })
  return out
})

// ── プロンプトの出し方（塊 / 元の文字） ─────────────────────────
// デフォルト表示の右パネルの「Structured Data / Source Text」と同じく、プロンプトとネガティブをまとめて切り替える。
// 選んだほうは api.storage に覚える（どのタブでも同じ・起動し直しても残る）
const PROMPT_MODE_KEY = 'prompt_mode'
const promptMode = ref('tags')
api.storage.get(PROMPT_MODE_KEY).then(function (v) {
  if (v === 'tags' || v === 'text') promptMode.value = v
}).catch(function () {})

function setPromptMode(mode) {
  if (mode !== 'tags' && mode !== 'text') return
  if (mode !== promptMode.value) {
    promptMode.value = mode
    api.storage.set(PROMPT_MODE_KEY, mode).catch(function (e) { console.error('[skin-prompt] 表示の切り替えを保存できませんでした:', e) })
  }
  focusRoot()
}

// ── コピー ─────────────────────────────────────────────────────
// A1111 の「PNG Info」と同じ並びの文字にする（そのまま生成ツールのプロンプト欄に貼ると、設定ごと読み込める）
function allText(meta) {
  const lines = []
  if (meta.positivePrompt) lines.push(meta.positivePrompt)
  if (meta.negativePrompt) lines.push('Negative prompt: ' + meta.negativePrompt)
  const p = []
  if (hasValue(meta.steps)) p.push('Steps: ' + meta.steps)
  if (hasValue(meta.sampler)) p.push('Sampler: ' + meta.sampler)
  if (hasValue(meta.cfgScale)) p.push('CFG scale: ' + meta.cfgScale)
  if (hasValue(meta.seed)) p.push('Seed: ' + meta.seed)
  if (meta.width && meta.height) p.push('Size: ' + meta.width + 'x' + meta.height)
  if (hasValue(meta.modelHash)) p.push('Model hash: ' + meta.modelHash)
  if (hasValue(meta.modelName)) p.push('Model: ' + meta.modelName)
  if (hasValue(meta.clipSkip)) p.push('Clip skip: ' + meta.clipSkip)
  if (hasValue(meta.hiresDenoising)) p.push('Denoising strength: ' + meta.hiresDenoising)
  if (hasValue(meta.hiresUpscale)) p.push('Hires upscale: ' + meta.hiresUpscale)
  if (hasValue(meta.hiresSteps)) p.push('Hires steps: ' + meta.hiresSteps)
  if (hasValue(meta.hiresUpscaler)) p.push('Hires upscaler: ' + meta.hiresUpscaler)
  if (p.length > 0) lines.push(p.join(', '))
  return lines.join('\n')
}

// どのボタンでコピーしたか（ボタンの文字を少しの間「コピーしました」に変える）
const copied = ref('')
let _copiedTimer = null

function copy(what) {
  const meta = reader.mediaId === selectedId.value ? reader.meta : null
  if (!meta) return
  const text = what === 'positive' ? meta.positivePrompt
    : what === 'negative' ? meta.negativePrompt
    : what === 'seed' ? (hasValue(meta.seed) ? String(meta.seed) : '')
    : allText(meta)
  if (!text) return
  // Skin の iframe からは直接クリップボードに書けないので、本体に頼む
  api.clipboard.writeText(text).then(function () {
    copied.value = what
    clearTimeout(_copiedTimer)
    _copiedTimer = setTimeout(function () { copied.value = '' }, 1600)
  }).catch(function (e) {
    console.error('[skin-prompt] コピーできませんでした:', e)
    showNotice(tr('copyFailed'))
  })
  focusRoot()
}

// 選ぶ画像が変わったら、「コピーしました」を消す（別の画像のボタンに残さない）
// 塊を押すと、その塊だけをコピーする（デフォルト表示の右パネルと同じ）
function copyTag(where, tag) {
  api.clipboard.writeText(tag.tag).then(function () {
    copied.value = 'tag:' + where + ':' + tag.key
    clearTimeout(_copiedTimer)
    _copiedTimer = setTimeout(function () { copied.value = '' }, 1200)
  }).catch(function (e) {
    console.error('[skin-prompt] コピーできませんでした:', e)
    showNotice(tr('copyFailed'))
  })
  focusRoot()
}

watch(selectedId, function () { copied.value = '' })

// モデル名を押したら、同じモデルの画像に絞り込む（検索の model: と同じ。空白は %20 で書く。ピルの名前は検索欄に打ったときと同じ形）
function filterByModel() {
  const meta = reader.mediaId === selectedId.value ? reader.meta : null
  if (!meta || !meta.modelName) return
  const name = String(meta.modelName)
  api.search.addFilter({ label: 'model: ' + name, value: 'model:' + name.replace(/ /g, '%20') }).catch(function (e) {
    console.error('[skin-prompt] 絞り込めませんでした:', e)
  })
  focusRoot()
}
