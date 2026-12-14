export const websiteTestMethods = ["credit_card", "bit"] as const;
export type WebsiteTestMethod = (typeof websiteTestMethods)[number];
export const MAX_TEST_CARD_INSTALLMENTS = 12;

export type WebsitePaymentSelection = {
  paused: boolean;
  requested_methods: WebsiteTestMethod[];
  max_card_installments: number;
};

export type WebsitePaymentSettings = {
  publication:
    | (WebsitePaymentSelection & {
        revision: number;
        updated_at: string | null;
      })
    | null;
  effective_methods: WebsiteTestMethod[];
  available_methods: WebsiteTestMethod[];
  card_installments: number[];
  max_available_card_installments: number;
  provider: "PayPlus" | "MIRO test" | null;
  environment: "sandbox" | null;
  blocker:
    | "settings_unavailable"
    | "runtime_unavailable"
    | "merchant_verification_required"
    | "server_checkout_disabled"
    | "method_unavailable"
    | "publication_paused"
    | null;
  checked_at: string;
};
