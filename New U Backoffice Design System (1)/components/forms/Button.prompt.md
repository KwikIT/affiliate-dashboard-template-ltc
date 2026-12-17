Button is the one action control — use it for anything the distributor clicks to commit, navigate or dismiss.

```jsx
<Button icon="plus" onClick={enroll}>Enroll a member</Button>
<Button variant="line" onClick={cancel}>Cancel</Button>
<Button variant="text" trailingIcon="arrow-up-right">View all</Button>
<Button variant="destructive" size="small">Delete</Button>
```

Variants: `primary` (the commitment — exactly one per screen region), `line` (every secondary
action), `text` (tertiary/inline), `destructive` (confirmation only, never the first thing a
user sees). Sizes: `medium` 40px for form submits and page actions, `small` 32px for row and
toolbar actions — never small for a form's submit.

Button clusters use gap 8; modal footers use gap 12 with primary last (right). Never two primary
buttons in the same card or footer. `loading` keeps the width and swaps the icon for a spinner.
