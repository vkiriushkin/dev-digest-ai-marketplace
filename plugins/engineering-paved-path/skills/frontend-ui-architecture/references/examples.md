# Examples

Bad / good pairs for the rules in [../SKILL.md](../SKILL.md).

## Contents

1. Business rule in JSX → helper
2. Magic values → constants
3. Thick page → thin page + view
4. Sideways import → promotion
5. Grab-bag utils → topic file
6. Hook or helper? Naming by behaviour
7. Hand-written query keys → key factory
8. Index file

---

## 1. Business rule in JSX → helper

```tsx
// BAD: filter + sort rules live inside the render
export function OrdersPanel({ orders, hideSmall }: Props) {
  return (
    <ul>
      {orders
        .filter((o) => !hideSmall || o.total >= 10)
        .sort((a, b) => WEIGHT[a.status] - WEIGHT[b.status])
        .map((o) => <OrderCard key={o.id} order={o} />)}
    </ul>
  );
}
```

```ts
// GOOD: OrdersPanel/helpers.ts — pure, testable without React
import { SMALL_ORDER_TOTAL, STATUS_WEIGHT } from "./constants";

export function visibleOrders(orders: Order[], hideSmall: boolean): Order[] {
  return orders
    .filter((o) => !hideSmall || o.total >= SMALL_ORDER_TOTAL)
    .sort((a, b) => (STATUS_WEIGHT[a.status] ?? 9) - (STATUS_WEIGHT[b.status] ?? 9));
}
```

```tsx
// GOOD: OrdersPanel/OrdersPanel.tsx — renders only
const shown = visibleOrders(orders, hideSmall);
return <ul>{shown.map((o) => <OrderCard key={o.id} order={o} />)}</ul>;
```

## 2. Magic values → constants

```ts
// GOOD: OrdersPanel/constants.ts
/** Sort weight per status (lower = shown first). */
export const STATUS_WEIGHT: Record<string, number> = { new: 0, paid: 1, shipped: 2, cancelled: 3 };

/** Orders below this total are hidden when "hide small orders" is on. */
export const SMALL_ORDER_TOTAL = 10;

/** Keyboard shortcut → order action. */
export const KEY_TO_ACTION: Record<string, OrderActionKind> = { c: "confirm", x: "cancel" };
```

Not a constant: the button label "Hide small orders". It goes to `messages/en/orders.json`.

## 3. Thick page → thin page + view

```tsx
// BAD: page.tsx resolves ids, builds URLs, invalidates caches, derives data,
// and renders three tabs — 200+ lines, nothing testable on its own.
export default function OrderDetailPage() {
  const qc = useQueryClient();
  const setParam = (key: string, val: string | null) => {
    const sp = new URLSearchParams(search.toString());
    /* … */
  };
  const invalidate = () => qc.invalidateQueries({ queryKey: ["order-payments", orderId] });
  /* … */
}
```

```tsx
// GOOD: page.tsx — route input in, view out
export default function OrderDetailPage() {
  const { shopId, number } = useParams<{ shopId: string; number: string }>();
  return <OrderDetailView shopId={shopId} orderNumber={Number(number)} />;
}
```

```ts
// GOOD: _components/OrderDetailView/useOrderDetailUrlState.ts — one home for URL state
export function useOrderDetailUrlState() {
  const search = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const setParam = (key: string, value: string | null) => {
    const sp = new URLSearchParams(search.toString());
    if (value == null) sp.delete(key);
    else sp.set(key, value);
    router.replace(sp.size ? `${pathname}?${sp}` : pathname);
  };
  return {
    tab: search.get("tab") ?? "overview",
    openPaymentId: search.get("payment"),
    setTab: (t: string) => setParam("tab", t),
    openPayment: (id: string | null) => setParam("payment", id),
  };
}
```

## 4. Sideways import → promotion

```ts
// BAD: route B reaches into route A's private folder
// app/customers/[id]/_components/OrderHistory.tsx
import { StatusCell } from "@/app/orders/_components/StatusCell";
```

```ts
// GOOD: the second consumer triggers a move to components/
// components/status-cell/StatusCell.tsx  (used by both routes)
import { StatusCell } from "@/components/status-cell";
```

The same rule applies inside one route: if `OrderCard` and `OrderTimeline` both
need `statusColor()`, move it to the `helpers.ts` of their nearest common
parent. Do not import `OrderCard/helpers` from `OrderTimeline`.

## 5. Grab-bag utils → topic file

```ts
// BAD: src/lib/utils.ts — unrelated things that grow forever
export const formatPrice = …;
export const parcelUrl = …;
export const sleep = …;
```

```ts
// GOOD: one file per topic
// src/lib/format-price.ts   → formatPrice
// src/lib/tracking-urls.ts → parcelUrl, carrierUrl
```

## 6. Hook or helper? Naming by behaviour

```ts
// BAD: called use… but uses no hooks — the linter now treats it as a hook
export function useStatusLabel(status: OrderStatus) {
  return status.toLowerCase();
}

// GOOD
export function statusLabel(status: OrderStatus) {
  return status.toLowerCase();
}
```

```ts
// BAD: helpers.ts imports React state — it is not a pure helper
import { useState } from "react";

// GOOD: move it to <Name>/use<Thing>.ts and name it use<Thing>
```

## 7. Hand-written query keys → key factory (new code)

```ts
// BAD: the same key literal is written in a hook and in a page
useQuery({ queryKey: ["order-payments", orderId], … });           // lib/hooks/orders.ts
qc.invalidateQueries({ queryKey: ["order-payments", orderId] });  // page.tsx
```

```ts
// GOOD: lib/hooks/orders.ts owns the keys; others import the factory
export const orderKeys = {
  all: ["orders"] as const,
  payments: (orderId: string) => [...orderKeys.all, "payments", orderId] as const,
  refunds: (orderId: string) => [...orderKeys.all, "refunds", orderId] as const,
};

// Better still: expose an invalidation hook, so components do not touch the cache
export function useInvalidateOrderPayments(orderId: string | null) {
  const qc = useQueryClient();
  return () => orderId && qc.invalidateQueries({ queryKey: orderKeys.payments(orderId) });
}
```

When you change keys of an existing domain, change every use of that key in the
same commit. A mix of old literals and new factory keys breaks invalidation.

## 8. Index file

```ts
// GOOD: explicit, small public API
export { OrdersPanel } from "./OrdersPanel";
export type { OrdersPanelProps } from "./OrdersPanel";

// AVOID in new files: hides what is public, risks circular imports
export * from "./OrdersPanel";
```
