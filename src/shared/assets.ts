const extensions = {
  note: ['md'],
  book: ['epub', 'pdf'],
  video: ['mp4', 'webm', 'mkv', 'mov'],
  image: ['png', 'jpg', 'jpeg', 'gif', 'webp']
}

export type AssetKind = keyof typeof extensions
export type ImportTarget = 'Library' | 'Notes' | 'Bookshelf' | 'Gallery'

export function assetKind(name: string): AssetKind | undefined {
  const extension = /\.([^./\\]+)$/.exec(name)?.[1].toLowerCase()
  if (!extension) return undefined
  return (Object.keys(extensions) as AssetKind[]).find((kind) =>
    extensions[kind].includes(extension)
  )
}

export function importExtensions(target: ImportTarget): string[] {
  switch (target) {
    case 'Notes':
      return extensions.note
    case 'Bookshelf':
      return extensions.book
    case 'Gallery':
      return [...extensions.image, ...extensions.video]
    case 'Library':
      return Object.values(extensions).flat()
  }
}

export function listAssets<T extends { name: string; isDirectory: boolean }>(files: T[]) {
  return files.flatMap((file) => {
    const type = assetKind(file.name)
    return !file.isDirectory && type ? [{ ...file, type }] : []
  })
}

export function assetUrl(path: string): string {
  return 'atom://' + path.split('/').map(encodeURIComponent).join('/')
}
