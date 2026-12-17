MetricCard is one headline number — commissions earned, volume, inflow, outflow.

```jsx
<MetricCard label="Inflow (last 30 days)" value="$8,412.00"
            delta="+18.2%" caption="from last month" icon="wallet" />
<MetricCard label="Outflow (last 30 days)" value="$2,208.45"
            delta="−4.1%" deltaDirection="down" caption="from last month" icon="shopping-bag-open" />
```

Pre-format the value; the component does not do number formatting. Money always carries the
symbol and two decimals. The figure stays neutral-900 — colour lives on the delta only.
Lay these out in a `repeat(4, 1fr)` strip at gap 12, or `repeat(3, 1fr)` at gap 20.
