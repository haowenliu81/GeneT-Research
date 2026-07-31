#!/usr/bin/env python3
"""Build the Hermes Research developer handoff DOCX from the Markdown source."""

from __future__ import annotations

import re
from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK, WD_LINE_SPACING
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor
from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "Hermes-Research-Developer-Handoff.md"
OUTPUT = ROOT / "Hermes-Research-Developer-Handoff.docx"
ASSETS = ROOT / "assets"
ARCHITECTURE = ASSETS / "hermes-research-architecture.png"

CONTENT_WIDTH_DXA = 9360
TABLE_INDENT_DXA = 120
ACCENT = "2A7195"
TEAL = "2EA79F"
INK = "1A1C1F"
MUTED = "667085"
LIGHT = "F3F6F8"
LIGHT_BLUE = "E9F3F7"
LIGHT_TEAL = "E9F7F5"
BORDER = "D7E0E5"
WARN = "8A5A00"
RED = "B42318"
BODY_FONT = "Arial"
CJK_FONT = "Heiti SC"


def set_run_font(
    run,
    *,
    name: str = BODY_FONT,
    east_asia: str = CJK_FONT,
    size: float | None = None,
    color: str | None = None,
    bold: bool | None = None,
    italic: bool | None = None,
):
    run.font.name = name
    r_pr = run._element.get_or_add_rPr()
    fonts = r_pr.rFonts
    if fonts is None:
        fonts = OxmlElement("w:rFonts")
        r_pr.insert(0, fonts)
    fonts.set(qn("w:ascii"), name)
    fonts.set(qn("w:hAnsi"), name)
    fonts.set(qn("w:eastAsia"), east_asia)
    fonts.set(qn("w:cs"), east_asia)
    fonts.set(qn("w:hint"), "eastAsia")
    if size is not None:
        run.font.size = Pt(size)
    if color:
        run.font.color.rgb = RGBColor.from_string(color)
    if bold is not None:
        run.bold = bold
    if italic is not None:
        run.italic = italic


def set_cell_shading(cell, fill: str):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = tc_pr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        tc_pr.append(shd)
    shd.set(qn("w:fill"), fill)


def set_cell_margins(cell, top=80, start=120, bottom=80, end=120):
    tc = cell._tc
    tc_pr = tc.get_or_add_tcPr()
    tc_mar = tc_pr.first_child_found_in("w:tcMar")
    if tc_mar is None:
        tc_mar = OxmlElement("w:tcMar")
        tc_pr.append(tc_mar)
    for margin, value in (("top", top), ("start", start), ("bottom", bottom), ("end", end)):
        node = tc_mar.find(qn(f"w:{margin}"))
        if node is None:
            node = OxmlElement(f"w:{margin}")
            tc_mar.append(node)
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")


def set_table_borders(table, color=BORDER, size=6):
    tbl_pr = table._tbl.tblPr
    borders = tbl_pr.find(qn("w:tblBorders"))
    if borders is None:
        borders = OxmlElement("w:tblBorders")
        tbl_pr.append(borders)
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        element = borders.find(qn(f"w:{edge}"))
        if element is None:
            element = OxmlElement(f"w:{edge}")
            borders.append(element)
        element.set(qn("w:val"), "single")
        element.set(qn("w:sz"), str(size))
        element.set(qn("w:space"), "0")
        element.set(qn("w:color"), color)


def set_table_geometry(table, widths: list[int]):
    table.autofit = False
    table.alignment = WD_TABLE_ALIGNMENT.LEFT
    tbl_pr = table._tbl.tblPr

    tbl_w = tbl_pr.find(qn("w:tblW"))
    if tbl_w is None:
        tbl_w = OxmlElement("w:tblW")
        tbl_pr.append(tbl_w)
    tbl_w.set(qn("w:w"), str(sum(widths)))
    tbl_w.set(qn("w:type"), "dxa")

    tbl_ind = tbl_pr.find(qn("w:tblInd"))
    if tbl_ind is None:
        tbl_ind = OxmlElement("w:tblInd")
        tbl_pr.append(tbl_ind)
    tbl_ind.set(qn("w:w"), str(TABLE_INDENT_DXA))
    tbl_ind.set(qn("w:type"), "dxa")

    grid = table._tbl.tblGrid
    for child in list(grid):
        grid.remove(child)
    for width in widths:
        col = OxmlElement("w:gridCol")
        col.set(qn("w:w"), str(width))
        grid.append(col)

    for row in table.rows:
        for index, cell in enumerate(row.cells):
            width = widths[index]
            tc_pr = cell._tc.get_or_add_tcPr()
            tc_w = tc_pr.find(qn("w:tcW"))
            if tc_w is None:
                tc_w = OxmlElement("w:tcW")
                tc_pr.append(tc_w)
            tc_w.set(qn("w:w"), str(width))
            tc_w.set(qn("w:type"), "dxa")
            cell.width = Inches(width / 1440)
            set_cell_margins(cell)
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER


def paragraph_border(paragraph, *, bottom=False, left=False, color=BORDER, size=8, space=4):
    p_pr = paragraph._p.get_or_add_pPr()
    p_bdr = p_pr.find(qn("w:pBdr"))
    if p_bdr is None:
        p_bdr = OxmlElement("w:pBdr")
        p_pr.append(p_bdr)
    for edge, enabled in (("bottom", bottom), ("left", left)):
        if not enabled:
            continue
        element = OxmlElement(f"w:{edge}")
        element.set(qn("w:val"), "single")
        element.set(qn("w:sz"), str(size))
        element.set(qn("w:space"), str(space))
        element.set(qn("w:color"), color)
        p_bdr.append(element)


def paragraph_shading(paragraph, fill: str):
    p_pr = paragraph._p.get_or_add_pPr()
    shd = p_pr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        p_pr.append(shd)
    shd.set(qn("w:fill"), fill)


def add_page_number(paragraph):
    run = paragraph.add_run()
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    instruction = OxmlElement("w:instrText")
    instruction.set(qn("xml:space"), "preserve")
    instruction.text = " PAGE "
    separate = OxmlElement("w:fldChar")
    separate.set(qn("w:fldCharType"), "separate")
    text = OxmlElement("w:t")
    text.text = "1"
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")
    run._r.extend([begin, instruction, separate, text, end])
    set_run_font(run, size=8.5, color=MUTED)


def add_numbering(document: Document, *, kind: str, marker: str) -> int:
    numbering = document.part.numbering_part.element
    abstract_ids = [
        int(node.get(qn("w:abstractNumId")))
        for node in numbering.findall(qn("w:abstractNum"))
    ]
    num_ids = [int(node.get(qn("w:numId"))) for node in numbering.findall(qn("w:num"))]
    abstract_id = max(abstract_ids or [0]) + 1
    num_id = max(num_ids or [0]) + 1

    abstract = OxmlElement("w:abstractNum")
    abstract.set(qn("w:abstractNumId"), str(abstract_id))
    multi = OxmlElement("w:multiLevelType")
    multi.set(qn("w:val"), "singleLevel")
    abstract.append(multi)

    level = OxmlElement("w:lvl")
    level.set(qn("w:ilvl"), "0")
    start = OxmlElement("w:start")
    start.set(qn("w:val"), "1")
    num_fmt = OxmlElement("w:numFmt")
    num_fmt.set(qn("w:val"), "decimal" if kind == "decimal" else "bullet")
    level_text = OxmlElement("w:lvlText")
    level_text.set(qn("w:val"), "%1." if kind == "decimal" else marker)
    justification = OxmlElement("w:lvlJc")
    justification.set(qn("w:val"), "left")
    p_pr = OxmlElement("w:pPr")
    tabs = OxmlElement("w:tabs")
    tab = OxmlElement("w:tab")
    tab.set(qn("w:val"), "num")
    tab.set(qn("w:pos"), "540")
    tabs.append(tab)
    ind = OxmlElement("w:ind")
    ind.set(qn("w:left"), "540")
    ind.set(qn("w:hanging"), "270")
    spacing = OxmlElement("w:spacing")
    spacing.set(qn("w:after"), "80")
    spacing.set(qn("w:line"), "300")
    spacing.set(qn("w:lineRule"), "auto")
    p_pr.extend([tabs, ind, spacing])
    level.extend([start, num_fmt, level_text, justification, p_pr])
    abstract.append(level)
    numbering.append(abstract)

    num = OxmlElement("w:num")
    num.set(qn("w:numId"), str(num_id))
    abstract_ref = OxmlElement("w:abstractNumId")
    abstract_ref.set(qn("w:val"), str(abstract_id))
    num.append(abstract_ref)
    numbering.append(num)
    return num_id


def set_numbered(paragraph, num_id: int):
    p_pr = paragraph._p.get_or_add_pPr()
    num_pr = p_pr.find(qn("w:numPr"))
    if num_pr is None:
        num_pr = OxmlElement("w:numPr")
        p_pr.append(num_pr)
    ilvl = OxmlElement("w:ilvl")
    ilvl.set(qn("w:val"), "0")
    number = OxmlElement("w:numId")
    number.set(qn("w:val"), str(num_id))
    num_pr.extend([ilvl, number])


def set_repeat_table_header(row):
    tr_pr = row._tr.get_or_add_trPr()
    header = OxmlElement("w:tblHeader")
    header.set(qn("w:val"), "true")
    tr_pr.append(header)


def set_keep_with_next(paragraph, value=True):
    paragraph.paragraph_format.keep_with_next = value


def add_inline(paragraph, text: str, *, size=10.5, color=INK, bold=False, italic=False):
    pattern = re.compile(r"(`[^`]+`|\*\*[^*]+\*\*|https?://[^\s)]+)")
    position = 0
    for match in pattern.finditer(text):
        if match.start() > position:
            run = paragraph.add_run(text[position : match.start()])
            set_run_font(run, size=size, color=color, bold=bold, italic=italic)
        token = match.group(0)
        if token.startswith("`"):
            run = paragraph.add_run(token[1:-1])
            set_run_font(
                run,
                name="JetBrains Mono",
                east_asia=CJK_FONT,
                size=max(8.5, size - 1),
                color=ACCENT,
                bold=False,
            )
            run.font.highlight_color = None
        elif token.startswith("**"):
            run = paragraph.add_run(token[2:-2])
            set_run_font(run, size=size, color=color, bold=True, italic=italic)
        else:
            run = paragraph.add_run(token)
            set_run_font(run, size=size, color=ACCENT, bold=False, italic=italic)
            run.font.underline = True
        position = match.end()
    if position < len(text):
        run = paragraph.add_run(text[position:])
        set_run_font(run, size=size, color=color, bold=bold, italic=italic)


def draw_architecture():
    ASSETS.mkdir(parents=True, exist_ok=True)
    width, height = 1800, 920
    image = Image.new("RGB", (width, height), "white")
    draw = ImageDraw.Draw(image)
    regular = ImageFont.truetype("/System/Library/Fonts/STHeiti Light.ttc", 34)
    bold = ImageFont.truetype("/System/Library/Fonts/STHeiti Medium.ttc", 36)
    small = ImageFont.truetype("/System/Library/Fonts/STHeiti Light.ttc", 27)
    label = ImageFont.truetype("/System/Library/Fonts/STHeiti Medium.ttc", 26)

    def box(x, y, w, h, title, subtitle, fill, stroke=ACCENT):
        draw.rounded_rectangle((x, y, x + w, y + h), radius=24, fill=f"#{fill}", outline=f"#{stroke}", width=4)
        draw.text((x + 26, y + 24), title, font=bold, fill=f"#{INK}")
        draw.multiline_text((x + 26, y + 78), subtitle, font=small, fill=f"#{MUTED}", spacing=8)

    def arrow(x1, y1, x2, y2, color=ACCENT):
        draw.line((x1, y1, x2, y2), fill=f"#{color}", width=6)
        import math

        angle = math.atan2(y2 - y1, x2 - x1)
        length = 18
        for delta in (2.55, -2.55):
            draw.line(
                (
                    x2,
                    y2,
                    x2 + length * math.cos(angle + delta),
                    y2 + length * math.sin(angle + delta),
                ),
                fill=f"#{color}",
                width=6,
            )

    draw.text((70, 42), "Hermes Research 分层架构", font=ImageFont.truetype("/System/Library/Fonts/STHeiti Medium.ttc", 48), fill=f"#{INK}")
    draw.text((70, 102), "UI 可以按端重写；Contract、Plugin、任务状态和安全边界保持统一", font=regular, fill=f"#{MUTED}")

    box(70, 205, 330, 170, "Desktop UI", "主题 / Composer\n文件预览 / 专用结果卡", LIGHT_BLUE)
    box(500, 205, 330, 170, "Gateway / Agent", "会话 / 工具事件\n持久化 / 简短解释", LIGHT)
    box(930, 205, 330, 170, "Plugin / Adapter", "确定性请求 / 校验\n异步轮询 / 结果归一化", LIGHT_TEAL, TEAL)
    box(1370, 205, 350, 170, "Remote Pipeline", "GNT :9809\nMedReason / BioReason", "FFF7E8", WARN)
    arrow(400, 290, 500, 290)
    arrow(830, 290, 930, 290)
    arrow(1260, 290, 1370, 290, TEAL)
    arrow(1370, 330, 1260, 330, TEAL)

    box(70, 510, 330, 150, "会话工作区", "@file: 引用\nVCF / 产物 / Canvas", LIGHT)
    box(500, 510, 330, 150, "Desktop 展示层", "GntPipelineTool\n知识图 / Canvas Preview", LIGHT_BLUE)
    box(930, 510, 330, 150, "Durable Store", "tasks.db / tool_call_id\n刷新与重启恢复", LIGHT_TEAL, TEAL)
    box(1370, 510, 350, 150, "Dashboard / Agent API", "复用 Plugin REST\n重新实现浏览器 UI", LIGHT)
    arrow(235, 375, 235, 510)
    arrow(665, 375, 665, 510)
    arrow(1095, 375, 1095, 510, TEAL)
    arrow(1370, 585, 1260, 585, TEAL)

    draw.rounded_rectangle((70, 740, 1650, 850), radius=20, fill="#F8FAFB", outline=f"#{BORDER}", width=3)
    draw.text((100, 765), "核心边界", font=label, fill=f"#{ACCENT}")
    draw.text(
        (265, 763),
        "React 不拼远程请求；Agent 不改写文件身份；Plugin 不信任外部绝对路径；安装包不携带 API Key。",
        font=regular,
        fill=f"#{INK}",
    )
    image.save(ARCHITECTURE, quality=95)


def configure_styles(document: Document):
    styles = document.styles
    normal = styles["Normal"]
    normal.font.name = BODY_FONT
    normal.font.size = Pt(10.5)
    normal_fonts = normal._element.rPr.rFonts
    normal_fonts.set(qn("w:ascii"), BODY_FONT)
    normal_fonts.set(qn("w:hAnsi"), BODY_FONT)
    normal_fonts.set(qn("w:eastAsia"), CJK_FONT)
    normal_fonts.set(qn("w:cs"), CJK_FONT)
    normal_fonts.set(qn("w:hint"), "eastAsia")
    normal.font.color.rgb = RGBColor.from_string(INK)
    normal.paragraph_format.space_before = Pt(0)
    normal.paragraph_format.space_after = Pt(6)
    normal.paragraph_format.line_spacing = 1.25
    normal.paragraph_format.widow_control = True

    heading_tokens = {
        "Heading 1": (16, ACCENT, 18, 10),
        "Heading 2": (13, ACCENT, 14, 7),
        "Heading 3": (12, "1F4D78", 10, 5),
    }
    for name, (size, color, before, after) in heading_tokens.items():
        style = styles[name]
        style.font.name = BODY_FONT
        style_fonts = style._element.rPr.rFonts
        style_fonts.set(qn("w:ascii"), BODY_FONT)
        style_fonts.set(qn("w:hAnsi"), BODY_FONT)
        style_fonts.set(qn("w:eastAsia"), CJK_FONT)
        style_fonts.set(qn("w:cs"), CJK_FONT)
        style_fonts.set(qn("w:hint"), "eastAsia")
        style.font.size = Pt(size)
        style.font.bold = True
        style.font.color.rgb = RGBColor.from_string(color)
        style.paragraph_format.space_before = Pt(before)
        style.paragraph_format.space_after = Pt(after)
        style.paragraph_format.keep_with_next = True
        style.paragraph_format.widow_control = True


def configure_page(document: Document):
    section = document.sections[0]
    section.page_width = Inches(8.5)
    section.page_height = Inches(11)
    section.top_margin = Inches(1)
    section.bottom_margin = Inches(1)
    section.left_margin = Inches(1)
    section.right_margin = Inches(1)
    section.header_distance = Inches(0.492)
    section.footer_distance = Inches(0.492)

    header = section.header
    paragraph = header.paragraphs[0]
    paragraph.alignment = WD_ALIGN_PARAGRAPH.LEFT
    paragraph.paragraph_format.space_after = Pt(4)
    run = paragraph.add_run("HERMES RESEARCH  /  INTERNAL ENGINEERING HANDOFF")
    set_run_font(run, size=8.5, color=MUTED, bold=True)
    paragraph_border(paragraph, bottom=True, color=BORDER, size=6, space=4)

    footer = section.footer
    table = footer.add_table(rows=1, cols=2, width=Inches(6.5))
    set_table_geometry(table, [7200, 2160])
    set_table_borders(table, color="FFFFFF", size=0)
    left = table.cell(0, 0).paragraphs[0]
    left.alignment = WD_ALIGN_PARAGRAPH.LEFT
    run = left.add_run("Hermes Research · 仅供公司内部研发交接")
    set_run_font(run, size=8.5, color=MUTED)
    right = table.cell(0, 1).paragraphs[0]
    right.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    run = right.add_run("第 ")
    set_run_font(run, size=8.5, color=MUTED)
    add_page_number(right)
    run = right.add_run(" 页")
    set_run_font(run, size=8.5, color=MUTED)


def add_cover(document: Document):
    for _ in range(5):
        document.add_paragraph()

    kicker = document.add_paragraph()
    kicker.alignment = WD_ALIGN_PARAGRAPH.CENTER
    kicker.paragraph_format.space_after = Pt(18)
    run = kicker.add_run("INTERNAL DEVELOPER HANDOFF")
    set_run_font(run, size=10.5, color=TEAL, bold=True)

    title = document.add_paragraph()
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title.paragraph_format.space_after = Pt(10)
    run = title.add_run("Hermes Research")
    set_run_font(run, size=31, color=INK, bold=True)

    subtitle = document.add_paragraph()
    subtitle.alignment = WD_ALIGN_PARAGRAPH.CENTER
    subtitle.paragraph_format.space_after = Pt(8)
    run = subtitle.add_run("桌面端二次开发与能力继承交接手册")
    set_run_font(run, size=18, color=ACCENT, bold=True)

    description = document.add_paragraph()
    description.alignment = WD_ALIGN_PARAGRAPH.CENTER
    description.paragraph_format.space_after = Pt(30)
    run = description.add_run("主题 · 文件预览 · Canvas · GNT Pipeline · Plugin/Adapter · Dashboard 复用")
    set_run_font(run, size=11, color=MUTED)

    rule = document.add_paragraph()
    paragraph_border(rule, bottom=True, color=TEAL, size=16, space=6)
    rule.paragraph_format.space_after = Pt(24)

    metadata = [
        ("交接基线", "Hermes Research 0.17.0-internal.6"),
        ("上游基线", "NousResearch/hermes-agent 477c08b44766"),
        ("业务运行时", "Biomedical Runtime 0.2.1"),
        ("业务插件", "GNT 0.2.1 / Canvas Artifact 0.3.1"),
        ("交接日期", "2026-07-30"),
        ("使用范围", "公司内部研发与测试"),
    ]
    table = document.add_table(rows=len(metadata), cols=2)
    for row_index, (label, value) in enumerate(metadata):
        left, right = table.rows[row_index].cells
        left.text = ""
        right.text = ""
        left_p = left.paragraphs[0]
        left_p.alignment = WD_ALIGN_PARAGRAPH.RIGHT
        run = left_p.add_run(label)
        set_run_font(run, size=9.5, color=MUTED, bold=True)
        right_p = right.paragraphs[0]
        run = right_p.add_run(value)
        set_run_font(run, size=9.5, color=INK)
        if row_index % 2 == 0:
            set_cell_shading(left, "F8FAFB")
            set_cell_shading(right, "F8FAFB")
    set_table_geometry(table, [2300, 7060])
    set_table_borders(table, color="E4EAEE", size=4)

    note = document.add_paragraph()
    note.paragraph_format.space_before = Pt(28)
    note.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = note.add_run("科研用途，不构成临床诊断。真实患者数据应按公司安全与合规制度处理。")
    set_run_font(run, size=9, color=WARN, bold=True)

    document.add_page_break()


def add_navigation(document: Document, headings: list[str], bullet_num_id: int):
    heading = document.add_paragraph("内容导航", style="Heading 1")
    heading.paragraph_format.space_before = Pt(0)
    lead = document.add_paragraph()
    add_inline(
        lead,
        "建议先阅读架构与目录边界，再按职责进入主题、业务插件、Canvas、构建或服务器部署章节。",
        size=10.5,
        color=MUTED,
    )
    rows = (len(headings) + 1) // 2
    table = document.add_table(rows=rows, cols=2)
    for index, text in enumerate(headings):
        column = 0 if index < rows else 1
        row = index if column == 0 else index - rows
        cell = table.cell(row, column)
        paragraph = cell.paragraphs[0]
        paragraph.paragraph_format.space_after = Pt(3)
        paragraph.paragraph_format.line_spacing = 1.1
        run = paragraph.add_run(f"{index + 1}. ")
        set_run_font(run, size=9.5, color=ACCENT, bold=True)
        add_inline(paragraph, text, size=9.5)
        set_cell_margins(cell, top=35, start=80, bottom=35, end=120)
    set_table_geometry(table, [4680, 4680])
    set_table_borders(table, color="FFFFFF", size=0)
    document.add_page_break()


def parse_markdown(document: Document):
    lines = SOURCE.read_text(encoding="utf-8").splitlines()
    h2_headings = [line[3:].strip() for line in lines if line.startswith("## ")]
    bullet_num_id = add_numbering(document, kind="bullet", marker="•")
    decimal_num_id = add_numbering(document, kind="decimal", marker="%1.")
    checklist_num_id = add_numbering(document, kind="bullet", marker="☐")

    add_navigation(document, h2_headings, bullet_num_id)

    index = 0
    paragraph_buffer: list[str] = []

    def flush_paragraph():
        nonlocal paragraph_buffer
        if not paragraph_buffer:
            return
        paragraph = document.add_paragraph()
        add_inline(paragraph, " ".join(item.strip() for item in paragraph_buffer), size=10.5)
        paragraph_buffer = []

    while index < len(lines):
        line = lines[index]
        stripped = line.strip()

        if stripped.startswith("# "):
            index += 1
            continue

        if stripped.startswith("```"):
            flush_paragraph()
            language = stripped[3:].strip()
            code_lines = []
            index += 1
            while index < len(lines) and not lines[index].strip().startswith("```"):
                code_lines.append(lines[index])
                index += 1
            if language == "mermaid":
                paragraph = document.add_paragraph()
                paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
                run = paragraph.add_run()
                shape = run.add_picture(str(ARCHITECTURE), width=Inches(6.35))
                shape._inline.docPr.set(
                    "descr",
                    "Hermes Research 分层架构：Desktop UI、Gateway/Agent、Plugin/Adapter、Remote Pipeline、会话工作区、持久化任务和 Dashboard 的关系。",
                )
                shape._inline.docPr.set("title", "Hermes Research 分层架构")
                caption = document.add_paragraph()
                caption.alignment = WD_ALIGN_PARAGRAPH.CENTER
                caption.paragraph_format.space_after = Pt(9)
                run = caption.add_run("图 1  Hermes Research 分层架构与跨端复用边界")
                set_run_font(run, size=8.5, color=MUTED, italic=True)
            else:
                paragraph = document.add_paragraph()
                paragraph.paragraph_format.space_before = Pt(3)
                paragraph.paragraph_format.space_after = Pt(8)
                paragraph.paragraph_format.left_indent = Inches(0.12)
                paragraph.paragraph_format.right_indent = Inches(0.12)
                paragraph.paragraph_format.line_spacing = 1.08
                paragraph_shading(paragraph, "F5F7F8")
                for line_index, code_line in enumerate(code_lines):
                    if line_index:
                        paragraph.add_run().add_break()
                    run = paragraph.add_run(code_line or " ")
                    set_run_font(
                        run,
                        name="JetBrains Mono",
                        east_asia=CJK_FONT,
                        size=8.3,
                        color="263238",
                    )
            index += 1
            continue

        if stripped.startswith("|") and index + 1 < len(lines) and re.match(
            r"^\s*\|?\s*:?-+", lines[index + 1]
        ):
            flush_paragraph()
            table_lines = [stripped]
            index += 2
            while index < len(lines) and lines[index].strip().startswith("|"):
                table_lines.append(lines[index].strip())
                index += 1
            rows = [
                [cell.strip() for cell in row.strip("|").split("|")]
                for row in table_lines
            ]
            columns = max(len(row) for row in rows)
            for row in rows:
                row.extend([""] * (columns - len(row)))
            weights = []
            for col in range(columns):
                max_length = max(len(row[col]) for row in rows)
                weights.append(max(10, min(max_length, 42)))
            total_weight = sum(weights)
            widths = [round(CONTENT_WIDTH_DXA * weight / total_weight) for weight in weights]
            widths[-1] += CONTENT_WIDTH_DXA - sum(widths)
            table = document.add_table(rows=len(rows), cols=columns)
            for row_index, values in enumerate(rows):
                for col_index, value in enumerate(values):
                    cell = table.cell(row_index, col_index)
                    cell.text = ""
                    paragraph = cell.paragraphs[0]
                    paragraph.paragraph_format.space_before = Pt(0)
                    paragraph.paragraph_format.space_after = Pt(0)
                    paragraph.paragraph_format.line_spacing = 1.12
                    add_inline(
                        paragraph,
                        value,
                        size=8.8 if columns >= 3 else 9.2,
                        color=INK if row_index else "FFFFFF",
                        bold=row_index == 0,
                    )
                    if row_index == 0:
                        set_cell_shading(cell, ACCENT)
                    elif row_index % 2 == 0:
                        set_cell_shading(cell, "F8FAFB")
            set_repeat_table_header(table.rows[0])
            set_table_geometry(table, widths)
            set_table_borders(table)
            after = document.add_paragraph()
            after.paragraph_format.space_after = Pt(2)
            continue

        if stripped.startswith("## "):
            flush_paragraph()
            paragraph = document.add_paragraph(stripped[3:].strip(), style="Heading 1")
            set_keep_with_next(paragraph)
            index += 1
            continue
        if stripped.startswith("### "):
            flush_paragraph()
            paragraph = document.add_paragraph(stripped[4:].strip(), style="Heading 2")
            set_keep_with_next(paragraph)
            index += 1
            continue
        if stripped.startswith("#### "):
            flush_paragraph()
            paragraph = document.add_paragraph(stripped[5:].strip(), style="Heading 3")
            set_keep_with_next(paragraph)
            index += 1
            continue

        if stripped.startswith(">"):
            flush_paragraph()
            quote_lines = []
            while index < len(lines) and lines[index].strip().startswith(">"):
                quote_lines.append(lines[index].strip()[1:].strip())
                index += 1
            paragraph = document.add_paragraph()
            paragraph.paragraph_format.left_indent = Inches(0.18)
            paragraph.paragraph_format.right_indent = Inches(0.08)
            paragraph.paragraph_format.space_before = Pt(4)
            paragraph.paragraph_format.space_after = Pt(8)
            paragraph_shading(paragraph, LIGHT_BLUE)
            paragraph_border(paragraph, left=True, color=TEAL, size=18, space=6)
            add_inline(paragraph, " ".join(quote_lines), size=9.7, color="31434D")
            continue

        if stripped in {"---", "***"}:
            flush_paragraph()
            paragraph = document.add_paragraph()
            paragraph.paragraph_format.space_before = Pt(2)
            paragraph.paragraph_format.space_after = Pt(6)
            paragraph_border(paragraph, bottom=True, color="E5EAED", size=4, space=2)
            index += 1
            continue

        checklist = re.match(r"^- \[ \]\s+(.+)", stripped)
        if checklist:
            flush_paragraph()
            paragraph = document.add_paragraph()
            set_numbered(paragraph, checklist_num_id)
            add_inline(paragraph, checklist.group(1), size=10.2)
            index += 1
            continue

        bullet = re.match(r"^-\s+(.+)", stripped)
        if bullet:
            flush_paragraph()
            paragraph = document.add_paragraph()
            set_numbered(paragraph, bullet_num_id)
            add_inline(paragraph, bullet.group(1), size=10.2)
            index += 1
            continue

        decimal = re.match(r"^\d+\.\s+(.+)", stripped)
        if decimal:
            flush_paragraph()
            paragraph = document.add_paragraph()
            set_numbered(paragraph, decimal_num_id)
            add_inline(paragraph, decimal.group(1), size=10.2)
            index += 1
            continue

        if not stripped:
            flush_paragraph()
            index += 1
            continue

        paragraph_buffer.append(line)
        index += 1

    flush_paragraph()


def main():
    draw_architecture()
    document = Document()
    configure_styles(document)
    configure_page(document)
    add_cover(document)
    parse_markdown(document)

    properties = document.core_properties
    properties.title = "Hermes Research 桌面端二次开发与能力继承交接手册"
    properties.subject = "Hermes Research internal.6 developer handoff"
    properties.author = "Hermes Research Engineering"
    properties.keywords = "Hermes, Biomedical, Desktop, Plugin, Canvas, GNT Pipeline"
    properties.comments = "Internal engineering handoff; no credentials or patient data."

    document.save(OUTPUT)
    print(OUTPUT)


if __name__ == "__main__":
    main()
