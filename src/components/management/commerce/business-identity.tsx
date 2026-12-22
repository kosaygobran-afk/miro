"use client";

import { useState } from "react";
import {
  Building2,
  BadgeCheck,
  ContactRound,
  ExternalLink,
  FileText,
  Save,
} from "lucide-react";
import { z } from "zod";
import { withLocale, type Locale } from "@/lib/i18n";
import { FormField, Notice, StatusBadge } from "../ui";
import {
  ActionButton,
  type CommerceRow,
  RefreshAction,
  SectionCard,
  SectionFeedback,
  SectionState,
  useCommerceAccess,
  type useCommerceSection,
} from "./commerce-common";
import common from "./commerce.module.css";
import styles from "./integrations.module.css";

const labels = {
  legal_name: { he: "שם משפטי", en: "Legal name" },
  trade_name: { he: "שם מסחרי", en: "Trade name" },
  entity_kind: { he: "סוג ישות", en: "Entity kind" },
  registration_number: { he: "מספר רישום", en: "Registration number" },
  vat_number: { he: "מספר עוסק", en: "VAT number" },
  phone: { he: "טלפון", en: "Phone" },
  email: { he: "אימייל", en: "Email" },
  street: { he: "רחוב", en: "Street" },
  city: { he: "עיר", en: "City" },
  postal_code: { he: "מיקוד", en: "Postal code" },
  document_language: { he: "שפת מסמכים", en: "Document language" },
  prices_include_vat: { he: "המחירים כוללים מע״מ", en: "Prices include VAT" },
};

type Field = keyof typeof labels;
type Changes = Partial<Record<Field, string>>;
const addressKeys = ["street", "city", "postal_code"] as const;
// The database writer caps both names at 160, below the API's 200.
const limits: Partial<Record<Field, number>> = {
  legal_name: 160,
  trade_name: 160,
  registration_number: 30,
  vat_number: 30,
  phone: 30,
  email: 254,
  street: 300,
  city: 100,
  postal_code: 20,
};

function identityPatch(changes: Changes, address: CommerceRow) {
  const patch: CommerceRow = {};
  for (const key of Object.keys(changes) as Field[]) {
    const value = changes[key]?.trim();
    if (addressKeys.some((name) => name === key)) continue;
    patch[key] =
      key === "prices_include_vat" ? value === "true" : value || null;
  }
  // Address is one atomic setting. Carry forward its other printable fields.
  if (addressKeys.some((key) => key in changes)) {
    patch.address = {
      ...Object.fromEntries(
        addressKeys.map((key) => [
          key,
          (changes[key] ?? String(address[key] ?? "")).trim(),
        ]),
      ),
      country: "IL",
    };
  }
  return patch;
}

export function BusinessIdentity({
  locale,
  settings,
}: {
  locale: Locale;
  settings: ReturnType<typeof useCommerceSection>;
}) {
  const he = locale === "he";
  const canEdit = useCommerceAccess().allowed("manageSettings");
  const [draft, setDraft] = useState<{
    revision: number;
    changes: Changes;
  } | null>(null);
  const [requiresRefresh, setRequiresRefresh] = useState(false);
  const current = settings.rows[0] ?? {};
  const revision = Number(current.revision ?? settings.payload?.revision ?? 0);
  const identity =
    current.identity && typeof current.identity === "object"
      ? (current.identity as CommerceRow)
      : current;
  const address =
    identity.address && typeof identity.address === "object"
      ? (identity.address as CommerceRow)
      : {};
  const stale = draft !== null && draft.revision !== revision;
  const changes = draft?.changes ?? {};
  const saved = (key: Field) => {
    const source = addressKeys.some((name) => name === key)
      ? address
      : identity;
    return String(source[key] ?? "");
  };
  const value = (key: Field) => changes[key] ?? saved(key);
  const options: Partial<Record<Field, Record<string, string>>> = {
    entity_kind: {
      "": he ? "לא הוגדר" : "Unspecified",
      exempt: he ? "עוסק פטור" : "Exempt dealer",
      registered: he ? "עוסק מורשה" : "Registered dealer",
      company: he ? "חברה" : "Company",
    },
    document_language: { he: "עברית", en: "English" },
    prices_include_vat: { false: he ? "לא" : "No", true: he ? "כן" : "Yes" },
  };
  const errors: Changes = {};
  if ("legal_name" in changes && !changes.legal_name?.trim())
    errors.legal_name = he ? "יש להזין שם משפטי." : "Enter the legal name.";
  if (
    changes.email?.trim() &&
    !z.email().safeParse(changes.email.trim()).success
  )
    errors.email = he
      ? "יש להזין כתובת אימייל תקינה."
      : "Enter a valid email address.";

  function change(key: Field, next: string) {
    if (!requiresRefresh) settings.setNotice(null);
    setDraft((previous) => {
      const updated = { ...previous?.changes, [key]: next };
      if (next === saved(key)) delete updated[key];
      return Object.keys(updated).length
        ? { revision: previous?.revision ?? revision, changes: updated }
        : null;
    });
  }

  async function refresh() {
    if (await settings.load()) {
      setRequiresRefresh(false);
      settings.setNotice(null);
    }
  }
  const canSave =
    canEdit &&
    draft &&
    !stale &&
    !requiresRefresh &&
    !settings.saving &&
    !settings.loading &&
    !Object.keys(errors).length;
  async function submit() {
    if (!canSave || !draft) return;
    const result = await settings.runAction("settings_save", {
      expected_revision: draft.revision,
      patch: identityPatch(draft.changes, address),
    });
    if (result) setDraft(null);
    else if (settings.lastWriteUncertainRef.current) setRequiresRefresh(true);
  }

  function field(key: Field) {
    const label = labels[key][locale];
    const choices = options[key];
    const direction = [
      "registration_number",
      "vat_number",
      "phone",
      "email",
      "postal_code",
    ].includes(key)
      ? "ltr"
      : "auto";
    if (!canEdit) {
      return (
        <div className={styles.readOnly}>
          <span>{label}</span>
          <strong>
            <bdi dir={direction}>
              {choices?.[saved(key)] ?? (saved(key) || "—")}
            </bdi>
          </strong>
        </div>
      );
    }
    return (
      <FormField
        label={label}
        error={errors[key]}
        disabled={settings.saving || stale || requiresRefresh}
      >
        {(props) =>
          choices ? (
            <select
              {...props}
              className={common.fieldSelect}
              value={value(key)}
              onChange={(event) => change(key, event.target.value)}
            >
              {!Object.hasOwn(choices, value(key)) && (
                <option value={value(key)} disabled>
                  —
                </option>
              )}
              {Object.entries(choices).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          ) : (
            <input
              {...props}
              className={common.fieldInput}
              type={
                key === "phone" ? "tel" : key === "email" ? "email" : "text"
              }
              dir={direction}
              maxLength={limits[key]}
              value={value(key)}
              onChange={(event) => change(key, event.target.value)}
            />
          )
        }
      </FormField>
    );
  }

  const displayName = value("legal_name").trim();
  const tradeName = value("trade_name").trim();
  const addressLine = addressKeys
    .map((key) => value(key).trim())
    .filter(Boolean);
  return (
    <SectionCard
      title={
        <span className={styles.heading} id="business-identity" tabIndex={-1}>
          <Building2 aria-hidden size={22} />
          {he ? "זהות העסק במסמכים" : "Business identity for documents"}
        </span>
      }
      actions={
        <div className={styles.tools}>
          {settings.payload && (
            <StatusBadge tone="neutral" withDot={false}>
              {he ? "גרסה" : "Revision"} <bdi>{revision}</bdi>
            </StatusBadge>
          )}
          {!canEdit && (
            <StatusBadge tone="info">
              {he ? "לצפייה בלבד" : "Read only"}
            </StatusBadge>
          )}
          <RefreshAction
            locale={locale}
            describedBy="business-identity"
            loading={settings.loading || settings.saving}
            onRefresh={() => void refresh()}
          />
        </div>
      }
    >
      <SectionState
        loading={settings.loading && !settings.payload}
        error={settings.error}
        onRetry={() => void refresh()}
        locale={locale}
      >
        <div className={styles.identity}>
          <div className={styles.fields}>
            <div className={styles.company}>
              <h3 className={styles.groupTitle}>
                <BadgeCheck aria-hidden size={18} />
                {he ? "פרטי רישום" : "Registration details"}
              </h3>
              {field("legal_name")}
              {field("trade_name")}
              {field("entity_kind")}
              <div className={styles.pair}>
                {field("registration_number")}
                {field("vat_number")}
              </div>
            </div>
            <div className={styles.company}>
              <h3 className={styles.groupTitle}>
                <ContactRound aria-hidden size={18} />
                {he ? "כתובת ופרטי קשר" : "Address and contact"}
              </h3>
              {field("street")}
              <div className={styles.pair}>
                {field("city")}
                {field("postal_code")}
              </div>
              {field("phone")}
              {field("email")}
            </div>
          </div>
          <div className={styles.defaults}>
            <h3 className={styles.groupTitle}>
              <FileText aria-hidden size={18} />
              {he ? "הגדרות מסמכים" : "Document settings"}
            </h3>
            <div className={styles.summary}>
              <strong>
                <bdi>
                  {displayName ||
                    (he ? "טרם הוזן שם משפטי" : "No legal name yet")}
                </bdi>
              </strong>
              {tradeName && tradeName !== displayName && (
                <span>
                  <bdi>{tradeName}</bdi>
                </span>
              )}
              {addressLine.length > 0 && (
                <span>
                  <bdi>{addressLine.join(", ")}</bdi>
                </span>
              )}
              {draft && (
                <small>{he ? "טיוטה שטרם נשמרה" : "Unsaved draft"}</small>
              )}
            </div>
            {field("document_language")}
            {field("prices_include_vat")}
            <a
              className={styles.previewLink}
              href={withLocale(locale, "admin/documents")}
              target="_blank"
              rel="noopener noreferrer"
            >
              {he
                ? "תצוגות מקדימות עם הפרטים השמורים"
                : "Preview saved details in Documents"}
              <ExternalLink aria-hidden size={15} />
              <span className="sr-only">
                {he ? " (בלשונית חדשה)" : " (opens in a new tab)"}
              </span>
            </a>
          </div>
        </div>
        {stale && (
          <Notice tone="warning">
            {he
              ? "פרטי העסק השמורים השתנו. בטלו את הטיוטה כדי לעיין בגרסה העדכנית."
              : "Saved business details changed. Discard this draft to review the latest details."}
          </Notice>
        )}
        {requiresRefresh && (
          <Notice
            tone="warning"
            action={
              <RefreshAction
                locale={locale}
                describedBy="business-identity"
                loading={settings.loading}
                onRefresh={() => void refresh()}
              />
            }
          >
            {he
              ? "תוצאת השמירה אינה ידועה. יש לרענן ולבדוק את הגרסה השמורה לפני ניסיון נוסף."
              : "Save unconfirmed. Refresh and check the saved revision before trying again."}
          </Notice>
        )}
        {canEdit && (
          <div className={styles.footer}>
            <p role="status">
              {settings.saving
                ? he
                  ? "שומר…"
                  : "Saving…"
                : draft
                  ? he
                    ? "יש שינויים שלא נשמרו"
                    : "Unsaved changes"
                  : he
                    ? "השינויים יחולו על טיוטות חדשות בלבד."
                    : "Changes apply to new drafts. Existing documents stay unchanged."}
            </p>
            <div className={styles.tools}>
              {draft && (
                <ActionButton
                  label={he ? "ביטול טיוטה" : "Discard draft"}
                  disabled={settings.saving}
                  onClick={() => {
                    setDraft(null);
                    if (!requiresRefresh) settings.setNotice(null);
                  }}
                />
              )}
              <ActionButton
                label={he ? "שמירת זהות עסקית" : "Save business identity"}
                icon={<Save size={16} aria-hidden />}
                kind="primary"
                disabled={!canSave}
                onClick={() => void submit()}
              />
            </div>
          </div>
        )}
      </SectionState>
      {!requiresRefresh && (
        <SectionFeedback
          notice={settings.notice}
          setNotice={settings.setNotice}
          locale={locale}
        />
      )}
    </SectionCard>
  );
}
