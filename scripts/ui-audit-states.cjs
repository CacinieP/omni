/* State-aware UI audit: menus, panels, player, VideoEditor, Lens area select. */
const puppeteer = require('puppeteer-core')
const fs = require('fs')
const { auditPage, sleep } = require('./ui-audit.cjs')

const all = []
async function audit(page, label, sizes) {
  const found = await auditPage(page, label, sizes)
  all.push(...found)
  console.log(`--- ${label}: ${found.length} findings`)
  for (const f of found) console.log(`  [${f.size}] ${f.kind}: ${f.detail}`)
}

;(async () => {
  const browser = await puppeteer.connect({
    browserURL: 'http://127.0.0.1:9222',
    defaultViewport: null
  })
  for (const p of await browser.pages()) p.on('dialog', (d) => d.dismiss().catch(() => {}))
  const pages = await browser.pages()
  const flow = pages.find((p) => p.url().includes('index.html') && !p.url().includes('#/'))
  const editor = pages.find((p) => p.url().includes('#/editor'))
  const vault = pages.find((p) => p.url().includes('#/vault'))
  const lens = pages.find((p) => p.url().includes('#/lens'))

  // ---------- EDITOR: note open (toolbar) ----------
  await editor.bringToFront()
  await editor.evaluate(() => window.dispatchEvent(new Event('focus')))
  await sleep(900)
  // create a note via the New Asset modal
  await editor.evaluate(() => document.querySelector('button[title="New Asset"]')?.click())
  await sleep(500)
  await editor.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) =>
      x.textContent.includes('New Blank Note')
    )
    b?.click()
  })
  await sleep(1200)
  await audit(editor, 'editor/note-open-toolbar', [
    [1200, 800],
    [900, 600]
  ])

  // export menu open
  await editor.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find(
      (x) => x.textContent.trim() === 'Export'
    )
    b?.click()
  })
  await sleep(400)
  await audit(editor, 'editor/export-menu', [
    [1200, 800],
    [900, 600]
  ])
  await editor.keyboard.press('Escape')
  await editor.evaluate(() => document.body.click())
  await sleep(300)

  // AI popover open
  await editor.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'AI')
    b?.click()
  })
  await sleep(400)
  await audit(editor, 'editor/ai-popover', [
    [1200, 800],
    [900, 600]
  ])
  await editor.evaluate(() => document.body.click())
  await sleep(300)

  // context menu near bottom-right corner of the window
  await editor.evaluate(() => {
    const item = document.querySelector('[class*="group/item"]')
    if (!item) return
    const r = item.getBoundingClientRect()
    item.dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        clientX: window.innerWidth - 12,
        clientY: window.innerHeight - 12
      })
    )
  })
  await sleep(400)
  await audit(editor, 'editor/context-menu-corner', [[1200, 800]])
  await editor.evaluate(() => document.body.click())
  await sleep(300)

  // ---------- EDITOR: VideoEditor ----------
  await editor.evaluate(() => window.dispatchEvent(new Event('focus')))
  await sleep(900)
  await editor.evaluate(() => {
    const el = [...document.querySelectorAll('[class*="group/item"]')].find((x) =>
      x.textContent.includes('UITestVideo')
    )
    el?.click()
  })
  await sleep(1800)
  await audit(editor, 'editor/video-editor', [
    [1200, 800],
    [1000, 650]
  ])

  // ---------- FLOW: settings tabs ----------
  await flow.bringToFront()
  await flow.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) =>
      x.textContent.includes('System Settings')
    )
    b?.click()
  })
  await sleep(500)
  for (const tab of ['AI Models', 'Storage', 'Lens', 'Pomodoro']) {
    await flow.evaluate((t) => {
      const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === t)
      b?.click()
    }, tab)
    await sleep(500)
    await audit(flow, `flow/settings-${tab.replace(/\s/g, '')}`, [
      [750, 600],
      [640, 480]
    ])
  }
  // close settings, open timer modal
  await flow.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) =>
      x.textContent.includes('System Settings')
    )
    b?.click()
  })
  await sleep(400)
  await flow.evaluate(() => {
    const card = document.querySelector('[title="Initialize Focus Mode"]')
    card?.click()
  })
  await sleep(500)
  await audit(flow, 'flow/timer-modal', [
    [750, 600],
    [640, 480]
  ])
  await flow.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Abort')
    b?.click()
  })
  await sleep(300)

  // ---------- VAULT: player ----------
  await vault.bringToFront()
  await vault.evaluate(() => window.dispatchEvent(new Event('focus')))
  await sleep(900)
  await vault.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) =>
      x.textContent.includes('Gallery')
    )
    b?.click()
  })
  await sleep(700)
  await vault.evaluate(() => {
    const card = [...document.querySelectorAll('.group.relative')].find((x) =>
      x.textContent.includes('UITestVideo')
    )
    card?.click()
  })
  await sleep(1200)
  await audit(vault, 'vault/player-open', [
    [1000, 700],
    [800, 550]
  ])
  await vault.evaluate(() => document.querySelector('button[title="Close Player"]')?.click())
  await sleep(400)

  // ---------- LENS: area select overlay ----------
  await lens.bringToFront()
  await sleep(500)
  await lens.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes('Area'))
    b?.click()
  })
  await sleep(1200)
  await audit(lens, 'lens/area-select', [[600, 400]])
  // cancel selection with a tiny click (restores toolbar window)
  await lens.mouse.click(10, 10)
  await sleep(900)
  await audit(lens, 'lens/toolbar-after', [
    [600, 400],
    [500, 350]
  ])

  fs.writeFileSync('/tmp/omni-ui-audit-states.json', JSON.stringify(all, null, 2))
  const byKind = {}
  for (const f of all) byKind[f.kind] = (byKind[f.kind] || 0) + 1
  console.log('\nSTATE AUDIT TOTAL:', all.length, JSON.stringify(byKind))
  await browser.disconnect()
})().catch((e) => {
  console.error('ERR:', e.message)
  process.exit(2)
})
