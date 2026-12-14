# Reviewed office assemblies

The wide desk exports are complementary pieces. A single export has a complete
96-pixel-wide tabletop but a front edge and leg on only one side. Place the
matching **entire 48 × 57 half** over the unfinished side, with both visible top
edges aligned. A bottom-only strip leaves a stepped front edge at the center.
Keep the joined half below monitors, keyboards and papers. The builder assembles
either palette entry automatically and links both parts for moving and copying.
The last 18 pixels of the desk are its apron and legs. Keep equipment bases above
that boundary: the dual-monitor unit sits 33 pixels above the desk's visible top,
and separate keyboards use 75% scale with a 27-pixel top offset.

| Left-front export | Right-front export |
| --- | --- |
| wide-beige-desk-front | wide-beige-platform-with-drawer |
| wide-beige-table-front | wide-beige-platform-front |
| wide-white-desk-front | wide-white-platform-front |
| wide-gray-desk-front | wide-gray-platform-front |
| wide-tan-desk-front | wide-tan-platform-front |

All names above have the `modern-office-` prefix. These pairings were compared
against the native PNGs and the rendered builder canvas. Corner desks, small
square desks and the large vertical wood table already have complete fronts.

## Chair directions

The historical front/back names are inconsistent between chair colors. For a
chair below a desk, use its north-facing rear view:

| Style | North-facing export | South-facing export |
| --- | --- | --- |
| Gray | gray-office-chair-front | gray-office-chair-back |
| Patterned dark gray | dark-gray-office-chair-back | dark-gray-office-chair-front |
| Orange | orange-office-chair-front-alt | orange-office-chair-back |
| Patterned orange | orange-office-chair-back-alt | orange-office-chair-front |

These names also have the `modern-office-` prefix. Direction tags and palette
labels come from `furniture-review-map.json`; do not infer direction from the
filename. Side-left chairs sit to the right of a table; side-right chairs sit
to its left. Preserve the chair's visible bottom when swapping exports so its
agent interaction point stays in the same walkable position.

Use **Inspect selection** for a 2× canvas view of a join, then **Fit floor** to
check spacing in its room. Camera zoom does not change object scale or collision.
