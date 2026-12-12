# Table

Records go in a real `<table>`. A 1px `line` box holds a `surface-sunken` header row in mono caps (`label` style). Rows are separated by hairlines, with cell padding of `space-4` × `space-5` (16 × 24px).

- The first cell is usually an ID: `<th scope="row">` in `rq-reading`.
- Use a two-line cell for a title and its context: a strong title plus `rq-table__sub`.
- Put numbers and money in `rq-num` (monospace, right-aligned).
- No zebra stripes and no vertical rules. Rows highlight on hover with `surface-sunken`.
- Wrap wide tables in `rq-table-wrap` so they scroll sideways instead of squeezing.
