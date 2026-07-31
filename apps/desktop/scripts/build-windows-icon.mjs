/**
 * Build a modern, PNG-compressed multi-resolution Windows icon from the
 * Hermes Research DNA SVG.
 *
 * Windows Vista and later accept complete PNG payloads inside ICO entries.
 * Keeping every standard size avoids blurry shortcuts and installer chrome.
 *
 * Requires `rsvg-convert` (librsvg) and is intended as an asset-maintenance
 * helper. The generated assets/icon.ico is committed/bundled, so end users
 * and Windows builders do not need librsvg installed.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const desktopDir = path.resolve(scriptDir, "..")
const source = path.join(desktopDir, "assets", "hermes-research-icon.svg")
const destination = path.join(desktopDir, "assets", "icon.ico")
const sizes = [16, 24, 32, 48, 64, 128, 256]
const workDir = mkdtempSync(path.join(tmpdir(), "hermes-research-icon-"))

function renderPng(size) {
  const output = path.join(workDir, `icon-${size}.png`)
  const result = spawnSync(
    "rsvg-convert",
    ["--width", String(size), "--height", String(size), "--output", output, source],
    { stdio: "inherit" }
  )
  if (result.error) {
    throw new Error(`Could not run rsvg-convert: ${result.error.message}`)
  }
  if (result.status !== 0) {
    throw new Error(`rsvg-convert failed for ${size}x${size} (exit ${result.status})`)
  }
  return readFileSync(output)
}

try {
  const images = sizes.map((size) => ({ size, data: renderPng(size) }))
  const directorySize = 6 + images.length * 16
  const header = Buffer.alloc(directorySize)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(images.length, 4)

  let offset = directorySize
  images.forEach(({ size, data }, index) => {
    const entry = 6 + index * 16
    header.writeUInt8(size === 256 ? 0 : size, entry)
    header.writeUInt8(size === 256 ? 0 : size, entry + 1)
    header.writeUInt8(0, entry + 2)
    header.writeUInt8(0, entry + 3)
    header.writeUInt16LE(1, entry + 4)
    header.writeUInt16LE(32, entry + 6)
    header.writeUInt32LE(data.length, entry + 8)
    header.writeUInt32LE(offset, entry + 12)
    offset += data.length
  })

  writeFileSync(destination, Buffer.concat([header, ...images.map(({ data }) => data)]))
  console.log(`[windows-icon] wrote ${destination} (${sizes.join(", ")} px)`)
} finally {
  rmSync(workDir, { recursive: true, force: true })
}
