# Tabs

Switch views inside a page (Day, Week, Season plan). They match the app bar's language: a 3px underline on the selected tab, `aurora-ink` here because it sits on a light surface. Unselected tabs are `ink-muted`. Use `role="tab"` and `aria-selected`.

Tabs suit sections of one record (a team's Roster, Schedule, Money). To switch between whole views of the same data, such as My week, By team and Whole rink, use a **SegmentedControl** instead.
- Tabs can be links when the view is in the URL: give the current one aria-current="page".
