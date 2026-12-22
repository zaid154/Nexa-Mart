import { useEffect, useState } from "react";
import api from "../../api/client.js";
import Loader from "../loader.jsx";
import EmptyState from "../emptyState.jsx";
import { useToast } from "../../context/toast.jsx";
import { useConfirm } from "../../context/confirm.jsx";
import { formatINR, formatDate } from "../../utils/format.js";

const BLANK = {
  code: "",
  description: "",
  type: "percent",
  value: "",
  minOrderAmount: "",
  maxDiscount: "",
  usageLimit: "",
  perUserLimit: "1",
  startsAt: "",
  expiresAt: "",
  isActive: true,
};

const toDate = (iso) => (iso ? new Date(iso).toISOString().slice(0, 10) : "");
const discountText = (c) =>
  c.type === "percent" ? `${c.value}% off${c.maxDiscount ? ` (max ${formatINR(c.maxDiscount)})` : ""}` : `${formatINR(c.value)} off`;

export default function AdminCoupons() {
  const toast = useToast();
  const confirm = useConfirm();
  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(BLANK);
  const [saving, setSaving] = useState(false);

  const load = () => {
    setLoading(true);
    api.get("/coupons").then((res) => setCoupons(res.data?.coupons || [])).finally(() => setLoading(false));
  };

  useEffect(load, []);

  const setField = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const closeForm = () => { setShowForm(false); setEditingId(null); setForm(BLANK); };
  const startCreate = () => { setEditingId(null); setForm(BLANK); setShowForm(true); };
  const startEdit = (c) => {
    setEditingId(c._id);
    setForm({
      code: c.code,
      description: c.description || "",
      type: c.type,
      value: c.value ?? "",
      minOrderAmount: c.minOrderAmount ?? "",
      maxDiscount: c.maxDiscount ?? "",
      usageLimit: c.usageLimit ?? "",
      perUserLimit: c.perUserLimit ?? "",
      startsAt: toDate(c.startsAt),
      expiresAt: toDate(c.expiresAt),
      isActive: c.isActive,
    });
    setShowForm(true);
  };

  const save = async (e) => {
    e.preventDefault();
    if (!form.code.trim()) return toast.error("Coupon code is required");
    setSaving(true);
    try {
      if (editingId) await api.put(`/coupons/${editingId}`, form);
      else await api.post("/coupons", form);
      toast.success(editingId ? "Coupon updated" : "Coupon created");
      closeForm();
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (c) => {
    try {
      await api.put(`/coupons/${c._id}`, { isActive: !c.isActive });
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const remove = async (c) => {
    if (!(await confirm({ title: "Delete coupon?", message: `Coupon "${c.code}" will be permanently removed.`, confirmLabel: "Delete" }))) return;
    try {
      await api.delete(`/coupons/${c._id}`);
      toast.success("Coupon deleted");
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div>
      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <p className="eyebrow">Promotions</p>
          <h2 className="text-xl font-bold text-ink-900">Coupons</h2>
        </div>
        {!showForm && <button className="btn btn-sm" onClick={startCreate}>+ New coupon</button>}
      </div>

      {showForm && (
        <form className="card mb-6 space-y-4 p-5" onSubmit={save}>
          <h3 className="text-2xs font-bold uppercase tracking-wider text-ink-400">{editingId ? "Edit coupon" : "New coupon"}</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label htmlFor="code" className="label">Code</label><input id="code" className="input" value={form.code} onChange={(e) => setField("code", e.target.value.toUpperCase())} placeholder="NEXA15" /></div>
            <div><label htmlFor="description" className="label">Description</label><input id="description" className="input" value={form.description} onChange={(e) => setField("description", e.target.value)} placeholder="Festive 15% off" /></div>
            <div>
              <label htmlFor="type" className="label">Type</label>
              <select id="type" className="select" value={form.type} onChange={(e) => setField("type", e.target.value)}>
                <option value="percent">Percentage (%)</option>
                <option value="fixed">Fixed amount (₹)</option>
              </select>
            </div>
            <div><label htmlFor="value" className="label">{form.type === "percent" ? "Percent off" : "Amount off (₹)"}</label><input id="value" type="number" min="0" className="input" value={form.value} onChange={(e) => setField("value", e.target.value)} /></div>
            <div><label htmlFor="minOrderAmount" className="label">Minimum order (₹)</label><input id="minOrderAmount" type="number" min="0" placeholder="0" className="input" value={form.minOrderAmount} onChange={(e) => setField("minOrderAmount", e.target.value)} /></div>
            {form.type === "percent" && (
              <div><label htmlFor="maxDiscount" className="label">Max discount (₹, 0 = no cap)</label><input id="maxDiscount" type="number" min="0" placeholder="0" className="input" value={form.maxDiscount} onChange={(e) => setField("maxDiscount", e.target.value)} /></div>
            )}
            <div><label htmlFor="usageLimit" className="label">Total usage limit (blank = unlimited)</label><input id="usageLimit" type="number" min="0" className="input" value={form.usageLimit} onChange={(e) => setField("usageLimit", e.target.value)} /></div>
            <div><label htmlFor="perUserLimit" className="label">Per-user limit (blank = unlimited)</label><input id="perUserLimit" type="number" min="0" className="input" value={form.perUserLimit} onChange={(e) => setField("perUserLimit", e.target.value)} /></div>
            <div><label htmlFor="startsAt" className="label">Starts on (optional)</label><input id="startsAt" type="date" className="input" value={form.startsAt} onChange={(e) => setField("startsAt", e.target.value)} /></div>
            <div><label htmlFor="expiresAt" className="label">Expires on (optional)</label><input id="expiresAt" type="date" className="input" value={form.expiresAt} onChange={(e) => setField("expiresAt", e.target.value)} /></div>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-ink-700">
            <input type="checkbox" className="h-4 w-4 rounded border-ink-300 text-accent-500" checked={form.isActive} onChange={(e) => setField("isActive", e.target.checked)} />
            Active
          </label>
          <div className="flex flex-wrap gap-3">
            <button type="submit" className="btn" disabled={saving}>{saving ? "Saving..." : editingId ? "Save changes" : "Create coupon"}</button>
            <button type="button" className="btn btn-outline" onClick={closeForm} disabled={saving}>Cancel</button>
          </div>
        </form>
      )}

      {loading ? (
        <Loader />
      ) : coupons.length === 0 ? (
        <EmptyState title="No coupons yet" message="Create your first discount coupon to run a promotion." action={<button type="button" className="btn" onClick={startCreate}>New coupon</button>} />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Code</th><th>Discount</th><th>Min order</th><th>Used</th><th>Per user</th><th>Expires</th><th>Status</th><th className="text-right">Actions</th></tr>
            </thead>
            <tbody>
              {coupons.map((c) => (
                <tr key={c._id}>
                  <td>
                    <span className="whitespace-nowrap font-semibold text-ink-900">{c.code}</span>
                    {c.description && <div className="mt-0.5 max-w-[240px] text-xs text-ink-400">{c.description}</div>}
                  </td>
                  <td className="whitespace-nowrap">{discountText(c)}</td>
                  <td className="whitespace-nowrap">{c.minOrderAmount ? formatINR(c.minOrderAmount) : "—"}</td>
                  <td className="whitespace-nowrap">{c.usedCount}{c.usageLimit != null ? ` / ${c.usageLimit}` : ""}</td>
                  <td className="whitespace-nowrap">{c.perUserLimit ?? "∞"}</td>
                  <td className="whitespace-nowrap">{c.expiresAt ? formatDate(c.expiresAt) : "—"}</td>
                  <td><span className={`badge ${c.isActive ? "badge-success" : ""}`}>{c.isActive ? "Active" : "Off"}</span></td>
                  <td>
                    <div className="flex items-center justify-end gap-1 whitespace-nowrap">
                      <button type="button" className="rounded px-2.5 py-1 text-xs font-semibold text-ink-600 hover:bg-ink-100" onClick={() => toggleActive(c)}>{c.isActive ? "Disable" : "Enable"}</button>
                      <button type="button" className="rounded px-2.5 py-1 text-xs font-semibold text-accent-600 hover:bg-accent-50" onClick={() => startEdit(c)}>Edit</button>
                      <button type="button" className="rounded px-2.5 py-1 text-xs font-semibold text-danger hover:bg-danger-soft" onClick={() => remove(c)}>Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
