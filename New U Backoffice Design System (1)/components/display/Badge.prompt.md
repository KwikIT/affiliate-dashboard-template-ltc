Badge is the status pill used in every table, ledger row and card header.

```jsx
<Badge tone="success" dot>Paid</Badge>
<Badge tone="warning" dot>Pending</Badge>
<Badge tone="error" icon="warning">Failed</Badge>
<Badge tone="brand">Rank 4</Badge>
<Badge tone="neutral" outline>Archived</Badge>
```

Tone carries meaning: success = Paid/Delivered/Active, warning = Pending/Action needed,
error = Failed/Declined/Refunded, info = Scheduled/In review, neutral = Draft/Paused/Archived,
brand = rank or tier. `dot` is the default treatment in data tables.
