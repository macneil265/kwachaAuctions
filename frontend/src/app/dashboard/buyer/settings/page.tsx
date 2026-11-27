"use client";

import type { FormEvent } from "react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AppLoadingSpinner } from "@/components/ui/spinners";
import type { NotificationPrefs } from "@/lib/api-seller";
import { formatCurrency, formatDate } from "@/lib/format";
import {
  BuyerProfileResponse,
  BuyerProfileUpdatePayload,
  BuyerPasswordChangePayload,
  BuyerTransactionHistoryRecord,
  changeBuyerPassword,
  fetchBuyerProfile,
  fetchBuyerTransactions,
  updateBuyerProfile,
} from "@/lib/api-buyer";
import "./settings.css";

const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  email: true,
  sms: true,
  push: true,
  inApp: true,
};

const PREF_KEYS: Array<keyof NotificationPrefs> = ["email", "sms", "push", "inApp"];

const PREF_LABELS: Record<keyof NotificationPrefs, string> = {
  email: "Email",
  sms: "SMS",
  push: "Push",
  inApp: "In-app",
};

const STATUS_LABELS: Record<BuyerProfileResponse["accountStanding"]["status"], string> = {
  active: "Active account",
  warning: "Needs attention",
  suspended: "Suspended",
  banned: "Banned",
};

export default function BuyerSettingsPage() {
  const [profile, setProfile] = useState<BuyerProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState("");
  const [profileForm, setProfileForm] = useState({ name: "", phone: "", deliveryAddress: "" });
  const [notificationPrefs, setNotificationPrefs] = useState<NotificationPrefs>(DEFAULT_NOTIFICATION_PREFS);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileSuccess, setProfileSuccess] = useState("");
  const [profileError, setProfileError] = useState("");
  const [passwordForm, setPasswordForm] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [transactions, setTransactions] = useState<BuyerTransactionHistoryRecord[]>([]);
  const [transactionsLoading, setTransactionsLoading] = useState(true);
  const [transactionsError, setTransactionsError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setFetchError("");
      try {
        const data = await fetchBuyerProfile();
        if (cancelled) return;
        setProfile(data);
        setProfileForm({
          name: data.user.name ?? "",
          phone: data.user.phone ?? "",
          deliveryAddress: data.user.deliveryAddress ?? "",
        });
        setNotificationPrefs(data.user.notificationPrefs ?? DEFAULT_NOTIFICATION_PREFS);
      } catch (err) {
        if (!cancelled) {
          setFetchError(err instanceof Error ? err.message : "Unable to load settings.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadTransactions() {
      setTransactionsLoading(true);
      setTransactionsError("");
      try {
        const payload = await fetchBuyerTransactions({ limit: 8 });
        if (cancelled) return;
        setTransactions(payload.transactions);
      } catch (err) {
        if (!cancelled) {
          setTransactionsError(err instanceof Error ? err.message : "Unable to load transactions.");
        }
      } finally {
        if (!cancelled) {
          setTransactionsLoading(false);
        }
      }
    }

    void loadTransactions();
    return () => {
      cancelled = true;
    };
  }, []);

  const statusLabel = useMemo(() => {
    if (!profile) return "";
    return STATUS_LABELS[profile.accountStanding.status];
  }, [profile]);

  const getTransactionStatusTone = (status: string | null) => {
    if (!status) return "muted";
    const normalized = status.toLowerCase();
    if (["completed", "released"].includes(normalized)) return "success";
    if (["escrow_held", "awaiting_payment", "pending"].includes(normalized)) return "warning";
    if (["failed", "cancelled", "refunded"].includes(normalized)) return "danger";
    return "muted";
  };

  async function handleSaveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProfileError("");
    setProfileSuccess("");
    setProfileSaving(true);
    try {
      const payload: BuyerProfileUpdatePayload = {
        notificationPrefs,
      };
      const trimmedName = profileForm.name.trim();
      if (trimmedName) {
        payload.name = trimmedName;
      }
      const trimmedPhone = profileForm.phone.trim();
      if (trimmedPhone) {
        payload.phone = trimmedPhone;
      }
      const addressInput = profileForm.deliveryAddress.trim();
      payload.deliveryAddress = addressInput.length === 0 ? "" : addressInput;

      const response = await updateBuyerProfile(payload);
      setProfile(response);
      setProfileForm({
        name: response.user.name ?? "",
        phone: response.user.phone ?? "",
        deliveryAddress: response.user.deliveryAddress ?? "",
      });
      setNotificationPrefs(response.user.notificationPrefs ?? DEFAULT_NOTIFICATION_PREFS);
      setProfileSuccess("Profile information saved.");
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : "Unable to save profile.");
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordError("");
    setPasswordSuccess("");
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setPasswordError("New password and confirmation must match.");
      return;
    }
    setPasswordSaving(true);
    try {
      const payload: BuyerPasswordChangePayload = {
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      };
      await changeBuyerPassword(payload);
      setPasswordSuccess("Password updated.");
      setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : "Unable to update password.");
    } finally {
      setPasswordSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="buyer-settings-loading">
        <AppLoadingSpinner label="Loading settings" />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="buyer-settings-loading">
        <p className="buyer-settings-alert buyer-settings-alert--error">{fetchError || "Unable to load account settings."}</p>
      </div>
    );
  }

  const standing = profile.accountStanding;

  return (
    <div className="buyer-settings-page">
      <header className="buyer-settings-header">
        <div>
          <p className="buyer-settings-kicker">Buyer control room</p>
          <h1>Account & security</h1>
        </div>
      </header>

      {fetchError ? <div className="buyer-settings-alert buyer-settings-alert--error">{fetchError}</div> : null}

      <section className="buyer-settings-section">
        <header className="buyer-settings-section-header">
          <div>
            <p className="buyer-settings-section-title">Account standing</p>
            <p className="buyer-settings-section-subtitle">Last update: {standing.lastWarningAt ?? "No events"}</p>
          </div>
        </header>

        <div className="buyer-settings-status-row">
          <span className={`status-pill status-pill--${standing.status}`}>{statusLabel}</span>
          <p className="buyer-settings-summary">{standing.summary}</p>
        </div>

        <div className="buyer-settings-account-grid">
          <article className="buyer-settings-card">
            <p className="buyer-settings-card-title">Warnings & strikes</p>
            <p className="buyer-settings-card-value">{standing.strikes}</p>
            {standing.warnings.length > 0 ? (
              <ul className="buyer-settings-list">
                {standing.warnings.map((warning) => (
                  <li key={warning.id}>
                    <span>{warning.reason ?? "Warning issued"}</span>
                    <span className="buyer-settings-list-meta">{warning.createdAt ?? "Unknown time"}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="buyer-settings-empty">No warnings recorded.</p>
            )}
          </article>

          <article className="buyer-settings-card">
            <p className="buyer-settings-card-title">Suspensions</p>
            {standing.suspensions.length > 0 ? (
              <ul className="buyer-settings-list">
                {standing.suspensions.map((entry) => (
                  <li key={entry.id}>
                    <span>{entry.reason ?? "Suspension recorded"}</span>
                    <span className="buyer-settings-list-meta">
                      Until {entry.until ?? "unknown"} · {entry.createdAt ?? "Timestamp missing"}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="buyer-settings-empty">No active suspensions.</p>
            )}
          </article>

          <article className="buyer-settings-card">
            <p className="buyer-settings-card-title">Bans</p>
            {standing.bans.length > 0 ? (
              <ul className="buyer-settings-list">
                {standing.bans.map((entry) => (
                  <li key={entry.id}>
                    <span>{entry.reason ?? "Ban history"}</span>
                    <span className="buyer-settings-list-meta">{entry.createdAt ?? "Unknown time"}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="buyer-settings-empty">No historical bans.</p>
            )}
          </article>

          <article className="buyer-settings-card buyer-settings-card--bid-limit">
            <p className="buyer-settings-card-title">Bid limit</p>
            <p className="buyer-settings-card-value">
              {standing.bidLimit !== null ? formatCurrency(standing.bidLimit) : "No custom limit"}
            </p>
            <p className="buyer-settings-card-detail">
              {standing.bidLimit !== null
                ? "Your bidding is capped until operations adjusts the amount."
                : "You can place bids without a manual limit today."}
            </p>
            {standing.bidLimitHistory.length > 0 ? (
              <ul className="buyer-settings-bid-list">
                {standing.bidLimitHistory.map((entry) => (
                  <li key={entry.id} className="buyer-settings-bid-list-item">
                    <span>
                      {entry.limit !== null ? `${formatCurrency(entry.limit)} applied` : "Limit reset"}
                    </span>
                    <span className="buyer-settings-bid-list-reason">
                      {entry.reason ?? "Admin changed bid limit"}
                    </span>
                    <span className="buyer-settings-bid-list-time">{formatDate(entry.createdAt)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="buyer-settings-empty buyer-settings-empty--muted">No bid limit history recorded.</p>
            )}
          </article>
        </div>
      </section>

      <section className="buyer-settings-section">
        <header className="buyer-settings-section-header">
          <div>
            <p className="buyer-settings-section-title">Transaction history</p>
            <p className="buyer-settings-section-subtitle">
              Follow every purchase from checkout through escrow confirmation.
            </p>
          </div>
        </header>

        {transactionsLoading ? (
          <div className="buyer-transactions-loading">
            <AppLoadingSpinner label="Loading transactions" />
          </div>
        ) : transactionsError ? (
          <div className="buyer-settings-alert buyer-settings-alert--error">{transactionsError}</div>
        ) : transactions.length === 0 ? (
          <p className="buyer-settings-empty">
            No transaction history yet. Completed auctions and escrow updates will appear here as they happen.
          </p>
        ) : (
          <div className="buyer-transaction-grid">
            {transactions.map((txn) => (
              <article key={txn.id} className="buyer-transaction-card">
                <div className="buyer-transaction-header">
                  <div>
                    <p className="buyer-transaction-title">{txn.auction?.title ?? "Purchase"}</p>
                    {txn.auction?.seller?.name ? (
                      <p className="buyer-transaction-subtitle">Seller: {txn.auction.seller.name}</p>
                    ) : null}
                  </div>
                  <span
                    className={`buyer-transaction-status-pill buyer-transaction-status-pill--${getTransactionStatusTone(
                      txn.status,
                    )}`}
                  >
                    {txn.status ?? "pending"}
                  </span>
                </div>
                <div className="buyer-transaction-amounts">
                  <p className="buyer-transaction-amount">{formatCurrency(txn.grossAmount)} gross</p>
                  <p className="buyer-transaction-meta">
                    Net {formatCurrency(txn.netAmount)} · Commission{" "}
                    {formatCurrency(txn.commissionAmount ?? 0)}
                  </p>
                  <p className="buyer-transaction-meta">{formatDate(txn.createdAt)}</p>
                </div>
                <div className="buyer-transaction-escrow">
                  <strong>Escrow status:</strong>
                  {txn.escrowRecords.length > 0 ? (
                    <span className="buyer-transaction-escrow-current">
                      {txn.escrowRecords[txn.escrowRecords.length - 1].status ?? "Updated"} · Held{" "}
                      {formatCurrency(txn.escrowRecords[txn.escrowRecords.length - 1].heldAmount)}
                    </span>
                  ) : (
                    <span className="buyer-settings-empty">Escrow tracking not yet available.</span>
                  )}
                </div>
                {txn.escrowRecords.length > 0 ? (
                  <div className="buyer-transaction-timeline">
                    {txn.escrowRecords.slice(-3).map((record) => (
                      <div key={record.id} className="buyer-transaction-step">
                        <div className="buyer-transaction-step-label">{record.status ?? "Updated"}</div>
                        <div className="buyer-transaction-step-time">{formatDate(record.createdAt)}</div>
                        {record.notes ? <p className="buyer-transaction-step-note">{record.notes}</p> : null}
                      </div>
                    ))}
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="buyer-settings-section">
        <header className="buyer-settings-section-header">
          <div>
            <p className="buyer-settings-section-title">Profile & delivery</p>
            <p className="buyer-settings-section-subtitle">Keep your contact and shipping details current.</p>
          </div>
        </header>

        <form className="buyer-settings-form" onSubmit={handleSaveProfile}>
          <div className="buyer-settings-field">
            <label className="buyer-settings-label" htmlFor="buyer-profile-name">
              Name
            </label>
            <Input
              id="buyer-profile-name"
              value={profileForm.name}
              onChange={(event) => setProfileForm((prev) => ({ ...prev, name: event.target.value }))}
              placeholder="Full name"
            />
          </div>

          <div className="buyer-settings-field">
            <label className="buyer-settings-label" htmlFor="buyer-profile-phone">
              Phone
            </label>
            <Input
              id="buyer-profile-phone"
              value={profileForm.phone}
              onChange={(event) => setProfileForm((prev) => ({ ...prev, phone: event.target.value }))}
              placeholder="+265 1 234 567"
            />
          </div>

          <div className="buyer-settings-field">
            <label className="buyer-settings-label" htmlFor="buyer-profile-address">
              Delivery address
            </label>
            <textarea
              id="buyer-profile-address"
              className="buyer-settings-textarea"
              value={profileForm.deliveryAddress}
              onChange={(event) => setProfileForm((prev) => ({ ...prev, deliveryAddress: event.target.value }))}
              placeholder="Street, city, channel (optional)"
            />
          </div>

          <div className="buyer-settings-field">
            <p className="buyer-settings-label">Notification preferences</p>
            <div className="buyer-settings-pref-grid">
              {PREF_KEYS.map((pref) => (
                <label key={pref} className="buyer-settings-pref">
                  <input
                    type="checkbox"
                    checked={Boolean(notificationPrefs[pref])}
                    onChange={() => setNotificationPrefs((prev) => ({ ...prev, [pref]: !prev[pref] }))}
                  />
                  <span>{PREF_LABELS[pref]}</span>
                </label>
              ))}
            </div>
          </div>

          {profileSuccess ? <p className="buyer-settings-alert buyer-settings-alert--success">{profileSuccess}</p> : null}
          {profileError ? <p className="buyer-settings-alert buyer-settings-alert--error">{profileError}</p> : null}

          <Button type="submit" disabled={profileSaving}>
            {profileSaving ? "Saving..." : "Save profile"}
          </Button>
        </form>
      </section>

      <section className="buyer-settings-section">
        <header className="buyer-settings-section-header">
          <div>
            <p className="buyer-settings-section-title">Password & security</p>
            <p className="buyer-settings-section-subtitle">Rotate your password regularly for safety.</p>
          </div>
        </header>

        <form className="buyer-settings-form" onSubmit={handleChangePassword}>
          <div className="buyer-settings-field">
            <label className="buyer-settings-label" htmlFor="buyer-password-current">
              Current password
            </label>
            <Input
              id="buyer-password-current"
              type="password"
              value={passwordForm.currentPassword}
              onChange={(event) => setPasswordForm((prev) => ({ ...prev, currentPassword: event.target.value }))}
            />
          </div>

          <div className="buyer-settings-field">
            <label className="buyer-settings-label" htmlFor="buyer-password-new">
              New password
            </label>
            <Input
              id="buyer-password-new"
              type="password"
              value={passwordForm.newPassword}
              onChange={(event) => setPasswordForm((prev) => ({ ...prev, newPassword: event.target.value }))}
            />
          </div>

          <div className="buyer-settings-field">
            <label className="buyer-settings-label" htmlFor="buyer-password-confirm">
              Confirm new password
            </label>
            <Input
              id="buyer-password-confirm"
              type="password"
              value={passwordForm.confirmPassword}
              onChange={(event) => setPasswordForm((prev) => ({ ...prev, confirmPassword: event.target.value }))}
            />
          </div>

          {passwordSuccess ? <p className="buyer-settings-alert buyer-settings-alert--success">{passwordSuccess}</p> : null}
          {passwordError ? <p className="buyer-settings-alert buyer-settings-alert--error">{passwordError}</p> : null}

          <Button variant="ghost" type="submit" disabled={passwordSaving}>
            {passwordSaving ? "Updating…" : "Update password"}
          </Button>
        </form>
      </section>
    </div>
  );
}
