# SegmentedControl

Switches between two to four views of the same thing: My week · By team · Whole rink. A pill track in `surface-track`; the selected segment is a white pill lifted with `shadow-raised`, in `ink` at 600. Unselected segments are `ink-muted`.

- Classes: `rq-segmented` on the wrapper, `rq-segmented__item` on each segment.
- Use `role="tablist"` with `role="tab"` and `aria-selected` when segments swap content in place, or links with `aria-current="page"` when each view has its own URL.
- Put it in the page head, on the right, next to the week stepper. One per page.
