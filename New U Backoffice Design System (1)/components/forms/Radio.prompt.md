Radio for one-of-many choices — payout method, frequency, shipping address.

```jsx
<Radio name="payout" checked={v === 'ach'} onChange={() => set('ach')}
       label="Chase •••• 7781" description="ACH · 2–3 business days" />
```

Inside a selectable card, change BOTH: the card swaps its ring to `ring-selected` and the radio
fills. Changing only one reads as a bug.
