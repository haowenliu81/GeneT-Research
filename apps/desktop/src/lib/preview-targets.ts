const PREVIEW_MARKDOWN_RE = /\[Preview:[^\]]+\]\((?<href>#preview[:/][^)]+)\)/gi

// Keep this deliberately file-oriented. Inline code is also used for commands,
// package names, model IDs, and scientific notation, so treating every dotted
// token as a file creates a noisy chat surface. Explicit paths (./, /, ~/,
// drive letters, or a directory segment) may use any extension; bare names are
// limited to formats Hermes can reasonably preview or hand off to a future
// domain renderer.
const BARE_FILE_EXTENSIONS = new Set([
  'avi',
  'bam',
  'bed',
  'bmp',
  'c',
  'cif',
  'conf',
  'cpp',
  'css',
  'csv',
  'dicom',
  'dcm',
  'doc',
  'docx',
  'fasta',
  'fastq',
  'fa',
  'fq',
  'gif',
  'go',
  'graphql',
  'h',
  'h5',
  'h5ad',
  'hpp',
  'htm',
  'html',
  'ipynb',
  'java',
  'jpeg',
  'jpg',
  'js',
  'json',
  'jsx',
  'kotlin',
  'log',
  'lua',
  'm4a',
  'md',
  'mdx',
  'mjs',
  'mkv',
  'mmcif',
  'mov',
  'mp3',
  'mp4',
  'npy',
  'npz',
  'ogg',
  'opus',
  'parquet',
  'pdb',
  'pdf',
  'png',
  'py',
  'r',
  'rb',
  'rs',
  'sam',
  'sdf',
  'sh',
  'sql',
  'svg',
  'tar',
  'tif',
  'tiff',
  'toml',
  'ts',
  'tsv',
  'tsx',
  'txt',
  'vcf',
  'wav',
  'webm',
  'webp',
  'xls',
  'xlsx',
  'xml',
  'yaml',
  'yml',
  'zip',
  'zsh'
])

const BARE_FILE_NAMES = new Set([
  'dockerfile',
  'license',
  'makefile',
  'procfile',
  'readme'
])

function decodeLocalTarget(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

function trimFileLocationSuffix(value: string): string {
  // Markdown/code references commonly carry editor locations. The preview
  // pane currently opens the file (not a particular line), so strip only
  // unambiguous suffixes and leave legitimate colons/hash characters alone.
  return value.replace(/#L\d+(?:C\d+)?$/i, '').replace(/:\d+(?::\d+)?$/, '')
}

function cleanLocalFileTarget(value: string): string {
  const trimmed = value.trim().replace(/^<|>$/g, '')
  const decoded = decodeLocalTarget(trimmed)

  return trimFileLocationSuffix(decoded)
}

function hasUnsupportedScheme(value: string): boolean {
  return /^[a-z][a-z\d+.-]*:/i.test(value) && !/^file:/i.test(value) && !/^[a-z]:[\\/]/i.test(value)
}

/**
 * Returns a conservative local-file target for ordinary Markdown links and
 * exact inline-code paths. Existence and sensitivity are intentionally not
 * decided here: Electron's normalizePreviewTarget IPC remains the authority.
 */
export function localFileTargetFromText(value?: string | null): string | null {
  if (!value) {
    return null
  }

  const target = cleanLocalFileTarget(value)

  if (
    !target ||
    target.includes('\n') ||
    target.includes('\r') ||
    target.endsWith('/') ||
    target.endsWith('\\') ||
    /^https?:\/\//i.test(target) ||
    hasUnsupportedScheme(target)
  ) {
    return null
  }

  const explicitPath =
    /^file:\/\//i.test(target) ||
    /^(?:\/|~[\\/]|\.{1,2}[\\/]|[a-z]:[\\/]|\\\\)/i.test(target) ||
    /[\\/]/.test(target)

  if (explicitPath) {
    return target
  }

  // A bare inline value with spaces is much more likely to be a command or a
  // sentence fragment than a file. Markdown links with spaces normally arrive
  // URL-encoded and are still handled when they include a directory segment.
  if (/\s/.test(target)) {
    return null
  }

  const lower = target.toLowerCase()
  const basename = lower.split(/[\\/]/).pop() || lower
  const extensionIndex = basename.lastIndexOf('.')
  const extension = extensionIndex >= 0 ? basename.slice(extensionIndex + 1) : ''

  return BARE_FILE_NAMES.has(basename) || BARE_FILE_EXTENSIONS.has(extension) ? target : null
}

export function localFileTargetFromMarkdownHref(href?: string): string | null {
  if (!href || href.startsWith('#preview:') || href.startsWith('#preview/')) {
    return null
  }

  if (href.startsWith('#file:') || href.startsWith('#file/')) {
    try {
      return decodeURIComponent(href.slice('#file'.length + 1))
    } catch {
      return null
    }
  }

  return localFileTargetFromText(href)
}

export function localFileMarkdownHref(target: string): string {
  return `#file/${encodeURIComponent(target)}`
}

export function stripPreviewTargets(text: string): string {
  return text
    .replace(PREVIEW_MARKDOWN_RE, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function extractPreviewTargets(text: string): string[] {
  const targets: string[] = []
  const seen = new Set<string>()

  for (const match of text.matchAll(PREVIEW_MARKDOWN_RE)) {
    const target = previewTargetFromMarkdownHref(match.groups?.href)

    if (target && !seen.has(target)) {
      seen.add(target)
      targets.push(target)
    }
  }

  return targets
}

export function previewMarkdownHref(target: string): string {
  return `#preview/${encodeURIComponent(target)}`
}

export function previewTargetFromMarkdownHref(href?: string): string | null {
  if (!href?.startsWith('#preview:') && !href?.startsWith('#preview/')) {
    return null
  }

  try {
    return decodeURIComponent(href.slice('#preview'.length + 1))
  } catch {
    return null
  }
}

export function previewName(target: string): string {
  try {
    const url = new URL(target)

    if (url.protocol === 'file:') {
      return decodeURIComponent(url.pathname).split(/[\\/]/).filter(Boolean).pop() || target
    }

    const file = url.pathname.split('/').filter(Boolean).pop()

    return file || url.host
  } catch {
    return target.split(/[\\/]/).filter(Boolean).pop() || target
  }
}

export function previewDisplayLabel(target: string): string {
  const escaped = previewName(target).replace(/[[\]\\]/g, '\\$&')

  return `Preview: ${escaped}`
}
