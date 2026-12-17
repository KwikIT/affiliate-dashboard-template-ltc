AppHeader is the 64px top bar that sits beside the Sidebar on every screen.

```jsx
<AppHeader
  searchPlaceholder="Search orders, people, payouts..."
  initials="JD"
  notificationCount={3}
  chips={<HeaderChip icon="medal" iconColor="var(--nf-yellow-700)">Gold · Rank 4</HeaderChip>}
/>
```

The avatar's outer radius is 6 — the system's only off-scale radius, and it is deliberate: it
keeps a 2px frame concentric around the radius-4 inner tile. HeaderChip belongs to the chrome
family (36 / radius 4 / subtle fill), never the Badge family.
