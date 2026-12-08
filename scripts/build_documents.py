from pathlib import Path
import re
from docx import Document
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
SOURCES = [
    "SRS.md",
    "PRODUCT_REVIEW.md",
    "UX_DESIGN_DRIBBBLE.md",
    "TECH_STACK_AND_ARCHITECTURE.md",
]
NAVY = "17324D"
PALE = "F4F7FA"
BORDER = "D9D9D9"
TEXT = "222222"
MUTED = "5E6B75"
WHITE = "FFFFFF"
FONT = "Arial"

def set_font(run, size=10.5, bold=None, color=TEXT, name=FONT):
    run.font.name = name
    run.font.size = Pt(size)
    run.font.color.rgb = RGBColor.from_string(color)
    if bold is not None:
        run.bold = bold
    rpr = run._element.get_or_add_rPr()
    rfonts = rpr.rFonts
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.insert(0, rfonts)
    rfonts.set(qn("w:ascii"), name)
    rfonts.set(qn("w:hAnsi"), name)
    rfonts.set(qn("w:eastAsia"), name)

def set_cell_shading(cell, fill):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = tc_pr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        tc_pr.append(shd)
    shd.set(qn("w:fill"), fill)
    shd.set(qn("w:val"), "clear")

def set_cell_margins(cell, top=100, start=110, bottom=100, end=110):
    tc_pr = cell._tc.get_or_add_tcPr()
    tc_mar = tc_pr.first_child_found_in("w:tcMar")
    if tc_mar is None:
        tc_mar = OxmlElement("w:tcMar")
        tc_pr.append(tc_mar)
    for edge, value in (("top", top), ("start", start), ("bottom", bottom), ("end", end)):
        node = tc_mar.find(qn("w:" + edge))
        if node is None:
            node = OxmlElement("w:" + edge)
            tc_mar.append(node)
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")

def set_cell_borders(cell, color=BORDER, size="5"):
    tc_pr = cell._tc.get_or_add_tcPr()
    borders = tc_pr.find(qn("w:tcBorders"))
    if borders is None:
        borders = OxmlElement("w:tcBorders")
        tc_pr.append(borders)
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        tag = "w:" + edge
        element = borders.find(qn(tag))
        if element is None:
            element = OxmlElement(tag)
            borders.append(element)
        element.set(qn("w:val"), "single")
        element.set(qn("w:sz"), size)
        element.set(qn("w:space"), "0")
        element.set(qn("w:color"), color)

def repeat_table_header(row):
    tr_pr = row._tr.get_or_add_trPr()
    tbl_header = OxmlElement("w:tblHeader")
    tbl_header.set(qn("w:val"), "true")
    tr_pr.append(tbl_header)

def add_page_field(paragraph):
    run = paragraph.add_run()
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = " PAGE "
    separate = OxmlElement("w:fldChar")
    separate.set(qn("w:fldCharType"), "separate")
    text = OxmlElement("w:t")
    text.text = "1"
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")
    for node in (begin, instr, separate, text, end):
        run._r.append(node)
    set_font(run, 8, color=MUTED)

def add_inline(paragraph, text, base_size=10.5, base_color=TEXT):
    pattern = re.compile(r"(\*\*.*?\*\*|\x60.*?\x60|\*.*?\*)")
    cursor = 0
    for match in pattern.finditer(text):
        if match.start() > cursor:
            run = paragraph.add_run(text[cursor:match.start()])
            set_font(run, base_size, color=base_color)
        token = match.group(0)
        if token.startswith("**"):
            run = paragraph.add_run(token[2:-2])
            set_font(run, base_size, bold=True, color=base_color)
        elif token.startswith(chr(96)):
            run = paragraph.add_run(token[1:-1])
            set_font(run, base_size - 0.5, name="Consolas", color="263238")
        else:
            run = paragraph.add_run(token[1:-1])
            set_font(run, base_size, color=base_color)
            run.italic = True
        cursor = match.end()
    if cursor < len(text):
        run = paragraph.add_run(text[cursor:])
        set_font(run, base_size, color=base_color)

def parse_table_line(line):
    return [part.strip() for part in line.strip().strip("|").split("|")]

def table_widths(count, headers):
    joined = " ".join(headers).lower()
    if count == 4:
        return [0.5, 2.1, 0.6, 3.7]
    if count == 3 and "priority" in joined:
        return [0.65, 1.65, 4.6]
    if count == 3:
        return [1.3, 1.4, 4.2]
    if count == 2:
        return [1.6, 5.3]
    return [6.5 / count] * count

def add_table(doc, lines):
    data = [parse_table_line(line) for line in lines]
    data = [row for row in data if row and not all(re.fullmatch(r":?-{3,}:?", cell.replace(" ", "")) for cell in row)]
    if not data:
        return
    cols = max(len(row) for row in data)
    table = doc.add_table(rows=len(data), cols=cols)
    table.autofit = False
    widths = table_widths(cols, data[0])
    for row_index, values in enumerate(data):
        row = table.rows[row_index]
        for col_index in range(cols):
            cell = row.cells[col_index]
            cell.width = Inches(widths[col_index])
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            set_cell_margins(cell)
            set_cell_borders(cell)
            set_cell_shading(cell, NAVY if row_index == 0 else (PALE if row_index % 2 == 0 else WHITE))
            p = cell.paragraphs[0]
            p.paragraph_format.space_before = Pt(0)
            p.paragraph_format.space_after = Pt(0)
            p.paragraph_format.line_spacing = 1.08
            value = values[col_index] if col_index < len(values) else ""
            add_inline(p, value, 8.5, WHITE if row_index == 0 else TEXT)
            if row_index == 0:
                for run in p.runs:
                    run.bold = True
    repeat_table_header(table.rows[0])
    doc.add_paragraph().paragraph_format.space_after = Pt(2)

def build(source_name):
    source = DOCS / source_name
    lines = source.read_text(encoding="utf-8-sig").splitlines()
    doc = Document()
    section = doc.sections[0]
    section.page_width = Inches(8.5)
    section.page_height = Inches(11)
    section.top_margin = Inches(0.72)
    section.bottom_margin = Inches(0.72)
    section.left_margin = Inches(0.8)
    section.right_margin = Inches(0.8)

    styles = doc.styles
    normal = styles["Normal"]
    normal.font.name = FONT
    normal.font.size = Pt(10.5)
    normal.font.color.rgb = RGBColor.from_string(TEXT)
    normal.paragraph_format.space_after = Pt(6)
    normal.paragraph_format.line_spacing = 1.12
    for name, size in (("Title", 23), ("Heading 1", 16), ("Heading 2", 13), ("Heading 3", 11)):
        style = styles[name]
        style.font.name = FONT
        style.font.size = Pt(size)
        style.font.bold = True
        style.font.color.rgb = RGBColor.from_string("000000")
        style.paragraph_format.space_before = Pt(13 if name != "Title" else 0)
        style.paragraph_format.space_after = Pt(5)
        style.paragraph_format.keep_with_next = True
        rpr = style._element.get_or_add_rPr()
        rfonts = rpr.rFonts
        if rfonts is None:
            rfonts = OxmlElement("w:rFonts")
            rpr.insert(0, rfonts)
        rfonts.set(qn("w:ascii"), FONT)
        rfonts.set(qn("w:hAnsi"), FONT)
    styles["Title"].paragraph_format.space_after = Pt(6)
    title_ppr = styles["Title"]._element.get_or_add_pPr()
    title_border = title_ppr.find(qn("w:pBdr"))
    if title_border is not None:
        title_ppr.remove(title_border)

    footer = section.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    footer.paragraph_format.space_before = Pt(0)
    footer.paragraph_format.space_after = Pt(0)
    fr = footer.add_run("Salesforce Data Quality and Bulk Fix Workbench  |  Page ")
    set_font(fr, 8, color=MUTED)
    add_page_field(footer)

    i = 0
    title_seen = False
    while i < len(lines):
        raw = lines[i]
        line = raw.strip()
        if not line:
            i += 1
            continue
        if line.startswith("|"):
            table_lines = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                table_lines.append(lines[i].strip())
                i += 1
            add_table(doc, table_lines)
            continue
        if line.startswith("# "):
            p = doc.add_paragraph(style="Title" if not title_seen else "Heading 1")
            add_inline(p, line[2:].strip(), 23 if not title_seen else 16, "000000")
            title_seen = True
            i += 1
            continue
        if line.startswith("## "):
            p = doc.add_paragraph(style="Heading 1")
            add_inline(p, line[3:].strip(), 16, "000000")
            i += 1
            continue
        if line.startswith("### "):
            p = doc.add_paragraph(style="Heading 2")
            add_inline(p, line[4:].strip(), 13, "000000")
            i += 1
            continue
        bullet = re.match(r"^\s*[-*]\s+(.*)$", raw)
        ordered = re.match(r"^\s*\d+[.)]\s+(.*)$", raw)
        if bullet or ordered:
            p = doc.add_paragraph(style="List Bullet" if bullet else "List Number")
            p.paragraph_format.space_after = Pt(3)
            add_inline(p, (bullet or ordered).group(1))
            i += 1
            continue
        if line.startswith("---"):
            i += 1
            continue
        p = doc.add_paragraph()
        p.paragraph_format.widow_control = True
        add_inline(p, line)
        i += 1

    doc.core_properties.title = source.stem.replace("_", " ")
    doc.core_properties.subject = "Salesforce Data Quality and Bulk Fix Workbench project documentation"
    doc.core_properties.author = "Project team"
    output = DOCS / "deliverables_final" / (source.stem + ".docx")
    output.parent.mkdir(parents=True, exist_ok=True)
    doc.save(output)
    return output

if __name__ == "__main__":
    for name in SOURCES:
        print(build(name))


