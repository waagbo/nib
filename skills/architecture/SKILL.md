---
name: architecture
description: "Keep docs/architecture.md and its draw.io diagram true to the system. Use when a change adds, removes or reconnects a module, or to make any draw.io diagram."
user-invocable: false
---

# Architecture

Two files describe the structure of the system, one pair per repository:

- The **diagram**, `docs/architecture/architecture.drawio.svg`: the modules, the outside systems they talk to, and what passes between them. GitHub shows it, and the user can edit it in draw.io.
- The **summary**, `docs/architecture.md`: the same structure in words, on one screen.

Update both in the same pass, so they always agree. Done when every box has its line in the summary, under the same name, and both are ready to commit together.

A **planned** part is agreed but not built. Mark it "(planned)" in both files, so neither claims something that does not exist. In the diagram its border or line is also dashed, and a box has a white fill. Once it is built, remove the mark and give it the look of its built neighbours.

Take every name from `GLOSSARY.md`. A new pair shows the structure that exists, read from the code, before anything planned.

## Write the summary

Use this template, and stay under 40 lines. When the repository already has an architecture document, update that one and keep its form.

```markdown
# Architecture

<Two or three sentences: what the system does, and how its parts work together.>

![Architecture](architecture/architecture.drawio.svg)

## Parts

- **<Name>** (`<folder>`): what it does and what it alone is responsible for.

## Main flow

1. <The most important path through the system, in three to six steps.>

## Rules

- <A constraint that keeps the structure intact, such as "only Checkout writes orders">. See [ADR 0003](adr/0003-<slug>.md).
```

Omit a section that has nothing to say. Reasons belong in the ADRs, so link to them.

## What the diagram shows

- **A box** for each module or outside system a newcomer needs to find their way, with its name and one short line on what it does. Twelve boxes at most: past that, draw one level higher.
- **A cylinder** for each data store.
- **A group** around what runs or ships together.
- **An arrow** for each dependency, from the caller, labelled with what it does or carries in three words or fewer.

## Draw the diagram

The file holds two copies of the diagram: the draw.io source and the picture. Edit the source, and let `draw.py` in this skill's folder draw the picture from it. It needs only `python3`.

1. Get the source into a temporary file outside the repository: `python3 <skill folder>/draw.py source docs/architecture/architecture.drawio.svg > <temporary file>`. For a new diagram, start from the example below.
2. Edit the source. Leave boxes where they are, because the user may have arranged them in draw.io.
3. Run `python3 <skill folder>/draw.py draw <temporary file> docs/architecture/architecture.drawio.svg`. It refuses a layout that is hard to read, and names each cell to fix. Done when it prints `Drew`.

When it refuses a shape the user added in draw.io, leave the file as it is and tell the user. When the file has a merge conflict, take one side whole, make the other side's change in its source, and draw it again.

## Layout

Let the main path run left to right. Columns 320 apart and rows 170 apart leave room for labels. Line up the centers of connected boxes, so arrows run straight. A child's position counts from the corner of its group, and a group comes before its children.

An arrow between boxes that are not in line needs `exitX`, `exitY`, `entryX` and `entryY`: where it leaves and enters, from 0 to 1 across the box (`exitX=1;exitY=0.5` is the middle of the right side). Its label takes `verticalAlign=bottom` where the line runs sideways, `align=left` where it runs up or down.

This example holds every kind of cell. Copy its styles:

```xml
<mxGraphModel><root>
<mxCell id="0"/>
<mxCell id="1" parent="0"/>
<mxCell id="shop" value="Shop" style="rounded=1;whiteSpace=wrap;html=1;fillColor=none;strokeColor=#6e7781;dashed=1;fontColor=#6e7781;fontSize=12;verticalAlign=top;spacingTop=6;arcSize=6;container=1;collapsible=0;" vertex="1" parent="1"><mxGeometry x="320" y="0" width="220" height="320" as="geometry"/></mxCell>
<mxCell id="browser" value="&lt;b&gt;Browser&lt;/b&gt;&lt;br&gt;Where customers shop" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#dbeafe;strokeColor=#3b82f6;fontColor=#0f172a;fontSize=12;spacing=10;" vertex="1" parent="1"><mxGeometry x="20" y="40" width="180" height="90" as="geometry"/></mxCell>
<mxCell id="checkout" value="&lt;b&gt;Checkout&lt;/b&gt;&lt;br&gt;Turns a cart into an order" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#dbeafe;strokeColor=#3b82f6;fontColor=#0f172a;fontSize=12;spacing=10;" vertex="1" parent="shop"><mxGeometry x="20" y="40" width="180" height="90" as="geometry"/></mxCell>
<mxCell id="gift-cards" value="&lt;b&gt;Gift cards&lt;/b&gt;&lt;br&gt;Sells and redeems cards (planned)" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#ffffff;strokeColor=#3b82f6;dashed=1;fontColor=#0f172a;fontSize=12;spacing=10;" vertex="1" parent="shop"><mxGeometry x="20" y="210" width="180" height="90" as="geometry"/></mxCell>
<mxCell id="orders" value="&lt;b&gt;Orders&lt;/b&gt;&lt;br&gt;Postgres" style="shape=cylinder3;size=12;whiteSpace=wrap;html=1;fillColor=#dbeafe;strokeColor=#3b82f6;fontColor=#0f172a;fontSize=12;spacing=10;" vertex="1" parent="1"><mxGeometry x="660" y="40" width="180" height="90" as="geometry"/></mxCell>
<mxCell id="browser-checkout" value="places order" style="edgeStyle=orthogonalEdgeStyle;rounded=0;html=1;strokeColor=#6e7781;fontColor=#6e7781;fontSize=11;labelBackgroundColor=none;endArrow=block;endFill=1;verticalAlign=bottom;" edge="1" parent="1" source="browser" target="checkout"><mxGeometry relative="1" as="geometry"/></mxCell>
<mxCell id="checkout-orders" value="saves order" style="edgeStyle=orthogonalEdgeStyle;rounded=0;html=1;strokeColor=#6e7781;fontColor=#6e7781;fontSize=11;labelBackgroundColor=none;endArrow=block;endFill=1;verticalAlign=bottom;" edge="1" parent="1" source="checkout" target="orders"><mxGeometry relative="1" as="geometry"/></mxCell>
<mxCell id="checkout-gift-cards" value="redeems (planned)" style="edgeStyle=orthogonalEdgeStyle;rounded=0;html=1;strokeColor=#6e7781;fontColor=#6e7781;fontSize=11;labelBackgroundColor=none;endArrow=block;endFill=1;dashed=1;align=left;" edge="1" parent="1" source="checkout" target="gift-cards"><mxGeometry relative="1" as="geometry"/></mxCell>
</root></mxGraphModel>
```
