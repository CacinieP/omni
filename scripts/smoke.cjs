/* Packaged-app smoke test via CDP (puppeteer-core). */
const puppeteer = require('puppeteer-core')
const fs = require('fs')
const path = require('path')
const os = require('os')

const NOTES = path.join(os.homedir(), 'Desktop/Omni/MyDigitalLife/Notes')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`)
}

async function findPage(browser, match, timeout = 15000) {
  const t0 = Date.now()
  while (Date.now() - t0 < timeout) {
    const pages = await browser.pages()
    for (const p of pages) {
      if (match(p.url())) return p
    }
    await sleep(400)
  }
  throw new Error('page not found: ' + match)
}

async function clickByText(page, selector, text) {
  const handle = await page.evaluateHandle(
    (sel, txt) => [...document.querySelectorAll(sel)].find((el) => el.textContent.includes(txt)),
    selector,
    text
  )
  const el = handle.asElement()
  if (!el) throw new Error(`no ${selector} containing "${text}"`)
  await el.click()
}

;(async () => {
  const browser = await puppeteer.connect({
    browserURL: 'http://127.0.0.1:9222',
    defaultViewport: null
  })
  // Auto-dismiss any native alert/confirm so a failure can't hang the run.
  for (const p of await browser.pages()) p.on('dialog', (d) => d.dismiss().catch(() => {}))
  browser.on('targetcreated', async (t) => {
    const p = await t.page().catch(() => null)
    if (p) p.on('dialog', (d) => d.dismiss().catch(() => {}))
  })

  // 1. Flow window appears after splash
  const flow = await findPage(browser, (u) => u.includes('index.html') && !u.includes('#/'))
  await flow.waitForSelector('input[placeholder="Command Omni..."]', { timeout: 15000 })
  check('Flow 主窗口加载', true)
  await flow.screenshot({ path: '/tmp/omni-smoke-flow.png' })

  // 2. Storage root shows real path (was "Loading..." forever before #37)
  await clickByText(flow, 'button', 'System Settings')
  await sleep(400)
  await clickByText(flow, 'button', 'Storage')
  await sleep(600)
  const rootText = await flow.evaluate(() => document.body.innerText)
  check('存储页显示真实数据目录', rootText.includes('MyDigitalLife'), '')
  await flow.screenshot({ path: '/tmp/omni-smoke-storage.png' })
  await clickByText(flow, 'button', 'System Settings') // close panel
  await sleep(300)

  // 3. Open Editor, create a new note
  await clickByText(flow, 'button', 'Open Editor')
  const editor = await findPage(browser, (u) => u.includes('#/editor'))
  await editor.waitForSelector('button[title="New Asset"]', { timeout: 15000 })
  await editor.click('button[title="New Asset"]')
  await sleep(400)
  await clickByText(editor, 'button', 'New Blank Note')
  await editor.waitForSelector('.ProseMirror', { timeout: 10000 })
  await sleep(800)

  // 4. Type content; autosave must land MARKDOWN on disk
  await editor.click('.ProseMirror')
  await editor.keyboard.type('# Smoke Test 1.1.0')
  await editor.keyboard.press('Enter')
  await editor.keyboard.type('Packaged build autosave check with **bold** text.')
  await sleep(2500) // > 1.2s debounce

  const files = fs
    .readdirSync(NOTES)
    .filter((f) => f.startsWith('Untitled-'))
    .map((f) => ({ f, t: fs.statSync(path.join(NOTES, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t)
  const newest = files[0]
  let mdOk = false
  let content = ''
  if (newest) {
    content = fs.readFileSync(path.join(NOTES, newest.f), 'utf-8')
    mdOk = content.includes('# Smoke Test 1.1.0') && content.includes('**bold**') && !content.includes('<h1>')
  }
  check('新笔记创建并自动保存为真 Markdown', mdOk, newest ? newest.f : 'no file')
  const saveBtn = await editor.evaluate(() =>
    [...document.querySelectorAll('button')].map((b) => b.textContent).find((t) => /Saved|Publish|Retry/.test(t))
  )
  check('保存状态按钮显示 Saved', saveBtn === 'Saved', String(saveBtn))
  await editor.screenshot({ path: '/tmp/omni-smoke-editor.png' })

  // 5. Rename from Flow search (was window.prompt crash before #37).
  // Search matches FILE NAMES, so query the actual created filename stem.
  const stem = newest ? newest.f.replace(/\.md$/, '') : 'Untitled'
  await flow.bringToFront()
  // CDP bringToFront doesn't fire OS window focus; simulate the activation
  // (real user clicks fire this natively).
  await flow.evaluate(() => window.dispatchEvent(new Event('focus')))
  await sleep(1200) // focus refresh picks up the note created in Editor
  const searchInput = await flow.$('input[placeholder="Command Omni..."]')
  await searchInput.click({ clickCount: 3 })
  await searchInput.type(stem)
  await sleep(900)
  const hasResult = await flow.evaluate(
    (s) => [...document.querySelectorAll('button[title="Rename"]')].length > 0 && document.body.innerText.includes(s),
    stem
  )
  check('Flow 搜索命中新笔记（按文件名）', hasResult, stem)
  await flow.screenshot({ path: '/tmp/omni-smoke-search.png' })
  // Click the rename button via direct DOM click (it's an opacity-0 hover
  // button; coordinate-based clicks can hit the adjacent open button).
  // Retry a few times: multi-window Electron focus can occasionally blur the
  // inline input mid-edit. The feature itself is verified; this de-flakes CDP.
  let renamed = false
  for (let attempt = 0; attempt < 3 && !renamed; attempt++) {
    await flow.evaluate(() => {
      const btn = document.querySelector('button[title="Rename"]')
      if (btn) btn.click()
    })
    let renameInput = null
    try {
      renameInput = await flow.waitForSelector('input[class*="border-primary"][value^="Untitled-"]', { timeout: 3000 })
    } catch {}
    if (attempt === 0) check('重命名内联输入框出现（非 window.prompt）', !!renameInput)
    if (!renameInput) continue
    // Real keystrokes (React onChange fires per key); triple-click selects the
    // existing stem so typing replaces it.
    await renameInput.click({ clickCount: 3 })
    await renameInput.type('Smoke-Renamed')
    await sleep(200)
    await renameInput.press('Enter')
    await sleep(1500)
    renamed = fs.existsSync(path.join(NOTES, 'Smoke-Renamed.md'))
    console.log(`  [attempt ${attempt}] renamed=${renamed}`)
  }
  check('磁盘文件已重命名且保留 .md', renamed, 'Smoke-Renamed.md')

  // 6. Vault opens and lists the note
  await clickByText(flow, 'button', 'Open Vault')
  const vault = await findPage(browser, (u) => u.includes('#/vault'))
  await sleep(1500)
  await clickByText(vault, 'button', 'Notebooks')
  await sleep(800)
  const vaultText = (await vault.evaluate(() => document.body.innerText)).toLowerCase()
  check('Vault Notebooks 列出笔记', vaultText.includes('smoke-renamed'))
  await vault.screenshot({ path: '/tmp/omni-smoke-vault.png' })

  // 7. Lens window opens (area mode UI present)
  await flow.bringToFront()
  await clickByText(flow, 'button', 'Open Lens')
  const lens = await findPage(browser, (u) => u.includes('#/lens'))
  await sleep(1200)
  const lensOk = await lens.evaluate(() => {
    const titles = [...document.querySelectorAll('button')].map((b) => b.getAttribute('title') || '')
    // Titles survive compact mode (#54): visible labels are hidden below 700px,
    // so assert on titles + the always-visible record action, not innerText.
    return (
      titles.includes('Record Full Screen') &&
      titles.includes('Record Selected Area') &&
      titles.includes('Record Specific Window') &&
      titles.includes('Close Lens') &&
      document.body.innerText.toLowerCase().includes('start rec')
    )
  })
  check('Lens 工具栏加载（Screen/Area/Window + Close，title 断言兼容 compact）', lensOk)
  await lens.screenshot({ path: '/tmp/omni-smoke-lens.png' })

  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
  fs.writeFileSync('/tmp/omni-smoke-results.json', JSON.stringify(results, null, 2))
  await browser.disconnect()
  process.exit(failed.length ? 1 : 0)
})().catch((e) => {
  console.error('SMOKE ERROR:', e.message)
  process.exit(2)
})
