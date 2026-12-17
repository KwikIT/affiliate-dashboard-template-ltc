Sidebar is the app's primary navigation — every back-office screen has exactly one.

```jsx
<Sidebar
  activeId="home"
  onNavigate={setRoute}
  items={[
    { id:'home', icon:'house', label:'Home' },
    { id:'funds', icon:'money', label:'Funds' },
    { id:'commissions', icon:'chart-line-up', label:'Commissions' },
    { id:'team', icon:'users-three', label:'My team', count:12 },
    { id:'subs', icon:'shuffle-angular', label:'Subscriptions' },
    { id:'orders', icon:'shopping-bag-open', label:'Orders' },
    { id:'rewards', icon:'gift', label:'Rewards' },
  ]}
  utilityItems={[
    { id:'help', icon:'headset', label:'Help & Support' },
    { id:'settings', icon:'gear-six', label:'Settings' },
    { id:'theme', icon:'moon', label:'Dark Mode' },
  ]}
/>
```

Hover and active share the `#F1F4F8` fill — only colour marks the active route. Never add a left
accent bar, a brand-blue fill, a bolder label, or a filled icon weight. Max seven route items.
`activeId` is the top-level section; a child route keeps its parent lit and shows position in
the Breadcrumb.
