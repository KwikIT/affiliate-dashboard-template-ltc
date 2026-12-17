Checkbox for multi-select and opt-in. Use `size="small"` (16px) inside tables.

```jsx
<Checkbox checked={on} onChange={e => setOn(e.target.checked)} label="Success" />
<Checkbox indeterminate label="Select all" />
<Checkbox size="small" checked />
```

Unchecked is a `border-primary` ring on white; checked fills brand with a white glyph. Use a
checkbox (not a toggle) when the change needs a Save button to take effect.
