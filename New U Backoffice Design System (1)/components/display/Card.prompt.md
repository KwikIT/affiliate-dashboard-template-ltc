Card is the container for everything. Padding 20, internal gap 20, radius 12 (panel) or 16 (feature).

```jsx
<Card title="Recent activity" action={<Button variant="text">View all</Button>}>
  …
</Card>

<Card variant="flat">Recessed sub-panel inside another card</Card>
<Card interactive selected onClick={pick}>A chosen option</Card>
```

Cards in a row are separated by 20 — never 16 or 24. Selected swaps the ring to `ring-selected`;
it does not change the fill and never gains a coloured left border.
