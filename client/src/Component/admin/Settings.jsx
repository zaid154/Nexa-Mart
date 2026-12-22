import { useEffect, useState } from "react";
import api from "../../api/client.js";
import { useToast } from "../../context/toast.jsx";
import Loader from "../loader.jsx";

const TABS = ["SMTP", "Email Templates", "Site", "Company", "Security", "API", "Social", "Storefront"];
const SOCIAL_FIELDS = [
  ["facebook", "Facebook URL", "https://facebook.com/yourpage"],
  ["instagram", "Instagram URL", "https://instagram.com/yourhandle"],
  ["twitter", "Twitter / X URL", "https://x.com/yourhandle"],
  ["youtube", "YouTube URL", "https://youtube.com/@yourchannel"],
  ["linkedin", "LinkedIn URL", "https://linkedin.com/company/yourcompany"],
  ["whatsapp", "WhatsApp link", "https://wa.me/91XXXXXXXXXX"],
  ["github", "GitHub URL", "https://github.com/yourusername"],
];

export default function Settings() {
  const toast = useToast();
  const [tab, setTab] = useState("SMTP");
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testEmail, setTestEmail] = useState("");

  useEffect(() => {
    api.get("/admin/settings").then((res) => setSettings(res.data.settings)).catch((err) => toast.error(err.message)).finally(() => setLoading(false));
  }, []);

  const update = (sec, key, val) => setSettings((s) => ({ ...s, [sec]: { ...s[sec], [key]: val } }));
  const onSignatureFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 500 * 1024) return toast.error("Signature image should be under 500KB");
    const reader = new FileReader();
    reader.onload = () => update("company", "signature", reader.result);
    reader.readAsDataURL(file);
  };

  const benefits = settings?.storefront?.productBenefits || [];
  const saveBenefits = (arr) => update("storefront", "productBenefits", arr);

  const save = async () => {
    setSaving(true);
    try {
      const res = await api.put("/admin/settings", settings);
      setSettings(res.data.settings);
      toast.success("Settings saved");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const sendTest = async () => {
    if (!testEmail) return toast.error("Enter a test email address");
    try {
      await api.post("/admin/settings/test-email", { to: testEmail });
      toast.success("Test email sent");
    } catch (err) {
      toast.error(err.message);
    }
  };

  if (loading) return <Loader />;
  if (!settings) return <p className="text-sm text-ink-500">Failed to load settings</p>;

  const badRazorpayKey = settings.api.razorpayKeyId && !/^rzp_(test|live)_[A-Za-z0-9]+$/.test(settings.api.razorpayKeyId.trim());

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <button key={t} type="button" className={`chip ${tab === t ? "chip-active" : ""}`} onClick={() => setTab(t)}>{t}</button>
          ))}
        </div>
        <button type="button" className="btn" onClick={save} disabled={saving}>{saving ? "Saving..." : "Save changes"}</button>
      </div>

      <div className="card p-5 sm:p-6">
        {tab === "SMTP" && (
          <>
            <h3 className="mb-4 text-2xs font-bold uppercase tracking-wider text-ink-400">SMTP Settings</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <div><label className="label">Host</label><input className="input" value={settings.smtp.host} onChange={(e) => update("smtp", "host", e.target.value)} /></div>
              <div><label className="label">Port</label><input className="input" type="number" value={settings.smtp.port} onChange={(e) => update("smtp", "port", Number(e.target.value))} /></div>
              <div><label className="label">Username</label><input className="input" value={settings.smtp.user} onChange={(e) => update("smtp", "user", e.target.value)} /></div>
              <div><label className="label">Password</label><input className="input" type="password" value={settings.smtp.pass || ""} placeholder="********" onChange={(e) => update("smtp", "pass", e.target.value)} /></div>
              <div><label className="label">From address</label><input className="input" value={settings.smtp.from} onChange={(e) => update("smtp", "from", e.target.value)} /></div>
              <label className="flex cursor-pointer items-center gap-2 self-end pb-2 text-[13px] font-semibold text-ink-600">
                <input type="checkbox" className="h-4 w-4 rounded border-ink-300 text-accent-500" checked={settings.smtp.secure} onChange={(e) => update("smtp", "secure", e.target.checked)} />
                Secure (TLS)
              </label>
            </div>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row">
              <input className="input" placeholder="test@email.com" value={testEmail} onChange={(e) => setTestEmail(e.target.value)} />
              <button type="button" className="btn btn-outline whitespace-nowrap" onClick={sendTest}>Send test email</button>
            </div>
          </>
        )}

        {tab === "Email Templates" && (
          <div className="space-y-4">
            <div>
              <h3 className="mb-1 text-2xs font-bold uppercase tracking-wider text-ink-400">Email Templates</h3>
              <p className="text-sm text-ink-500">Use {"{{name}}"}, {"{{otp}}"}, {"{{expiry}}"}, {"{{orderId}}"}, {"{{total}}"}</p>
            </div>
            {["otp", "resetPassword", "orderConfirmation"].map((k) => (
              <div key={k}><label className="label">{k}</label><textarea className="textarea" rows={4} value={settings.emailTemplates[k]} onChange={(e) => update("emailTemplates", k, e.target.value)} /></div>
            ))}
          </div>
        )}

        {tab === "Site" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className="label">Site name</label><input className="input" value={settings.site.name} onChange={(e) => update("site", "name", e.target.value)} /></div>
            <div><label className="label">Support email</label><input className="input" value={settings.site.supportEmail} onChange={(e) => update("site", "supportEmail", e.target.value)} /></div>
          </div>
        )}

        {tab === "Company" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className="label">Company name</label><input className="input" value={settings.company.name} onChange={(e) => update("company", "name", e.target.value)} /></div>
            <div className="sm:col-span-2"><label className="label">Address</label><textarea className="textarea" value={settings.company.address} onChange={(e) => update("company", "address", e.target.value)} /></div>
            <div><label className="label">GSTIN</label><input className="input" value={settings.company.gstin} placeholder="22AAAAA0000A1Z5" onChange={(e) => update("company", "gstin", e.target.value)} /></div>
            <div>
              <label className="label">GST rate (%)</label>
              <input className="input" type="number" min="0" max="100" value={settings.company.gstRate ?? 18} onChange={(e) => update("company", "gstRate", Number(e.target.value))} />
              <p className="form-hint">Applied to new orders; shown as CGST + SGST on invoices.</p>
            </div>
            <div className="sm:col-span-2">
              <label className="label">Invoice signature</label>
              <p className="mb-2 text-xs text-ink-500">Appears above “Authorised Signatory” on invoices. PNG under 500 KB works best.</p>
              <div className="flex flex-wrap items-center gap-4">
                {settings.company.signature ? (
                  <>
                    <img src={settings.company.signature} alt="Signature" className="h-16 w-auto rounded border border-ink-200 bg-white object-contain p-1" />
                    <button type="button" className="btn btn-outline btn-sm text-danger" onClick={() => update("company", "signature", "")}>Remove</button>
                  </>
                ) : (
                  <span className="text-sm text-ink-400">No signature uploaded</span>
                )}
                <label className="btn btn-outline btn-sm cursor-pointer">
                  {settings.company.signature ? "Replace" : "Upload"} signature
                  <input type="file" accept="image/*" className="hidden" onChange={onSignatureFile} />
                </label>
              </div>
            </div>
          </div>
        )}

        {tab === "Security" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className="label">OTP expiry (minutes)</label><input className="input" type="number" value={settings.security.otpExpiryMin} onChange={(e) => update("security", "otpExpiryMin", Number(e.target.value))} /></div>
            <div><label className="label">Max login attempts</label><input className="input" type="number" value={settings.security.maxLoginAttempts} onChange={(e) => update("security", "maxLoginAttempts", Number(e.target.value))} /></div>
          </div>
        )}

        {tab === "API" && (
          <>
            <h3 className="mb-2 text-2xs font-bold uppercase tracking-wider text-ink-400">Razorpay Keys</h3>
            <p className="mb-4 text-sm text-ink-500">Leave blank to use keys from the server .env file.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label">Razorpay Key ID</label>
                <input className="input" name="razorpay-key-id" autoComplete="off" value={settings.api.razorpayKeyId} placeholder="rzp_test_xxxxxxxx" onChange={(e) => update("api", "razorpayKeyId", e.target.value)} />
                {badRazorpayKey && <p className="mt-1 text-xs text-danger">Must start with rzp_test_ or rzp_live_ — clear to use server .env keys.</p>}
              </div>
              <div>
                <label className="label">Razorpay Key Secret</label>
                <input className="input" type="password" name="razorpay-key-secret" autoComplete="new-password" value={settings.api.razorpayKeySecret || ""} placeholder="********" onChange={(e) => update("api", "razorpayKeySecret", e.target.value)} />
              </div>
              <div>
                <label className="label">Razorpay Webhook Secret</label>
                <input className="input" type="password" name="razorpay-webhook-secret" autoComplete="new-password" value={settings.api.razorpayWebhookSecret || ""} placeholder="********" onChange={(e) => update("api", "razorpayWebhookSecret", e.target.value)} />
              </div>
            </div>
            <p className="mt-3 text-xs text-ink-500">
              Webhook URL: <code className="rounded bg-ink-100 px-1 py-0.5">/api/payment/webhook</code> (events: payment.captured, order.paid, refund.processed, refund.failed).
            </p>
          </>
        )}

        {tab === "Social" && (
          <>
            <h3 className="mb-2 text-2xs font-bold uppercase tracking-wider text-ink-400">Social Media Links</h3>
            <p className="mb-4 text-sm text-ink-500">Shown in the footer. Leave blank to hide an icon.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              {SOCIAL_FIELDS.map(([key, label, placeholder]) => (
                <div key={key}><label className="label">{label}</label><input className="input" value={settings.social?.[key] || ""} placeholder={placeholder} onChange={(e) => update("social", key, e.target.value)} /></div>
              ))}
            </div>
          </>
        )}

        {tab === "Storefront" && (
          <>
            <h3 className="mb-2 text-2xs font-bold uppercase tracking-wider text-ink-400">Product page benefits</h3>
            <div className="space-y-2">
              {benefits.map((b, i) => (
                <div key={i} className="flex gap-2">
                  <input className="input" value={b} placeholder="e.g. Free delivery in 3–5 business days" onChange={(e) => saveBenefits(benefits.map((x, idx) => (idx === i ? e.target.value : x)))} />
                  <button type="button" className="btn btn-outline btn-sm shrink-0" onClick={() => saveBenefits(benefits.filter((_, idx) => idx !== i))}>Remove</button>
                </div>
              ))}
              <button type="button" className="btn btn-outline btn-sm" onClick={() => saveBenefits([...benefits, ""])}>+ Add benefit</button>
            </div>
            <hr className="my-6 border-ink-100" />
            <h3 className="mb-4 text-2xs font-bold uppercase tracking-wider text-ink-400">Footer</h3>
            <div className="space-y-4">
              <div><label className="label">Footer tagline</label><textarea className="textarea" rows={2} value={settings.storefront?.footerTagline || ""} placeholder="Your destination for electronics..." onChange={(e) => update("storefront", "footerTagline", e.target.value)} /></div>
              <div>
                <label className="label">Footer credit line</label>
                <input className="input" value={settings.storefront?.footerCredit || ""} placeholder="Built by Your Name" onChange={(e) => update("storefront", "footerCredit", e.target.value)} />
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
