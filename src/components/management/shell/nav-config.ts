import {
  BarChart3,
  Boxes,
  FolderTree,
  GripHorizontal,
  Inbox,
  Landmark,
  Banknote,
  ChartPie,
  ContactRound,
  ReceiptText,
  Repeat2,
  Store,
  Unplug,
  LayoutDashboard,
  Package,
  Palette,
  ScrollText,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Truck,
  Users,
  Wrench,
  FileText,
  TextCursorInput,
  type LucideIcon,
} from "lucide-react";
import type { Locale } from "@/lib/i18n";

export type MgmtNavSectionKey =
  | "overview"
  | "selling"
  | "website"
  | "commerce"
  | "operations"
  | "insights"
  | "governance";

export type MgmtNavItemKey =
  | "overview"
  | "products"
  | "categories"
  | "services"
  | "inventory"
  | "suppliers"
  | "sales"
  | "posAccounts"
  | "pos"
  | "expenses"
  | "documents"
  | "integrations"
  | "cash"
  | "recurring"
  | "commerceReports"
  | "customers"
  | "requests"
  | "analytics"
  | "finance"
  | "users"
  | "audit"
  | "settings"
  | "storefrontMerchandising"
  | "pageCopy"
  | "storeDesign";

export type MgmtNavItem = {
  key: MgmtNavItemKey;
  /** Path after the locale prefix, e.g. "/admin/products". */
  href: string;
  section: MgmtNavSectionKey;
  icon: LucideIcon;
  /**
   * Items the CEO controls. Admin (non-CEO) users still see them in the nav,
   * but the shell marks them as read-only with a "CEO only" badge.
   */
  ceoOnly: boolean;
};

export type MgmtNavSection = {
  key: MgmtNavSectionKey;
  items: MgmtNavItem[];
};

/**
 * Canonical management navigation model. Section order and item order are
 * intentional and are shared by the sidebar, the mobile drawer and the top
 * bar (breadcrumbs and titles).
 */
export const mgmtNavSections: MgmtNavSection[] = [
  {
    key: "overview",
    items: [
      {
        key: "overview",
        href: "/admin",
        section: "overview",
        icon: LayoutDashboard,
        ceoOnly: false,
      },
    ],
  },
  {
    key: "commerce",
    items: [
      {
        key: "products",
        href: "/admin/products",
        section: "commerce",
        icon: Package,
        ceoOnly: false,
      },
      {
        key: "categories",
        href: "/admin/categories",
        section: "commerce",
        icon: FolderTree,
        ceoOnly: false,
      },
      {
        key: "inventory",
        href: "/admin/inventory",
        section: "commerce",
        icon: Boxes,
        ceoOnly: false,
      },
      {
        key: "suppliers",
        href: "/admin/suppliers",
        section: "commerce",
        icon: Truck,
        ceoOnly: false,
      },
      {
        key: "services",
        href: "/admin/services",
        section: "commerce",
        icon: Wrench,
        ceoOnly: false,
      },
    ],
  },
  {
    key: "selling",
    items: [
      {
        key: "pos",
        href: "/admin/pos",
        section: "selling",
        icon: Store,
        ceoOnly: false,
      },
      {
        key: "sales",
        href: "/admin/sales",
        section: "selling",
        icon: ShoppingCart,
        ceoOnly: false,
      },
      {
        key: "posAccounts",
        href: "/admin/accounts",
        section: "selling",
        icon: ContactRound,
        ceoOnly: false,
      },
      {
        key: "cash",
        href: "/admin/cash",
        section: "selling",
        icon: Banknote,
        ceoOnly: false,
      },
      {
        key: "customers",
        href: "/admin/customers",
        section: "selling",
        icon: Users,
        ceoOnly: false,
      },
      {
        key: "requests",
        href: "/admin/requests",
        section: "selling",
        icon: Inbox,
        ceoOnly: false,
      },
    ],
  },
  {
    key: "operations",
    items: [
      {
        key: "expenses",
        href: "/admin/expenses",
        section: "operations",
        icon: ReceiptText,
        ceoOnly: false,
      },
      {
        key: "documents",
        href: "/admin/documents",
        section: "operations",
        icon: FileText,
        ceoOnly: false,
      },
      {
        key: "recurring",
        href: "/admin/recurring",
        section: "operations",
        icon: Repeat2,
        ceoOnly: true,
      },
    ],
  },
  {
    key: "insights",
    items: [
      {
        key: "commerceReports",
        href: "/admin/commerce-reports",
        section: "insights",
        icon: ChartPie,
        ceoOnly: false,
      },
      {
        key: "analytics",
        href: "/admin/analytics",
        section: "insights",
        icon: BarChart3,
        ceoOnly: false,
      },
      {
        key: "finance",
        href: "/admin/finance",
        section: "insights",
        icon: Landmark,
        ceoOnly: false,
      },
    ],
  },
  {
    key: "website",
    items: [
      {
        key: "storeDesign",
        href: "/admin/settings/website-images",
        section: "website",
        icon: Palette,
        ceoOnly: true,
      },
      {
        key: "pageCopy",
        href: "/admin/settings/page-copy",
        section: "website",
        icon: TextCursorInput,
        ceoOnly: true,
      },
      {
        key: "storefrontMerchandising",
        href: "/admin/storefront-merchandising",
        section: "website",
        icon: GripHorizontal,
        ceoOnly: false,
      },
    ],
  },
  {
    key: "governance",
    items: [
      {
        key: "settings",
        href: "/admin/settings",
        section: "governance",
        icon: Settings,
        ceoOnly: false,
      },
      {
        key: "integrations",
        href: "/admin/integrations",
        section: "governance",
        icon: Unplug,
        ceoOnly: true,
      },
      {
        key: "users",
        href: "/admin/users",
        section: "governance",
        icon: ShieldCheck,
        ceoOnly: false,
      },
      {
        key: "audit",
        href: "/admin/audit",
        section: "governance",
        icon: ScrollText,
        ceoOnly: false,
      },
    ],
  },
];

export const mgmtNavItems: MgmtNavItem[] = mgmtNavSections.flatMap(
  (section) => section.items,
);

type LocalizedText = Record<Locale, string>;

const sectionLabels: Record<MgmtNavSectionKey, LocalizedText> = {
  overview: { he: "סקירה", en: "Overview" },
  commerce: { he: "קטלוג ומלאי", en: "Catalog & stock" },
  selling: { he: "מכירות ולקוחות", en: "Sales & customers" },
  website: { he: "אתר", en: "Website" },
  operations: { he: "תפעול", en: "Operations" },
  insights: { he: "תובנות", en: "Insights" },
  governance: { he: "הגדרות וגישה", en: "Administration" },
};

const itemLabels: Record<MgmtNavItemKey, LocalizedText> = {
  pos: { he: "קופה", en: "POS" },
  expenses: { he: "הוצאות", en: "Expenses" },
  documents: { he: "מסמכים", en: "Documents" },
  integrations: { he: "פרטי העסק וחיבורים", en: "Business & integrations" },
  cash: { he: "משמרות מזומן", en: "Cash shifts" },
  recurring: { he: "חיובים מחזוריים", en: "Recurring" },
  commerceReports: { he: "דוחות מסחר", en: "Commerce reports" },
  overview: { he: "סקירה", en: "Overview" },
  products: { he: "מוצרים", en: "Products" },
  categories: { he: "קטגוריות", en: "Categories" },
  services: { he: "שירותים", en: "Services" },
  inventory: { he: "מלאי", en: "Inventory" },
  suppliers: { he: "ספקים", en: "Suppliers" },
  sales: { he: "מכירות", en: "Sales" },
  posAccounts: { he: "חשבונות קופה", en: "POS Accounts" },
  customers: { he: "לקוחות", en: "Customers" },
  requests: { he: "פניות", en: "Requests" },
  analytics: { he: "אנליטיקה", en: "Analytics" },
  finance: { he: "כספים", en: "Finance" },
  users: { he: "משתמשים", en: "Users" },
  audit: { he: "יומן פעולות", en: "Audit" },
  settings: { he: "הגדרות", en: "Settings" },
  pageCopy: { he: "טקסטים בעמודי האתר", en: "Website page text" },
  storeDesign: { he: "תמונות האתר", en: "Website images" },
  storefrontMerchandising: { he: "מוצרים בבר הזז", en: "Moving product rail" },
};

// The smallest CEO bars have 64px between the four persistent actions.
// The drawer, finder, page heading and tooltip retain the full names.
export const phoneTitles: Partial<Record<MgmtNavItemKey, LocalizedText>> = {
  integrations: { he: "פרטי העסק", en: "Business" },
  commerceReports: { he: "דוחות", en: "Reports" },
  pageCopy: { he: "טקסטי אתר", en: "Page text" },
  storefrontMerchandising: { he: "בר מוצרים", en: "Product rail" },
};

const itemSubtitles: Record<MgmtNavItemKey, LocalizedText> = {
  pos: {
    he: "קופה מותאמת למחשב ולטלפון.",
    en: "Register for desktop and phone.",
  },
  expenses: {
    he: "תיעוד, אישור ותשלומי הוצאות.",
    en: "Expense evidence, approval and payments.",
  },
  documents: {
    he: "טיוטות מסמכים עצמאיות והיסטוריית הפקה.",
    en: "Internal document drafts and issuance history.",
  },
  integrations: {
    he: "זהות העסק ומוכנות לחיבור ספקים.",
    en: "Business identity and provider readiness.",
  },
  cash: {
    he: "פתיחה, תנועות וסגירת משמרות.",
    en: "Opening, movements and closing counts.",
  },
  recurring: {
    he: "לוחות חיוב ומוכנות לחיבור מחזורי.",
    en: "Schedules and recurring integration readiness.",
  },
  commerceReports: {
    he: "מכירות, תשלומים והוצאות עם היקף נתונים מפורש.",
    en: "Sales, payments and expenses with explicit data scope.",
  },
  overview: {
    he: "מכירות, מלאי ופניות פתוחות.",
    en: "Sales, inventory and open requests.",
  },
  products: {
    he: "פריטי קטלוג, סטטוסים, תמחור ופרסום.",
    en: "Catalog items, statuses, pricing and publishing.",
  },
  categories: {
    he: "עץ קטגוריות הקטלוג, היררכיה וסדר תצוגה.",
    en: "Catalog category tree, hierarchy and display order.",
  },
  services: {
    he: "עמודי השירותים והפתרונות של האתר הציבורי.",
    en: "Service and solution pages on the public site.",
  },
  inventory: {
    he: "רמות מלאי, ספי התראה ותנועות מלאי.",
    en: "Stock levels, thresholds and movements.",
  },
  suppliers: {
    he: "כרטיסי ספקים ואנשי קשר לרכש.",
    en: "Supplier records and purchasing contacts.",
  },
  sales: {
    he: "הזמנות, הצעות מחיר ופעילות הכנסות.",
    en: "Orders, quotes and revenue activity.",
  },
  posAccounts: {
    he: "חשבונות קופה, תשלומים ופעילות מכירה.",
    en: "POS receipts, payments and register activity.",
  },
  customers: {
    he: "חשבונות לקוחות, היסטוריה ויצירת קשר.",
    en: "Customer accounts, history and contact.",
  },
  requests: {
    he: "פניות שירות וחנות נכנסות.",
    en: "Incoming service and store enquiries.",
  },
  analytics: {
    he: "מגמות תנועה, צפיות ופניות.",
    en: "Traffic, views and enquiry trends.",
  },
  finance: {
    he: "דיווח הכנסות, מע״מ ותשלומים.",
    en: "Revenue, VAT and payment reporting.",
  },
  users: {
    he: "חשבונות, תפקידים ובקרת גישה.",
    en: "Accounts, roles and access control.",
  },
  audit: {
    he: "יומן פעולות ניהוליות.",
    en: "Management activity log.",
  },
  settings: {
    he: "הגדרות סביבת העבודה והעסק.",
    en: "Workspace and business settings.",
  },
  pageCopy: {
    he: "כותרות ופתיחים בעברית ובאנגלית.",
    en: "Headings and introductions in Hebrew and English.",
  },
  storeDesign: {
    he: "גלריות, רקעים, תמונות שירותים וסמלי חברות.",
    en: "Galleries, backgrounds, service images and company logos.",
  },
  storefrontMerchandising: {
    he: "בחירת המוצרים שיופיעו בפס המוצרים הזז בחנות, סדר ההצגה, מבצעים ומדבקות.",
    en: "Choose products for the moving Store rail, their order, promotions and stickers.",
  },
};

/** Shared shell strings that are not tied to a specific nav entry. */
export const mgmtShellCopy = {
  navLabel: { he: "ניווט ניהול", en: "Management navigation" },
  brandName: { he: "מירו גרופ.", en: "MIRO Group" },
  brandTagline: { he: "קונסולת ניהול", en: "Management console" },
  breadcrumbRoot: { he: "ניהול", en: "Management" },
  ceoOnlyBadge: { he: "מנכ״ל בלבד", en: "CEO only" },
  ceoOnlyHint: {
    he: "מוצג לצפייה בלבד. עריכה באזור זה מוגבלת למנכ״ל.",
    en: "Shown read-only. Editing in this area is limited to the CEO.",
  },
  openNavigation: { he: "פתיחת ניווט", en: "Open navigation" },
  closeNavigation: { he: "סגירת ניווט", en: "Close navigation" },
  collapseSidebar: { he: "כיווץ סרגל הצד", en: "Collapse sidebar" },
  expandSidebar: { he: "הרחבת סרגל הצד", en: "Expand sidebar" },
  storefrontLink: { he: "מעבר לחנות", en: "Switch to storefront" },
  accountMenuLabel: { he: "תפריט חשבון", en: "Account menu" },
  signedInAs: { he: "מחובר/ת כ:", en: "Signed in as" },
  logout: { he: "התנתקות", en: "Log out" },
} as const satisfies Record<string, LocalizedText>;

export function mgmtNavSectionLabel(
  section: MgmtNavSectionKey,
  locale: Locale,
): string {
  return sectionLabels[section][locale];
}

export function mgmtNavItemLabel(item: MgmtNavItemKey, locale: Locale): string {
  return itemLabels[item][locale];
}

export function mgmtNavItemSubtitle(
  item: MgmtNavItemKey,
  locale: Locale,
): string {
  return itemSubtitles[item][locale];
}

export type MgmtNavMatch = {
  section: MgmtNavSection;
  item: MgmtNavItem;
};

/**
 * Resolves the active nav entry for a pathname. Exact match wins, otherwise
 * the longest matching href prefix. Falls back to the overview entry.
 */
export function matchMgmtNav(pathname: string, locale: Locale): MgmtNavMatch {
  const prefix = `/${locale}`;
  const exact = mgmtNavItems.find(
    (item) => pathname === `${prefix}${item.href}`,
  );
  const matched =
    exact ??
    mgmtNavItems
      .filter((item) => pathname.startsWith(`${prefix}${item.href}/`))
      .sort((a, b) => b.href.length - a.href.length)[0] ??
    mgmtNavItems[0];
  const section = mgmtNavSections.find(
    (entry) => entry.key === matched.section,
  ) as MgmtNavSection;
  return { section, item: matched };
}
