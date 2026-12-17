Four in-page navigation controls with distinct jobs — do not substitute one for another.

```jsx
<Tabs activeId={tab} onChange={setTab} tabs={[
  { id:'txns', label:'Transactions' },
  { id:'pending', label:'Pending' },
  { id:'payouts', label:'Payouts' },
]} />

<SegmentedControl value={period} onChange={setPeriod} options={['This month','Quarter','Year']} />
<RangePills value={range} onChange={setRange} options={['1W','4W','8W']} />
<Breadcrumb items={['Subscriptions','Orders','SUB-40219']} />
```

**Tabs** switch what you are looking at. **SegmentedControl** filters what is already there —
two to four short options; five or more is a Select. **RangePills** is the chart range selector.
Never nest a segmented control inside tabs.
