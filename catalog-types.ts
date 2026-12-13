// Monetary values are integer paise everywhere except at the external API boundary.
export type Category = { id: string; name: string };
export type Plan = {
  duration: string;
  price: number;
  vipPrice?: number | null;
  retailPrice?: number;
  stock: number;
  maintenance: boolean;
};
export type Product = {
  id: string;
  pid: number;
  name: string;
  subtitle: string;
  image: string;
  categories: string[];
  maintenance: boolean;
  plans: Plan[];
  delivery: 'reseller' | 'inventory';
  downloadUrl: string;
  tutorialUrl: string;
};
export type TelegramPrefs = {
  purchases: boolean;
  deposits: boolean;
  lowBalance: boolean;
  lowBalanceThreshold: number;
};
export const defaultTelegramPrefs: TelegramPrefs = {
  purchases: true,
  deposits: true,
  lowBalance: true,
  lowBalanceThreshold: 3000,
};
export type Rules = Record<string, { hidden: boolean; prices: Record<string, number> }>;
export const baseCategories: Category[] = [
  { id: 'vip', name: 'VIP Injectors' },
  { id: 'root', name: 'Root Panels' },
  { id: 'non_root', name: 'Non-Root Panels' },
  { id: 'ios', name: 'iOS / Bypass' },
  { id: 'pc', name: 'PC Panels' },
  { id: 'pubg', name: 'PUBG' },
];
export const money = (amount: number) =>
  `₹${(amount / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const toPaise = (value: string | number) => Math.round(Number(value) * 100);
export const vipThreshold = 5000;
export function isVIP(user: { vip: boolean; deposited: number; admin: boolean }) {
  return user.admin || user.vip || user.deposited >= vipThreshold;
}
export function personalize(
  product: Product,
  customer: { admin: boolean; vip: boolean; deposited: number; rules: Rules } | null,
): Product | null {
  if (customer?.admin) return product;
  const rule = customer?.rules[product.id];
  if (rule?.hidden) return null;
  return {
    ...product,
    plans: product.plans.map(({ vipPrice, ...plan }) => {
      if (!customer) return { ...plan, price: 0 };
      const resellerRate = vipPrice ?? plan.price;
      const price = rule?.prices[plan.duration] ?? (isVIP(customer) ? resellerRate : plan.price);
      return { ...plan, price, retailPrice: plan.price, vipPrice: resellerRate };
    }),
  };
}
