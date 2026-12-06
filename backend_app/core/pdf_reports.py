from datetime import datetime
from io import BytesIO
from pathlib import Path

try:
    from reportlab.lib import colors
    from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import Image, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    DEEP_FOREST = colors.HexColor("#0F2922")
    INK = colors.HexColor("#132A24")
    MUTED = colors.HexColor("#5B6F69")
    GREEN = colors.HexColor("#16745A")
    EMERALD_BRIGHT = colors.HexColor("#22B588")
    PALE = colors.HexColor("#F1F7F4")
    PALE_ALT = colors.HexColor("#F8FBF9")
    LINE = colors.HexColor("#D4E3DC")
    WARN_BG = colors.HexColor("#FFF6EC")
    WARN_FG = colors.HexColor("#9A5012")
    DANGER_BG = colors.HexColor("#FDF1F0")
    DANGER_FG = colors.HexColor("#A63329")
    OK_BG = colors.HexColor("#EDF8F3")
    OK_FG = colors.HexColor("#146951")
    HAS_REPORTLAB = True
except ImportError:
    HAS_REPORTLAB = False
    DEEP_FOREST = INK = MUTED = GREEN = EMERALD_BRIGHT = PALE = PALE_ALT = LINE = None
    WARN_BG = WARN_FG = DANGER_BG = DANGER_FG = OK_BG = OK_FG = None


def _plain(value):
    if value is None:
        return ""
    if isinstance(value, (str, int, float, bool)):
        return str(value).strip()
    if isinstance(value, list):
        return ", ".join(filter(None, (_plain(item) for item in value)))
    if isinstance(value, dict):
        return "; ".join(f"{_plain(k)}: {_plain(v)}" for k, v in value.items() if v not in (None, "", [], {}))
    return ""


def _paragraph(value, style):
    from xml.sax.saxutils import escape
    text = escape(_plain(value)).replace("\n", "<br/>")
    return Paragraph(text or "Not recorded", style)


def _risk_style(risk):
    value = str(risk or "").lower().replace("_", " ")
    if any(word in value for word in ("high", "critical", "red", "venom")):
        return DANGER_FG, DANGER_BG
    if any(word in value for word in ("medium", "moderate", "caution", "yellow")):
        return WARN_FG, WARN_BG
    if any(word in value for word in ("disease", "vector")):
        return WARN_FG, WARN_BG
    return OK_FG, OK_BG


def _section_banner(title, styles):
    bar = Table(
        [[Paragraph(f"<b>{title.upper()}</b>", styles["section_title"])]],
        colWidths=[174 * mm],
    )
    bar.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), PALE),
        ("LINEBEFORE", (0, 0), (0, -1), 3.2, GREEN),
        ("LEFTPADDING", (0, 0), (-1, -1), 4 * mm),
        ("RIGHTPADDING", (0, 0), (-1, -1), 4 * mm),
        ("TOPPADDING", (0, 0), (-1, -1), 2.5 * mm),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5 * mm),
    ]))
    return bar


def _header_footer(canvas, doc):
    canvas.saveState()
    width, height = A4
    # Subtle top accent bar on all pages
    canvas.setFillColor(DEEP_FOREST)
    canvas.rect(0, height - 5 * mm, width, 5 * mm, stroke=0, fill=1)
    canvas.setFillColor(EMERALD_BRIGHT)
    canvas.rect(0, height - 6 * mm, width, 1 * mm, stroke=0, fill=1)

    # Footer
    canvas.setStrokeColor(LINE)
    canvas.line(18 * mm, 15 * mm, width - 18 * mm, 15 * mm)
    canvas.setFont("Helvetica", 8)
    canvas.setFillColor(MUTED)
    canvas.drawString(18 * mm, 10 * mm, "InsectID  |  AI Entomology & Safety Dossier (Educational Reference)")
    canvas.drawRightString(width - 18 * mm, 10 * mm, f"Page {doc.page}")
    canvas.restoreState()


def build_identification_report(name, scientific_name, confidence, risk, record, image_path, generated_at, reference):
    if not HAS_REPORTLAB:
        raise RuntimeError("reportlab library is not installed in the python environment.")
    from xml.sax.saxutils import escape

    record = record if isinstance(record, dict) else {}
    output = BytesIO()
    doc = SimpleDocTemplate(
        output,
        pagesize=A4,
        rightMargin=18 * mm,
        leftMargin=18 * mm,
        topMargin=16 * mm,
        bottomMargin=21 * mm,
        title=f"InsectID Dossier - {name}",
        author="InsectID",
    )
    base = getSampleStyleSheet()
    styles = {
        "brand": ParagraphStyle("Brand", parent=base["Normal"], fontName="Helvetica-Bold", fontSize=14, leading=18, textColor=colors.white),
        "brand_sub": ParagraphStyle("BrandSub", parent=base["Normal"], fontName="Helvetica-Bold", fontSize=8, leading=11, textColor=EMERALD_BRIGHT, alignment=TA_RIGHT),
        "title": ParagraphStyle("ReportTitle", parent=base["Title"], fontName="Helvetica-Bold", fontSize=20, leading=24, textColor=INK, alignment=TA_LEFT, spaceAfter=2),
        "subtitle": ParagraphStyle("ReportSubtitle", parent=base["Normal"], fontSize=10.5, leading=14, textColor=MUTED),
        "section_title": ParagraphStyle("SectionTitle", parent=base["Heading2"], fontName="Helvetica-Bold", fontSize=9.5, leading=12, textColor=DEEP_FOREST),
        "body": ParagraphStyle("ReportBody", parent=base["BodyText"], fontSize=9.3, leading=13.5, textColor=INK, spaceAfter=3),
        "small": ParagraphStyle("ReportSmall", parent=base["BodyText"], fontSize=8, leading=11, textColor=MUTED),
        "label": ParagraphStyle("ReportLabel", parent=base["BodyText"], fontName="Helvetica-Bold", fontSize=7.8, leading=10, textColor=MUTED),
        "value": ParagraphStyle("ReportValue", parent=base["BodyText"], fontSize=9.2, leading=12.5, textColor=INK),
        "badge": ParagraphStyle("RiskBadge", parent=base["BodyText"], fontName="Helvetica-Bold", fontSize=8.5, leading=11, alignment=TA_CENTER),
        "alert": ParagraphStyle("AlertText", parent=base["BodyText"], fontSize=8.8, leading=12.5, textColor=DANGER_FG),
    }

    story = []

    # 1. Dark Forest Hero Header Banner
    hero_header = Table(
        [[
            Paragraph("INSECT<span color='#22B588'>ID</span>  <font size='8' color='#A8C5BC'>SPECIMEN DOSSIER</font>", styles["brand"]),
            Paragraph("ENTOMOLOGY &amp; SAFETY REPORT", styles["brand_sub"]),
        ]],
        colWidths=[104 * mm, 70 * mm],
    )
    hero_header.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), DEEP_FOREST),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 5 * mm),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5 * mm),
        ("TOPPADDING", (0, 0), (-1, -1), 4 * mm),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4 * mm),
    ]))
    story += [hero_header, Spacer(1, 5 * mm)]

    # 2. Specimen Identity + Risk Badge + Confidence + Photo Card
    risk_fg, risk_bg = _risk_style(risk or record.get("danger_level"))
    risk_label = str(risk or record.get("danger_level") or "ASSESSMENT PENDING").replace("_", " ").upper()

    badge_tbl = Table(
        [[Paragraph(f"<font color='{risk_fg.hexval()}'><b>{escape(risk_label)}</b></font>", styles["badge"])]],
        colWidths=[54 * mm],
    )
    badge_tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), risk_bg),
        ("BOX", (0, 0), (-1, -1), 0.7, risk_fg),
        ("TOPPADDING", (0, 0), (-1, -1), 2 * mm),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2 * mm),
    ]))

    conf_text = "Not recorded"
    if confidence is not None:
        try:
            cv = float(confidence)
            cv = cv * 100 if 0 <= cv <= 1 else cv
            conf_text = f"<b>{cv:.1f}%</b>  <font size='8' color='#5B6F69'>(BioCLIP-2 ViT-L/14)</font>"
        except (TypeError, ValueError):
            pass

    summary_left = [
        Paragraph(escape(_plain(name) or "Identified Specimen"), styles["title"]),
        Paragraph(f"<i>{escape(_plain(scientific_name or record.get('scientific_name')) or 'Scientific name not recorded')}</i>", styles["subtitle"]),
        Spacer(1, 3 * mm),
        badge_tbl,
        Spacer(1, 3 * mm),
        Paragraph(f"<font color='#5B6F69'><b>Confidence:</b></font>  {conf_text}", styles["body"]),
    ]

    image_cell = Paragraph("<b>SPECIMEN PHOTO</b><br/><br/>No image attached", ParagraphStyle("NoImg", parent=styles["small"], alignment=TA_CENTER))
    if image_path:
        try:
            specimen = Image(str(Path(image_path)), width=48 * mm, height=48 * mm, kind="proportional")
            specimen._restrictSize(48 * mm, 48 * mm)
            image_cell = specimen
        except Exception:
            pass

    summary_card = Table([[summary_left, image_cell]], colWidths=[116 * mm, 58 * mm])
    summary_card.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), colors.white),
        ("BOX", (0, 0), (-1, -1), 0.9, LINE),
        ("BACKGROUND", (1, 0), (1, 0), PALE),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("ALIGN", (1, 0), (1, 0), "CENTER"),
        ("LEFTPADDING", (0, 0), (-1, -1), 5 * mm),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5 * mm),
        ("TOPPADDING", (0, 0), (-1, -1), 5 * mm),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5 * mm),
    ]))
    story += [summary_card, Spacer(1, 3 * mm)]

    # 3. Metadata Strip
    try:
        date_label = datetime.fromisoformat(str(generated_at).replace("Z", "+00:00")).astimezone().strftime("%d %b %Y, %I:%M %p")
    except (TypeError, ValueError):
        date_label = str(generated_at or datetime.now().strftime("%d %b %Y"))
    ref_label = _plain(reference)[:36] or "Instant Report"
    meta_tbl = Table(
        [[
            Paragraph("<b>SCAN DATE</b><br/>" + escape(date_label), styles["small"]),
            Paragraph("<b>REFERENCE ID</b><br/>" + escape(ref_label), styles["small"]),
            Paragraph("<b>EMERGENCY HOTLINES</b><br/>Rescue 1122 / 911 / 112", styles["small"]),
        ]],
        colWidths=[58 * mm, 64 * mm, 52 * mm],
    )
    meta_tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), PALE_ALT),
        ("BOX", (0, 0), (-1, -1), 0.6, LINE),
        ("LINEBEFORE", (1, 0), (1, -1), 0.5, LINE),
        ("LINEBEFORE", (2, 0), (2, -1), 0.5, LINE),
        ("LEFTPADDING", (0, 0), (-1, -1), 3.5 * mm),
        ("RIGHTPADDING", (0, 0), (-1, -1), 3 * mm),
        ("TOPPADDING", (0, 0), (-1, -1), 2.5 * mm),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5 * mm),
    ]))
    story += [meta_tbl, Spacer(1, 5 * mm)]

    # 4. Biological & Ecological Profile
    story += [_section_banner("Species Biology & Ecological Profile", styles), Spacer(1, 2.5 * mm)]
    profile_fields = [
        ("Overview", record.get("description")),
        ("Habitat & Niche", record.get("habitat")),
        ("Diet & Foraging", record.get("diet")),
        ("Seasonal Activity", record.get("seasonal_activity")),
        ("Behavior", record.get("behavior")),
        ("Typical Size", f"{record.get('size_cm')} cm" if record.get("size_cm") else None),
        ("Distribution / Regions", record.get("distribution") or record.get("common_in_regions") or record.get("embedded_regions") or record.get("regions")),
        ("Lookalikes / Mimics", record.get("lookalikes") or record.get("mimicry_notes")),
    ]
    rows = []
    for label, value in profile_fields:
        if value not in (None, "", [], {}):
            rows.append([Paragraph(label.upper(), styles["label"]), _paragraph(value, styles["value"])])
    if not rows:
        rows.append([
            Paragraph("PROFILE NOTE", styles["label"]),
            Paragraph("Detailed catalog attributes are being expanded for this species. Consult the safety &amp; clinical guidance below.", styles["value"]),
        ])
    profile_tbl = Table(rows, colWidths=[40 * mm, 134 * mm], hAlign="LEFT")
    profile_tbl.setStyle(TableStyle([
        ("ROWBACKGROUNDS", (0, 0), (-1, -1), [colors.white, PALE_ALT]),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("BOX", (0, 0), (-1, -1), 0.6, LINE),
        ("LINEBELOW", (0, 0), (-1, -2), 0.4, LINE),
        ("LEFTPADDING", (0, 0), (-1, -1), 3.5 * mm),
        ("RIGHTPADDING", (0, 0), (-1, -1), 3.5 * mm),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    story += [profile_tbl, Spacer(1, 5 * mm)]

    # 5. Taxonomic Classification
    taxonomy = record.get("taxonomy")
    if taxonomy:
        story += [_section_banner("Taxonomic Classification", styles), Spacer(1, 2.5 * mm)]
        if isinstance(taxonomy, dict):
            tax_rows = [
                [Paragraph(str(k).upper(), styles["label"]), _paragraph(v, styles["value"])]
                for k, v in taxonomy.items() if v not in (None, "", [], {})
            ]
            if tax_rows:
                tax_tbl = Table(tax_rows, colWidths=[40 * mm, 134 * mm])
                tax_tbl.setStyle(TableStyle([
                    ("ROWBACKGROUNDS", (0, 0), (-1, -1), [colors.white, PALE_ALT]),
                    ("BOX", (0, 0), (-1, -1), 0.6, LINE),
                    ("LINEBELOW", (0, 0), (-1, -2), 0.4, LINE),
                    ("LEFTPADDING", (0, 0), (-1, -1), 3.5 * mm),
                    ("TOPPADDING", (0, 0), (-1, -1), 4),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ]))
                story += [tax_tbl, Spacer(1, 5 * mm)]
        else:
            story += [_paragraph(taxonomy, styles["body"]), Spacer(1, 4 * mm)]

    # 6. Venom, Clinical First-Aid & Emergency Guidance
    venom = record.get("venom_info")
    treatments = record.get("embedded_treatments") or record.get("treatments") or record.get("treatment_protocol") or record.get("treatment_protocol_structured")
    dos_list = record.get("first_aid_dos")
    donts_list = record.get("first_aid_donts")
    checklist = record.get("doctor_consultation_checklist")

    if venom or treatments or dos_list or donts_list or checklist:
        story += [_section_banner("Venom, First-Aid & Clinical Safety", styles), Spacer(1, 2.5 * mm)]
        if venom:
            story.append(Paragraph(f"<b>Venom &amp; Toxicity:</b> {escape(_plain(venom))}", styles["body"]))

        if treatments:
            if not isinstance(treatments, list):
                treatments = [treatments]
            for tr in treatments[:6]:
                if isinstance(tr, dict):
                    heading = tr.get("name") or tr.get("title")
                    if heading:
                        story.append(Paragraph(f"<b>{escape(_plain(heading))}</b>", styles["body"]))
                    for key, lbl, col_hex in (("dos", "Recommended DOs", "#146951"), ("donts", "Critical DONTs", "#A63329")):
                        pts = tr.get(key)
                        if pts:
                            story.append(Paragraph(f"<font color='{col_hex}'><b>{lbl}:</b></font> {escape(_plain(pts))}", styles["body"]))
                else:
                    story.append(_paragraph(tr, styles["body"]))

        if dos_list:
            story.append(Paragraph(f"<font color='#146951'><b>Recommended DOs:</b></font> {escape(_plain(dos_list))}", styles["body"]))
        if donts_list:
            story.append(Paragraph(f"<font color='#A63329'><b>Critical DONTs:</b></font> {escape(_plain(donts_list))}", styles["body"]))
        if checklist:
            warn_box = Table(
                [[Paragraph(f"<b>When to Seek Immediate Medical Care:</b> {escape(_plain(checklist))}", styles["alert"])]],
                colWidths=[174 * mm],
            )
            warn_box.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, -1), DANGER_BG),
                ("BOX", (0, 0), (-1, -1), 0.7, DANGER_FG),
                ("LEFTPADDING", (0, 0), (-1, -1), 3.5 * mm),
                ("RIGHTPADDING", (0, 0), (-1, -1), 3.5 * mm),
                ("TOPPADDING", (0, 0), (-1, -1), 2.5 * mm),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5 * mm),
            ]))
            story += [Spacer(1, 2 * mm), warn_box]
        story.append(Spacer(1, 5 * mm))

    # 7. Related Medicines & Field Toolkits
    medicines = record.get("embedded_medicines") or record.get("medicines") or record.get("associated_medicines")
    toolkits = record.get("embedded_toolkits") or record.get("toolkits") or record.get("associated_toolkits")
    if medicines or toolkits:
        story += [_section_banner("OTC Medicines & Recommended Field Toolkits", styles), Spacer(1, 2.5 * mm)]
        med_str = _plain([m.get("name") if isinstance(m, dict) else m for m in (medicines if isinstance(medicines, list) else [medicines])]) if medicines else "None listed"
        tk_str = _plain([t.get("name") if isinstance(t, dict) else t for t in (toolkits if isinstance(toolkits, list) else [toolkits])]) if toolkits else "Standard field first-aid kit"
        mt_tbl = Table(
            [
                [Paragraph("MEDICINES", styles["label"]), _paragraph(med_str, styles["value"])],
                [Paragraph("FIELD TOOLKITS", styles["label"]), _paragraph(tk_str, styles["value"])],
            ],
            colWidths=[40 * mm, 134 * mm],
        )
        mt_tbl.setStyle(TableStyle([
            ("ROWBACKGROUNDS", (0, 0), (-1, -1), [colors.white, PALE_ALT]),
            ("BOX", (0, 0), (-1, -1), 0.6, LINE),
            ("LINEBELOW", (0, 0), (-1, -2), 0.4, LINE),
            ("LEFTPADDING", (0, 0), (-1, -1), 3.5 * mm),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ]))
        story += [mt_tbl, Spacer(1, 5 * mm)]

    # 8. Disclaimer Box
    disc = Table(
        [[Paragraph(
            "<b>Medical &amp; Field Disclaimer:</b> This AI-assisted dossier is for educational and informational guidance only and is not a medical diagnosis. "
            "If anyone experiences trouble breathing, throat swelling, dizziness, or severe pain after a bite or sting, call emergency services immediately (Rescue 1122 / 911 / 112).",
            styles["small"],
        )]],
        colWidths=[174 * mm],
    )
    disc.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), PALE),
        ("BOX", (0, 0), (-1, -1), 0.5, LINE),
        ("LEFTPADDING", (0, 0), (-1, -1), 3.5 * mm),
        ("RIGHTPADDING", (0, 0), (-1, -1), 3.5 * mm),
        ("TOPPADDING", (0, 0), (-1, -1), 2.5 * mm),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5 * mm),
    ]))
    story.append(disc)

    doc.build(story, onFirstPage=_header_footer, onLaterPages=_header_footer)
    return output.getvalue()
