import { buildHermesWebSocketUrl, type GatewayWsUrlResult } from '@hermes/shared'

import type {
  DesktopActiveProfile,
  DesktopBootProgress,
  DesktopBootstrapState,
  DesktopCloudAgentSignInResult,
  DesktopCloudDiscoverResult,
  DesktopCloudStatus,
  DesktopConnectionConfig,
  DesktopConnectionConfigInput,
  DesktopConnectionProbeResult,
  DesktopConnectionTestResult,
  DesktopMarketplaceSearchItem,
  DesktopMarketplaceThemeResult,
  DesktopOauthLoginResult,
  DesktopOauthLogoutResult,
  DesktopUninstallResult,
  DesktopUninstallSummary,
  DesktopUpdateApplyResult,
  DesktopUpdateStatus,
  DesktopVersionInfo,
  HermesApiRequest,
  HermesConnection,
  HermesGitBaseBranch,
  HermesGitBranch,
  HermesGitWorktree,
  HermesNotification,
  HermesPreviewTarget,
  HermesPreviewWatch,
  HermesReadDirResult,
  HermesReadFileTextResult,
  HermesRepoStatus,
  HermesReviewList,
  HermesReviewShipInfo,
  HermesSelectPathsOptions,
  HermesTerminalExit,
  HermesTerminalSession,
  HermesTitleBarTheme
} from '@/global'
import { isBlockedOfficialHermesUrl } from '@/lib/airgap'
import { localPreviewTarget } from '@/lib/local-preview'

declare global {
  interface Window {
    __HERMES_SESSION_TOKEN__?: string
    __HERMES_AUTH_REQUIRED__?: boolean
    __HERMES_BASE_PATH__?: string
    __HERMES_WEB_MODE__?: boolean
    __HERMES_WEB_PROFILE__?: string | null
    __HERMES_WEB_USER__?: string | null
  }
}

const SESSION_HEADER = 'X-Hermes-Session-Token'
const VIRTUAL_UPLOAD_PREFIX = 'hermes-web://upload/'
const DEFAULT_API_TIMEOUT_MS = 60_000

const virtualFiles = new Map<string, File>()
const fileToVirtualPath = new WeakMap<File, string>()
let virtualUploadCounter = 0

function noopUnsub(): () => void {
  return () => {}
}

function readBasePath(): string {
  const raw = window.__HERMES_BASE_PATH__ ?? ''

  if (!raw) {
    return ''
  }

  const withLead = raw.startsWith('/') ? raw : `/${raw}`

  return withLead.replace(/\/+$/, '')
}

function readBaseUrl(): string {
  return `${window.location.origin}${readBasePath()}`
}

function lockedWebProfile(): string | null {
  const raw = window.__HERMES_WEB_PROFILE__
  if (typeof raw !== 'string') {
    return null
  }
  const name = raw.trim()
  return name || null
}

function authRequired(): boolean {
  return Boolean(window.__HERMES_AUTH_REQUIRED__)
}

function sessionToken(): string {
  return window.__HERMES_SESSION_TOKEN__ ?? ''
}

function isVirtualPath(filePath: string): boolean {
  return filePath.startsWith(VIRTUAL_UPLOAD_PREFIX)
}

function virtualFile(filePath: string): File | undefined {
  return virtualFiles.get(filePath)
}

function registerVirtualFile(file: File): string {
  const existing = fileToVirtualPath.get(file)

  if (existing) {
    return existing
  }

  virtualUploadCounter += 1
  const id = `${virtualUploadCounter}-${crypto.randomUUID()}`
  const path = `${VIRTUAL_UPLOAD_PREFIX}${id}/${encodeURIComponent(file.name)}`
  virtualFiles.set(path, file)
  fileToVirtualPath.set(file, path)

  return path
}

function appendProfileParam(path: string, profile?: string | null): string {
  if (!profile || path.includes('profile=')) {
    return path
  }

  return `${path}${path.includes('?') ? '&' : '?'}profile=${encodeURIComponent(profile)}`
}

function resolveApiUrl(path: string, profile?: string | null): string {
  const basePath = readBasePath()
  const effective = profile ?? lockedWebProfile()
  const relative = appendProfileParam(path.startsWith('/') ? path : `/${path}`, effective)

  return `${basePath}${relative}`
}

function buildTokenWsUrl(token = sessionToken()): string {
  return buildHermesWebSocketUrl({
    authParam: ['token', token],
    basePath: readBasePath(),
    path: '/api/ws'
  })
}

async function mintWsTicket(): Promise<GatewayWsUrlResult> {
  const res = await fetch(resolveApiUrl('/api/auth/ws-ticket'), {
    credentials: 'include',
    method: 'POST'
  })

  if (res.status === 401 || res.status === 403) {
    return {
      error: 'Your remote gateway session has expired. Sign in again.',
      needsOauthLogin: true,
      ok: false
    }
  }

  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText)

    return {
      error: text || `Could not mint WebSocket ticket (HTTP ${res.status}).`,
      ok: false
    }
  }

  const body = (await res.json()) as { ticket?: string }

  if (!body.ticket) {
    return { error: 'WebSocket ticket response was missing a ticket.', ok: false }
  }

  return {
    ok: true,
    wsUrl: buildHermesWebSocketUrl({
      authParam: ['ticket', body.ticket],
      basePath: readBasePath(),
      path: '/api/ws'
    })
  }
}

async function resolveGatewayWsUrl(): Promise<GatewayWsUrlResult> {
  if (authRequired()) {
    return mintWsTicket()
  }

  return buildTokenWsUrl()
}

function buildConnection(): HermesConnection {
  const token = sessionToken()
  const oauth = authRequired()

  return {
    authMode: oauth ? 'oauth' : 'token',
    baseUrl: readBaseUrl(),
    isFullscreen: false,
    logs: [],
    mode: 'remote',
    nativeOverlayWidth: 0,
    source: 'env',
    token,
    windowButtonPosition: null,
    wsUrl: oauth ? buildHermesWebSocketUrl({ basePath: readBasePath(), path: '/api/ws' }) : buildTokenWsUrl(token)
  }
}

function currentConnectionConfig(profile?: string | null): DesktopConnectionConfig {
  const token = sessionToken()
  const oauth = authRequired()
  const locked = lockedWebProfile()

  return {
    cloudOrg: '',
    envOverride: false,
    mode: 'remote',
    profile: profile ?? locked,
    remoteAuthMode: oauth ? 'oauth' : 'token',
    remoteOauthConnected: oauth,
    remoteTokenPreview: token ? `${token.slice(0, 4)}…` : null,
    remoteTokenSet: Boolean(token),
    remoteUrl: readBaseUrl()
  }
}

function readyBootProgress(): DesktopBootProgress {
  return {
    error: null,
    fakeMode: false,
    message: 'Ready',
    phase: 'renderer.ready',
    progress: 100,
    running: false,
    timestamp: Date.now()
  }
}

function inactiveBootstrapState(): DesktopBootstrapState {
  return {
    active: false,
    completedAt: null,
    error: null,
    log: [],
    manifest: null,
    stages: {},
    startedAt: null,
    unsupportedPlatform: null
  }
}

function webVersionInfo(): DesktopVersionInfo {
  return {
    appVersion: 'web',
    electronVersion: 'n/a',
    hermesRoot: '',
    nodeVersion: 'n/a',
    platform: typeof navigator !== 'undefined' ? navigator.platform : 'web'
  }
}

async function webApi<T>(request: HermesApiRequest): Promise<T> {
  const url = resolveApiUrl(request.path, request.profile)
  const headers = new Headers()
  const timeoutMs = request.timeoutMs ?? DEFAULT_API_TIMEOUT_MS
  const controller = new AbortController()
  const timer = window.setTimeout(() => {
    controller.abort(new DOMException(`Request timed out after ${timeoutMs}ms`, 'TimeoutError'))
  }, timeoutMs)

  if (!authRequired()) {
    const token = sessionToken()

    if (token) {
      headers.set('Authorization', `Bearer ${token}`)
      if (!headers.has(SESSION_HEADER)) {
        headers.set(SESSION_HEADER, token)
      }
    }
  }

  let body: BodyInit | undefined

  if (request.upload) {
    const form = new FormData()
    form.append(
      'file',
      new Blob([request.upload.bytes], { type: request.upload.contentType || 'application/octet-stream' }),
      request.upload.filename
    )
    body = form
  } else if (request.body !== undefined) {
    headers.set('Content-Type', 'application/json')
    body = JSON.stringify(request.body)
  }

  try {
    const res = await fetch(url, {
      body,
      credentials: 'include',
      headers,
      method: request.method || 'GET',
      signal: controller.signal
    })

    const text = await res.text()

    if (!res.ok) {
      throw new Error(`${res.status}: ${text || res.statusText}`)
    }

    if (!text) {
      return null as T
    }

    return JSON.parse(text) as T
  } catch (error) {
    // fetch rejects AbortError even when we abort(TimeoutError); rethrow the
    // timeout reason so notifyError can surface a real timeout instead of silence.
    if (controller.signal.aborted) {
      const reason = controller.signal.reason

      if (reason instanceof DOMException && reason.name === 'TimeoutError') {
        throw reason
      }

      if (reason instanceof Error && /timed out/i.test(reason.message)) {
        throw reason
      }
    }

    throw error
  } finally {
    window.clearTimeout(timer)
  }
}

async function readRemoteFileText(filePath: string): Promise<HermesReadFileTextResult> {
  return webApi<HermesReadFileTextResult>({
    path: `/api/fs/read-text?path=${encodeURIComponent(filePath)}`
  })
}

async function readRemoteFileDataUrl(filePath: string): Promise<string> {
  const result = await webApi<string | { dataUrl?: string }>({
    path: `/api/fs/read-data-url?path=${encodeURIComponent(filePath)}`
  })

  return typeof result === 'string' ? result : result.dataUrl || ''
}

async function readVirtualFileText(filePath: string): Promise<HermesReadFileTextResult> {
  const file = virtualFile(filePath)

  if (!file) {
    throw new Error(`Unknown virtual upload path: ${filePath}`)
  }

  return {
    byteSize: file.size,
    mimeType: file.type || 'application/octet-stream',
    path: filePath,
    text: await file.text()
  }
}

async function readVirtualFileDataUrl(filePath: string): Promise<string> {
  const file = virtualFile(filePath)

  if (!file) {
    throw new Error(`Unknown virtual upload path: ${filePath}`)
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader()

    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error || new Error('Could not read uploaded file.'))
    reader.readAsDataURL(file)
  })
}

async function normalizeWebPreviewTarget(target: string, baseDir?: string): Promise<HermesPreviewTarget | null> {
  const normalized = localPreviewTarget(target, baseDir)

  if (!normalized) {
    return null
  }

  const cleanTarget = target.trim().replace(/^`|`$/g, '').split(/[?#]/, 1)[0]?.toLowerCase() || ''

  if (cleanTarget.endsWith('.canvas.tsx')) {
    return {
      ...normalized,
      language: 'tsx',
      previewKind: 'text',
      renderMode: 'source'
    }
  }

  return normalized
}

function selectPathsWithInput(options?: HermesSelectPathsOptions): Promise<string[]> {
  return new Promise(resolve => {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = Boolean(options?.multiple)
    input.style.display = 'none'

    if (options?.directories) {
      input.webkitdirectory = true
    }

    if (options?.filters?.length) {
      input.accept = options.filters
        .flatMap(filter => filter.extensions.map(ext => (ext.startsWith('.') ? ext : `.${ext}`)))
        .join(',')
    }

    const finish = (paths: string[]) => {
      input.remove()
      resolve(paths)
    }

    input.addEventListener('change', () => {
      const files = Array.from(input.files ?? [])
      finish(files.map(file => registerVirtualFile(file)))
    })

    input.addEventListener('cancel', () => finish([]))

    document.body.appendChild(input)
    input.click()
  })
}

function buildBridge() {
  const connection = buildConnection()

  return {
    api: webApi,
    applyConnectionConfig: async (payload: DesktopConnectionConfigInput) => currentConnectionConfig(payload.profile),
    cancelBootstrap: async () => ({ cancelled: false, ok: false }),
    claimAmbientCue: async () => false,
    cloud: {
      agentSignIn: async (dashboardUrl: string): Promise<DesktopCloudAgentSignInResult> => ({
        baseUrl: dashboardUrl,
        connected: false
      }),
      discover: async (): Promise<DesktopCloudDiscoverResult> => ({ agents: [] }),
      login: async (): Promise<DesktopCloudStatus & { ok: boolean }> => ({
        ok: false,
        portalBaseUrl: readBaseUrl(),
        signedIn: false
      }),
      logout: async (): Promise<DesktopCloudStatus & { ok: boolean }> => ({
        ok: true,
        portalBaseUrl: readBaseUrl(),
        signedIn: false
      }),
      status: async (): Promise<DesktopCloudStatus> => ({
        portalBaseUrl: readBaseUrl(),
        signedIn: false
      })
    },
    fetchLinkTitle: async () => '',
    getBootProgress: async () => readyBootProgress(),
    getBootstrapState: async () => inactiveBootstrapState(),
    getConnection: async () => connection,
    getConnectionConfig: async (profile?: string | null) => currentConnectionConfig(profile),
    getGatewayWsUrl: async () => resolveGatewayWsUrl(),
    getPathForFile: (file: File) => registerVirtualFile(file),
    getRecentLogs: async () => ({ lines: [], path: '' }),
    getRemoteDisplayReason: async () => null,
    getVersion: async () => webVersionInfo(),
    git: {
      baseBranchList: async (): Promise<HermesGitBaseBranch[]> => [],
      branchList: async (): Promise<HermesGitBranch[]> => [],
      branchSwitch: async (_repoPath: string, branch: string) => ({ branch }),
      fileDiff: async () => '',
      repoStatus: async (): Promise<HermesRepoStatus | null> => null,
      review: {
        commit: async () => ({ ok: false }),
        commitContext: async () => ({ diff: '', recent: '' }),
        createPr: async () => ({ url: '' }),
        diff: async () => '',
        list: async (): Promise<HermesReviewList> => ({ base: null, files: [] }),
        push: async () => ({ ok: false }),
        revParse: async () => null,
        revert: async () => ({ ok: false }),
        shipInfo: async (): Promise<HermesReviewShipInfo> => ({ ghReady: false, pr: null }),
        stage: async () => ({ ok: false }),
        unstage: async () => ({ ok: false })
      },
      scanRepos: async () => [] as { label: string; root: string }[],
      worktreeAdd: async () => ({ branch: '', path: '', repoRoot: '' }),
      worktreeList: async (): Promise<HermesGitWorktree[]> => [],
      worktreeRemove: async (_repoPath: string, worktreePath: string) => ({ removed: worktreePath })
    },
    gitRoot: async (filePath: string) =>
      (await webApi<{ root: string | null }>({ path: `/api/fs/git-root?path=${encodeURIComponent(filePath)}` })).root,
    normalizePreviewTarget: normalizeWebPreviewTarget,
    notify: async (payload: HermesNotification) => {
      if (typeof Notification === 'undefined' || !Notification.requestPermission) {
        return false
      }

      if (Notification.permission === 'default') {
        await Notification.requestPermission()
      }

      if (Notification.permission !== 'granted') {
        return false
      }

      new Notification(payload.title || 'Hermes', {
        body: payload.body,
        silent: payload.silent
      })

      return true
    },
    oauthLoginConnectionConfig: async (remoteUrl: string): Promise<DesktopOauthLoginResult> => ({
      baseUrl: remoteUrl || readBaseUrl(),
      connected: authRequired(),
      ok: authRequired()
    }),
    oauthLogoutConnectionConfig: async (): Promise<DesktopOauthLogoutResult> => ({
      connected: false,
      ok: true
    }),
    onBackendExit: noopUnsub,
    onBootProgress: noopUnsub,
    onBootstrapEvent: noopUnsub,
    onClosePreviewRequested: noopUnsub,
    onConnectionApplied: noopUnsub,
    onDeepLink: noopUnsub,
    onFocusSession: noopUnsub,
    onNotificationAction: noopUnsub,
    onOpenUpdatesRequested: noopUnsub,
    onPowerResume: noopUnsub,
    onPreviewFileChanged: noopUnsub,
    onWindowStateChanged: noopUnsub,
    openDir: async () => ({ error: 'not available in web mode', ok: false }),
    openExternal: async (url: string) => {
      if (isBlockedOfficialHermesUrl(url)) {
        console.warn('[hermes-web] blocked official Hermes/Nous URL in air-gap mode:', url)
        return
      }

      window.open(url, '_blank', 'noopener,noreferrer')
    },
    openPreviewInBrowser: async (url: string) => {
      if (isBlockedOfficialHermesUrl(url)) {
        console.warn('[hermes-web] blocked official Hermes/Nous URL in air-gap mode:', url)
        return
      }

      window.open(url, '_blank', 'noopener,noreferrer')
    },
    openSessionWindow: async () => ({ error: 'not available in web mode', ok: false }),
    openWindow: async () => ({ error: 'not available in web mode', ok: false }),
    isBiomedicalDistribution: true,
    petOverlay: {
      close: async () => ({ ok: false }),
      control: () => {},
      onControl: noopUnsub,
      onState: noopUnsub,
      open: async () => ({ ok: false }),
      pushState: () => {},
      setBounds: () => {},
      setFocusable: () => {},
      setIgnoreMouse: () => {}
    },
    probeConnectionConfig: async (remoteUrl: string): Promise<DesktopConnectionProbeResult> => ({
      authMode: authRequired() ? 'oauth' : 'token',
      baseUrl: remoteUrl || readBaseUrl(),
      error: null,
      providers: [],
      reachable: true,
      version: null
    }),
    profile: {
      get: async (): Promise<DesktopActiveProfile> => ({ profile: lockedWebProfile() }),
      set: async (): Promise<DesktopActiveProfile> => ({ profile: lockedWebProfile() })
    },
    readDir: async (dirPath: string): Promise<HermesReadDirResult> =>
      webApi<HermesReadDirResult>({ path: `/api/fs/list?path=${encodeURIComponent(dirPath)}` }),
    readFileDataUrl: async (filePath: string) => {
      if (isVirtualPath(filePath)) {
        return readVirtualFileDataUrl(filePath)
      }

      return readRemoteFileDataUrl(filePath)
    },
    readFileText: async (filePath: string) => {
      if (isVirtualPath(filePath)) {
        return readVirtualFileText(filePath)
      }

      return readRemoteFileText(filePath)
    },
    repairBootstrap: async () => ({ ok: false }),
    requestMicrophoneAccess: async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        return false
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        stream.getTracks().forEach(track => track.stop())

        return true
      } catch {
        return false
      }
    },
    resetBootstrap: async () => ({ ok: false }),
    revalidateConnection: async () => ({ ok: true, rebuilt: false }),
    revealLogs: async () => ({ error: 'not available in web mode', ok: false, path: '' }),
    revealPath: async () => false,
    renamePath: async (path: string) => ({ path }),
    sanitizeWorkspaceCwd: async (cwd?: string | null) => ({
      cwd: cwd?.trim() || '',
      sanitized: false
    }),
    saveClipboardImage: async () => '',
    saveConnectionConfig: async (payload: DesktopConnectionConfigInput) => currentConnectionConfig(payload.profile),
    saveImageBuffer: async () => '',
    saveImageFromUrl: async () => false,
    selectPaths: selectPathsWithInput,
    setKeepAwake: () => {},
    setNativeTheme: () => {},
    setPreviewShortcutActive: () => {},
    setTitleBarTheme: (_payload: HermesTitleBarTheme) => {},
    setTranslucency: () => {},
    settings: {
      getDefaultProjectDir: async () => ({
        defaultLabel: 'Project',
        dir: null,
        resolvedCwd: ''
      }),
      getPipelineUrl: async () => ({ path: '', value: '' }),
      pickDefaultProjectDir: async () => ({ canceled: true, dir: null }),
      setDefaultProjectDir: async () => ({ dir: null }),
      setPipelineUrl: async (value: string) => ({ ok: true as const, path: '', value })
    },
    signalDeepLinkReady: async () => ({ ok: true }),
    stopPreviewFileWatch: async () => false,
    terminal: {
      cwd: async () => null,
      dispose: async () => true,
      onData: noopUnsub,
      onExit: (_id: string, _callback: (payload: HermesTerminalExit) => void) => noopUnsub(),
      resize: async () => false,
      start: async (): Promise<HermesTerminalSession> => ({
        cwd: '/',
        id: 'web-terminal-stub',
        shell: 'stub'
      }),
      write: async () => false
    },
    testConnectionConfig: async (payload: DesktopConnectionConfigInput): Promise<DesktopConnectionTestResult> => {
      const status = await webApi<{ version?: string }>({ path: '/api/status' }).catch(() => null)

      return {
        baseUrl: payload.remoteUrl || readBaseUrl(),
        ok: Boolean(status),
        version: status?.version ?? null
      }
    },
    themes: {
      fetchMarketplace: async (): Promise<DesktopMarketplaceThemeResult> => ({
        displayName: '',
        extensionId: '',
        themes: []
      }),
      searchMarketplace: async (): Promise<DesktopMarketplaceSearchItem[]> => []
    },
    touchBackend: async () => ({ ok: true }),
    trashPath: async () => false,
    uninstall: {
      run: async (): Promise<DesktopUninstallResult> => ({
        error: 'not available in web mode',
        ok: false
      }),
      summary: async (): Promise<DesktopUninstallSummary> => ({
        agent_installed: false,
        gui_installed: false,
        hermes_home: '',
        packaged_app_paths: [],
        platform: typeof navigator !== 'undefined' ? navigator.platform : 'web',
        probe: 'web',
        source_built_artifacts: [],
        userdata_dir: '',
        userdata_exists: false
      })
    },
    updates: {
      apply: async (): Promise<DesktopUpdateApplyResult> => ({
        error: 'not available in web mode',
        ok: false
      }),
      check: async (): Promise<DesktopUpdateStatus> => ({
        reason: 'web',
        supported: false
      }),
      getBranch: async () => ({ branch: 'web' }),
      onProgress: noopUnsub,
      setBranch: async (name: string) => ({ branch: name })
    },
    watchPreviewFile: async (): Promise<HermesPreviewWatch> => ({ id: 'web-stub', path: '' }),
    writeClipboard: async (text: string) => {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)

        return true
      }

      return false
    },
    writeGntCanvas: async (options: { content: string; filename: string; workspaceRoot: string }) =>
      webApi<{ path: string }>({
        body: options,
        method: 'POST',
        path: '/api/desktop-web/gnt-canvas'
      }),
    writeTextFile: async (path: string, content: string) => {
      const result = await webApi<{ ok?: boolean; path?: string }>({
        body: { content, path },
        method: 'POST',
        path: '/api/fs/write-text'
      })

      return { path: result.path || path }
    },
    zoom: {
      get: async () => ({ level: 0, percent: 100 }),
      onChanged: noopUnsub,
      setPercent: () => {}
    }
  }
}

export function isHermesWebMode(): boolean {
  return typeof window !== 'undefined' && window.__HERMES_WEB_MODE__ === true
}

export function installHermesWebBridge(): void {
  if (typeof window === 'undefined' || window.hermesDesktop) {
    return
  }

  window.__HERMES_WEB_MODE__ = true
  window.hermesDesktop = buildBridge() as (typeof window)['hermesDesktop']
}
