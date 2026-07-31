// Resolve electronDist at runtime (#38673, #47917): electron-builder 26.8.x can
// re-unpack a broken Electron.app; reusing the installed dist dodges that.
// npm workspace hoisting is non-deterministic — require.resolve finds electron
// wherever it landed. Dist present → -c.electronDist=<abs>/dist; absent → let
// electron-builder fetch via @electron/get (electronVersion + ELECTRON_MIRROR).

import fs from "node:fs"
import path from "node:path"
import { spawnSync } from "node:child_process"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)

function requestedTargetPlatforms(args) {
  const requested = new Set()
  for (const arg of args) {
    if (arg === "--win" || arg === "-w" || arg.startsWith("--win=")) {
      requested.add("win32")
    } else if (arg === "--mac" || arg === "-m" || arg.startsWith("--mac=")) {
      requested.add("darwin")
    } else if (arg === "--linux" || arg === "-l" || arg.startsWith("--linux=")) {
      requested.add("linux")
    }
  }
  return requested
}

function electronDistDir() {
  try {
    return path.join(path.dirname(require.resolve("electron/package.json")), "dist")
  } catch {
    return null
  }
}

function distBinary(dist) {
  if (process.platform === "darwin") {
    return path.join(dist, "Electron.app", "Contents", "MacOS", "Electron")
  }
  if (process.platform === "win32") {
    return path.join(dist, "electron.exe")
  }
  return path.join(dist, "electron")
}

function electronBuilderCli() {
  const pkgJson = require.resolve("electron-builder/package.json")
  const bin = require(pkgJson).bin
  const rel = typeof bin === "string" ? bin : bin["electron-builder"]
  return path.join(path.dirname(pkgJson), rel)
}

const dist = electronDistDir()
const forwardedArgs = process.argv.slice(2)
const requestedPlatforms = requestedTargetPlatforms(forwardedArgs)
const isCrossPlatformBuild =
  requestedPlatforms.size > 0 &&
  (requestedPlatforms.size !== 1 || !requestedPlatforms.has(process.platform))
const args = []
if (!isCrossPlatformBuild && dist && fs.existsSync(distBinary(dist))) {
  args.push(`-c.electronDist=${dist}`)
} else {
  console.warn(
    isCrossPlatformBuild
      ? "[run-electron-builder] cross-platform target detected; electron-builder will fetch the target Electron runtime."
      : "[run-electron-builder] no local electron dist; electron-builder will fetch via @electron/get " +
          "(electronVersion + ELECTRON_MIRROR)."
  )
}
args.push(...forwardedArgs)

const result = spawnSync(process.execPath, [electronBuilderCli(), ...args], {
  stdio: "inherit",
})
if (result.error) {
  console.error(`[run-electron-builder] spawn failed: ${result.error.message}`)
  process.exit(1)
}
process.exit(result.status == null ? 1 : result.status)
