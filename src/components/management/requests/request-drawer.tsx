"use client";

import { useId, useState } from "react";
import {
  ArrowUpRight,
  Check,
  ClipboardList,
  FileText,
  Mail,
  MessageCircle,
  Package,
  Phone,
  SlidersHorizontal,
  UserRound,
} from "lucide-react";
import { DetailPanel, Drawer, Notice, StatusBadge, OverflowText } from "../ui";
import { useAnimationSettings } from "@/components/motion/animation-provider";
import { requestDrawerCopy as copy, requestStatusLabels } from "./copy";
import {
  REQUEST_STATUSES,
  REQUEST_UPDATED,
  type RequestStatus,
  type ServiceRequestRow,
  type StaffMember,
} from "./types";
import styles from "./requests-queue.module.css";
import { reportingStyles } from "../ui/reporting-workspace";
import { CheckoutRequestDetails } from "./checkout-request-details";
import detailStyles from "./request-details.module.css";

function isRequestStatus(status: string): status is RequestStatus {
  return (REQUEST_STATUSES as readonly string[]).includes(status);
}

export function whatsappHref(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  // Israeli local numbers (05x…) dial internationally without the leading 0.
  const intl = digits.startsWith("0") ? `972${digits.slice(1)}` : digits;
  return `https://wa.me/${intl}`;
}

export function formatReceived(
  iso: string,
  locale: "he" | "en",
): { text: string; dateTime: string } {
  return {
    dateTime: iso,
    text: new Date(iso).toLocaleString(locale === "he" ? "he-IL" : "en-IL", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }),
  };
}

type RequestDrawerProps = {
  open: boolean;
  request: ServiceRequestRow | null;
  staff: StaffMember[];
  staffError?: string;
  selfId: string;
  selfName: string;
  locale: "he" | "en";
  onClose: () => void;
  onUpdated: (
    id: string,
    patch: {
      status: string;
      assignedTo: { id: string; displayName: string | null } | null;
    },
  ) => void;
};

export function RequestDrawer({
  open,
  request,
  staff,
  staffError,
  selfId,
  selfName,
  locale,
  onClose,
  onUpdated,
}: RequestDrawerProps) {
  const appearanceVersion = useAnimationSettings().appearanceVersion;
  const headingId = useId();
  const he = locale === "he";
  const t = (map: Record<"he" | "en", string>) => map[locale];
  const copyMap = copy;

  const [assignedToId, setAssignedToId] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{
    tone: "success" | "danger";
    text: string;
  } | null>(null);

  // Reset the assignment select during render when a different request is
  // opened (React-sanctioned derived-state reset; avoids setState-in-effect).
  const [lastRequestId, setLastRequestId] = useState<string | null>(null);
  if (request && request.id !== lastRequestId) {
    setLastRequestId(request.id);
    setAssignedToId(request.assignedTo?.id ?? "");
    setNotice(null);
  }

  if (!request) return null;

  const statusLabel = (status: string): string =>
    isRequestStatus(status) ? requestStatusLabels[status][locale] : status;

  const staffName = (id: string): string => {
    if (id === selfId) return selfName || t(copyMap.meSuffix);
    return (
      staff.find((member) => member.id === id)?.name ||
      (request.assignedTo?.id === id && request.assignedTo.displayName) ||
      t(copyMap.unknownStaff)
    );
  };

  async function patch(update: {
    status?: RequestStatus;
    assignedTo?: string;
  }): Promise<void> {
    if (busy || !request) return;
    setBusy(true);
    setNotice(null);
    const nextStatus = update.status ?? request.status;
    const nextAssignee =
      update.assignedTo !== undefined
        ? update.assignedTo || null
        : request.assignedTo?.id || null;
    try {
      const res = await fetch("/api/management/requests", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: request.id,
          status: nextStatus,
          assignedTo: nextAssignee,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.ok !== true) {
        setNotice({
          tone: "danger",
          text:
            typeof data?.error === "string" && data.error
              ? data.error
              : t(copyMap.saveError),
        });
        return;
      }
      setAssignedToId(nextAssignee ?? "");
      onUpdated(request.id, {
        status: nextStatus,
        assignedTo: nextAssignee
          ? { id: nextAssignee, displayName: staffName(nextAssignee) }
          : null,
      });
      setNotice({ tone: "success", text: t(copyMap.saveSuccess) });
      window.dispatchEvent(new Event(REQUEST_UPDATED));
    } catch {
      setNotice({ tone: "danger", text: t(copyMap.saveError) });
    } finally {
      setBusy(false);
    }
  }

  const received = formatReceived(request.created_at, locale);
  const productName = request.product
    ? he
      ? request.product.name_he
      : request.product.name_en
    : null;

  // Restoring Version 1 also restores its original content layout.
  if (appearanceVersion === "1") {
    return (
      <Drawer
        open={open}
        onClose={onClose}
        className={reportingStyles.drawer}
        title={
          <OverflowText
            text={request.customer.name || t(copyMap.detailsTitle)}
          />
        }
        side="start"
        closeLabel={t(copyMap.closeLabel)}
      >
        <div data-request-workspace data-request-appearance="1">
          <div className={styles.drawerSection}>
            <h3 className={styles.drawerSectionTitle}>
              {t(copyMap.contactTitle)}
            </h3>
            <div className={styles.contactCard}>
              <span className={styles.contactName} dir="auto">
                <OverflowText text={request.customer.name} />
              </span>
              {request.customer.phone ? (
                <OverflowText text={request.customer.phone} dir="ltr" />
              ) : null}
              <OverflowText text={request.customer.email} dir="ltr" />
              <div className={styles.contactActions}>
                {request.customer.phone ? (
                  <a
                    className={styles.contactAction}
                    href={`tel:${request.customer.phone}`}
                  >
                    <Phone size={14} aria-hidden="true" />
                    {t(copyMap.callAction)}
                  </a>
                ) : null}
                <a
                  className={styles.contactAction}
                  href={`mailto:${request.customer.email}`}
                >
                  <Mail size={14} aria-hidden="true" />
                  {t(copyMap.emailAction)}
                </a>
                {request.customer.phone ? (
                  <a
                    className={styles.contactAction}
                    href={whatsappHref(request.customer.phone)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <MessageCircle size={14} aria-hidden="true" />
                    {t(copyMap.whatsappAction)}
                  </a>
                ) : null}
              </div>
            </div>
          </div>

          <div className={styles.drawerSection}>
            <DetailPanel
              title={t(copyMap.detailsTitle)}
              rows={[
                {
                  label: t(copyMap.receivedRow),
                  value: (
                    <time dateTime={received.dateTime} dir="ltr">
                      {received.text}
                    </time>
                  ),
                },
                { label: t(copyMap.sourceRow), value: request.source || "—" },
                { label: t(copyMap.localeRow), value: request.locale ?? "—" },
                {
                  label: t(copyMap.requestIdRow),
                  value: (
                    <span dir="ltr" className={styles.productMeta}>
                      <OverflowText text={request.id} dir="ltr" />
                    </span>
                  ),
                },
                {
                  label: t(copyMap.customerAccountRow),
                  value: request.customer.id
                    ? t(copyMap.linkedYes)
                    : t(copyMap.linkedNo),
                },
              ]}
            />
          </div>

          {request.source === "checkout_page" ? (
            <CheckoutRequestDetails
              metadata={request.metadata}
              locale={locale}
            />
          ) : null}

          {request.product ? (
            <div className={styles.drawerSection}>
              <h3 className={styles.drawerSectionTitle}>
                {t(copyMap.productTitle)}
              </h3>
              <div className={styles.productCard}>
                <span className={styles.productName} dir="auto">
                  <OverflowText text={productName ?? ""} />
                </span>
                {request.variant ? (
                  <span className={styles.productMeta}>
                    <span dir="ltr">SKU: {request.variant.sku}</span>
                    {request.variant.color_he || request.variant.color_en
                      ? ` · ${he ? request.variant.color_he : request.variant.color_en}`
                      : ""}
                  </span>
                ) : null}
                <a
                  className={styles.productLink}
                  href={`/${locale}/admin/products/${request.product.id}`}
                >
                  {t(copyMap.openProductEditor)} →
                </a>
              </div>
            </div>
          ) : null}

          <div className={styles.drawerSection}>
            <h3 className={styles.drawerSectionTitle}>
              {t(copyMap.messageTitle)}
            </h3>
            <p className={styles.messageBox} dir="auto">
              {request.message}
            </p>
          </div>

          <div className={styles.drawerSection}>
            <h3 className={styles.drawerSectionTitle}>
              {t(copyMap.assignmentTitle)}
            </h3>
            {staffError && <Notice tone="warning">{staffError}</Notice>}
            <div className={styles.selectWrap}>
              <label className={styles.selectLabel} htmlFor="request-assignee">
                {t(copyMap.assignmentLabel)}
              </label>
              <select
                id="request-assignee"
                className={styles.select}
                value={assignedToId}
                disabled={busy}
                onChange={(event) => {
                  void patch({ assignedTo: event.target.value });
                }}
              >
                <option value="">{t(copyMap.unassignedOption)}</option>
                {assignedToId &&
                assignedToId !== selfId &&
                !staff.some((member) => member.id === assignedToId) ? (
                  <option value={assignedToId} disabled>
                    {staffName(assignedToId)}
                  </option>
                ) : null}
                <option
                  value={selfId}
                >{`${selfName || t(copyMap.unassignedOption)} (${t(copyMap.meSuffix)})`}</option>
                {staff
                  .filter((member) => member.id !== selfId)
                  .map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className={styles.drawerSection}>
            <h3 className={styles.drawerSectionTitle}>
              {t(copyMap.statusActionsTitle)}
            </h3>
            <div className={styles.statusActions} role="group">
              {REQUEST_STATUSES.map((status) => (
                <button
                  key={status}
                  type="button"
                  className={styles.statusAction}
                  data-active={request.status === status || undefined}
                  disabled={busy || request.status === status}
                  onClick={() => void patch({ status })}
                >
                  {statusLabel(status)}
                </button>
              ))}
            </div>
          </div>

          {notice ? (
            <Notice tone={notice.tone === "danger" ? "danger" : "success"}>
              {notice.text}
            </Notice>
          ) : null}

          <div className={styles.drawerSection}>
            <StatusBadge status={request.status}>
              {statusLabel(request.status)}
            </StatusBadge>
          </div>
        </div>
      </Drawer>
    );
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      className={`${reportingStyles.drawer} ${detailStyles.drawer}`}
      title={
        <span className={detailStyles.windowTitle}>
          <FileText size={20} aria-hidden="true" />
          {t(copyMap.detailsTitle)}
        </span>
      }
      side="start"
      closeLabel={t(copyMap.closeLabel)}
    >
      <div className={detailStyles.content} data-request-workspace>
        <div className={detailStyles.overview}>
          <div className={detailStyles.identity}>
            <span className={detailStyles.avatar} aria-hidden="true">
              <UserRound size={26} />
            </span>
            <div className={detailStyles.identityText}>
              <h3 className={detailStyles.customerName}>
                <OverflowText
                  text={request.customer.name || t(copyMap.contactTitle)}
                />
              </h3>
              <p className={detailStyles.received}>
                <span>{t(copyMap.receivedRow)}</span>
                <time dateTime={received.dateTime} dir="ltr">
                  {received.text}
                </time>
              </p>
            </div>
          </div>
          <StatusBadge status={request.status}>
            {statusLabel(request.status)}
          </StatusBadge>
        </div>

        <div className={detailStyles.workspace}>
          <div className={detailStyles.mainColumn}>
            <section
              className={`${styles.drawerSection} ${detailStyles.panel}`}
            >
              <h3
                className={`${styles.drawerSectionTitle} ${detailStyles.panelTitle}`}
              >
                <MessageCircle size={18} aria-hidden="true" />
                {t(copyMap.messageTitle)}
              </h3>
              <p
                className={`${styles.messageBox} ${detailStyles.message}`}
                dir="auto"
              >
                {request.message || t(copyMap.emptyMessage)}
              </p>
            </section>

            {request.source === "checkout_page" ? (
              <CheckoutRequestDetails
                metadata={request.metadata}
                locale={locale}
              />
            ) : null}

            {request.product ? (
              <section
                className={`${styles.drawerSection} ${detailStyles.panel}`}
              >
                <h3
                  className={`${styles.drawerSectionTitle} ${detailStyles.panelTitle}`}
                >
                  <Package size={18} aria-hidden="true" />
                  {t(copyMap.productTitle)}
                </h3>
                <div
                  className={`${styles.productCard} ${detailStyles.product}`}
                >
                  <div className={detailStyles.productInfo}>
                    <span className={styles.productName} dir="auto">
                      <OverflowText text={productName ?? ""} />
                    </span>
                    {request.variant ? (
                      <span
                        className={`${styles.productMeta} ${detailStyles.variant}`}
                      >
                        <span dir="ltr">SKU: {request.variant.sku}</span>
                        {he
                          ? request.variant.color_he
                          : request.variant.color_en}
                      </span>
                    ) : null}
                  </div>
                  <a
                    className={`${styles.productLink} ${detailStyles.productLink}`}
                    href={`/${locale}/admin/products/${request.product.id}`}
                  >
                    {t(copyMap.openProductEditor)}
                    <ArrowUpRight size={16} aria-hidden="true" />
                  </a>
                </div>
              </section>
            ) : null}

            <section
              className={`${styles.drawerSection} ${detailStyles.panel}`}
            >
              <h3
                className={`${styles.drawerSectionTitle} ${detailStyles.panelTitle}`}
              >
                <ClipboardList size={18} aria-hidden="true" />
                {t(copyMap.detailsTitle)}
              </h3>
              <dl className={detailStyles.metadata}>
                <div>
                  <dt>{t(copyMap.sourceRow)}</dt>
                  <dd dir="auto">{request.source || "—"}</dd>
                </div>
                <div>
                  <dt>{t(copyMap.localeRow)}</dt>
                  <dd>
                    {request.locale === "he"
                      ? t(copyMap.hebrewLocale)
                      : request.locale === "en"
                        ? t(copyMap.englishLocale)
                        : request.locale || "—"}
                  </dd>
                </div>
                <div>
                  <dt>{t(copyMap.customerAccountRow)}</dt>
                  <dd>
                    {request.customer.id
                      ? t(copyMap.linkedYes)
                      : t(copyMap.linkedNo)}
                  </dd>
                </div>
                <div className={detailStyles.requestId}>
                  <dt>{t(copyMap.requestIdRow)}</dt>
                  <dd>
                    <OverflowText text={request.id} dir="ltr" />
                  </dd>
                </div>
              </dl>
            </section>
          </div>

          <div className={detailStyles.sideColumn}>
            <section
              className={`${styles.drawerSection} ${detailStyles.panel}`}
            >
              <h3
                className={`${styles.drawerSectionTitle} ${detailStyles.panelTitle}`}
              >
                <UserRound size={18} aria-hidden="true" />
                {t(copyMap.contactTitle)}
              </h3>
              <div className={`${styles.contactCard} ${detailStyles.contact}`}>
                <dl className={detailStyles.contactDetails}>
                  {request.customer.phone ? (
                    <div>
                      <dt>{t(copyMap.phoneLabel)}</dt>
                      <dd>
                        <a href={`tel:${request.customer.phone}`}>
                          <OverflowText
                            text={request.customer.phone}
                            dir="ltr"
                            focusable={false}
                          />
                        </a>
                      </dd>
                    </div>
                  ) : null}
                  {request.customer.email ? (
                    <div>
                      <dt>{t(copyMap.emailAction)}</dt>
                      <dd>
                        <a href={`mailto:${request.customer.email}`}>
                          <OverflowText
                            text={request.customer.email}
                            dir="ltr"
                            focusable={false}
                          />
                        </a>
                      </dd>
                    </div>
                  ) : null}
                </dl>
                {!request.customer.phone && !request.customer.email ? (
                  <p className={detailStyles.emptyContact}>
                    {t(copyMap.emptyContact)}
                  </p>
                ) : null}
                <div
                  className={`${styles.contactActions} ${detailStyles.contactActions}`}
                >
                  {request.customer.phone ? (
                    <a
                      className={styles.contactAction}
                      href={`tel:${request.customer.phone}`}
                    >
                      <Phone size={16} aria-hidden="true" />
                      {t(copyMap.callAction)}
                    </a>
                  ) : null}
                  {request.customer.email ? (
                    <a
                      className={styles.contactAction}
                      href={`mailto:${request.customer.email}`}
                    >
                      <Mail size={16} aria-hidden="true" />
                      {t(copyMap.emailAction)}
                    </a>
                  ) : null}
                  {request.customer.phone ? (
                    <a
                      className={styles.contactAction}
                      href={whatsappHref(request.customer.phone)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <MessageCircle size={16} aria-hidden="true" />
                      {t(copyMap.whatsappAction)}
                    </a>
                  ) : null}
                </div>
              </div>
            </section>

            <section
              className={`${styles.drawerSection} ${detailStyles.panel}`}
            >
              <h3
                className={`${styles.drawerSectionTitle} ${detailStyles.panelTitle}`}
              >
                <SlidersHorizontal size={18} aria-hidden="true" />
                {t(copyMap.handlingTitle)}
              </h3>
              {staffError && <Notice tone="warning">{staffError}</Notice>}
              <div className={detailStyles.handling}>
                <div className={styles.selectWrap}>
                  <label
                    className={styles.selectLabel}
                    htmlFor="request-assignee"
                  >
                    {t(copyMap.assignmentLabel)}
                  </label>
                  <select
                    id="request-assignee"
                    className={styles.select}
                    value={assignedToId}
                    disabled={busy}
                    onChange={(event) => {
                      void patch({ assignedTo: event.target.value });
                    }}
                  >
                    <option value="">{t(copyMap.unassignedOption)}</option>
                    {assignedToId &&
                    assignedToId !== selfId &&
                    !staff.some((member) => member.id === assignedToId) ? (
                      <option value={assignedToId} disabled>
                        {staffName(assignedToId)}
                      </option>
                    ) : null}
                    <option
                      value={selfId}
                    >{`${selfName || t(copyMap.unassignedOption)} (${t(copyMap.meSuffix)})`}</option>
                    {staff
                      .filter((member) => member.id !== selfId)
                      .map((member) => (
                        <option key={member.id} value={member.id}>
                          {member.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div className={detailStyles.statusField}>
                  <p id={headingId} className={styles.selectLabel}>
                    {t(copyMap.statusActionsTitle)}
                  </p>
                  <div
                    className={styles.statusActions}
                    role="group"
                    aria-labelledby={headingId}
                  >
                    {REQUEST_STATUSES.map((status) => (
                      <button
                        key={status}
                        type="button"
                        className={styles.statusAction}
                        data-active={request.status === status || undefined}
                        aria-pressed={request.status === status}
                        disabled={busy || request.status === status}
                        onClick={() => void patch({ status })}
                      >
                        <span
                          className={detailStyles.statusMark}
                          aria-hidden="true"
                        >
                          {request.status === status ? (
                            <Check size={14} />
                          ) : null}
                        </span>
                        {statusLabel(status)}
                      </button>
                    ))}
                  </div>
                </div>
                <div role="status" className={detailStyles.saving}>
                  {busy ? t(copyMap.saving) : ""}
                </div>
                {notice ? (
                  <Notice tone={notice.tone}>{notice.text}</Notice>
                ) : null}
              </div>
            </section>
          </div>
        </div>
      </div>
    </Drawer>
  );
}
