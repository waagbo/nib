---
name: diagram
description: "Draw or edit a draw.io diagram, a .drawio.svg file. Use for every diagram kept in the repository."
user-invocable: false
---

# Diagram

A `.drawio.svg` file holds two copies of one diagram: the draw.io source, which the user can edit in draw.io, and the picture, which GitHub shows. Edit the source, and let `draw.py` in this skill's folder draw the picture from it. It needs only `python3`.

1. Get the source into a temporary file outside the repository: `python3 <skill folder>/draw.py source <file> > <temporary file>`. For a new diagram, start from the example below.
2. Edit the source. Leave boxes where they are, because the user may have arranged them in draw.io.
3. Run `python3 <skill folder>/draw.py draw <temporary file> <file>`. It refuses a layout that is hard to read, and names each cell to fix. Done when it prints `Drew`.

When it refuses a shape the user added in draw.io, leave the file as it is and tell the user. When the file has a merge conflict, take one side whole, make the other side's change in its source, and draw it again.

## Layout

Let the main path run left to right. Columns 320 apart and rows 170 apart leave room for labels. Line up the centers of connected boxes, so arrows run straight. A child's position counts from the corner of its group, and a group comes before its children.

An arrow between boxes that are not in line needs `exitX`, `exitY`, `entryX` and `entryY`: where it leaves and enters, from 0 to 1 across the box (`exitX=1;exitY=0.5` is the middle of the right side). Its label takes `verticalAlign=bottom` where the line runs sideways, `align=left` where it runs up or down.

This example holds every kind of cell: a group, a box, a dashed box for what is not there, a cylinder, an arrow and a dashed arrow. Copy its styles:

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
