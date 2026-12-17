BalanceHero is the wallet summary at the top of the home and funds screens.

```jsx
<BalanceHero
  value="$5,913.84"
  actions={<><Button variant="line" icon="plus">Add cash</Button>
             <Button variant="line" icon="arrow-up-right">Withdraw</Button></>}
  stats={[
    { label: 'Withdrawable', value: '$4,575.27', icon: 'money' },
    { label: 'Pending clearance', value: '$284.10', icon: 'coin-vertical' },
    { label: 'Reward points', value: '1,240', icon: 'shield-star' },
    { label: 'Product credit', value: '$1,338.57', icon: 'hexagon' },
  ]}
/>
```

One per screen — it is the only large coloured surface the system allows, and it is
secondary-500, not brand. Max four stats. Never restyle it to brand blue.
