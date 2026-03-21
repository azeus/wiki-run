'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import Footer from '@/components/Footer'

// ── Constants ────────────────────────────────────────────────────
const C = {
  bg:    '#F5F2EA', ground: '#CABFAA', player: '#3E2A1E', obs: '#3E2A1E',
  dim:   '#9A8878', text:   '#5A4030', link:   '#A85D3C', notif: '#A85D3C',
}
const CW = 800, CH = 300
const GROUND_Y   = CH * 0.72
const SCALE      = 0.5
const PX         = 80
const PW         = Math.round(88 * SCALE)   // 44
const PH         = Math.round(94 * SCALE)   // 47
const JUMP_V     = -13
const GRAV       = 0.6
const BASE_SPD   = 4.2
const LIVES      = 3
const INV_FRAMES = 90   // invincibility after a hit

// Sprite source coords (public/images/sprite.png)
const TREX_RUN1 = 1514, TREX_RUN2 = 1602, TREX_JUMP = 1338
const TREX_Y = 0, TREX_W = 88, TREX_H = 94
const GROUND_SY = 104, GROUND_SH = 18

const CACTUS_TYPES = [
  { sx: 446, sy: 2, sw: 34,  sh: 70  },
  { sx: 446, sy: 2, sw: 68,  sh: 70  },
  { sx: 548, sy: 2, sw: 34,  sh: 70  },
  { sx: 548, sy: 2, sw: 68,  sh: 70  },
  { sx: 652, sy: 2, sw: 49,  sh: 100 },
  { sx: 652, sy: 2, sw: 98,  sh: 100 },
] as const

// ── Types ────────────────────────────────────────────────────────
type ArticleWord = { text: string; isLink: boolean; linkTo: string | null; idx: number }
type Obs = {
  id: number; x: number; w: number; h: number
  sx: number; sy: number; sw: number; sh: number
  token: ArticleWord; scored: boolean; revealed: boolean
}
type Cloud = { x: number; y: number; w: number; speed: number }
type Phase = 'idle' | 'loading' | 'playing' | 'dead'
type Notif    = { text: string; color: string; ttl: number }
type BigNotif = { title: string; sub: string; ttl: number; maxTtl: number }

// ── Draw helpers ─────────────────────────────────────────────────
function drawDino(
  ctx: CanvasRenderingContext2D,
  sprite: HTMLImageElement | null,
  x: number, y: number,
  frame: number, jumping: boolean, inv: number,
) {
  if (inv > 0 && Math.floor(inv / 5) % 2 === 0) return  // blink during invincibility
  if (sprite) {
    const sx = jumping ? TREX_JUMP : (Math.floor(frame / 6) % 2 === 0 ? TREX_RUN1 : TREX_RUN2)
    ctx.drawImage(sprite, sx, TREX_Y, TREX_W, TREX_H, x, y, PW, PH)
  } else {
    ctx.fillStyle = C.player
    ctx.fillRect(x + 10, y, 14, 12)
    ctx.fillRect(x, y + 10, 18, 16)
  }
}

function drawCactus(ctx: CanvasRenderingContext2D, sprite: HTMLImageElement | null, obs: Obs) {
  const dy = GROUND_Y - obs.h
  if (sprite) {
    ctx.drawImage(sprite, obs.sx, obs.sy, obs.sw, obs.sh, obs.x, dy, obs.w, obs.h)
  } else {
    ctx.fillStyle = C.obs
    ctx.fillRect(obs.x + obs.w / 2 - 4, dy, 8, obs.h)
  }
}

function drawCloud(ctx: CanvasRenderingContext2D, x: number, y: number, w: number) {
  ctx.fillStyle = 'rgba(202,191,170,0.45)'
  const h = w * 0.38
  ctx.beginPath()
  ctx.ellipse(x + w * 0.25, y + h * 0.7,  w * 0.25, h * 0.55, 0, 0, Math.PI * 2)
  ctx.ellipse(x + w * 0.52, y + h * 0.42, w * 0.28, h * 0.72, 0, 0, Math.PI * 2)
  ctx.ellipse(x + w * 0.78, y + h * 0.7,  w * 0.22, h * 0.5,  0, 0, Math.PI * 2)
  ctx.fill()
}

function makeInitialClouds(): Cloud[] {
  return Array.from({ length: 6 }, (_, i) => ({
    x:     (i / 5) * CW + Math.random() * 60,
    y:     12 + Math.random() * 52,
    w:     70 + Math.random() * 60,
    speed: 0.35 + Math.random() * 0.35,
  }))
}

// ── Wikipedia API (via proxy) ─────────────────────────────────────
function timedFetch(url: string, ms = 12000): Promise<Response> {
  const ctrl = new AbortController()
  const id   = setTimeout(() => ctrl.abort(), ms)
  return fetch(url, { signal: ctrl.signal }).finally(() => clearTimeout(id))
}

async function randomTitles(): Promise<string[]> {
  const r = await timedFetch(`/api/wiki?action=query&list=random&rnnamespace=0&rnlimit=5&_=${Date.now()}`)
  const d = await r.json()
  return (d.query.random as { title: string }[]).map((a: { title: string }) => a.title)
}

function parseWords(html: string): ArticleWord[] {
  const doc  = new DOMParser().parseFromString(html, 'text/html')
  const body = doc.querySelector('.mw-parser-output') ?? doc.body
  const words: ArticleWord[] = []
  let idx = 0

  function walk(node: Node, inLink: boolean, linkTarget: string | null) {
    if (node.nodeType === Node.TEXT_NODE) {
      for (const w of (node.textContent ?? '').split(/\s+/)) {
        const clean = w.replace(/[^a-zA-Z'\u2019]/g, '').trim()
        if (clean.length >= 2) words.push({ text: clean, isLink: inLink, linkTo: linkTarget, idx: idx++ })
      }
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as Element
      if (['STYLE','SCRIPT','SUP','TABLE','UL','OL','FIGURE'].includes(el.tagName)) return
      if (el.tagName === 'A') {
        const href = el.getAttribute('href') ?? ''
        const ok   = href.startsWith('/wiki/') && !href.includes(':')
        const tgt  = ok ? decodeURIComponent(href.slice(6)).replace(/_/g, ' ') : null
        for (const c of Array.from(el.childNodes)) walk(c, ok, tgt)
      } else {
        for (const c of Array.from(el.childNodes)) walk(c, inLink, linkTarget)
      }
    }
  }

  for (const p of Array.from(body.querySelectorAll('p')))
    for (const c of Array.from(p.childNodes)) walk(c, false, null)

  return words
}

async function fetchArticle(title: string): Promise<{ title: string; words: ArticleWord[] }> {
  const r = await timedFetch(
    `/api/wiki?action=parse&page=${encodeURIComponent(title)}&prop=text&section=0&redirects=1`
  )
  const d = await r.json()
  const html: string = d.parse?.text?.['*'] ?? ''
  if (!html) return { title, words: [] }
  return { title: d.parse.title ?? title, words: parseWords(html) }
}

async function loadGoodArticle(): Promise<{ title: string; words: ArticleWord[] }> {
  let candidates: string[] = []
  try { candidates = await randomTitles() } catch {}
  for (const title of candidates) {
    try {
      const r = await fetchArticle(title)
      if (r.words.length >= 20 && r.words.filter(w => w.isLink).length >= 3) return r
    } catch {}
  }
  for (const fb of ['Science', 'History', 'Mathematics', 'Philosophy']) {
    try {
      const r = await fetchArticle(fb)
      if (r.words.length >= 10) return r
    } catch {}
  }
  return { title: 'Wikipedia', words: [] }
}

// ── Component ─────────────────────────────────────────────────────
export default function WikiRollPage() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const animRef   = useRef<number>()
  const spriteRef = useRef<HTMLImageElement | null>(null)

  useEffect(() => {
    const img = new Image()
    img.onload = () => { spriteRef.current = img }
    img.src = '/images/sprite.png'
  }, [])

  const G = useRef({
    phase:       'idle' as Phase,
    py:          GROUND_Y - PH,
    vy:          0,
    grounded:    true,
    obs:         [] as Obs[],
    score:       0,
    lives:       LIVES,
    invincible:  0,
    combo:       0,
    maxCombo:    0,
    depth:       0,
    articles:    [] as string[],
    article:     '',
    words:       [] as ArticleWord[],
    wordIdx:     0,
    loadingNext: false,
    nextSpawnIn: 300,
    frame:       0,
    speed:       BASE_SPD,
    nextId:      0,
    groundX:     0,
    clouds:      makeInitialClouds(),
    notif:       null as Notif | null,
    bigNotif:    null as BigNotif | null,
  })

  const [phase,          setPhase]          = useState<Phase>('idle')
  const [score,          setScore]          = useState(0)
  const [lives,          setLives]          = useState(LIVES)
  const [combo,          setCombo]          = useState(0)
  const [visited,        setVisited]        = useState<string[]>([])
  const [currentArticle, setCurrentArticle] = useState('')
  const [articleWords,   setArticleWords]   = useState<ArticleWord[]>([])
  const [highlighted,    setHighlighted]    = useState<Set<number>>(new Set())
  const [spawnIdx,       setSpawnIdx]       = useState(-1)
  const [highScore,      setHighScore]      = useState(0)
  const [bestChain,      setBestChain]      = useState(0)

  // Load persisted scores
  useEffect(() => {
    setHighScore(parseInt(localStorage.getItem('wikiroll-hs') ?? '0'))
    setBestChain(parseInt(localStorage.getItem('wikiroll-bc') ?? '0'))
  }, [])

  // Auto-scroll article panel to incoming word
  useEffect(() => {
    if (spawnIdx < 0) return
    document.getElementById(`aw-${spawnIdx}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [spawnIdx])

  // ── Draw ──────────────────────────────────────────────────────
  const draw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx    = canvas.getContext('2d')!
    const g      = G.current
    const sprite = spriteRef.current

    ctx.fillStyle = C.bg
    ctx.fillRect(0, 0, CW, CH)

    // Clouds
    for (const cl of g.clouds) drawCloud(ctx, cl.x, cl.y, cl.w)

    // Ground fill
    ctx.fillStyle = C.ground
    ctx.fillRect(0, GROUND_Y, CW, CH - GROUND_Y)

    // Scrolling ground strip
    if (sprite) {
      const gx = -(g.groundX % 2404)
      ctx.drawImage(sprite, 0, GROUND_SY, 2404, GROUND_SH, gx, GROUND_Y - GROUND_SH + 4, 2404, GROUND_SH)
      if (gx + 2404 < CW)
        ctx.drawImage(sprite, 0, GROUND_SY, 2404, GROUND_SH, gx + 2404, GROUND_Y - GROUND_SH + 4, 2404, GROUND_SH)
    } else {
      ctx.strokeStyle = '#B8AA96'; ctx.lineWidth = 1
      ctx.beginPath(); ctx.moveTo(0, GROUND_Y); ctx.lineTo(CW, GROUND_Y); ctx.stroke()
    }

    // Dino
    drawDino(ctx, sprite, PX, g.py, g.frame, !g.grounded, g.invincible)

    // Cacti + labels
    ctx.textAlign = 'center'
    for (const obs of g.obs) {
      drawCactus(ctx, sprite, obs)
      ctx.fillStyle = C.text
      ctx.font = '12px "Jost", sans-serif'
      const label = obs.token.text.length > 16 ? obs.token.text.slice(0, 16) + '…' : obs.token.text
      ctx.fillText(label, obs.x + obs.w / 2, GROUND_Y + 18)
    }

    // Big notif — article title on entry
    if (g.bigNotif && g.bigNotif.ttl > 0) {
      const fade = g.bigNotif.ttl > g.bigNotif.maxTtl * 0.75
        ? 1
        : g.bigNotif.ttl / (g.bigNotif.maxTtl * 0.75)
      ctx.globalAlpha = fade
      ctx.textAlign = 'center'
      ctx.font = 'italic 300 22px "Playfair Display", serif'
      ctx.fillStyle = C.link
      ctx.fillText(
        g.bigNotif.title.length > 38 ? g.bigNotif.title.slice(0, 38) + '…' : g.bigNotif.title,
        CW / 2, CH / 2 - 10,
      )
      ctx.font = '400 10px "Jost", sans-serif'
      ctx.fillStyle = C.dim
      ctx.fillText(
        g.bigNotif.sub.length > 55 ? g.bigNotif.sub.slice(0, 55) + '…' : g.bigNotif.sub,
        CW / 2, CH / 2 + 10,
      )
      ctx.globalAlpha = 1
      g.bigNotif.ttl--
    }

    // Small notif (top center)
    if (g.notif && g.notif.ttl > 0) {
      ctx.globalAlpha = Math.min(1, g.notif.ttl / 25)
      ctx.textAlign = 'center'
      ctx.font = '500 11px "Jost", sans-serif'
      ctx.fillStyle = g.notif.color
      ctx.fillText(g.notif.text, CW / 2, 22)
      ctx.globalAlpha = 1
      g.notif.ttl--
    }

    // HUD — score
    ctx.globalAlpha = 1
    ctx.textAlign = 'left'
    ctx.font = '500 10px "Jost", sans-serif'
    ctx.fillStyle = C.dim
    ctx.fillText(`${g.score}`, 14, 20)

    // Combo multiplier
    if (g.combo > 1) {
      ctx.fillStyle = C.link
      ctx.font = '700 11px "Jost", sans-serif'
      ctx.fillText(`×${g.combo}`, 14, 36)
    }

    // Depth badge
    if (g.depth > 0) {
      ctx.textAlign = 'right'
      ctx.fillStyle = C.dim
      ctx.font = '400 9px "Jost", sans-serif'
      ctx.fillText(`${g.depth} deep`, CW - 14, 20)
    }

    // Lives
    ctx.font = '13px serif'
    for (let i = 0; i < LIVES; i++) {
      ctx.fillStyle = i < g.lives ? C.link : C.dim
      ctx.textAlign = 'center'
      ctx.fillText(i < g.lives ? '♥' : '♡', CW - 14 - (LIVES - 1 - i) * 18, 38)
    }
  }, [])

  // ── Game loop ─────────────────────────────────────────────────
  const loop = useCallback(() => {
    const g = G.current
    if (g.phase !== 'playing') return

    g.frame++
    g.speed    = BASE_SPD + g.frame * 0.0006
    g.groundX += g.speed

    // Clouds
    for (const cl of g.clouds) {
      cl.x -= cl.speed
      if (cl.x + cl.w < 0) {
        cl.x = CW + 20
        cl.y = 12 + Math.random() * 52
        cl.w = 70 + Math.random() * 60
      }
    }

    // Physics
    g.vy += GRAV
    g.py += g.vy
    if (g.py >= GROUND_Y - PH) { g.py = GROUND_Y - PH; g.vy = 0; g.grounded = true }

    // Invincibility countdown
    if (g.invincible > 0) g.invincible--

    // Spawn next word
    g.nextSpawnIn -= g.speed
    if (g.nextSpawnIn <= 0 && g.wordIdx < g.words.length) {
      const token = g.words[g.wordIdx++]
      const ct    = CACTUS_TYPES[Math.floor(Math.random() * CACTUS_TYPES.length)]
      g.obs.push({
        id: g.nextId++, x: CW + 10,
        w: Math.round(ct.sw * SCALE), h: Math.round(ct.sh * SCALE),
        sx: ct.sx, sy: ct.sy, sw: ct.sw, sh: ct.sh,
        token, scored: false, revealed: false,
      })
      g.nextSpawnIn = 200 + Math.random() * 100
      setSpawnIdx(token.idx)
    }

    // Move obstacles + collision
    for (const obs of g.obs) {
      obs.x -= g.speed

      // Obstacle passed player — highlight it in the article panel
      if (!obs.revealed && obs.x + obs.w < PX - 2) {
        obs.revealed = true
        setHighlighted(prev => new Set(Array.from(prev).concat(obs.token.idx)))
        // Skipped a link — break combo
        if (!obs.scored && obs.token.isLink) {
          g.combo = 0
          setCombo(0)
          g.notif = { text: `↑ skipped: ${obs.token.linkTo}`, color: C.dim, ttl: 80 }
        }
      }

      const hit =
        PX + PW   > obs.x        &&
        PX        < obs.x + obs.w &&
        g.py      < GROUND_Y      &&
        g.py + PH > GROUND_Y - obs.h

      if (hit) {
        if (obs.token.isLink) {
          // Run through link (grounded)
          const running = g.py + PH >= GROUND_Y - 4
          if (!obs.scored && running && obs.x + obs.w / 2 < PX + PW / 2) {
            obs.scored = true
            g.combo++
            g.score += g.combo     // combo multiplier
            setScore(g.score)
            setCombo(g.combo)
            if (g.combo > g.maxCombo) g.maxCombo = g.combo

            if (obs.token.linkTo) {
              const next = obs.token.linkTo
              g.depth++
              g.article = next
              if (!g.articles.includes(next)) {
                g.articles = [...g.articles, next]
                setVisited([...g.articles])
              }
              setCurrentArticle(next)
              // Slight speed relief on article entry
              g.speed = Math.max(BASE_SPD, g.speed - 0.8)

              if (!g.loadingNext) {
                g.loadingNext = true
                fetchArticle(next)
                  .then(({ title, words }) => {
                    G.current.words       = words
                    G.current.wordIdx     = 0
                    G.current.obs         = []
                    G.current.loadingNext = false
                    // Flash article title + first words
                    const preview = words.slice(0, 12).map(w => w.text).join(' ')
                    G.current.bigNotif = { title, sub: preview + '…', ttl: 200, maxTtl: 200 }
                    setArticleWords(words)
                    setHighlighted(new Set())
                    setSpawnIdx(-1)
                  })
                  .catch(() => { G.current.loadingNext = false })
              }
            }
          }
        } else if (g.invincible === 0) {
          // Non-link hit
          g.lives--
          g.combo = 0
          setCombo(0)
          setLives(g.lives)

          if (g.lives <= 0) {
            g.phase = 'dead'
            setPhase('dead')
            // Persist high scores
            const savedHS = parseInt(localStorage.getItem('wikiroll-hs') ?? '0')
            const savedBC = parseInt(localStorage.getItem('wikiroll-bc') ?? '0')
            if (g.score > savedHS) {
              localStorage.setItem('wikiroll-hs', String(g.score))
              setHighScore(g.score)
            }
            if (g.articles.length > savedBC) {
              localStorage.setItem('wikiroll-bc', String(g.articles.length))
              setBestChain(g.articles.length)
            }
            draw()
            return
          }
          g.invincible = INV_FRAMES
          g.notif = { text: '✕ not a link', color: C.notif, ttl: 70 }
        }
      }
    }

    g.obs = g.obs.filter(o => o.x + o.w > -40)
    draw()
    animRef.current = requestAnimationFrame(loop)
  }, [draw])

  // ── Jump ──────────────────────────────────────────────────────
  const jump = useCallback(() => {
    const g = G.current
    if (g.phase === 'playing' && g.grounded) { g.vy = JUMP_V; g.grounded = false }
  }, [])

  // ── Start ─────────────────────────────────────────────────────
  const start = useCallback(async () => {
    if (animRef.current) cancelAnimationFrame(animRef.current)
    const g = G.current
    Object.assign(g, {
      phase: 'loading', py: GROUND_Y - PH, vy: 0, grounded: true,
      obs: [], score: 0, lives: LIVES, invincible: 0, combo: 0, maxCombo: 0, depth: 0,
      articles: [], article: '',
      words: [], wordIdx: 0, loadingNext: false,
      nextSpawnIn: 300, frame: 0, speed: BASE_SPD, nextId: 0, groundX: 0,
      clouds: makeInitialClouds(), notif: null, bigNotif: null,
    })
    setPhase('loading'); setScore(0); setLives(LIVES); setCombo(0)
    setVisited([]); setCurrentArticle('')
    setArticleWords([]); setHighlighted(new Set()); setSpawnIdx(-1)
    draw()

    try {
      const { title, words } = await loadGoodArticle()
      g.words    = words
      g.article  = title
      g.articles = [title]
      setVisited([title])
      setCurrentArticle(title)
      setArticleWords(words)
    } catch (e) {
      console.error('WikiRoll: load failed', e)
    }

    g.phase = 'playing'
    setPhase('playing')
    animRef.current = requestAnimationFrame(loop)
  }, [draw, loop])

  // ── Input ─────────────────────────────────────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'ArrowUp') { e.preventDefault(); jump() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [jump])

  useEffect(() => {
    draw()
    return () => { if (animRef.current) cancelAnimationFrame(animRef.current) }
  }, [draw])

  const handleTap = useCallback(() => {
    const g = G.current
    if (g.phase === 'idle' || g.phase === 'dead') start()
    else jump()
  }, [start, jump])

  const showPanel = (phase === 'playing' || phase === 'dead') && articleWords.length > 0

  return (
    <>
      <div className="max-w-wide mx-auto px-4 md:px-10 py-16 md:py-24">

        <div className="mb-10">
          <p className="font-jost text-[10px] tracking-[0.3em] uppercase text-terracotta mb-4">Games / WikiRoll</p>
          <h1 className="font-playfair text-[clamp(32px,3.5vw,48px)] font-normal text-deep-brown leading-tight mb-4">
            WikiRoll
          </h1>
          <p className="font-cormorant font-light text-[19px] leading-[1.85] text-mid-brown max-w-[580px]">
            Words from a Wikipedia article fly at you as obstacles. Jump to avoid — or run through.
            Links let you pass. Non-links cost a life. Chain links for a combo.
          </p>
        </div>

        {/* Article text — above game */}
        {showPanel && (
          <div className="mb-3">
            <div className="flex items-baseline justify-between mb-1">
              <p className="font-jost text-[9px] tracking-[0.3em] uppercase text-text-light truncate pr-2">
                {currentArticle}
              </p>
              <p className="font-jost text-[9px] text-text-light shrink-0">
                {highlighted.size} / {articleWords.length}
              </p>
            </div>
            <div
              className="overflow-y-auto rounded-[4px] px-5 py-4"
              style={{ minHeight: '80px', maxHeight: '140px', border: '1px solid var(--sand)', background: 'var(--cream)' }}
            >
              <p className="font-cormorant font-light text-[17px] leading-[1.85] text-mid-brown">
                {articleWords.map(w => (
                  <span key={w.idx}>
                    <span
                      id={`aw-${w.idx}`}
                      style={
                        w.idx === spawnIdx
                          ? {
                              fontWeight: 700,
                              textDecoration: 'underline',
                              textDecorationColor: 'var(--terracotta)',
                              textUnderlineOffset: '3px',
                            }
                          : highlighted.has(w.idx)
                          ? {
                              background:   w.isLink ? 'var(--terracotta)' : 'var(--sand)',
                              color:        w.isLink ? '#fff' : 'var(--deep-brown)',
                              borderRadius: '2px',
                              padding:      '0 2px',
                            }
                          : undefined
                      }
                    >
                      {w.text}
                    </span>
                    {' '}
                  </span>
                ))}
              </p>
            </div>
          </div>
        )}

        {/* Game canvas */}
        <div className="flex flex-col gap-4">
          <div>
            <div
              className="relative rounded-[4px] overflow-hidden select-none"
              style={{ border: '1px solid var(--sand)' }}
            >
              <canvas
                ref={canvasRef}
                width={CW} height={CH}
                className="w-full block"
                style={{ cursor: 'pointer', touchAction: 'none', aspectRatio: `${CW}/${CH}` }}
                onClick={handleTap}
                onTouchStart={e => { e.preventDefault(); handleTap() }}
              />

              {phase === 'idle' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-4"
                     style={{ background: 'rgba(245,242,234,0.94)' }}>
                  <p className="font-playfair text-[32px] font-normal text-deep-brown">WikiRoll</p>
                  <p className="font-cormorant font-light text-[17px] text-mid-brown text-center max-w-[360px] leading-relaxed">
                    Jump over words. Or run through them.<br />
                    Links let you pass. Non-links cost a life.
                  </p>
                  <button onClick={start}
                    className="mt-2 font-jost text-[10px] tracking-[0.3em] uppercase text-deep-brown border-b border-deep-brown pb-0.5 hover:text-terracotta hover:border-terracotta transition-colors bg-transparent">
                    Press Space or tap to start
                  </button>
                </div>
              )}

              {phase === 'loading' && (
                <div className="absolute inset-0 flex items-center justify-center"
                     style={{ background: 'rgba(245,242,234,0.94)' }}>
                  <p className="font-jost text-[10px] tracking-[0.3em] uppercase text-text-light animate-pulse">
                    Fetching Wikipedia…
                  </p>
                </div>
              )}

              {phase === 'dead' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3"
                     style={{ background: 'rgba(245,242,234,0.96)' }}>
                  <p className="font-jost text-[9px] tracking-[0.3em] uppercase text-text-light">Game over</p>
                  <p className="font-playfair text-[52px] font-normal text-deep-brown leading-none">{score}</p>
                  <div className="flex items-center gap-5">
                    {score > 0 && score >= highScore && (
                      <p className="font-jost text-[9px] tracking-[0.2em] uppercase" style={{ color: 'var(--terracotta)' }}>
                        New best!
                      </p>
                    )}
                    <p className="font-jost text-[9px] text-text-light">Best {highScore}</p>
                    <p className="font-jost text-[9px] text-text-light">
                      {visited.length} article{visited.length !== 1 ? 's' : ''}
                      {visited.length >= bestChain && visited.length > 1 ? ' · longest chain!' : bestChain > 1 ? ` · best ${bestChain}` : ''}
                    </p>
                  </div>
                  <button onClick={start}
                    className="mt-3 font-jost text-[10px] tracking-[0.25em] uppercase text-deep-brown border-b border-deep-brown pb-0.5 hover:text-terracotta hover:border-terracotta transition-colors bg-transparent">
                    Play again →
                  </button>
                </div>
              )}
            </div>

            {/* Wikipedia trail */}
            {visited.length > 0 && (
              <div className="mt-4">
                <p className="font-jost text-[9px] tracking-[0.3em] uppercase text-text-light mb-2">Wikipedia trail</p>
                <div className="flex flex-wrap items-center gap-2">
                  {visited.map((a, i) => (
                    <span key={`${a}-${i}`} className="flex items-center gap-2">
                      {i > 0 && (
                        <span className="font-jost text-[10px]" style={{ color: 'var(--terracotta)' }}>→</span>
                      )}
                      <a
                        href={`https://en.wikipedia.org/wiki/${encodeURIComponent(a.replace(/ /g, '_'))}`}
                        target="_blank" rel="noopener noreferrer"
                        className="font-jost text-[10px] tracking-[0.08em] text-mid-brown hover:text-terracotta transition-colors underline decoration-sand underline-offset-2"
                      >
                        {a}
                      </a>
                      {i === 0 && (
                        <span className="font-jost text-[8px] tracking-[0.15em] uppercase px-1.5 py-0.5 rounded-[2px]"
                              style={{ background: 'var(--cream)', color: 'var(--text-light)' }}>start</span>
                      )}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

      </div>
      <Footer />
    </>
  )
}
