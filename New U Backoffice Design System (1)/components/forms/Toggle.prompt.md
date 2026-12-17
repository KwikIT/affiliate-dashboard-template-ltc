Toggle for settings that take effect immediately — notification prefs, autoship pause, dark mode.

```jsx
<Toggle checked={on} onChange={e => setOn(e.target.checked)} label="Email me when a payout clears" />
```

Exact geometry: 36×20 track, 2px padding, 16px knob, track radius 40, knob radius 12, knob
shadow `0 1px 4px rgba(0,0,0,.1)`. If the change needs confirming, use Checkbox + Button.
