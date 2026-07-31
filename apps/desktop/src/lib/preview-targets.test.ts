import { describe, expect, it } from 'vitest'

import {
  extractPreviewTargets,
  localFileTargetFromMarkdownHref,
  localFileTargetFromText,
  previewTargetFromMarkdownHref,
  stripPreviewTargets
} from './preview-targets'

describe('preview target detection', () => {
  it('does not infer preview targets from raw paths or URLs', () => {
    expect(extractPreviewTargets('Preview: http://localhost:5173/')).toEqual([])
    expect(extractPreviewTargets('Open index.html\n/tmp/demo.html\nhttp://localhost:5173/')).toEqual([])
  })

  it('decodes preview markdown hrefs', () => {
    expect(previewTargetFromMarkdownHref('#preview/%2Ftmp%2Fdemo.html')).toBe('/tmp/demo.html')
    expect(previewTargetFromMarkdownHref('#preview:%2Ftmp%2Fdemo.html')).toBe('/tmp/demo.html')
    expect(previewTargetFromMarkdownHref('#media:%2Ftmp%2Fdemo.mp4')).toBeNull()
  })

  it('extracts preview targets from already-rendered preview markers', () => {
    expect(extractPreviewTargets('[Preview: demo.html](#preview:%2Ftmp%2Fdemo.html)')).toEqual(['/tmp/demo.html'])
  })

  it('strips preview targets from visible assistant text', () => {
    expect(stripPreviewTargets('ready\n/tmp/mycelium-bunnies.html\nopen it')).toBe(
      'ready\n/tmp/mycelium-bunnies.html\nopen it'
    )
    expect(stripPreviewTargets('[Preview: demo.html](#preview:%2Ftmp%2Fdemo.html)\nopen it')).toBe('open it')
  })

  it('recognizes ordinary local Markdown file links', () => {
    expect(localFileTargetFromMarkdownHref('output/report.md')).toBe('output/report.md')
    expect(localFileTargetFromMarkdownHref('./results/figure%201.png#L12')).toBe('./results/figure 1.png')
    expect(localFileTargetFromMarkdownHref('file:///tmp/analysis.ipynb')).toBe('file:///tmp/analysis.ipynb')
    expect(localFileTargetFromMarkdownHref('https://example.com/report.pdf')).toBeNull()
    expect(localFileTargetFromMarkdownHref('#section')).toBeNull()
    expect(localFileTargetFromMarkdownHref(`#file/${encodeURIComponent('~/结果/报告.md')}`)).toBe('~/结果/报告.md')
  })

  it('recognizes exact inline-code file paths without turning ordinary code into files', () => {
    expect(localFileTargetFromText('report.md')).toBe('report.md')
    expect(localFileTargetFromText('/tmp/report.md:12:4')).toBe('/tmp/report.md')
    expect(localFileTargetFromText('data/sample.vcf')).toBe('data/sample.vcf')
    expect(localFileTargetFromText('analysis.h5ad')).toBe('analysis.h5ad')
    expect(localFileTargetFromText('npm run build')).toBeNull()
    expect(localFileTargetFromText('v1.2.3')).toBeNull()
    expect(localFileTargetFromText('TP53')).toBeNull()
  })
})
