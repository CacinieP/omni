/* UI geometry audit: obstruction / viewport overflow / unintended scroll /
   button overlap / text clipping. Runs per page at multiple viewport sizes. */
const puppeteer = require('puppeteer-core')
const fs = require('fs')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const AUDIT_FN = () => {
  const findings = []
  const vw = window.innerWidth
  const vh = window.innerHeight
  const style = (el) => getComputedStyle(el)
  const visible = (el) => {
    const s = style(el)
    if (s.display === 'none' || s.visibility === 'hidden') return false
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0
  }

  // If a full-screen modal overlay is open, background elements are SUPPOSED
  // to be covered — audit only the topmost overlay's subtree to avoid false
  // positives.
  let modalRoot = null
  let modalZ = -1
  for (const el of document.querySelectorAll('body *')) {
    const s = style(el)
    if (s.position !== 'fixed' || !visible(el)) continue
    const r = el.getBoundingClientRect()
    if (r.width >= vw * 0.95 && r.height >= vh * 0.95 && el.children.length > 0) {
      const z = parseInt(s.zIndex, 10) || 0
      if (z >= modalZ) {
        modalZ = z
        modalRoot = el
      }
    }
  }
  const scope = modalRoot || document.body
  if (modalRoot)
    findings.push({
      kind: 'info',
      detail: `modal open (z=${modalZ}); auditing overlay subtree only`
    })

  // Open floating popovers/dropdowns (high-z, non-fullscreen) intentionally
  // cover content beneath them — that's universal dropdown behavior, not a
  // defect. Collect them so obstruction checks skip their covering.
  const floatingOverlays = []
  for (const el of document.querySelectorAll('body *')) {
    const s = style(el)
    if ((s.position === 'absolute' || s.position === 'fixed') && visible(el)) {
      const z = parseInt(s.zIndex, 10) || 0
      const r = el.getBoundingClientRect()
      if (z >= 40 && r.width < vw * 0.95 && r.height < vh * 0.95 && el.children.length > 0) {
        floatingOverlays.push(el)
      }
    }
  }
  const inFloatingOverlay = (el) => floatingOverlays.some((o) => o.contains(el))

  const desc = (el) => {
    const cls = (el.className && String(el.className).slice(0, 60)) || ''
    const txt = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30)
    const title = el.getAttribute('title') || ''
    return `${el.tagName.toLowerCase()}${title ? `[title=${title}]` : ''}${txt ? ` "${txt}"` : ''} .${cls}`
  }

  // An element scrolled out of an ancestor's overflow clip is NOT painted at
  // its layout position — skip it so we don't report phantom overlaps.
  const centerClipped = (el) => {
    const r = el.getBoundingClientRect()
    const cx = r.left + r.width / 2
    const cy = r.top + r.height / 2
    let p = el.parentElement
    while (p && p !== document.body) {
      const s = style(p)
      if (/(auto|scroll|hidden)/.test(s.overflowY) || /(auto|scroll|hidden)/.test(s.overflowX)) {
        const pr = p.getBoundingClientRect()
        // Viewport-sized wrappers (h-screen w-screen overflow-hidden, body)
        // clip at the WINDOW edge: elements beyond them are genuinely
        // off-viewport, not "scrolled out of a panel". Only ancestors smaller
        // than the viewport (real scroll panels) get the guard (#54).
        if (pr.width >= vw - 2 && pr.height >= vh - 2) {
          p = p.parentElement
          continue
        }
        if (cx < pr.left || cx > pr.right || cy < pr.top || cy > pr.bottom) return true
      }
      p = p.parentElement
    }
    return false
  }

  // 1. whole-document horizontal overflow
  if (document.documentElement.scrollWidth > vw + 1) {
    findings.push({
      kind: 'doc-hoverflow',
      detail: `scrollWidth=${document.documentElement.scrollWidth} > vw=${vw}`
    })
  }

  const all = [...scope.querySelectorAll('*')]
  if (modalRoot) all.unshift(modalRoot)
  const interactive = all.filter(
    (el) =>
      ['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'A'].includes(el.tagName) &&
      visible(el) &&
      !centerClipped(el) &&
      style(el).pointerEvents !== 'none'
  )

  // 2. obstruction: center of a VISIBLE interactive element hits something else
  for (const el of interactive) {
    const s = style(el)
    if (parseFloat(s.opacity) < 0.05) continue // hover-revealed actions: skip
    const r = el.getBoundingClientRect()
    if (r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) continue
    const cx = Math.min(Math.max(r.left + r.width / 2, 0), vw - 1)
    const cy = Math.min(Math.max(r.top + r.height / 2, 0), vh - 1)
    const hit = document.elementFromPoint(cx, cy)
    if (!hit) continue
    if (el.contains(hit) || hit.contains(el)) continue
    if (inFloatingOverlay(hit)) continue // intentional dropdown/popover covering
    // svg/icon inside a label etc.
    findings.push({
      kind: 'obstructed',
      detail: `${desc(el)} center(${Math.round(cx)},${Math.round(cy)}) hit ${desc(hit)}`,
      rect: [r.left, r.top, r.width, r.height].map(Math.round)
    })
  }

  // 3. fixed/absolute elements beyond viewport (clipped controls)
  for (const el of all) {
    const s = style(el)
    if (s.position !== 'fixed' && s.position !== 'absolute') continue
    if (!visible(el) || parseFloat(s.opacity) < 0.05 || centerClipped(el)) continue
    if (s.pointerEvents === 'none' && el.tagName !== 'DIV') continue
    const r = el.getBoundingClientRect()
    // Skip only true full-screen scrims (>=95% of BOTH dimensions). A wide
    // but short toolbar overflowing the window is a real defect (#54) — the
    // old width-AND-height heuristic let it through.
    const isControl = ['BUTTON', 'INPUT', 'SELECT'].includes(el.tagName)
    const isFullscreenScrim = r.width >= vw * 0.95 && r.height >= vh * 0.95
    const overR = r.right > vw + 2
    const overB = r.bottom > vh + 2
    const overL = r.left < -2
    const overT = r.top < -2
    if ((overR || overB || overL || overT) && (isControl || !isFullscreenScrim)) {
      findings.push({
        kind: 'viewport-overflow',
        detail: `${desc(el)} rect=[${[r.left, r.top, r.right, r.bottom].map(Math.round)}] vw=${vw} vh=${vh}`,
        rect: [r.left, r.top, r.width, r.height].map(Math.round)
      })
    }
  }

  // 4. unintended horizontal scroll containers (no overflow-x auto/scroll/hidden)
  for (const el of all) {
    if (!visible(el)) continue
    // Text inputs/textareas natively scroll their value horizontally — that
    // is managed behavior, not a layout defect (#58).
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') continue
    const s = style(el)
    if (el.scrollWidth > el.clientWidth + 2 && ['visible', 'clip'].includes(s.overflowX)) {
      if (el.clientWidth < 40) continue
      findings.push({
        kind: 'hscroll-unmanaged',
        detail: `${desc(el)} scrollW=${el.scrollWidth} clientW=${el.clientWidth}`,
        rect: el.getBoundingClientRect().toJSON()
      })
    }
  }

  // 5. pairwise visible-button overlap (exclude containment)
  const btns = interactive.filter(
    (el) => el.tagName === 'BUTTON' && parseFloat(style(el).opacity) >= 0.05
  )
  for (let i = 0; i < btns.length; i++) {
    for (let j = i + 1; j < btns.length; j++) {
      const a = btns[i].getBoundingClientRect()
      const b = btns[j].getBoundingClientRect()
      if (btns[i].contains(btns[j]) || btns[j].contains(btns[i])) continue
      if (inFloatingOverlay(btns[i]) || inFloatingOverlay(btns[j])) continue
      const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
      const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
      if (ix * iy > 16) {
        findings.push({
          kind: 'button-overlap',
          detail: `${desc(btns[i])} ∩ ${desc(btns[j])} area=${Math.round(ix * iy)}`,
          rect: [Math.max(a.left, b.left), Math.max(a.top, b.top), ix, iy].map(Math.round)
        })
      }
    }
  }

  // 6. text spilling out of its box (no ellipsis management)
  for (const el of all) {
    if (!visible(el) || el.children.length > 0) continue
    const txt = (el.textContent || '').trim()
    if (!txt) continue
    const s = style(el)
    if (
      el.scrollWidth > el.clientWidth + 2 &&
      s.overflowX === 'visible' &&
      s.textOverflow !== 'ellipsis' &&
      s.whiteSpace !== 'normal'
    ) {
      findings.push({
        kind: 'text-clip',
        detail: `${desc(el)} scrollW=${el.scrollWidth} clientW=${el.clientWidth}`
      })
    }
  }
  return findings
}

async function auditPage(page, label, sizes) {
  const out = []
  for (const [w, h] of sizes) {
    const cdp = await page.createCDPSession()
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: w,
      height: h,
      deviceScaleFactor: 1,
      mobile: false
    })
    await sleep(700)
    const findings = await page.evaluate(AUDIT_FN)
    for (const f of findings) out.push({ label, size: `${w}x${h}`, ...f })
    await cdp.send('Emulation.clearDeviceMetricsOverride')
    await cdp.detach()
    await sleep(200)
  }
  return out
}

module.exports = { auditPage, AUDIT_FN, sleep }

if (require.main === module) {
  ;(async () => {
    const browser = await puppeteer.connect({
      browserURL: 'http://127.0.0.1:9222',
      defaultViewport: null
    })
    const pages = await browser.pages()
    const all = []
    const routeOf = (p) => {
      const u = p.url()
      if (u.includes('#/editor')) return 'editor'
      if (u.includes('#/vault')) return 'vault'
      if (u.includes('#/lens')) return 'lens'
      if (u.includes('#/splash')) return null
      return 'flow'
    }
    const sizes = {
      flow: [
        [750, 600],
        [640, 480],
        [1100, 800]
      ],
      editor: [
        [1200, 800],
        [900, 600],
        [1500, 950]
      ],
      vault: [
        [1000, 700],
        [800, 550],
        [1400, 900]
      ],
      lens: [
        [600, 400],
        [800, 500]
      ]
    }
    for (const p of pages) {
      const r = routeOf(p)
      if (!r) continue
      const found = await auditPage(p, r, sizes[r])
      all.push(...found)
    }
    fs.writeFileSync('/tmp/omni-ui-audit.json', JSON.stringify(all, null, 2))
    const byKind = {}
    for (const f of all) byKind[f.kind] = (byKind[f.kind] || 0) + 1
    console.log('TOTAL FINDINGS:', all.length, JSON.stringify(byKind))
    for (const f of all) console.log(`[${f.label} ${f.size}] ${f.kind}: ${f.detail}`)
    await browser.disconnect()
  })().catch((e) => {
    console.error('AUDIT ERROR:', e.message)
    process.exit(2)
  })
}
