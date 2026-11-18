import { listAssets, type AssetKind } from '../../../shared/assets'

export async function loadWorkspaceAssets() {
  const files = await Promise.all(
    ['Notes', 'Library', 'Inbox'].map((dir) => window.api.getFiles(dir))
  )
  return listAssets(files.flat())
}

export type WorkspaceAsset = Awaited<ReturnType<typeof loadWorkspaceAssets>>[number]

export async function openWorkspaceAsset(file: { type: AssetKind; path: string }) {
  if (file.type === 'note') {
    window.api.editorOpenFile({ path: file.path, type: 'note' })
  } else if (/\.pdf$/i.test(file.path)) {
    try {
      await window.api.openPdf(file.path)
    } catch (error) {
      alert(`Could not open PDF: ${error instanceof Error ? error.message : String(error)}`)
    }
  } else {
    window.api.openVault(file.path)
  }
}
