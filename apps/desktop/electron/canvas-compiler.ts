import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import ts from 'typescript'

const CANVAS_SOURCE_SUFFIX = '.canvas.tsx'
const MAX_CANVAS_SOURCE_BYTES = 512 * 1024

const BLOCKED_IDENTIFIERS = new Set([
  'Bun',
  'Deno',
  'EventSource',
  'Function',
  'SharedWorker',
  'WebAssembly',
  'WebSocket',
  'Worker',
  'XMLHttpRequest',
  'clearInterval',
  'clearTimeout',
  'crypto',
  'document',
  'eval',
  'fetch',
  'global',
  'globalThis',
  'history',
  'indexedDB',
  'localStorage',
  'location',
  'navigator',
  'open',
  'opener',
  'parent',
  'process',
  'queueMicrotask',
  'requestAnimationFrame',
  'require',
  'self',
  'sessionStorage',
  'setImmediate',
  'setInterval',
  'setTimeout',
  'top',
  'window'
])

const BLOCKED_PROPERTIES = new Set([
  '__defineGetter__',
  '__defineSetter__',
  '__proto__',
  'constructor',
  'dangerouslySetInnerHTML',
  'prototype',
  'random',
  'sendBeacon'
])

const BLOCKED_JSX_TAGS = new Set([
  'base',
  'embed',
  'form',
  'iframe',
  'link',
  'meta',
  'object',
  'script',
  'style',
  'webview'
])

const BLOCKED_LOOP_KINDS = new Set<ts.SyntaxKind>([
  ts.SyntaxKind.DoStatement,
  ts.SyntaxKind.ForInStatement,
  ts.SyntaxKind.ForOfStatement,
  ts.SyntaxKind.ForStatement,
  ts.SyntaxKind.WhileStatement
])

export interface CanvasCompileOptions {
  assetRoot: string
  cacheRoot: string
  sourcePath: string
}

export interface CompiledCanvasPreview {
  canvasId: string
  htmlPath: string
  preloadUrl: string
  sourceHash: string
  url: string
  watchUrl: string
}

export interface CanvasValidationIssue {
  column: number
  line: number
  message: string
}

interface CanvasCacheMetadata {
  assetRoot: string
  sourceHash: string
  sourcePath: string
  version: 1
}

export class CanvasCompileError extends Error {
  readonly issues: CanvasValidationIssue[]

  constructor(message: string, issues: CanvasValidationIssue[] = []) {
    super(message)
    this.name = 'CanvasCompileError'
    this.issues = issues
  }
}

function canvasPathId(sourcePath: string): string {
  return crypto.createHash('sha256').update(sourcePath).digest('hex').slice(0, 24)
}

function sourceDigest(source: string): string {
  return crypto.createHash('sha256').update(source).digest('hex')
}

function nodeLocation(sourceFile: ts.SourceFile, node: ts.Node): Pick<CanvasValidationIssue, 'column' | 'line'> {
  const point = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))

  return { column: point.character + 1, line: point.line + 1 }
}

function issue(sourceFile: ts.SourceFile, node: ts.Node, message: string): CanvasValidationIssue {
  return { ...nodeLocation(sourceFile, node), message }
}

function hasModifier(node: ts.Node, kind: ts.SyntaxKind): boolean {
  return Boolean(ts.canHaveModifiers(node) && ts.getModifiers(node)?.some(modifier => modifier.kind === kind))
}

function isIdentifierReference(node: ts.Identifier): boolean {
  const parent = node.parent

  if (
    (ts.isPropertyAccessExpression(parent) && parent.name === node) ||
    (ts.isPropertyAssignment(parent) && parent.name === node) ||
    (ts.isMethodDeclaration(parent) && parent.name === node) ||
    (ts.isPropertyDeclaration(parent) && parent.name === node) ||
    (ts.isBindingElement(parent) && parent.name === node) ||
    (ts.isVariableDeclaration(parent) && parent.name === node) ||
    (ts.isParameter(parent) && parent.name === node) ||
    (ts.isFunctionDeclaration(parent) && parent.name === node) ||
    (ts.isClassDeclaration(parent) && parent.name === node) ||
    ts.isImportClause(parent) ||
    ts.isImportSpecifier(parent) ||
    ts.isNamespaceImport(parent) ||
    ts.isExportSpecifier(parent) ||
    ts.isInterfaceDeclaration(parent) ||
    ts.isTypeAliasDeclaration(parent) ||
    ts.isTypeParameterDeclaration(parent) ||
    ts.isQualifiedName(parent) ||
    ts.isJsxAttribute(parent) ||
    ts.isJsxOpeningElement(parent) ||
    ts.isJsxClosingElement(parent) ||
    ts.isJsxSelfClosingElement(parent)
  ) {
    return false
  }

  return true
}

function jsxTagName(node: ts.JsxOpeningLikeElement): string {
  const tag = node.tagName

  // Only lowercase JSX identifiers are intrinsic HTML/SVG tags. Uppercase
  // identifiers are imported React components (`Link`, `EvidenceGraph`, …)
  // and must not be normalized into blocked intrinsic names such as <link>.
  if (ts.isIdentifier(tag) && /^[a-z]/.test(tag.text)) {
    return tag.text
  }

  return ''
}

function diagnosticIssue(diagnostic: ts.Diagnostic, sourceFile: ts.SourceFile): CanvasValidationIssue {
  const start = diagnostic.start ?? 0
  const point = sourceFile.getLineAndCharacterOfPosition(Math.min(start, sourceFile.getFullText().length))

  return {
    column: point.character + 1,
    line: point.line + 1,
    message: ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')
  }
}

export function isCanvasSourcePath(value: string): boolean {
  return value.toLowerCase().endsWith(CANVAS_SOURCE_SUFFIX)
}

/**
 * Validate the deliberately narrow Canvas authoring language.
 *
 * The resulting page still runs in a sandboxed, CSP-locked webview. This pass
 * is defense in depth and gives authors useful diagnostics before anything is
 * mounted; it is not treated as a general JavaScript sandbox.
 */
export function validateCanvasSource(source: string, fileName = `artifact${CANVAS_SOURCE_SUFFIX}`): void {
  const sourceFile = ts.createSourceFile(fileName, source, ts.ScriptTarget.ESNext, true, ts.ScriptKind.TSX)

  const parseDiagnostics =
    (sourceFile as ts.SourceFile & { parseDiagnostics?: readonly ts.Diagnostic[] }).parseDiagnostics ?? []

  const issues: CanvasValidationIssue[] = parseDiagnostics.map(diagnostic => diagnosticIssue(diagnostic, sourceFile))
  let hasDefaultExport = false

  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node)) {
      const moduleName = ts.isStringLiteral(node.moduleSpecifier) ? node.moduleSpecifier.text : ''

      if (moduleName !== '@hermes/canvas') {
        issues.push(issue(sourceFile, node, 'Canvas files may import only from @hermes/canvas.'))
      }

      if (
        node.importClause?.name ||
        (node.importClause?.namedBindings && ts.isNamespaceImport(node.importClause.namedBindings))
      ) {
        issues.push(
          issue(
            sourceFile,
            node,
            'Use named imports from @hermes/canvas; default and namespace imports are not allowed.'
          )
        )
      }
    } else if (ts.isImportEqualsDeclaration(node) || ts.isExportDeclaration(node)) {
      issues.push(issue(sourceFile, node, 'Import-equals and re-export declarations are not allowed in Canvas files.'))
    } else if (ts.isExportAssignment(node)) {
      if (node.isExportEquals) {
        issues.push(issue(sourceFile, node, 'Use an ES default export, not export =.'))
      } else {
        hasDefaultExport = true
      }
    } else if (
      (ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) &&
      hasModifier(node, ts.SyntaxKind.DefaultKeyword) &&
      hasModifier(node, ts.SyntaxKind.ExportKeyword)
    ) {
      hasDefaultExport = true
    }

    if (BLOCKED_LOOP_KINDS.has(node.kind)) {
      issues.push(
        issue(
          sourceFile,
          node,
          'Unbounded loop statements are not allowed; derive display data with finite array operations.'
        )
      )
    }

    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      issues.push(issue(sourceFile, node, 'Dynamic import is not allowed in Canvas files.'))
    }

    if (ts.isAwaitExpression(node) || hasModifier(node, ts.SyntaxKind.AsyncKeyword)) {
      issues.push(issue(sourceFile, node, 'Async runtime work is not allowed in Canvas files. Keep all data inline.'))
    }

    if (ts.isIdentifier(node) && BLOCKED_IDENTIFIERS.has(node.text) && isIdentifierReference(node)) {
      issues.push(issue(sourceFile, node, `${node.text} is not available in the Canvas sandbox.`))
    }

    if (ts.isPropertyAccessExpression(node) && BLOCKED_PROPERTIES.has(node.name.text)) {
      issues.push(issue(sourceFile, node.name, `${node.name.text} is not allowed in Canvas files.`))
    }

    if (
      ts.isElementAccessExpression(node) &&
      ts.isStringLiteralLike(node.argumentExpression) &&
      BLOCKED_PROPERTIES.has(node.argumentExpression.text)
    ) {
      issues.push(
        issue(sourceFile, node.argumentExpression, `${node.argumentExpression.text} is not allowed in Canvas files.`)
      )
    }

    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tagName = jsxTagName(node)

      if (BLOCKED_JSX_TAGS.has(tagName)) {
        issues.push(issue(sourceFile, node, `<${tagName}> is not allowed in Canvas files.`))
      }

      for (const attribute of node.attributes.properties) {
        if (ts.isJsxAttribute(attribute) && attribute.name.getText(sourceFile) === 'dangerouslySetInnerHTML') {
          issues.push(issue(sourceFile, attribute, 'dangerouslySetInnerHTML is not allowed in Canvas files.'))
        }
      }
    }

    ts.forEachChild(node, visit)
  }

  visit(sourceFile)

  if (!hasDefaultExport) {
    issues.push({ column: 1, line: 1, message: 'Canvas files must default-export one top-level component.' })
  }

  if (issues.length > 0) {
    throw new CanvasCompileError(issues.map(item => `${item.line}:${item.column} ${item.message}`).join('\n'), issues)
  }
}

export function transpileCanvasSource(source: string, fileName: string): string {
  validateCanvasSource(source, fileName)

  const result = ts.transpileModule(source, {
    compilerOptions: {
      esModuleInterop: true,
      isolatedModules: true,
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      target: ts.ScriptTarget.ES2022
    },
    fileName,
    reportDiagnostics: true
  })

  const errors = (result.diagnostics ?? []).filter(diagnostic => diagnostic.category === ts.DiagnosticCategory.Error)

  if (errors.length > 0) {
    const sourceFile = ts.createSourceFile(fileName, source, ts.ScriptTarget.ESNext, true, ts.ScriptKind.TSX)
    const issues = errors.map(diagnostic => diagnosticIssue(diagnostic, sourceFile))

    throw new CanvasCompileError(issues.map(item => `${item.line}:${item.column} ${item.message}`).join('\n'), issues)
  }

  return result.outputText
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function atomicWrite(filePath: string, content: string): Promise<void> {
  const temporaryPath = `${filePath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`

  return fs.promises.writeFile(temporaryPath, content, 'utf8').then(() => fs.promises.rename(temporaryPath, filePath))
}

async function readMetadata(metadataPath: string): Promise<CanvasCacheMetadata | null> {
  try {
    const parsed = JSON.parse(await fs.promises.readFile(metadataPath, 'utf8')) as Partial<CanvasCacheMetadata>

    return parsed.version === 1 &&
      typeof parsed.assetRoot === 'string' &&
      typeof parsed.sourceHash === 'string' &&
      typeof parsed.sourcePath === 'string'
      ? (parsed as CanvasCacheMetadata)
      : null
  } catch {
    return null
  }
}

export async function compileCanvasFile(options: CanvasCompileOptions): Promise<CompiledCanvasPreview> {
  const sourcePath = await fs.promises.realpath(path.resolve(options.sourcePath))

  if (!isCanvasSourcePath(sourcePath)) {
    throw new CanvasCompileError(`Canvas source must end with ${CANVAS_SOURCE_SUFFIX}.`)
  }

  const stat = await fs.promises.stat(sourcePath)

  if (!stat.isFile()) {
    throw new CanvasCompileError('Canvas source is not a regular file.')
  }

  if (stat.size > MAX_CANVAS_SOURCE_BYTES) {
    throw new CanvasCompileError(`Canvas source exceeds the ${MAX_CANVAS_SOURCE_BYTES / 1024} KB limit.`)
  }

  const source = await fs.promises.readFile(sourcePath, 'utf8')
  const sourceHash = sourceDigest(source)
  const canvasId = canvasPathId(sourcePath)
  const assetRoot = path.resolve(options.assetRoot)
  const outputDir = path.join(path.resolve(options.cacheRoot), canvasId)
  const htmlPath = path.join(outputDir, 'index.html')
  const modulePath = path.join(outputDir, 'canvas-module.js')
  const metadataPath = path.join(outputDir, 'metadata.json')
  const hostScriptUrl = pathToFileURL(path.join(assetRoot, 'canvas-host.js')).toString()
  const hostStyleUrl = pathToFileURL(path.join(assetRoot, 'canvas-host.css')).toString()
  const preloadUrl = pathToFileURL(path.join(assetRoot, 'canvas-preload.js')).toString()
  const watchUrl = pathToFileURL(sourcePath).toString()

  await fs.promises.mkdir(outputDir, { recursive: true })

  const metadata = await readMetadata(metadataPath)

  if (
    metadata?.sourceHash === sourceHash &&
    metadata.sourcePath === sourcePath &&
    metadata.assetRoot === assetRoot &&
    fs.existsSync(htmlPath) &&
    fs.existsSync(modulePath)
  ) {
    return {
      canvasId,
      htmlPath,
      preloadUrl,
      sourceHash,
      url: pathToFileURL(htmlPath).toString(),
      watchUrl
    }
  }

  const compiled = transpileCanvasSource(source, sourcePath)

  const moduleSource = [
    'window.__HERMES_CANVAS_FACTORY__ = function hermesCanvasModule(require, module, exports) {',
    compiled,
    '};',
    `//# sourceURL=${watchUrl}`
  ].join('\n')

  const title = escapeHtml(path.basename(sourcePath, CANVAS_SOURCE_SUFFIX))

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta
      http-equiv="Content-Security-Policy"
      content="default-src 'none'; script-src 'self' file:; style-src 'self' 'unsafe-inline' file:; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'none'; media-src 'none'; object-src 'none'; frame-src 'none'; worker-src 'none'; base-uri 'none'; form-action 'none'"
    />
    <meta name="color-scheme" content="light dark" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title}</title>
    <link rel="stylesheet" href="${escapeHtml(hostStyleUrl)}" />
  </head>
  <body>
    <main id="hermes-canvas-root" data-canvas-id="${canvasId}"></main>
    <div id="hermes-canvas-error" hidden></div>
    <script src="./canvas-module.js"></script>
    <script src="${escapeHtml(hostScriptUrl)}"></script>
  </body>
</html>
`

  await Promise.all([
    atomicWrite(modulePath, moduleSource),
    atomicWrite(htmlPath, html),
    atomicWrite(
      metadataPath,
      JSON.stringify({ assetRoot, sourceHash, sourcePath, version: 1 } satisfies CanvasCacheMetadata, null, 2)
    )
  ])

  return {
    canvasId,
    htmlPath,
    preloadUrl,
    sourceHash,
    url: pathToFileURL(htmlPath).toString(),
    watchUrl
  }
}
