import Link from "@/components/motion/motion-link";
import { Children, type ReactNode } from "react";
import {
  ArrowDown,
  Bookmark,
  ClipboardList,
  Receipt,
  ShoppingBag,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { AccountForms } from "./account-forms";
import { RemoveSavedButton } from "./remove-saved-button";
import { LogoutButton } from "@/components/auth/logout-button";
import { RevealImage } from "@/components/ui/reveal-image";
import { OverflowLabel } from "@/features/catalog/overflow-label";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { type AuthContext } from "@/lib/auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { withLocale, type Locale } from "@/lib/i18n";
import { roleHome } from "@/lib/roles";
import { getSavedProductsWithCanonicalData } from "@/lib/store-data";
import { formatPrice } from "@/lib/catalog/pricing";
import { storeCopy } from "@/features/catalog/store-copy";
import {
  accountStatusLabel,
  accountDate,
  accountAmount,
} from "@/lib/account-presentation";
import { isAllowedProductImageSource } from "@/lib/catalog/product-image-source";

export async function AccountDashboard({
  locale,
  context,
}: {
  locale: Locale;
  context: AuthContext;
}) {
  const he = locale === "he";
  const supabase = await createServerSupabaseClient();
  // Each region has an independent failure state. Saved canonical reads begin with history,
  // rather than repeating saved_products after the three history requests have completed.
  const [
    { data: orders, error: orderError },
    { data: requests, error: requestError },
    { data: invoices, error: invoiceError },
    savedProducts,
  ] = await Promise.all([
    supabase
      .from("orders")
      .select("id, order_number, status, total, currency, created_at")
      .eq("user_id", context.user.id)
      .order("created_at", { ascending: false })
      .limit(10),
    supabase
      .from("service_requests")
      .select("id, status, created_at, source")
      .eq("customer_id", context.user.id)
      .order("created_at", { ascending: false })
      .limit(10),
    supabase
      .from("invoices")
      .select(
        "id, invoice_number, status, total, currency, issued_at, created_at",
      )
      .eq("user_id", context.user.id)
      .order("created_at", { ascending: false })
      .limit(10),
    getSavedProductsWithCanonicalData(locale, context.user.id, context.role),
  ]);
  const roleLabel = he
    ? { customer: "לקוח", worker: "עובד", admin: "מנהל", ceo: "מנהל ראשי" }[
        context.role
      ]
    : { customer: "Customer", worker: "Worker", admin: "Admin", ceo: "CEO" }[
        context.role
      ];
  const unavailable = he
    ? "הנתונים אינם זמינים כרגע. רעננו את העמוד כדי לנסות שוב."
    : "This information is unavailable. Refresh the page to try again.";
  const scope = he
    ? "עד 10 רשומות בכל אזור. ברשימת המשאלות מוצגים מוצרים הזמינים כרגע בחנות."
    : "Up to 10 latest entries per section. The wishlist preview shows items currently available in the store.";
  const initials = context.profile?.full_name
    ?.trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0])
    .join("")
    .toLocaleUpperCase(locale);
  return (
    <section className="miro-section account-dashboard">
      <div className="miro-container space-y-6">
        <div className="miro-card account-profile-header flex flex-wrap items-center justify-between gap-4 p-6">
          <div className="account-profile-identity" data-headline-group>
            <span
              className="account-icon"
              aria-hidden="true"
              data-headline-icon
            >
              <UserRound size={22} />
              {initials && (
                <span className="account-initials" dir="auto">
                  {initials}
                </span>
              )}
            </span>
            <div>
              <p className="text-sm font-black uppercase tracking-[0.2em] text-accent-text">
                {roleLabel}
              </p>
              <h1 className="mt-2 text-3xl font-black" dir="auto">
                {context.profile?.full_name || context.user.email}
              </h1>
              <p className="mt-2 text-muted-foreground" dir="ltr">
                {context.user.email}
              </p>
            </div>
          </div>
          <div className="account-header-actions">
            <Link
              className="miro-button miro-button-secondary account-cart-link"
              href={withLocale(locale, "cart")}
            >
              <ShoppingBag size={18} aria-hidden="true" />
              {he ? "לעגלת הקניות" : "View cart"}
            </Link>
            <LogoutButton locale={locale} label={he ? "התנתקות" : "Log out"} />
          </div>
        </div>
        <div
          className="account-summary grid gap-5 sm:grid-cols-2 lg:grid-cols-4"
          aria-describedby="account-history-scope"
        >
          <SummaryCard
            target="account-orders"
            title={he ? "הזמנות אחרונות" : "Recent orders"}
            value={orderError ? null : (orders?.length ?? 0)}
            icon={ShoppingBag}
            locale={locale}
          />
          <SummaryCard
            target="account-saved"
            title={he ? "רשימת משאלות" : "Wishlist"}
            value={savedProducts?.length ?? null}
            icon={Bookmark}
            locale={locale}
          />
          <SummaryCard
            target="account-requests"
            title={he ? "פניות אחרונות" : "Recent requests"}
            value={requestError ? null : (requests?.length ?? 0)}
            icon={ClipboardList}
            locale={locale}
          />
          <SummaryCard
            target="account-invoices"
            title={he ? "חשבוניות אחרונות" : "Recent invoices"}
            value={invoiceError ? null : (invoices?.length ?? 0)}
            icon={Receipt}
            locale={locale}
          />
        </div>
        <p id="account-history-scope" className="text-sm text-muted-foreground">
          {scope}
        </p>
        <AccountForms
          key={context.user.id}
          owner={context.user.id}
          locale={locale}
          name={context.profile?.full_name ?? ""}
          phone={context.profile?.phone ?? ""}
        />
        {(context.role === "admin" || context.role === "ceo") && (
          <Link
            className="miro-button miro-button-secondary"
            href={withLocale(locale, roleHome(context.role))}
          >
            {context.role === "ceo"
              ? he
                ? "פתיחת לוח המנכ״ל"
                : "Open CEO dashboard"
              : he
                ? "פתיחת סביבת העבודה"
                : "Open workspace"}
          </Link>
        )}
        <div className="grid gap-6 lg:grid-cols-2 account-history-pair">
          <HistoryPanel
            id="account-orders"
            title={he ? "היסטוריית הזמנות" : "Order history"}
            icon={ShoppingBag}
            empty={he ? "אין הזמנות עדיין." : "No orders yet."}
            error={!!orderError}
            unavailable={unavailable}
          >
            {orders?.map((order) => (
              <li key={order.id} className="account-history-row">
                <div>
                  <strong dir="auto">{order.order_number}</strong>
                  <p className="text-muted-foreground">
                    {accountDate(order.created_at, locale)}
                  </p>
                </div>
                <div className="account-history-detail">
                  <strong>
                    {accountAmount(order.total, order.currency, locale)}
                  </strong>
                  <span className="account-status">
                    {accountStatusLabel(order.status, locale)}
                  </span>
                </div>
              </li>
            ))}
          </HistoryPanel>
          <HistoryPanel
            id="account-requests"
            title={he ? "פניות ושירותים" : "Services and requests"}
            icon={ClipboardList}
            empty={he ? "אין פניות עדיין." : "No service requests yet."}
            error={!!requestError}
            unavailable={unavailable}
          >
            {requests?.map((request) => (
              <li key={request.id} className="account-history-row">
                <div>
                  <strong>
                    {request.source === "checkout_page"
                      ? he
                        ? "בקשת הזמנה"
                        : "Checkout request"
                      : he
                        ? "פניית שירות"
                        : "Service request"}
                  </strong>
                  <p className="text-muted-foreground">
                    {accountDate(request.created_at, locale)}
                  </p>
                </div>
                <span className="account-status">
                  {accountStatusLabel(request.status, locale)}
                </span>
              </li>
            ))}
          </HistoryPanel>
        </div>
        <section
          id="account-saved"
          tabIndex={-1}
          className="miro-card account-saved-panel p-6"
          aria-labelledby="account-saved-heading"
        >
          <div className="account-panel-heading mb-4">
            <h2
              id="account-saved-heading"
              tabIndex={-1}
              className="text-xl font-black"
            >
              <Bookmark size={22} aria-hidden="true" />
              {he ? "רשימת משאלות" : "Wishlist"}
            </h2>
            <Link
              className="miro-button miro-button-secondary text-sm"
              href={withLocale(locale, "wishlist")}
            >
              {he ? "לרשימת המשאלות" : "View wishlist"}
            </Link>
          </div>
          {savedProducts === null ? (
            <p role="status" className="text-sm text-muted-foreground">
              {unavailable}
            </p>
          ) : savedProducts.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {he
                ? "אין פריטים זמינים להצגה ברשימת המשאלות כרגע."
                : "No wishlist items are available to display yet."}
            </p>
          ) : (
            <div className="account-saved-list grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {savedProducts.map((item) => (
                <article
                  key={item.productId}
                  className="miro-card account-saved-card p-4 flex flex-col"
                >
                  <Link
                    href={withLocale(
                      locale,
                      `/store/${item.category}/${item.slug}`,
                    )}
                    className="account-saved-link"
                  >
                    <div className="aspect-video bg-surface-muted rounded-lg overflow-hidden relative mb-3">
                      {isAllowedProductImageSource(item.imageUrl) ? (
                        <RevealImage
                          src={item.imageUrl}
                          alt=""
                          fill
                          className="object-contain"
                          sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 33vw"
                        />
                      ) : (
                        <ShoppingBag
                          className="account-image-placeholder"
                          size={36}
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mb-1">
                      {item.categoryLabel ?? item.category}
                    </p>
                    <h3 className="font-bold text-sm mb-3">
                      <OverflowLabel>{item.name}</OverflowLabel>
                    </h3>
                  </Link>
                  <div className="account-saved-actions mt-auto">
                    <span
                      className={
                        item.price === null
                          ? "text-sm font-bold"
                          : "text-lg font-black"
                      }
                    >
                      {formatPrice(
                        item.price,
                        locale,
                        storeCopy[locale].priceUnpublished,
                      )}
                    </span>
                    <RemoveSavedButton
                      owner={context.user.id}
                      productId={item.productId}
                      locale={locale}
                      productName={item.name}
                    />
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
        <HistoryPanel
          id="account-invoices"
          title={he ? "חשבוניות" : "Invoices"}
          icon={Receipt}
          empty={he ? "אין חשבוניות עדיין." : "No invoices yet."}
          error={!!invoiceError}
          unavailable={unavailable}
        >
          {invoices?.map((invoice) => (
            <li key={invoice.id} className="account-history-row">
              <div>
                <strong dir="auto">{invoice.invoice_number}</strong>
                <p className="text-muted-foreground">
                  {accountDate(invoice.issued_at ?? invoice.created_at, locale)}
                </p>
              </div>
              <div className="account-history-detail">
                <strong>
                  {accountAmount(invoice.total, invoice.currency, locale)}
                </strong>
                <span className="account-status">
                  {accountStatusLabel(invoice.status, locale)}
                </span>
              </div>
            </li>
          ))}
        </HistoryPanel>
        <div className="miro-card account-shopping flex flex-wrap items-center justify-between gap-4 p-6">
          <div>
            <h2 className="text-xl font-black">
              {he ? "המשך קנייה" : "Continue shopping"}
            </h2>
            <p className="mt-2 text-muted-foreground">
              {he
                ? "עיינו במוצרים, שמרו מועדפים ושלחו בקשה לצוות. שליחת בקשה אינה תשלום או שמירת מלאי."
                : "Explore products, add them to your wishlist and send a request to the team. Requests do not take payment or reserve stock."}
            </p>
          </div>
          <Link
            className="miro-button miro-button-primary"
            href={withLocale(locale)}
          >
            {he ? "לחנות" : "Browse store"}
          </Link>
        </div>
      </div>
    </section>
  );
}

function SummaryCard({
  target,
  title,
  value,
  icon: Icon,
  locale,
}: {
  target: string;
  title: string;
  value: number | null;
  icon: LucideIcon;
  locale: Locale;
}) {
  return (
    <div className="miro-card account-summary-card p-5" data-headline-group>
      <span className="account-icon" aria-hidden="true" data-headline-icon>
        <Icon size={22} />
      </span>
      <p className="text-sm text-muted-foreground">{title}</p>
      <p className="mt-2 text-3xl font-black">
        {value === null ? (
          <span className="text-sm">
            {locale === "he" ? "לא זמין" : "Unavailable"}
          </span>
        ) : (
          <AnimatedNumber value={value.toLocaleString(locale)} />
        )}
      </p>
      <a
        href={`#${target}`}
        className="account-summary-link"
        aria-label={locale === "he" ? `מעבר אל ${title}` : `Go to ${title}`}
      >
        <ArrowDown size={16} aria-hidden="true" />
      </a>
    </div>
  );
}

function HistoryPanel({
  id,
  title,
  icon: Icon,
  empty,
  error,
  unavailable,
  children,
}: {
  id: string;
  title: string;
  icon: LucideIcon;
  empty: string;
  error: boolean;
  unavailable: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      tabIndex={-1}
      aria-labelledby={`${id}-title`}
      className="miro-card account-history-panel p-6"
    >
      <h2 id={`${id}-title`} className="text-xl font-black account-panel-title">
        <Icon size={22} aria-hidden="true" />
        {title}
      </h2>
      {error ? (
        <p role="status" className="mt-3 text-sm text-muted-foreground">
          {unavailable}
        </p>
      ) : (
        <ul className="mt-3">
          {Children.count(children) > 0 ? (
            children
          ) : (
            <li className="py-3 text-sm text-muted-foreground">{empty}</li>
          )}
        </ul>
      )}
    </section>
  );
}
