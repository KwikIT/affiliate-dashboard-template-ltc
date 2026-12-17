IconButton is a square icon-only action — row overflow menus, header controls, toolbar toggles.

```jsx
<IconButton icon="dots-three-vertical" label="More actions" size="small" />
<IconButton icon="bell-simple" label="Notifications" variant="chrome" badge />
```

Use `variant="chrome"` for anything in the app header — it drops to radius 4 and a recessed
`bg-subtle` fill to match the app frame. `badge` adds the unread dot (a dot, never a count).
`label` is required; an icon alone is not an accessible name.
