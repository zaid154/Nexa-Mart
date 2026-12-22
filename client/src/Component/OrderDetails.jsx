import { useEffect, useState } from "react";
import { useParams, useSearchParams, Link } from "react-router-dom";
import api from "../api/client.js";
import { useAuth } from "../context/auth.jsx";
import { useToast } from "../context/toast.jsx";
import { useConfirm } from "../context/confirm.jsx";
import TrackingHistory from "./trackingHistory.jsx";
import { payForOrder } from "../utils/payment.js";
import { formatINR, formatDate, formatDateTime, statusLabel, statusBadgeClass, orderActions } from "../utils/format.js";
import { onProductImageError, PRODUCT_IMAGE_PLACEHOLDER } from "../utils/productImage.js";

const STEPS = [
  ["pending", "Placed"],
  ["confirmed", "Confirmed"],
  ["processing", "Processing"],
  ["packed", "Packed"],
  ["shipped", "Shipped"],
  ["out_for_delivery", "Out for delivery"],
  ["delivered", "Delivered"],
];

const RETURN_NOTES = {
  return_requested: "Return request submitted and awaiting review.",
  return_approved: "Return approved. Pickup/refund processing is underway.",
  return_rejected: "Return request was rejected by the seller.",
  returned: "Order returned and stock restored.",
};

const safeUrl = (url) => {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch {
    return null;
  }
};

export default function OrderDetailsPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();

  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [liveTrack, setLiveTrack] = useState(null);
  const [trackingBusy, setTrackingBusy] = useState(false);
  const [showBanner, setShowBanner] = useState(params.get("placed") === "1");

  const checkLiveTracking = async () => {
    setTrackingBusy(true);
    try {
      const { data } = await api.get(`/orders/${id}/tracking`);
      setLiveTrack(data);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setTrackingBusy(false);
    }
  };

  const load = () =>
    api
      .get(`/orders/${id}`)
      .then((res) => setOrder(res.data?.order || res.data))
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));

  useEffect(() => {
    setLoading(true);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (!showBanner) return;
    const t = setTimeout(() => setShowBanner(false), 5000);
    return () => clearTimeout(t);
  }, [showBanner]);

  const cancel = async () => {
    if (!(await confirm({ title: "Cancel order?", message: "This action cannot be undone.", confirmLabel: "Cancel Order", cancelLabel: "Keep" }))) return;
    setBusy(true);
    try {
      const res = await api.put(`/orders/${order._id}/cancel`);
      setOrder(res.data?.order || res.data);
      toast.success("Order cancelled");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const payNow = async () => {
    setBusy(true);
    try {
      await payForOrder({
        order,
        user,
        address: order.shippingAddress,
        onSuccess: async () => { toast.success("Payment completed"); await load(); },
        onFailure: (err) => toast.error(err.message || "Payment verification failed"),
      });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <p className="py-12 text-center text-sm text-slate-500">Loading order...</p>;
  if (!order) {
    return (
      <div className="mx-auto my-12 max-w-md rounded border border-slate-200 bg-white p-8 text-center">
        <h2 className="text-base font-semibold text-slate-900">Order not found</h2>
        <Link to="/orders" className="btn btn-sm mt-4 inline-block">Back to orders</Link>
      </div>
    );
  }

  const addr = order.shippingAddress || {};
  const status = (order.status || "pending").toLowerCase();
  const isCancelled = status === "cancelled";
  const returnNote = RETURN_NOTES[status];
  const stepIdx = returnNote ? STEPS.length - 1 : Math.max(0, STEPS.findIndex(([k]) => k === status));
  const actions = orderActions(order);
  const s = order.shipment || {};
  const trackingUrl = safeUrl(s.trackingUrl);
  const firstItem = order.items?.[0];
  const firstProdId = firstItem?.productId || firstItem?.product?._id || firstItem?.product;

  return (
    <div className="space-y-4 pb-8">
      {showBanner && (
        <div className="flex items-center justify-between rounded border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
          <span className="font-semibold">Order placed successfully.</span>
          <button type="button" onClick={() => setShowBanner(false)} className="font-bold">✕</button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 rounded border border-slate-200 bg-white p-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-semibold text-slate-600">#{order._id?.slice(-8).toUpperCase()}</span>
            <span className={`badge ${statusBadgeClass(status)}`}>{statusLabel(status)}</span>
          </div>
          <p className="mt-1 text-xs text-slate-500">Placed on {formatDateTime(order.createdAt)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {actions.canPay && (
            <button type="button" onClick={payNow} disabled={busy} className="btn btn-sm">Pay Now · {formatINR(order.totalPrice)}</button>
          )}
          <Link to={`/orders/${order._id}/invoice`} className="btn btn-outline btn-sm">Invoice</Link>
          {!isCancelled && actions.canCancel && (
            <button type="button" onClick={cancel} disabled={busy} className="rounded border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50">Cancel Order</button>
          )}
        </div>
      </div>

      <section className="rounded border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-700">Order Tracking</h2>
          {s.estimatedDelivery && !isCancelled && status !== "delivered" && (
            <span className="text-xs text-slate-600">ETA: {formatDate(s.estimatedDelivery)}</span>
          )}
        </div>

        {returnNote && <p className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700">{returnNote}</p>}
        {isCancelled ? (
          <p className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">This order was cancelled.</p>
        ) : (
          <div className="overflow-x-auto pb-1">
            <div className="grid min-w-[520px] grid-cols-7 gap-2">
              {STEPS.map(([key, label], i) => {
                const done = stepIdx > i || (stepIdx === i && status === "delivered");
                const current = stepIdx === i && status !== "delivered";
                return (
                  <div key={key} className="flex flex-col items-center text-center">
                    <div className={`mb-1.5 h-6 w-6 rounded-full border text-[11px] font-semibold leading-[22px] ${done ? "border-emerald-600 bg-emerald-600 text-white" : current ? "border-slate-900 bg-white text-slate-900" : "border-slate-300 bg-white text-slate-400"}`}>
                      {done ? "✓" : i + 1}
                    </div>
                    <span className={`text-[11px] ${done || current ? "font-semibold text-slate-900" : "text-slate-400"}`}>{label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {(s.courierName || s.trackingNumber || trackingUrl) && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-slate-200 bg-slate-50 p-3.5 text-xs">
            <div className="space-y-1">
              {s.courierName && <p>Courier: <strong className="text-slate-900">{s.courierName}</strong></p>}
              {s.trackingNumber && (
                <p className="flex flex-wrap items-center gap-2">
                  <span>AWB:</span>
                  <code className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px]">{s.trackingNumber}</code>
                  <button type="button" className="font-medium text-slate-900 hover:underline" onClick={() => { navigator.clipboard?.writeText(s.trackingNumber); toast.success("Copied"); }}>Copy</button>
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {s.trackingNumber && (
                <button type="button" onClick={checkLiveTracking} disabled={trackingBusy} className="btn btn-outline btn-sm">
                  {trackingBusy ? "Checking..." : "Live Status"}
                </button>
              )}
              {trackingUrl && (
                <a href={trackingUrl} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm">Track Package →</a>
              )}
            </div>
          </div>
        )}

        {liveTrack && (
          <div className="rounded border border-slate-200 bg-white p-3.5 text-xs">
            {!liveTrack.live ? (
              <p className="text-slate-600">{liveTrack.reason || "Live tracking unavailable"} — showing store timeline below.</p>
            ) : liveTrack.events?.length ? (
              <ul className="space-y-1.5">
                {liveTrack.carrierStatus && <li className="font-semibold text-slate-900">Current: {liveTrack.carrierStatus}</li>}
                {liveTrack.events.map((ev, idx) => (
                  <li key={idx} className="flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-1.5 text-slate-600">
                    <span><strong className="text-slate-800">{ev.status}</strong>{ev.location ? ` · ${ev.location}` : ""}</span>
                    <span className="text-slate-400">{ev.date}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-slate-600">No courier scans reported yet for this AWB.</p>
            )}
          </div>
        )}

        {status === "delivered" && firstProdId && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
            <span className="text-slate-700">Delivered — eligible for verified review.</span>
            <Link to={`/products/${firstProdId}#reviews`} className="font-semibold text-slate-900 hover:underline">Rate &amp; Review →</Link>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <div className="divide-y divide-slate-100 rounded border border-slate-200 bg-white">
            <h3 className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-700">Items ({order.items?.length || 0})</h3>
            {(order.items || []).map((item, i) => {
              const p = item.product && typeof item.product === "object" ? item.product : null;
              const pid = item.productId || p?._id || item.product;
              return (
                <div key={pid || i} className="flex items-center gap-3 p-4 text-xs">
                  <img src={item.image || p?.images?.[0]?.url || p?.images?.[0] || PRODUCT_IMAGE_PLACEHOLDER} alt={item.name} onError={onProductImageError} className="h-14 w-14 rounded border border-slate-200 object-contain p-1" />
                  <div className="min-w-0 flex-1">
                    <Link to={pid ? `/products/${pid}` : "#"} className="block truncate font-medium text-slate-900 hover:underline">{item.name || p?.name}</Link>
                    <p className="text-slate-500">Qty {item.quantity} × {formatINR(item.price)}</p>
                  </div>
                  <span className="font-semibold text-slate-900">{formatINR(item.price * item.quantity)}</span>
                </div>
              );
            })}
          </div>

          <div className="rounded border border-slate-200 bg-white p-4">
            <h3 className="mb-3 border-b border-slate-100 pb-2 text-xs font-semibold uppercase tracking-wide text-slate-700">Activity Timeline</h3>
            <TrackingHistory history={order.trackingHistory || []} />
          </div>
        </div>

        <div className="space-y-4 lg:col-span-5">
          <div className="rounded border border-slate-200 bg-white p-4 text-xs">
            <h3 className="mb-2 border-b border-slate-100 pb-2 font-semibold uppercase tracking-wide text-slate-700">Delivery Address</h3>
            <p className="font-semibold text-slate-900">{addr.fullName || addr.name || order.user?.name || "Recipient"}</p>
            <p className="mt-1 text-slate-600">{addr.line1}{addr.line2 ? `, ${addr.line2}` : ""}</p>
            <p className="text-slate-600">{addr.city}, {addr.state} - {addr.postalCode}</p>
            <p className="mt-1 text-slate-500">{addr.phone || "N/A"}</p>
          </div>

          <dl className="space-y-2 rounded border border-slate-200 bg-white p-4 text-xs">
            <h3 className="mb-2 border-b border-slate-100 pb-2 font-semibold uppercase tracking-wide text-slate-700">Payment Summary</h3>
            <div className="flex justify-between text-slate-600"><dt>Method</dt><dd className="uppercase font-medium">{order.paymentMethod || "COD"}</dd></div>
            <div className="flex justify-between text-slate-600"><dt>Status</dt><dd className={order.isPaid ? "font-semibold text-emerald-700" : "font-semibold text-amber-700"}>{order.isPaid ? "Paid" : "Pending"}</dd></div>
            <div className="flex justify-between text-slate-600"><dt>Subtotal</dt><dd>{formatINR(order.itemsPrice || order.subtotal || 0)}</dd></div>
            {(order.discountPrice > 0 || order.discount > 0) && (
              <div className="flex justify-between text-emerald-700"><dt>Discount{order.couponCode ? ` (${order.couponCode})` : ""}</dt><dd>−{formatINR(order.discountPrice || order.discount || 0)}</dd></div>
            )}
            <div className="flex justify-between text-slate-600"><dt>Shipping</dt><dd>{order.shippingPrice === 0 || order.shippingFee === 0 ? "FREE" : formatINR(order.shippingPrice || order.shippingFee || 0)}</dd></div>
            <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-900"><dt>Total</dt><dd>{formatINR(order.totalPrice || order.totalAmount || 0)}</dd></div>
          </dl>
        </div>
      </div>
    </div>
  );
}
