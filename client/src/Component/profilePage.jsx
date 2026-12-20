import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../api/apiClient.js";
import { useAuth } from "../context/authContext.jsx";
import { useToast } from "../context/toastContext.jsx";
import { useConfirm } from "../context/confirmContext.jsx";
import { IconCart, IconUser, IconHeart } from "./icons.jsx";
import AddressForm from "./addressForm.jsx";
import { EMPTY_ADDRESS, validateAddress } from "../utils/addressUtils.js";

const LABELS = ["Home", "Work", "Other"];

const readAddresses = (user) =>
  user?.addresses?.length ? user.addresses : user?.address?.line1 ? [{ ...user.address, isDefault: true, label: user.address.label || "Home" }] : [];

const cleanAddr = (a) => ({
  ...(a._id ? { _id: String(a._id) } : {}),
  label: a.label || "Home",
  fullName: String(a.fullName || "").trim(),
  phone: String(a.phone || "").trim(),
  line1: String(a.line1 || "").trim(),
  line2: String(a.line2 || "").trim(),
  city: String(a.city || "").trim(),
  state: String(a.state || "").trim(),
  postalCode: String(a.postalCode || "").trim(),
  country: String(a.country || "India").trim() || "India",
  isDefault: Boolean(a.isDefault),
});

export default function Profile() {
  const { user, updateUser, logout, isAdmin } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();

  const [name, setName] = useState(user.name);
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);

  const addresses = readAddresses(user);
  const [draft, setDraft] = useState(null);
  const [editIdx, setEditIdx] = useState(null);
  const [errors, setErrors] = useState({});
  const [savingAddr, setSavingAddr] = useState(false);

  const saveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { data } = await api.put("/auth/profile", password ? { name, password } : { name });
      updateUser(data.user);
      setPassword("");
      toast.success("Profile updated");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const persist = async (next, msg) => {
    const cleaned = next.map(cleanAddr);
    if (cleaned.length && !cleaned.some((a) => a.isDefault)) cleaned[0].isDefault = true;
    const def = cleaned.find((a) => a.isDefault);
    setSavingAddr(true);
    try {
      const { data } = await api.put("/auth/profile", def ? { addresses: cleaned, address: def } : { addresses: cleaned });
      updateUser(data.user);
      toast.success(msg);
      return true;
    } catch (err) {
      toast.error(err.message);
      return false;
    } finally {
      setSavingAddr(false);
    }
  };

  const saveAddress = async () => {
    const found = validateAddress(draft);
    if (Object.keys(found).length) { setErrors(found); return toast.error("Fix highlighted address fields"); }

    const base = draft.isDefault ? addresses.map((a) => ({ ...a, isDefault: false })) : [...addresses];
    const next = editIdx !== null ? base.map((a, i) => (i === editIdx ? draft : a)) : [...base, draft];
    if (await persist(next, editIdx !== null ? "Address updated" : "Address added")) {
      setDraft(null);
      setEditIdx(null);
      setErrors({});
    }
  };

  const removeAddress = async (idx) => {
    if (!(await confirm({ title: "Delete address?", message: "Remove this saved address?", confirmLabel: "Delete", cancelLabel: "Cancel" }))) return;
    await persist(addresses.filter((_, i) => i !== idx), "Address deleted");
  };

  const linkCls = "flex w-full items-center gap-3 rounded px-3 py-2 text-left text-sm text-slate-600 hover:bg-slate-50 hover:text-slate-900";

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[240px_1fr]">
      <aside className="space-y-3 lg:sticky lg:top-20">
        <div className="rounded border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Signed in as</p>
          <p className="truncate font-semibold text-slate-900">{user.name}</p>
        </div>
        <nav className="rounded border border-slate-200 bg-white p-1.5">
          <Link to="/orders" className={linkCls}><IconCart size={16} /> My Orders</Link>
          <span className="flex items-center gap-3 rounded bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-900"><IconUser size={16} /> Profile</span>
          <Link to="/wishlist" className={linkCls}><IconHeart size={16} /> Wishlist</Link>
          {isAdmin && <Link to="/admin" className={linkCls}><IconUser size={16} /> Admin Panel</Link>}
          <button type="button" onClick={async () => { await logout(); navigate("/"); }} className={`${linkCls} text-red-600 hover:bg-red-50 hover:text-red-700`}>Logout</button>
        </nav>
      </aside>

      <div className="space-y-4">
        <form onSubmit={saveProfile} className="rounded border border-slate-200 bg-white p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Account</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label">Full name</label>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <label className="label">Email</label>
              <input className="input bg-slate-50 text-slate-500" value={user.email} disabled />
            </div>
          </div>
          <div className="max-w-sm">
            <label className="label">New password (optional)</label>
            <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Leave blank to keep current" />
          </div>
          <button className="btn btn-sm" disabled={saving}>{saving ? "Saving..." : "Save account"}</button>
        </form>

        <section className="rounded border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Saved Addresses ({addresses.length}/10)</h2>
            </div>
            {!draft && addresses.length < 10 && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  setEditIdx(null);
                  setErrors({});
                  setDraft({ ...EMPTY_ADDRESS, fullName: user.name || "", label: "Home", isDefault: addresses.length === 0 });
                }}
              >
                + Add Address
              </button>
            )}
          </div>

          {draft && (
            <div className="rounded border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">{editIdx !== null ? "Edit Address" : "New Address"}</span>
                <div className="flex gap-1.5">
                  {LABELS.map((lbl) => (
                    <button
                      key={lbl}
                      type="button"
                      onClick={() => setDraft((p) => ({ ...p, label: lbl }))}
                      className={`rounded border px-2.5 py-0.5 text-xs ${draft.label === lbl ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-600"}`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
              <AddressForm value={draft} onChange={(n) => { setDraft(n); setErrors({}); }} errors={errors} disabled={savingAddr} />
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input type="checkbox" checked={Boolean(draft.isDefault)} onChange={(e) => setDraft((p) => ({ ...p, isDefault: e.target.checked }))} />
                Set as default
              </label>
              <div className="flex gap-2">
                <button type="button" onClick={saveAddress} disabled={savingAddr} className="btn btn-sm">{savingAddr ? "Saving..." : "Save"}</button>
                <button type="button" onClick={() => { setDraft(null); setEditIdx(null); setErrors({}); }} className="btn btn-outline btn-sm">Cancel</button>
              </div>
            </div>
          )}

          {addresses.length === 0 ? (
            <p className="rounded border border-dashed border-slate-200 py-6 text-center text-xs text-slate-500">No saved addresses yet.</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {addresses.map((a, i) => (
                <div key={a._id || i} className={`rounded border p-3.5 text-xs ${a.isDefault ? "border-slate-900 bg-slate-50" : "border-slate-200"}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">{a.fullName}</span>
                    <span className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px] uppercase text-slate-600">{a.label || "Home"}</span>
                    {a.isDefault && <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] text-white">Default</span>}
                  </div>
                  <p className="mt-1 text-slate-600">{a.phone}</p>
                  <p className="mt-1 text-slate-700">{a.line1}{a.line2 ? `, ${a.line2}` : ""}, {a.city}, {a.state} - {a.postalCode}</p>
                  <div className="mt-3 flex gap-3 border-t border-slate-200 pt-2">
                    <button type="button" className="font-medium text-slate-900 hover:underline" onClick={() => { setEditIdx(i); setErrors({}); setDraft({ ...EMPTY_ADDRESS, ...a, label: a.label || "Home" }); }}>Edit</button>
                    {!a.isDefault && <button type="button" className="text-slate-600 hover:underline" onClick={() => persist(addresses.map((x, j) => ({ ...x, isDefault: j === i })), "Default updated")}>Set default</button>}
                    <button type="button" className="ml-auto text-red-600 hover:underline" onClick={() => removeAddress(i)}>Delete</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
