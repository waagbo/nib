---
name: diagram
description: "Draw or edit a draw.io diagram, a .drawio.svg file. Use for each diagram that the repository keeps."
user-invocable: false
---

# Diagram

A `.drawio.svg` file contains one diagram two times. One is the draw.io source, which the user can edit in draw.io. The other is the picture, which GitHub shows. Edit the source, and let `draw.py` in the folder of this skill draw the picture from it. The script uses only `python3`.

1. Put the source into a temporary file that is not in the repository: `python3 <skill folder>/draw.py source <file> > <temporary file>`. For a new diagram, start from the example below.
2. Edit the source. Do not move the existing boxes, because the user possibly arranged them in draw.io.
3. Run `python3 <skill folder>/draw.py draw <temporary file> <file>`. The script refuses a layout that is difficult to read, and names each cell that you must correct. You are done when it prints `Drew`.

If the script refuses a shape that the user added in draw.io, do not change the file. Tell the user. If the file has a merge conflict, keep one full side. Make the change of the other side in the source that you kept, and draw it again.

## Layout

The main path goes from left to right. Put columns 320 apart and rows 170 apart, so that there is space for labels. Align the centers of connected boxes, so that arrows are straight. The position of a child starts at the corner of its group. A group is before its children in the file.

If the two boxes of an arrow are not in line, the arrow must have `exitX`, `exitY`, `entryX` and `entryY`. They tell where the arrow leaves and enters, from 0 to 1 across the box. For example, `exitX=1;exitY=0.5` is the middle of the right side. Use `verticalAlign=bottom` for the label where the line is horizontal, and `align=left` where it is vertical.

This example has all the types of cell: a group, a box, a dashed box for a part that does not exist, a cylinder, an arrow and a dashed arrow. Copy its styles:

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
