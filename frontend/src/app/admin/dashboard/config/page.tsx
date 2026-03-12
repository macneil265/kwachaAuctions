"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { AlertTriangle, Save, Wrench } from "lucide-react";
import { toast } from "sonner";
import { fetchAdminConfig, updateAdminConfig, type AdminConfig } from "@/lib/api-admin-config";

export default function AdminConfigPage() {
  const [config, setConfig] = useState<AdminConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const data = await fetchAdminConfig();
        if (!cancelled) setConfig(data);
      } catch (err) {
        if (!cancelled) setError("Unable to load configuration.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  function handleChange<K extends keyof AdminConfig>(key: K, value: AdminConfig[K]) {
    setConfig((prev) => (prev ? { ...prev, [key]: value } : prev));
  }

  async function handleSave() {
    if (!config) return;
    setSaving(true);
    await toast.promise(updateAdminConfig(config), {
      loading: "Saving…",
      success: "Configuration saved",
      error: (err) => err?.message ?? "Save failed",
    });
    setSaving(false);
  }

  return (
    <div className="admin-section">
      <div className="admin-card" style={{ gap: 8 }}>
        <div className="admin-header-left" style={{ gap: 2 }}>
          <div className="admin-page-kicker">Configuration</div>
          <div className="admin-page-title">Fees, bidding, maintenance</div>
          {error ? (
            <div className="admin-feed-meta flex items-center gap-2 text-[var(--admin-muted)]">
              <AlertTriangle size={14} /> {error}
            </div>
          ) : null}
        </div>
      </div>

      <motion.div className="admin-card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.15 }}>
        {!config && loading ? <div className="admin-feed-meta">Loading…</div> : null}
        {config ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Section title="Commission & fees">
              <NumberField label="Commission free (%)" value={config.commissionFree} onChange={(v) => handleChange("commissionFree", v)} />
              <NumberField label="Commission pro (%)" value={config.commissionPro} onChange={(v) => handleChange("commissionPro", v)} />
              <NumberField label="Commission business (%)" value={config.commissionBusiness} onChange={(v) => handleChange("commissionBusiness", v)} />
              <NumberField label="Listing fee (MWK)" value={config.listingFee} onChange={(v) => handleChange("listingFee", v)} />
            </Section>
            <Section title="Bidding & timing">
              <NumberField label="Min bid increment (MWK)" value={config.minBidIncrement} onChange={(v) => handleChange("minBidIncrement", v)} />
              <NumberField label="Anti-sniping window (min)" value={config.antiSnipingWindowMinutes} onChange={(v) => handleChange("antiSnipingWindowMinutes", v)} />
              <NumberField label="Anti-sniping extend (min)" value={config.antiSnipingExtendMinutes} onChange={(v) => handleChange("antiSnipingExtendMinutes", v)} />
              <NumberField label="Payment deadline (hrs)" value={config.paymentDeadlineHours} onChange={(v) => handleChange("paymentDeadlineHours", v)} />
              <NumberField label="Reserve decision window (hrs)" value={config.reserveDecisionHours} onChange={(v) => handleChange("reserveDecisionHours", v)} />
              <NumberField label="Escrow release window (hrs)" value={config.escrowReleaseHours} onChange={(v) => handleChange("escrowReleaseHours", v)} />
              <NumberField label="Dispute window (hrs)" value={config.disputeWindowHours} onChange={(v) => handleChange("disputeWindowHours", v)} />
            </Section>
            <Section title="Maintenance">
              <label className="flex items-center gap-2 text-sm text-[var(--admin-muted)]">
                <input
                  type="checkbox"
                  checked={config.maintenanceMode}
                  onChange={(e) => handleChange("maintenanceMode", e.target.checked)}
                />
                Maintenance mode
              </label>
              <label className="flex flex-col gap-2 text-sm text-[var(--admin-muted)] mt-2">
                Message
                <textarea
                  className="admin-input"
                  rows={3}
                  value={config.maintenanceMessage}
                  onChange={(e) => handleChange("maintenanceMessage", e.target.value)}
                />
              </label>
            </Section>
          </div>
        ) : null}
        <div className="flex justify-end mt-4">
          <button className="admin-icon-button" onClick={handleSave} disabled={saving || !config} title="Save configuration" aria-label="Save configuration">
            <Save size={14} />
          </button>
        </div>
      </motion.div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="admin-card" style={{ gap: 10 }}>
      <div className="admin-header-left" style={{ gap: 2 }}>
        <div className="admin-page-kicker">{title}</div>
      </div>
      <div className="flex flex-col gap-3">{children}</div>
    </div>
  );
}

function NumberField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="flex flex-col gap-1 text-sm text-[var(--admin-muted)]">
      {label}
      <input
        type="number"
        className="admin-input"
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}
