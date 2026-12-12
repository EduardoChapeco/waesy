export interface NewsSubscriptionPlanDTO {
  id: string;
  store_id: string;
  name: string;
  description?: string | null;
  price_cents: number;
  billing_interval: "monthly" | "quarterly" | "annual";
  benefits: string[];
  includes_digital_magazine: boolean;
  includes_portal_paywall: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}
