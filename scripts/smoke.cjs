// Exercise the installed renderer and native file I/O in a fresh disposable vault.
const puppeteer = require('puppeteer-core')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { spawn } = require('node:child_process')
const { setTimeout: delay } = require('node:timers/promises')
const assert = require('node:assert/strict')

const project = path.resolve(__dirname, '..')

async function until(description, read, timeout = 20000) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    const result = await read()
    if (result) return result
    await delay(80)
  }
  throw new Error('Timed out waiting for ' + description)
}

async function clickText(page, label) {
  const handle = await page.waitForFunction(
    (text) =>
      [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(text)),
    {},
    label
  )
  await handle.asElement().click()
  await handle.dispose()
}

async function shortcut(page, key) {
  const modifier = process.platform === 'darwin' ? 'Meta' : 'Control'
  await page.keyboard.down(modifier)
  try {
    await page.keyboard.press(key)
  } finally {
    await page.keyboard.up(modifier)
  }
}

async function check(browser, root) {
  const safeUrl = (page) => {
    try {
      return page.url()
    } catch {
      return ''
    }
  }
  const find = (fragment) =>
    until('window ' + fragment, async () =>
      (await browser.pages()).find((p) => {
        const url = safeUrl(p)
        return (
          url.includes('index.html') &&
          (fragment ? url.includes('#/' + fragment) : !url.includes('#/'))
        )
      })
    )
  const flow = await find('')
  const search = 'input[placeholder="Command Omni..."]'
  await flow.waitForSelector(search)
  assert.equal(
    await fs.realpath(await flow.evaluate(() => window.api.appGetRoot())),
    await fs.realpath(root)
  )
  console.log('PASS Flow opened with the isolated vault')
  await clickText(flow, 'System Settings')
  await clickText(flow, 'Storage')
  await flow.waitForFunction((dir) => document.body.innerText.includes(dir), {}, root)
  console.log('PASS Storage shows the configured directory')
  await clickText(flow, 'System Settings')
  await clickText(flow, 'Open Editor')
  const editor = await find('editor')
  await editor.waitForSelector('[title="New Asset"]')
  await editor.click('[title="New Asset"]')
  await clickText(editor, 'New Blank Note')
  await editor.waitForSelector('.ProseMirror')
  const notes = path.join(root, 'Notes')
  const filename = await until('new note', async () =>
    (await fs.readdir(notes)).find((f) => f.startsWith('Untitled-'))
  )
  await editor.focus('.ProseMirror')
  await editor.evaluate(() => {
    const selection = window.getSelection()
    selection.selectAllChildren(document.querySelector('.ProseMirror'))
    selection.collapseToEnd()
  })
  await editor.keyboard.press('Enter')
  await shortcut(editor, 'b')
  await editor.keyboard.type('Omni smoke note')
  await shortcut(editor, 'b')
  await until('real Markdown on disk', async () =>
    (await fs.readFile(path.join(notes, filename), 'utf8')).includes('**Omni smoke note**')
  )
  await editor.waitForFunction(() =>
    [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Saved')
  )
  console.log('PASS formatted note autosaved as Markdown and the editor reports Saved')
  await flow.bringToFront()
  await flow.evaluate(() => window.dispatchEvent(new Event('focus')))
  await flow.type(search, filename)
  const rename = '[title="Rename"]'
  await flow.waitForSelector(rename)
  await flow.$eval(rename, (b) => b.click())
  const renameBox = 'input:not([placeholder])[value^="Untitled-"]'
  await flow.waitForSelector(renameBox)
  await flow.$eval(renameBox, (input) => {
    input.focus()
    input.select()
  })
  await flow.keyboard.type('Smoke-Renamed')
  await flow.keyboard.press('Enter')
  const renamed = path.join(notes, 'Smoke-Renamed.md')
  await until('rename on disk', async () => {
    const entries = await fs.readdir(notes)
    return entries.includes('Smoke-Renamed.md') && !entries.includes(filename)
  })
  assert.equal((await fs.readdir(notes)).includes(filename), false)
  console.log('PASS Flow search and inline rename preserve the extension and remove the old name')
  await editor.bringToFront()
  await editor.waitForFunction(() => document.body.innerText.includes('Smoke-Renamed'))
  await editor.focus('.ProseMirror')
  await editor.keyboard.press('Enter')
  await editor.keyboard.type('Immediate close')
  await editor.click('[title="Shutdown Editor"]')
  await until('editor close', () => editor.isClosed())
  const disk = await fs.readFile(renamed, 'utf8')
  assert.ok(disk.includes('Immediate close') && disk.includes('**Omni smoke note**'))
  console.log('PASS closing immediately after typing flushes edits to the renamed file')
  await clickText(flow, 'Open Vault')
  const vault = await find('vault')
  await clickText(vault, 'Notebooks')
  await vault.waitForSelector('[title="Smoke-Renamed.md"]')
  await vault.click('[title="Smoke-Renamed.md"]')
  const reopened = await find('editor')
  await reopened.waitForFunction(() =>
    document.querySelector('.ProseMirror')?.innerText.includes('Immediate close')
  )
  console.log('PASS Vault lists the renamed note and reopens its saved text in a fresh editor')
  await clickText(flow, 'Open Lens')
  const lens = await find('lens')
  for (const title of [
    'Record Full Screen',
    'Record Selected Area',
    'Record Specific Window',
    'Close Lens'
  ]) {
    await lens.waitForSelector('[title="' + title + '"]')
  }
  await lens.waitForFunction(() => document.body.innerText.toLowerCase().includes('start rec'))
  console.log('PASS Lens shows the screen, area and window recording controls')
}

async function main() {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'omni-smoke-'))
  const root = path.join(temp, 'MyDigitalLife')
  const profile = path.join(temp, 'profile')
  await Promise.all([fs.mkdir(profile), fs.mkdir(root)])
  await fs.writeFile(path.join(profile, 'AppConfig.json'), JSON.stringify({ rootPath: root }))
  const packaged = process.env.OMNI_SMOKE_APP
  const args = [
    '--user-data-dir=' + profile,
    '--remote-debugging-port=' + (process.env.OMNI_SMOKE_PORT || '0')
  ]
  if (!packaged) args.push(project)
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  const child = spawn(packaged || require('electron'), args, {
    env,
    stdio: ['ignore', 'ignore', 'pipe']
  })
  let log = ''
  child.stderr.on('data', (chunk) => {
    log = (log + chunk).slice(-65536)
  })
  let launchError
  child.once('error', (e) => {
    launchError = e
  })
  const stopped = new Promise((resolve) => child.once('close', resolve))
  let browser
  try {
    const endpoint = await until('Electron startup', () => {
      if (launchError || child.exitCode !== null || child.signalCode) {
        throw launchError || new Error('Electron exited during startup. ' + log)
      }
      return log.match(/DevTools listening on (ws:\/\/[^\s]+)/)?.[1]
    })
    browser = await puppeteer.connect({ browserWSEndpoint: endpoint, defaultViewport: null })
    await check(browser, root)
  } finally {
    await browser?.disconnect()
    child.kill()
    if ((await Promise.race([stopped.then(() => true), delay(3000, false)])) === false)
      child.kill('SIGKILL')
    await stopped
    await fs.rm(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 })
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
