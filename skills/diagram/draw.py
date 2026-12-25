#!/usr/bin/env python3
"""Draw a .drawio.svg from its draw.io source.

    draw.py source FILE        print the draw.io source inside FILE, one cell per line
    draw.py draw SOURCE FILE   draw SOURCE, and write the picture and the source to FILE
    draw.py check FILE         fail when FILE's picture is not the one its source draws

A .drawio.svg holds two copies of one diagram: the source, which draw.io edits,
and the picture, which GitHub shows. Drawing the picture from the source keeps
them the same. SOURCE may be draw.io XML or another .drawio.svg.

It draws boxes, cylinders, groups and right-angled arrows, where draw.io draws
them. It refuses anything else, and any layout that is hard to read, and names
the cell to fix.
"""

import os
import re
import sys
import xml.etree.ElementTree as ET
from html import escape
from html.parser import HTMLParser

MARGIN = 20
FONT = "Helvetica, Arial, sans-serif"
# Helvetica's character widths, in thousandths of the font size.
WIDTHS = {
    char: width
    for width, chars in {
        222: "ijl'", 278: " !,./:;If[]\\t|", 333: "()-r`{}", 500: "Jckssvxyz", 556: "#$0123456789?L_abdeghnopqu",
        584: "+<=>~", 611: "FTZ", 667: "&ABEKPSVXY", 722: "CDHNRUw", 778: "GOQ", 833: "Mm", 944: "W%", 1015: "@",
    }.items()
    for char in chars
}


class Refused(Exception):
    pass


def text_width(text, size, bold=False):
    units = sum(WIDTHS.get(char, 1000 if ord(char) > 0x2E80 else 600) for char in text)
    return units * size / 1000 * (1.07 if bold else 1)


class Label(HTMLParser):
    """The lines of a draw.io label, each as (text, bold)."""

    def __init__(self, value, html):
        super().__init__()
        self.lines, self.bold = [["", False]], 0
        self.feed(value if html else escape(value).replace("\n", "<br>"))
        self.close()
        self.lines = [(" ".join(text.split()), bold) for text, bold in self.lines if text.strip()]

    def handle_starttag(self, tag, attrs):
        self.bold += tag in ("b", "strong")
        if tag in ("br", "div", "p"):
            self.lines.append(["", False])

    def handle_endtag(self, tag):
        self.bold -= tag in ("b", "strong")
        if tag in ("div", "p"):
            self.lines.append(["", False])

    def handle_data(self, data):
        self.lines[-1][0] += data
        self.lines[-1][1] |= bool(self.bold and data.strip())

    def wrapped(self, width, size):
        for text, bold in self.lines:
            line = ""
            for word in text.split():
                if line and text_width(f"{line} {word}", size, bold) > width:
                    yield line, bold
                    line = word
                else:
                    line = f"{line} {word}".strip()
            yield line, bold


class Cell:
    def __init__(self, element):
        if element.tag != "mxCell":
            raise Refused(f"{element.get('id')}: <{element.tag}> is not supported. Remove its link or custom data in draw.io")
        self.id, self.parent = element.get("id"), element.get("parent")
        self.source, self.target = element.get("source"), element.get("target")
        self.is_edge, self.is_vertex = element.get("edge") == "1", element.get("vertex") == "1"
        parts = [part for part in element.get("style", "").split(";") if part]
        self.style = dict(part.split("=", 1) for part in parts if "=" in part)
        self.names = {part for part in parts if "=" not in part}
        self.size = self.number("fontSize", 11 if self.is_edge else 12)
        self.label = Label(element.get("value", ""), self.style.get("html") == "1")
        geometry = element.find("mxGeometry")
        geometry = ET.Element("mxGeometry") if geometry is None else geometry
        self.x, self.y, self.w, self.h = (float(geometry.get(key, 0)) for key in ("x", "y", "width", "height"))
        self.points = [point_of(point) for point in geometry.findall("Array[@as='points']/mxPoint")]
        self.offset = next(map(point_of, geometry.findall("mxPoint[@as='offset']")), (0, 0))

    def number(self, key, default):
        return float(self.style.get(key, default))

    def color(self, key, default):
        value = self.style.get(key, "default")
        value = default if value == "default" else value
        if not re.fullmatch(r"none|#[0-9a-fA-F]{3,8}", value):
            raise Refused(f"{self.id}: {key}={value} is not a color like #3b82f6")
        return value

    @property
    def dash(self):
        return ' stroke-dasharray="6 4"' if self.style.get("dashed") == "1" else ""

    @property
    def rect(self):
        return self.x, self.y, self.x + self.w, self.y + self.h

    @property
    def center(self):
        return self.x + self.w / 2, self.y + self.h / 2


def point_of(element):
    return float(element.get("x", 0)), float(element.get("y", 0))


def overlap(a, b, slack=1):
    """Whether two rectangles (left, top, right, bottom) share more than `slack`."""
    return min(a[2], b[2]) - max(a[0], b[0]) > slack and min(a[3], b[3]) - max(a[1], b[1]) > slack


def load(path):
    """The <mxfile> in a draw.io file, or in the source a .drawio.svg holds."""
    try:
        root = ET.parse(path).getroot()
        if root.tag.endswith("svg"):
            if not root.get("content"):
                raise Refused(f"{path}: holds no draw.io source. Export it from draw.io with a copy of the diagram")
            root = ET.fromstring(root.get("content"))
    except ET.ParseError as error:
        raise Refused(f"{path}: {error}")
    if root.tag == "mxGraphModel":
        model, root = root, ET.Element("mxfile")
        ET.SubElement(root, "diagram", id="page", name="Page").append(model)
    if len(root.findall("diagram")) != 1:
        raise Refused(f"{path}: keep exactly one page per file")
    if root.find("diagram/mxGraphModel/root") is None:
        raise Refused(f"{path}: the source is compressed or empty. Save it from draw.io uncompressed")
    return root


def source_of(mxfile):
    """The source as text, one cell per line, so that a change reads as a small diff."""
    for element in mxfile.iter():
        element.tail = None
        element.text = (element.text or "").strip() or None
    lines = [ET.tostring(cell, encoding="unicode") for cell in mxfile.find("diagram/mxGraphModel/root")]
    shell = ET.fromstring(ET.tostring(mxfile))
    root = shell.find("diagram/mxGraphModel/root")
    root[:], root.text = [], "CELLS"
    text = ET.tostring(shell, encoding="unicode").replace("CELLS", "\n" + "\n".join(lines) + "\n")
    return text.replace(" />", "/>")


def segments(path):
    return list(zip(path, path[1:]))


def route(edge, start, end):
    """The path of an arrow, border to border, or None when draw.io would have to choose one."""
    keys = ("exitX", "exitY", "entryX", "entryY")
    if all(key in edge.style for key in keys):
        exit_x, exit_y, entry_x, entry_y = (edge.number(key, 0) for key in keys)
    elif edge.points or start is end:
        return None
    elif start.center[1] == end.center[1]:
        exit_y = entry_y = 0.5
        exit_x, entry_x = (1, 0) if start.x < end.x else (0, 1)
    elif start.center[0] == end.center[0]:
        exit_x = entry_x = 0.5
        exit_y, entry_y = (1, 0) if start.y < end.y else (0, 1)
    else:
        return None
    leaves_sideways, enters_sideways = exit_x in (0, 1), entry_x in (0, 1)
    if leaves_sideways == (exit_y in (0, 1)) or enters_sideways == (entry_y in (0, 1)):
        return None  # A corner of the box, or a point inside it.
    first = start.x + exit_x * start.w, start.y + exit_y * start.h
    last = end.x + entry_x * end.w, end.y + entry_y * end.h

    if edge.points:
        corners = edge.points
    elif leaves_sideways != enters_sideways:
        corners = [(last[0], first[1]) if leaves_sideways else (first[0], last[1])]
    elif leaves_sideways and exit_x != entry_x:
        halfway = (first[0] + last[0]) / 2
        corners = [(halfway, first[1]), (halfway, last[1])]
    elif not leaves_sideways and exit_y != entry_y:
        halfway = (first[1] + last[1]) / 2
        corners = [(first[0], halfway), (last[0], halfway)]
    else:
        return None
    if not edge.points and (first[0] == last[0] or first[1] == last[1]):
        corners = []
    path = [first, *corners, last]
    path = [point for i, point in enumerate(path) if i == 0 or point != path[i - 1]]
    if any(a[0] != b[0] and a[1] != b[1] for a, b in segments(path)):
        return None
    # An end shorter than its arrowhead, or one that runs along the border, is where draw.io makes a detour.
    ends = (path[0], path[1], leaves_sideways), (path[-1], path[-2], enters_sideways)
    if any(abs(a[0 if sideways else 1] - b[0 if sideways else 1]) < 10 for a, b, sideways in ends):
        return None
    return path


def place(cell, path):
    """The point on an arrow that a label belongs to, and whether the line runs sideways there."""
    lengths = [abs(b[0] - a[0]) + abs(b[1] - a[1]) for a, b in segments(path)]
    left = (cell.x + 1) / 2 * sum(lengths)
    for ((ax, ay), (bx, by)), length in zip(segments(path), lengths):
        if left <= length:
            break
        left -= length
    dx, dy = (bx - ax) / length, (by - ay) / length
    return ax + dx * left + dy * cell.y + cell.offset[0], ay + dy * left - dx * cell.y + cell.offset[1], dy == 0


class Drawing:
    """The picture of one diagram: its SVG elements, the areas they fill, and what is wrong with it."""

    def __init__(self, mxfile):
        self.svg, self.areas, self.problems, self.colors = [], [], [], []
        elements = list(mxfile.find("diagram/mxGraphModel/root"))
        self.cells = {cell.id: cell for cell in map(Cell, elements)}
        if len(self.cells) != len(elements):
            raise Refused("two cells share an id")
        cells = self.cells.values()
        # A position counts from the parent's corner, and a parent comes before its children.
        for cell in cells:
            parent = self.cells.get(cell.parent)
            if parent and parent.is_vertex:
                cell.points = [(x + parent.x, y + parent.y) for x, y in cell.points]
                if cell.is_vertex:
                    cell.x, cell.y = cell.x + parent.x, cell.y + parent.y

        self.edges = [cell for cell in cells if cell.is_edge]
        on_edges = {edge.id: [cell for cell in cells if cell.is_vertex and cell.parent == edge.id] for edge in self.edges}
        self.boxes = [cell for cell in cells if cell.is_vertex and cell.parent not in on_edges]
        if not self.boxes:
            raise Refused("the diagram has no boxes")
        parents = {box.parent for box in self.boxes}
        self.solid = [box for box in self.boxes if box.id not in parents]
        for box in self.boxes:
            self.draw_box(box)
        self.paths = {edge.id: path for edge in self.edges if (path := self.draw_arrow(edge))}
        self.labels = [
            (label.id, edge, *self.draw_label(label, self.paths[edge.id]))
            for edge in self.edges if edge.id in self.paths
            for label in (edge, *on_edges[edge.id]) if label.label.lines
        ]
        self.look_for_clashes()
        if self.problems:
            raise Refused("\n".join(dict.fromkeys(self.problems)))

    def draw_text(self, cell, lines, x, middle):
        step, color = cell.size * 1.3, cell.color("fontColor", "#000000")
        first = middle - step * (len(lines) - 1) / 2 + cell.size * 0.35
        for i, (line, bold) in enumerate(lines):
            weight = ' font-weight="bold"' if bold else ""
            self.svg.append(
                f'<text x="{x:.6g}" y="{first + i * step:.6g}" font-family="{FONT}" font-size="{cell.size:g}"{weight}'
                f' fill="{color}" text-anchor="middle">{escape(line)}</text>'
            )

    def draw_box(self, box):
        shape, plain = box.style.get("shape", ""), box.names & {"text", "group"}
        if shape not in ("", "cylinder3") or box.names - plain:
            self.problems.append(f"{box.id}: draws only boxes and cylinders, not {shape or ', '.join(box.names)}")
            return
        fill = box.color("fillColor", "none" if plain else "#ffffff")
        stroke = box.color("strokeColor", "none" if plain else "#000000")
        look = f'fill="{fill}" stroke="{stroke}"{box.dash}'
        x, y, right, bottom = box.rect
        cap = box.number("size", 15) if shape else 0
        if shape:
            arc = f"A{box.w / 2:g} {cap:g} 0 0"
            self.svg.append(
                f'<path d="M{x:g} {y + cap:g}{arc} 1 {right:g} {y + cap:g}V{bottom - cap:g}{arc} 1 {x:g} {bottom - cap:g}Z" {look}/>'
                f'<path d="M{x:g} {y + cap:g}{arc} 0 {right:g} {y + cap:g}" fill="none" stroke="{stroke}"{box.dash}/>'
            )
        else:
            radius = min(box.w, box.h) * box.number("arcSize", 15) / 100 if box.style.get("rounded") == "1" else 0
            self.svg.append(f'<rect x="{x:g}" y="{y:g}" width="{box.w:g}" height="{box.h:g}" rx="{radius:g}" {look}/>')
        self.areas.append(box.rect)

        spacing = box.number("spacing", 2)
        room = box.w - 2 * spacing
        lines = list(box.label.wrapped(room, box.size))
        height = len(lines) * box.size * 1.3
        if height > box.h - 2 * cap - spacing or any(text_width(line, box.size, bold) > room for line, bold in lines):
            self.problems.append(f"{box.id}: the label does not fit. Shorten it or enlarge the box")
        middle = (y + cap + bottom) / 2
        if box.style.get("verticalAlign") == "top":
            middle = y + spacing + box.number("spacingTop", 0) + height / 2
        self.draw_text(box, lines, x + box.w / 2, middle)

    def draw_arrow(self, edge):
        start, end = self.cells.get(edge.source), self.cells.get(edge.target)
        if start not in self.boxes or end not in self.boxes:
            self.problems.append(f"{edge.id}: an arrow needs a source and a target box")
            return None
        path = route(edge, start, end)
        if path is None:
            self.problems.append(f"{edge.id}: its path is not settled. Line up the boxes' centers with room between them, or set exitX, exitY, entryX and entryY, with every corner of a detour as points")
            return None
        stroke = edge.color("strokeColor", "#000000")
        if stroke not in self.colors:
            self.colors.append(stroke)
        heads = "".join(
            f' marker-{side}="url(#arrow{self.colors.index(stroke) or ""})"'
            for side, default in (("start", "none"), ("end", "classic"))
            if edge.style.get(f"{side}Arrow", default) != "none"
        )
        line = "L".join(f"{x:g} {y:g}" for x, y in path)
        self.svg.append(f'<path d="M{line}" fill="none" stroke="{stroke}"{edge.dash}{heads}/>')
        self.areas += [(*point, *point) for point in path]
        return path

    def draw_label(self, label, path):
        x, y, sideways = place(label, path)
        lines = label.label.lines
        width = max(text_width(line, label.size, bold) for line, bold in lines)
        height = len(lines) * label.size * 1.3
        left = {"left": x + 6, "right": x - 6 - width}.get(label.style.get("align"), x - width / 2)
        top = {"top": y + 4, "bottom": y - 4 - height}.get(label.style.get("verticalAlign"), y - height / 2)
        self.draw_text(label, lines, left + width / 2, top + height / 2)
        self.areas.append((left, top, left + width, top + height))
        return self.areas[-1], "verticalAlign=bottom and no align" if sideways else "align=left and no verticalAlign"

    def look_for_clashes(self):
        for i, box in enumerate(self.boxes):
            group = self.cells.get(box.parent)
            if group in self.boxes:
                x, y, right, bottom = group.rect
                if box.x < x or box.y < y or box.rect[2] > right or box.rect[3] > bottom:
                    self.problems.append(f"{box.id}: reaches outside its group {group.id}")
            for other in self.boxes[i + 1:]:
                if box.parent == other.parent and overlap(box.rect, other.rect):
                    self.problems.append(f"{box.id} and {other.id}: overlap. Move them apart")
        lines = [(edge, (*map(min, a, b), *map(max, a, b))) for edge in self.edges for a, b in segments(self.paths.get(edge.id, []))]
        for i, (name, owner, area, fix) in enumerate(self.labels):
            for box in self.boxes:
                x, y, right, bottom = box.rect
                inside = x < area[0] and y < area[1] and area[2] < right and area[3] < bottom
                if overlap(area, box.rect) and not (inside and box not in self.solid):
                    self.problems.append(f"{name}: the label touches {box.id}. Leave more room, shorten it, or slide it along the arrow with an mxGeometry x from -1 to 1")
            for edge, (x, y, right, bottom) in lines:
                if overlap(area, (x - 1, y - 1, right + 1, bottom + 1)):
                    self.problems.append(f"{name}: a line runs through the label. " + (f"Set {fix}" if edge is owner else f"Move it away from {edge.id}"))
            for other, _, other_area, _ in self.labels[i + 1:]:
                if overlap(area, other_area):
                    self.problems.append(f"{name} and {other}: the labels overlap. Move one arrow")
        for i, (edge, (left, top, right, bottom)) in enumerate(lines):
            for box in self.solid:
                if overlap((left - 1, top - 1, right + 1, bottom + 1), box.rect):
                    self.problems.append(f"{edge.id}: runs through {box.id}. Move the box, or lead the arrow around it with exitX, exitY, entryX, entryY and points")
            for other, area in lines[i + 1:]:
                # Arrows that leave or reach the same box may share a line.
                apart = edge.source != other.source and edge.target != other.target
                shared = min(right, area[2]) - max(left, area[0]), min(bottom, area[3]) - max(top, area[1])
                if apart and min(shared) == 0 and max(shared) > 1:
                    self.problems.append(f"{edge.id} and {other.id}: share a line. Give them different exitX, exitY, entryX and entryY")


def render(mxfile):
    drawing = Drawing(mxfile)
    left, top = (min(area[i] for area in drawing.areas) - MARGIN for i in (0, 1))
    right, bottom = (max(area[i] for area in drawing.areas) + MARGIN for i in (2, 3))
    size = f"{right - left:.0f}", f"{bottom - top:.0f}"
    markers = [
        f'<marker id="arrow{i or ""}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8"'
        f' orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="{color}"/></marker>'
        for i, color in enumerate(drawing.colors)
    ]
    return "\n".join([
        f'<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="{size[0]}" height="{size[1]}"'
        f' viewBox="{left:.0f} {top:.0f} {size[0]} {size[1]}" content="{escape(source_of(mxfile))}">',
        "<defs>", *markers, "</defs>", *drawing.svg, "</svg>\n",
    ])


def main(args):
    if len(args) == 2 and args[0] == "source":
        print(source_of(load(args[1])))
    elif len(args) == 3 and args[0] == "draw":
        svg = render(load(args[1]))
        os.makedirs(os.path.dirname(os.path.abspath(args[2])), exist_ok=True)
        with open(args[2], "w", encoding="utf-8") as file:
            file.write(svg)
        print(f"Drew {args[2]}")
    elif len(args) == 2 and args[0] == "check":
        with open(args[1], encoding="utf-8") as file:
            if file.read() != render(load(args[1])):
                raise Refused(f"{args[1]}: the picture is not the one its source draws. Run: draw.py draw {args[1]} {args[1]}")
        print(f"{args[1]} OK.")
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    try:
        main(sys.argv[1:])
    except (Refused, OSError, ValueError) as error:
        sys.exit(str(error))
