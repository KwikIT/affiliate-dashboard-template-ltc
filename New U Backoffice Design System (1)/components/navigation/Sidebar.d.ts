import * as React from 'react';

export interface NavEntry {
  id: string;
  /** Phosphor icon name, rendered at 18px. */
  icon: string;
  label: string;
  /** Optional count pill. Displays "99+" above 99. */
  count?: number;
  disabled?: boolean;
}

/**
 * Primary navigation. Figma: Sidebar v2 (node 8681:32593).
 *
 * 256 wide, 72 collapsed. `bg-subtle` fill with a REAL 1px border — the sidebar
 * is app chrome, so it is one of the two exceptions to the inset-ring mechanic.
 *
 * Structure is fixed: brand row (60) > dashed divider > menu block with two
 * groups at gap 32. Routes on top (grows), utility at the bottom (fixed).
 * Max seven route items, max one level of nesting.
 *
 * @startingPoint section="Navigation" subtitle="Primary sidebar, expanded and collapsed" viewport="700x420"
 */
export interface SidebarProps extends Omit<React.HTMLAttributes<HTMLElement>, 'style'> {
  /** Route group. Order: Home, money, people, commerce. */
  items?: NavEntry[];
  /** Bottom-anchored group: Help & Support, Settings, theme toggle. */
  utilityItems?: NavEntry[];
  /** Exactly one active id, and it is the TOP-LEVEL section — a child route keeps its parent lit and shows position in the Breadcrumb. */
  activeId?: string;
  collapsed?: boolean;
  /** Prefix for the logo asset when the page is not at the project root. */
  basePath?: string;
  onNavigate?: (id: string) => void;
  onToggleCollapse?: () => void;
  style?: React.CSSProperties;
}

export interface NavItemProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'style'> {
  icon: string;
  label: string;
  count?: number;
  active?: boolean;
  disabled?: boolean;
  collapsed?: boolean;
  style?: React.CSSProperties;
}

export declare function Sidebar(props: SidebarProps): React.JSX.Element;
export declare function NavItem(props: NavItemProps): React.JSX.Element;
