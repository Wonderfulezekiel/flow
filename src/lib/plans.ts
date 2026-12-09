export type PlanSlug = "monthly" | "quarterly" | "half_yearly" | "annually";

export type MembershipStatus =
  | "pending_payment"
  | "payment_submitted"
  | "active"
  | "expired"
  | "cancelled";

export interface MembershipPlan {
  slug: PlanSlug;
  name: string;
  duration_label: string;
  duration_months: number;
  price_ngn: number;
  currency: string;
  sort_order?: number;
}

export const DEFAULT_PLANS: MembershipPlan[] = [
  {
    slug: "monthly",
    name: "Monthly",
    duration_label: "1 month",
    duration_months: 1,
    price_ngn: 2000,
    currency: "NGN",
    sort_order: 1,
  },
  {
    slug: "quarterly",
    name: "Quarterly",
    duration_label: "3 months",
    duration_months: 3,
    price_ngn: 5000,
    currency: "NGN",
    sort_order: 2,
  },
  {
    slug: "half_yearly",
    name: "Half-Yearly",
    duration_label: "6 months",
    duration_months: 6,
    price_ngn: 10000,
    currency: "NGN",
    sort_order: 3,
  },
  {
    slug: "annually",
    name: "Annually",
    duration_label: "12 months",
    duration_months: 12,
    price_ngn: 20000,
    currency: "NGN",
    sort_order: 4,
  },
];

export function isPlanSlug(value: string | null | undefined): value is PlanSlug {
  return (
    value === "monthly" ||
    value === "quarterly" ||
    value === "half_yearly" ||
    value === "annually"
  );
}

export function getPlanBySlug(slug: string | null | undefined, plans: MembershipPlan[] = DEFAULT_PLANS): MembershipPlan {
  const match = plans.find((plan) => plan.slug === slug);
  return match ?? DEFAULT_PLANS[0];
}

export function formatNaira(amount: number): string {
  return `₦${amount.toLocaleString("en-NG")}`;
}
