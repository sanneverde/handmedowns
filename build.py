#!/usr/bin/env python3
"""Convert every recipe in recipes/*.md into recipes.js.

Usage:  python3 build.py
Then open (or reload) index.html in a browser.
Only the Python standard library is needed.
"""

import html
import json
import re
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent
RECIPES_DIR = ROOT / "recipes"
OUTPUT = ROOT / "recipes.js"

# Section headings with special meaning (English or Dutch, case-insensitive).
# Any other "## Heading" becomes an extra section shown on the right-hand page.
INGREDIENT_HEADINGS = {"ingredients", "ingrediënten", "ingredienten"}
STEP_HEADINGS = {"steps", "method", "directions", "bereiding", "werkwijze"}
# A personal note from the cook, shown as a handwritten card after the steps.
NOTE_HEADINGS = {"note", "letter", "notitie", "brief"}

FRACTIONS = {"½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3, "⅛": 0.125}
NUMBER = r"(?:\d+(?:[.,]\d+)?(?:\s*[½¼¾⅓⅔⅛])?|\d+/\d+|[½¼¾⅓⅔⅛])"
QUANTITY = re.compile(rf"^({NUMBER})(?:\s*[-–]\s*({NUMBER}))?(?=\s|$)")


def slugify(text):
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def parse_number(text):
    text = text.strip().replace(",", ".")
    if text in FRACTIONS:
        return FRACTIONS[text]
    if "/" in text:
        numerator, denominator = text.split("/")
        return int(numerator) / int(denominator)
    if text[-1] in FRACTIONS:
        return float(text[:-1].strip() or 0) + FRACTIONS[text[-1]]
    return float(text)


def inline(text):
    """A little inline Markdown: **bold**, *italic*, [link](url)."""
    text = html.escape(text, quote=False)
    text = re.sub(
        r"\[([^\]]+)\]\(([^)\s]+)\)",
        lambda m: f'<a href="{html.escape(m.group(2))}" target="_blank" rel="noopener">{m.group(1)}</a>',
        text,
    )
    text = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", text)
    text = re.sub(r"(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])", r"<em>\1</em>", text)
    text = re.sub(r"(?<![\w_])_(?!\s)(.+?)(?<!\s)_(?![\w_])", r"<em>\1</em>", text)
    return text


def blocks(lines):
    """Simple Markdown blocks: paragraphs, lists, ### subheadings, > quotes."""
    out, paragraph, items, list_type = [], [], [], None

    def flush():
        nonlocal paragraph, items, list_type
        if paragraph:
            out.append(f"<p>{inline(' '.join(paragraph))}</p>")
            paragraph = []
        if items:
            body = "".join(f"<li>{inline(i)}</li>" for i in items)
            out.append(f"<{list_type}>{body}</{list_type}>")
            items, list_type = [], None

    for line in lines:
        s = line.strip()
        if not s:
            flush()
        elif s.startswith("#"):
            flush()
            out.append(f"<h4>{inline(s.lstrip('#').strip())}</h4>")
        elif m := re.match(r"^[-*+]\s+(.*)", s):
            if list_type != "ul":
                flush()
                list_type = "ul"
            items.append(m.group(1))
        elif m := re.match(r"^\d+[.)]\s+(.*)", s):
            if list_type != "ol":
                flush()
                list_type = "ol"
            items.append(m.group(1))
        elif s.startswith(">"):
            flush()
            out.append(f"<blockquote>{inline(s.lstrip('>').strip())}</blockquote>")
        elif items:
            items[-1] += " " + s  # continuation of a list item
        else:
            paragraph.append(s)
    flush()
    return "".join(out)


def parse_ingredients(lines):
    groups = [{"heading": "", "items": []}]
    for line in lines:
        s = line.strip()
        if not s:
            continue
        if s.startswith("#"):
            groups.append({"heading": inline(s.lstrip("#").strip()), "items": []})
            continue
        s = re.sub(r"^([-*+]|\d+[.)])\s+", "", s)
        item = {"text": inline(s)}
        if m := QUANTITY.match(s):
            try:
                item["qty"] = parse_number(m.group(1))
                if m.group(2):
                    item["qty_max"] = parse_number(m.group(2))
                item["rest"] = inline(s[m.end():])
            except (ValueError, ZeroDivisionError):
                pass
        groups[-1]["items"].append(item)
    return [g for g in groups if g["items"] or g["heading"]]


def parse_steps(lines):
    """Every numbered line (or loose paragraph) is one step."""
    steps = []
    for line in lines:
        s = line.strip()
        if not s:
            if steps and steps[-1]:
                steps.append("")
            continue
        m = re.match(r"^(?:\d+[.)]|[-*+])\s+(.*)", s)
        if m or not steps or steps[-1] == "":
            if steps and steps[-1] == "":
                steps.pop()
            steps.append(m.group(1) if m else s)
        else:
            steps[-1] += " " + s
    return [inline(s) for s in steps if s]


def read_recipe(path):
    text = path.read_text(encoding="utf-8").replace("\r\n", "\n")
    meta, body = {}, text
    if text.startswith("---"):
        parts = text.split("\n---", 1)
        if len(parts) == 2:
            header, body = parts
            body = body.split("\n", 1)[1] if "\n" in body else ""
            for line in header.splitlines()[1:]:
                if line.strip().startswith("#") or ":" not in line:
                    continue
                key, value = line.split(":", 1)
                meta[key.strip().lower()] = value.strip()

    sections = [("", [])]
    for line in body.splitlines():
        if m := re.match(r"^##\s+(.*)", line):
            sections.append((m.group(1).strip(), []))
        else:
            sections[-1][1].append(line)

    title = meta.get("title") or path.stem.replace("-", " ").capitalize()
    recipe = {
        "slug": slugify(title),
        "title": title,
        "category": meta.get("category") or "Overig",
        "servings": None,
        "time": meta.get("time", ""),
        "kcal": meta.get("kcal", ""),
        "by": meta.get("by", ""),
        "photo": meta.get("photo", ""),
        "image": meta.get("image", ""),
        "note_image": meta.get("note_image", ""),
        "letter": "",
        "tags": [t.strip() for t in meta.get("tags", "").split(",") if t.strip()],
        "note": inline(meta.get("note", "")),
        "intro": blocks(sections[0][1]),
        "ingredients": [],
        "steps": [],
        "extra": [],
    }
    try:
        recipe["servings"] = int(meta.get("servings", "")) or None
    except ValueError:
        pass

    for heading, lines in sections[1:]:
        key = heading.lower()
        if key in INGREDIENT_HEADINGS:
            recipe["ingredients"] = parse_ingredients(lines)
        elif key in STEP_HEADINGS:
            recipe["steps"] = parse_steps(lines)
        elif key in NOTE_HEADINGS:
            recipe["letter"] = blocks(lines)
        else:
            recipe["extra"].append({"heading": inline(heading), "html": blocks(lines)})
    return recipe


def main():
    paths = sorted(p for p in RECIPES_DIR.glob("*.md") if not p.name.startswith("_"))
    recipes = []
    for path in paths:
        try:
            recipes.append(read_recipe(path))
        except Exception as error:  # one broken recipe shouldn't stop the rest
            print(f"  ! skipped {path.name}: {error}", file=sys.stderr)

    seen = {}
    for r in recipes:  # two recipes with the same title each get their own URL
        base = r["slug"] or "recipe"
        seen[base] = seen.get(base, 0) + 1
        r["slug"] = base if seen[base] == 1 else f"{base}-{seen[base]}"

    data = json.dumps(recipes, ensure_ascii=False, indent=1)
    OUTPUT.write_text(
        "// Generated by build.py; do not edit by hand.\n"
        f"window.RECIPES = {data};\n",
        encoding="utf-8",
    )
    print(f"Wrote {len(recipes)} recipe(s) to {OUTPUT.name}")
    for r in recipes:
        print(f"  · {r['title']}")


if __name__ == "__main__":
    main()
