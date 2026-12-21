# Reviewed office assemblies

The wide desk exports are complementary pieces. A single export has a complete
96-pixel-wide tabletop but a front edge and leg on only one side. Place the
matching **entire 48 × 57 half** over the unfinished side, with both visible top
edges aligned. A bottom-only strip leaves a stepped front edge at the center.
Keep the joined half below monitors, keyboards and papers. The builder assembles
either palette entry automatically and links both parts for moving and copying.
The last 18 pixels of the desk are its apron and legs. **Chair position** also
sets the computer view. A chair above the desk gets a rear-view monitor and
a keyboard at the top edge. A chair below gets a visible screen and a keyboard
27 pixels from the top. The laptop and dual-monitor units include their own keyboards.

| Left-front export | Right-front export |
| --- | --- |
| wide-beige-desk-front | wide-beige-platform-with-drawer |
| wide-beige-table-front | wide-beige-platform-front |
| wide-white-desk-front | wide-white-platform-front |
| wide-gray-desk-front | wide-gray-platform-front |
| wide-tan-desk-front | wide-tan-platform-front |

All names above have the `modern-office-` prefix. The large vertical wood table
is a single complete sprite.

## Small tables, service counters and corners

The small fronts have legs and an open top. Align the matching 48 × 24 cap
with the first row of the front. On a corner desk, cap only the raised arm.
A wood service counter combines the front with the first 27 rows of the wide
wood top. Its front starts 12 pixels down so both feet end at the tile edge.
The cap belongs to the same setup as nonblocking `surface-trim`. Selecting a
loose cap in the palette builds its straight table by default.

## Chair directions

The historical front/back names are inconsistent between chair colors.
Center each chair using its visible width. Keep its navigation tile outside the desk.

- Above the desk, use a south-facing export. Overlap its 48 × 69 sprite with
  the desktop by 15 pixels at depth 17. Set `render.seatInsetPx` to 15 so
  tucking the wheels under the desktop preserves the walkable contact.
- Below the desk, use `decor:chair-rear` for a distinct rear shell. Start
  the 48 × 60 sprite 3 pixels beyond the desk legs at depth 24.
- The renderer slides the upper chair down 9 pixels and the lower chair up
  12 pixels on arrival. Store only the empty position in the layout.

| Style | North-facing export | South-facing export |
| --- | --- | --- |
| Gray | gray-office-chair-front | gray-office-chair-back |
| Patterned dark gray | dark-gray-office-chair-back | dark-gray-office-chair-front |
| Orange | orange-office-chair-front-alt | orange-office-chair-back |
| Patterned orange | orange-office-chair-back-alt | orange-office-chair-front |

These names also have the `modern-office-` prefix. Direction tags and palette
labels come from `furniture-review-map.json`. Side-left chairs sit to the right
of a table and side-right chairs sit to its left. Preserve the contact when swapping exports so the
agent interaction point stays in the same walkable position.

Use **Inspect selection** for a 2× canvas view of a join, then **Fit floor** to
check spacing in its room. Camera zoom does not change object scale or collision.
