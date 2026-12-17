Select for one-of-many when there are more than four options.

```jsx
<Select label="Frequency" value={freq} onChange={e => setFreq(e.target.value)}
        options={['Monthly', 'Every 6 weeks', 'Quarterly']}
        helper="Charged on the 1st of each month." />
```

Two to four short options belong in a SegmentedControl instead. Same field geometry as Input —
40 tall, radius 8, padding 9px 12px — plus a 16px trailing `caret-down`.
