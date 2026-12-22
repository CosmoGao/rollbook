import type { Part } from './Parts';

export type Host = { id: string; name: string; kind: string; rev: number; retired: boolean };
export type Review = {
  id: string;
  name: string;
  category: string;
  host_id?: string;
  warranty: string;
  expires?: string;
  replace_on?: string;
  replace_reason?: string;
  this_quarter: boolean;
  purchase: Part['purchase'];
};
export type Unit = {
  id: string;
  part_id: string;
  part_rev: number;
  state: string;
  updated_at: string;
  reason: string;
};
export type Plan = {
  id: string;
  rev: number;
  host_id: string;
  category: string;
  planned_on: string;
  target_qty: number;
  keep_qty: number;
  reuse_qty: number;
  shortage: number;
  unit_price: string;
  currency: string;
  budget?: string;
  cancelled: boolean;
  reason: string;
  reservations: Unit[];
};
export type List = {
  as_of: string;
  through: string;
  quarter_start: string;
  quarter_end: string;
  hosts: Host[];
  reviews: Review[];
  spares: Part[];
  installed: Part[];
  plans: Plan[];
  totals: Record<string, string>;
  unpriced: number;
};
export type Props = { api: <T>(path: string, options?: RequestInit) => Promise<T>; en: boolean };
export type Edit = {
  action: 'save' | 'reserve' | 'release' | 'cancel';
  plan?: Plan;
  unit?: Unit;
  review?: Review;
  list: List;
};
export type Translate = (zh: string, en: string) => string;
