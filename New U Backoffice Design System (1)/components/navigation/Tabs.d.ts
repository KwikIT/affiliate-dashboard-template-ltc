import * as React from 'react';

export interface TabEntry {
  id: string;
  label: string;
  /** Rendered after the label at 12/500. */
  count?: number;
  disabled?: boolean;
}

/**
 * Tabs switch WHAT YOU ARE LOOKING AT. Row height 50, label 16/500,
 * active gets a 2px brand bottom edge and brand label.
 *
 * @startingPoint section="Navigation" subtitle="Tabs, segmented control, range pills, breadcrumb" viewport="700x260"
 */
export interface TabsProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'style' | 'onChange'> {
  tabs?: TabEntry[];
  activeId?: string;
  onChange?: (id: string) => void;
  style?: React.CSSProperties;
}

/**
 * SegmentedControl FILTERS what is already there. Two to four short options —
 * five or more means a Select. Never nest one inside Tabs.
 */
export interface SegmentedControlProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'style' | 'onChange'> {
  options?: Array<string | { value: string; label: string }>;
  value?: string;
  onChange?: (value: string) => void;
  style?: React.CSSProperties;
}

/** Chart range selector — "1W" / "4W" / "8W". Pill row, active filled brand. */
export interface RangePillsProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'style' | 'onChange'> {
  options?: string[];
  value?: string;
  onChange?: (value: string) => void;
  style?: React.CSSProperties;
}

export interface BreadcrumbProps extends Omit<React.HTMLAttributes<HTMLElement>, 'style'> {
  items?: Array<string | { id: string; label: string }>;
  onNavigate?: (id: string) => void;
  style?: React.CSSProperties;
}

export declare function Tabs(props: TabsProps): React.JSX.Element;
export declare function SegmentedControl(props: SegmentedControlProps): React.JSX.Element;
export declare function RangePills(props: RangePillsProps): React.JSX.Element;
export declare function Breadcrumb(props: BreadcrumbProps): React.JSX.Element;
