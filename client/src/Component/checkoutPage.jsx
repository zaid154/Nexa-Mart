import { useRef, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import api from "../api/apiClient.js";
import { useCart } from "../context/cartContext.jsx";
import { useAuth } from "../context/authContext.jsx";
import { useToast } from "../context/toastContext.jsx";
import { useCommerce } from "../context/settingsContext.jsx";
import { formatINR } from "../utils/formatUtils.js";
import { payForOrder } from "../utils/paymentUtils.js";
import { onProductImageError, PRODUCT_IMAGE_PLACEHOLDER } from "../utils/productImageUtils.js";
import { EMPTY_ADDRESS, validateAddress } from "../utils/addressUtils.js";
import AddressForm from "./addressForm.jsx";

const LABELS = ["Home", "Work", "Other"];
const newKey = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `ord-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

const readAddresses = (user) =>
  user?.addresses?.length ? user.addresses : user?.address?.line1 ? [{ ...user.address, isDefault: true, label: user.address.label || "Home" }] : [];

const cleanAddr = (a, fallbackName = "") => ({
  ...(a?._id ? { _id: String(a._id) } : {}),
  label: a?.label || "Home",
  fullName: String(a?.fullName || fallbackName).trim(),
  phone: String(a?.phone || "").trim(),
  line1: String(a?.line1 || "").trim(),
  line2: String(a?.line2 || "").trim(),
  city: String(a?.city || "").trim(),
  state: String(a?.state || "").trim(),
  postalCode: String(a?.postalCode || "").trim(),
  country: String(a?.country || "India").trim() || "India",
  isDefault: Boolean(a?.isDefault),
});

export default function CheckoutPage() {
  const { cart, refresh, appliedCoupon, applyCoupon, removeCoupon } = useCart();
  const { user, updateUser } = useAuth();
  const commerce = useCommerce();
  const navigate = useNavigate();
  const toast = useToast();

  // Stable key per checkout attempt prevents duplicate orders on retry/double-click.
  const idempotencyKey = useRef(newKey());
  const saved = readAddresses(user);
  const initialIdx = saved.length ? Math.max(0, saved.findIndex((a) => a.isDefault)) : -1;

  const [selectedIdx, setSelectedIdx] = useState(initialIdx);
  const [address, setAddress] = useState(() => {
    if (initialIdx >= 0) return { ...EMPTY_ADDRESS, ...saved[initialIdx] };
    try {
      const local = JSON.parse(localStorage.getItem("nexamart_shipping_address") || "null");
      if (local?.line1) return { ...EMPTY_ADDRESS, ...local };
    } catch {}
    return { ...EMPTY_ADDRESS, fullName: user?.name || "", label: "Home", isDefault: true };
  });
  const [editing, setEditing] = useState(() => Object.keys(validateAddress(address)).length > 0);
  const [editIdx, setEditIdx] = useState(null);
  const [errors, setErrors] = useState({});
  const [saveToAccount, setSaveToAccount] = useState(true);
  const [savingAddr, setSavingAddr] = useState(false);

  const [paymentMethod, setPaymentMethod] = useState("razorpay");
  const [submitting, setSubmitting] = useState(false);
  const [couponInput, setCouponInput] = useState("");
  const [couponError, setCouponError] = useState("");
  const [applyingCoupon, setApplyingCoupon] = useState(false);

  const threshold = commerce.freeShippingThreshold ?? 5000;
  const fee = commerce.shippingFee ?? 99;
  const subtotal = cart?.subtotal || 0;
  const discount = Math.min(appliedCoupon?.discount || 0, subtotal);
  const net = Math.max(0, subtotal - discount);
  const shipping = net >= threshold || subtotal === 0 ? 0 : fee;
  const total = net + shipping;

  const mrpTotal = (cart?.items || []).reduce((s, i) => s + (i.product?.mrp || i.unitPrice || 0) * i.quantity, 0);
  const productDiscount = Math.max(0, mrpTotal - subtotal);

  const saveAddress = async () => {
    const found = validateAddress(address);
    if (Object.keys(found).length) { setErrors(found); return toast.error("Fix highlighted address fields"); }

    const clean = cleanAddr(address, user?.name);
    setAddress(clean);
    setErrors({});
    try { localStorage.setItem("nexamart_shipping_address", JSON.stringify(clean)); } catch {}

    if (saveToAccount && user && (editIdx !== null || saved.length < 10)) {
      setSavingAddr(true);
      try {
        let next;
        let nextIdx;
        if (editIdx !== null) {
          next = saved.map((a, i) => (i === editIdx ? clean : cleanAddr(a, user?.name)));
          nextIdx = editIdx;
        } else {
          const entry = { ...clean, isDefault: saved.length === 0 || clean.isDefault };
          const base = entry.isDefault ? saved.map((a) => ({ ...cleanAddr(a, user?.name), isDefault: false })) : saved.map((a) => cleanAddr(a, user?.name));
          next = [...base, entry];
          nextIdx = next.length - 1;
        }
        if (!next.some((a) => a.isDefault)) next[0].isDefault = true;
        const { data } = await api.put("/auth/profile", { addresses: next, address: next.find((a) => a.isDefault) });
        updateUser(data.user);
        setSelectedIdx(nextIdx);
        toast.success("Address saved");
      } catch (err) {
        toast.error(err.message);
      } finally {
        setSavingAddr(false);
      }
    }

    setEditing(false);
    setEditIdx(null);
  };

  const handleApplyCoupon = async (e) => {
    e.preventDefault();
    setCouponError("");
    setApplyingCoupon(true);
    try {
      const res = await applyCoupon(couponInput);
      setCouponInput("");
      toast.success(res.message || `Coupon ${res.code} applied`);
    } catch (err) {
      setCouponError(err.message);
    } finally {
      setApplyingCoupon(false);
    }
  };

  const placeOrder = async () => {
    const active = !editing && selectedIdx >= 0 && saved[selectedIdx] ? saved[selectedIdx] : address;
    const found = validateAddress(active);
    if (Object.keys(found).length) { setErrors(found); setEditing(true); return toast.error("Enter a valid delivery address"); }

    setSubmitting(true);
    try {
      const { data } = await api.post("/orders", {
        shippingAddress: cleanAddr(active, user?.name),
        paymentMethod,
        couponCode: appliedCoupon?.code || undefined,
        idempotencyKey: idempotencyKey.current,
      });
      const order = data.order || data;
      idempotencyKey.current = newKey();
      removeCoupon();

      if (paymentMethod === "cod") {
        await refresh();
        toast.success("Order placed");
        return navigate(`/orders/${order._id}?placed=1`);
      }

      await payForOrder({
        order,
        user,
        address: active,
        onSuccess: async () => { await refresh(); toast.success("Payment completed"); navigate(`/orders/${order._id}?placed=1`); },
        onFailure: (err) => { refresh(); toast.error(err.message || "Payment failed"); navigate(`/orders/${order._id}`); },
        onDismiss: () => { refresh(); toast.info("Order saved in My Orders"); navigate(`/orders/${order._id}`); },
      });
    } catch (err) {
      toast.error(err.message || "Failed to place order");
    } finally {
      setSubmitting(false);
    }
  };

  if (!cart?.items?.length) {
    return (
      <div className="mx-auto my-12 max-w-md rounded border border-slate-200 bg-white p-8 text-center">
        <h2 className="text-base font-semibold text-slate-900">Your cart is empty</h2>
        <button type="button" onClick={() => navigate("/products")} className="btn btn-sm mt-4">Browse catalog</button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 items-start gap-5 pb-10 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-8">
        <section className="rounded border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-700">1. Delivery Address</h2>
            {!editing && (
              <button
                type="button"
                className="text-xs font-semibold text-slate-900 hover:underline"
                onClick={() => {
                  setEditIdx(null);
                  setErrors({});
                  setAddress({ ...EMPTY_ADDRESS, fullName: user?.name || "", label: "Home", isDefault: saved.length === 0 });
                  setEditing(true);
                }}
              >
                + Add new
              </button>
            )}
          </div>

          <div className="p-4">
            {editing ? (
              <div className="space-y-3">
                <div className="flex gap-1.5">
                  {LABELS.map((lbl) => (
                    <button
                      key={lbl}
                      type="button"
                      onClick={() => setAddress((p) => ({ ...p, label: lbl }))}
                      className={`rounded border px-2.5 py-0.5 text-xs ${(address.label || "Home") === lbl ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 text-slate-600"}`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <AddressForm value={address} onChange={(n) => { setAddress(n); setErrors({}); }} errors={errors} disabled={savingAddr} />
                {user && (
                  <label className="flex items-center gap-2 text-xs text-slate-700">
                    <input type="checkbox" checked={saveToAccount} onChange={(e) => setSaveToAccount(e.target.checked)} />
                    Save to my account
                  </label>
                )}
                <div className="flex gap-2">
                  <button type="button" onClick={saveAddress} disabled={savingAddr} className="btn btn-sm">{savingAddr ? "Saving..." : "Use this address"}</button>
                  {saved.length > 0 && (
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => { setEditing(false); setEditIdx(null); setErrors({}); }}>Cancel</button>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {saved.map((a, i) => (
                  <label key={a._id || i} className={`flex cursor-pointer items-start gap-3 rounded border p-3 text-xs ${i === selectedIdx ? "border-slate-900 bg-slate-50" : "border-slate-200"}`}>
                    <input type="radio" name="savedAddress" checked={i === selectedIdx} onChange={() => { setSelectedIdx(i); setAddress({ ...EMPTY_ADDRESS, ...a }); }} className="mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900">{a.fullName}</span>
                        <span className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px] uppercase text-slate-600">{a.label || "Home"}</span>
                        <span className="text-slate-600">{a.phone}</span>
                      </div>
                      <p className="mt-1 text-slate-600">{a.line1}{a.line2 ? `, ${a.line2}` : ""}, {a.city}, {a.state} - {a.postalCode}</p>
                    </div>
                    <button type="button" className="font-medium text-slate-900 hover:underline" onClick={(e) => { e.preventDefault(); setEditIdx(i); setAddress({ ...EMPTY_ADDRESS, ...a }); setErrors({}); setEditing(true); }}>
                      Edit
                    </button>
                  </label>
                ))}
                {!saved.length && (
                  <div className="flex items-start justify-between gap-3 rounded border border-slate-900 bg-slate-50 p-3 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">{address.fullName} · {address.phone}</p>
                      <p className="mt-1 text-slate-600">{address.line1}{address.line2 ? `, ${address.line2}` : ""}, {address.city}, {address.state} - {address.postalCode}</p>
                    </div>
                    <button type="button" className="font-medium text-slate-900 hover:underline" onClick={() => setEditing(true)}>Edit</button>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        <section className="rounded border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-700">2. Order Summary ({cart.items.length})</h2>
            <Link to="/cart" className="text-xs font-medium text-slate-700 hover:underline">Edit cart</Link>
          </div>
          <div className="divide-y divide-slate-100">
            {cart.items.map((item, i) => {
              const p = item.product || {};
              return (
                <div key={p._id || i} className="flex items-center gap-3 p-3.5 text-xs">
                  <img src={p.images?.[0] || PRODUCT_IMAGE_PLACEHOLDER} alt={p.name} onError={onProductImageError} className="h-12 w-12 rounded border border-slate-200 object-contain p-1" />
                  <div className="min-w-0 flex-1">
                    <Link to={`/products/${p._id}`} className="block truncate font-medium text-slate-900 hover:underline">{p.name}</Link>
                    <p className="text-slate-500">Qty {item.quantity} × {formatINR(item.unitPrice || p.price)}</p>
                  </div>
                  <span className="font-semibold text-slate-900">{formatINR((item.unitPrice || p.price) * item.quantity)}</span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="rounded border border-slate-200 bg-white">
          <h2 className="border-b border-slate-200 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-700">3. Payment</h2>
          <div className="divide-y divide-slate-100 px-4">
            <label className="flex cursor-pointer items-start gap-3 py-3 text-xs">
              <input type="radio" name="paymentMethod" value="razorpay" checked={paymentMethod === "razorpay"} onChange={() => setPaymentMethod("razorpay")} className="mt-0.5" />
              <div>
                <p className="font-semibold text-slate-900">Online Payment (Razorpay)</p>
                <p className="text-slate-500">UPI, Cards, Net Banking &amp; Wallets</p>
              </div>
            </label>
            <label className="flex cursor-pointer items-start gap-3 py-3 text-xs">
              <input type="radio" name="paymentMethod" value="cod" checked={paymentMethod === "cod"} onChange={() => setPaymentMethod("cod")} className="mt-0.5" />
              <div>
                <p className="font-semibold text-slate-900">Cash on Delivery</p>
                <p className="text-slate-500">Pay at your doorstep upon delivery</p>
              </div>
            </label>
          </div>
        </section>
      </div>

      <aside className="rounded border border-slate-200 bg-white p-4 space-y-4 lg:sticky lg:top-4 lg:col-span-4">
        <h2 className="border-b border-slate-200 pb-2 text-xs font-semibold uppercase tracking-wide text-slate-700">Price Details</h2>
        <dl className="space-y-2 text-xs">
          <div className="flex justify-between text-slate-600"><dt>MRP ({cart.items.length})</dt><dd>{formatINR(mrpTotal > subtotal ? mrpTotal : subtotal)}</dd></div>
          {productDiscount > 0 && <div className="flex justify-between text-emerald-700"><dt>Discount</dt><dd>− {formatINR(productDiscount)}</dd></div>}
          {discount > 0 && <div className="flex justify-between text-emerald-700"><dt>Coupon ({appliedCoupon.code})</dt><dd>− {formatINR(discount)}</dd></div>}
          <div className="flex justify-between text-slate-600"><dt>Delivery</dt><dd>{shipping === 0 ? "FREE" : formatINR(shipping)}</dd></div>
          <div className="flex justify-between border-t border-slate-200 pt-2.5 text-sm font-bold text-slate-900"><dt>Total</dt><dd>{formatINR(total)}</dd></div>
        </dl>

        <div className="border-t border-slate-100 pt-3">
          {appliedCoupon ? (
            <div className="flex items-center justify-between rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs">
              <span className="font-semibold text-emerald-800">{appliedCoupon.code} (−{formatINR(discount)})</span>
              <button type="button" onClick={() => { removeCoupon(); setCouponError(""); }} className="font-medium text-red-600 hover:underline">Remove</button>
            </div>
          ) : (
            <form onSubmit={handleApplyCoupon} className="space-y-1.5">
              <div className="flex gap-2">
                <input className="min-w-0 flex-1 rounded border border-slate-300 px-2.5 py-1.5 text-xs uppercase focus:border-slate-900 focus:outline-none" value={couponInput} onChange={(e) => { setCouponInput(e.target.value.toUpperCase()); setCouponError(""); }} placeholder="Coupon code" />
                <button type="submit" disabled={applyingCoupon || !couponInput.trim()} className="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50">{applyingCoupon ? "..." : "Apply"}</button>
              </div>
              {couponError && <p className="text-[11px] text-red-600">{couponError}</p>}
            </form>
          )}
        </div>

        <button type="button" onClick={placeOrder} disabled={submitting} className="w-full rounded bg-slate-900 py-2.5 text-xs font-semibold uppercase tracking-wide text-white hover:bg-slate-800 disabled:opacity-50">
          {submitting ? "Processing..." : paymentMethod === "cod" ? `Place Order · ${formatINR(total)}` : `Pay · ${formatINR(total)}`}
        </button>
      </aside>
    </div>
  );
}
