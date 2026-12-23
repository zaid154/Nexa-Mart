import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import api from "../../api/client.js";
import Loader from "../loader.jsx";
import { useToast } from "../../context/toast.jsx";
import TrackingHistory from "../trackingHistory.jsx";
import {
  formatINR,
  formatDateTime,
  statusLabel,
  statusBadgeClass,
  paymentMethodLabel,
  ADMIN_FORWARD_STATUSES,
} from "../../utils/format.js";

const EMPTY_SHIP = { courierName: "", trackingNumber: "", trackingUrl: "", estimatedDelivery: "" };

export default function AdminOrderDetail() {
  const { id } = useParams();
  const toast = useToast();

  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [savingShip, setSavingShip] = useState(false);
  const [newStatus, setNewStatus] = useState("");
  const [statusNote, setStatusNote] = useState("");
  const [adminNote, setAdminNote] = useState("");
  const [ship, setShip] = useState(EMPTY_SHIP);

  const load = () => {
    setLoading(true);
    api
      .get(`/admin/orders/${id}`)
      .then((res) => {
        const o = res.data.order;
        const s = o.shipment || {};
        setOrder(o);
        setShip({
          courierName: s.courierName || "",
          trackingNumber: s.trackingNumber || "",
          trackingUrl: s.trackingUrl || "",
          estimatedDelivery: s.estimatedDelivery ? new Date(s.estimatedDelivery).toISOString().slice(0, 10) : "",
        });
      })
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (loading) return <Loader full />;
  if (!order) {
    return (
      <div className="card mx-auto flex max-w-md flex-col items-center gap-2 px-8 py-14 text-center">
        <span className="eyebrow">Admin · Order</span>
        <p className="text-lg font-semibold text-ink-900">Order not found.</p>
      </div>
    );
  }

  const run = async (req, msg, onDone) => {
    try {
      await req();
      toast.success(msg);
      onDone?.();
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const shipPayload = () => {
    const p = {
      courierName: ship.courierName.trim(),
      trackingNumber: ship.trackingNumber.trim(),
      trackingUrl: ship.trackingUrl.trim(),
    };
    if (ship.estimatedDelivery) p.estimatedDelivery = ship.estimatedDelivery;
    return p;
  };

  const updateStatus = () => {
    if (!newStatus) return;
    const body = { status: newStatus, note: statusNote };
    if (newStatus === "shipped" || newStatus === "out_for_delivery") {
      const s = shipPayload();
      if (s.courierName || s.trackingNumber || s.trackingUrl || s.estimatedDelivery) body.shipment = s;
    }
    run(() => api.put(`/admin/orders/${order._id}/status`, body), "Status updated", () => {
      setNewStatus("");
      setStatusNote("");
    });
  };

  const saveShip = async () => {
    setSavingShip(true);
    try {
      await api.put(`/admin/orders/${order._id}/shipment`, shipPayload());
      toast.success("Courier tracking updated");
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingShip(false);
    }
  };

  const a = order.shippingAddress || {};

  return (
    <div>
      <Link to="/admin/orders" className="mb-5 inline-flex items-center gap-1 text-sm font-medium text-ink-500 hover:text-accent-600">
        ← All orders
      </Link>

      <header className="mb-6 border-b border-ink-100 pb-5">
        <span className="eyebrow">Admin · Order</span>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h1 className="text-2xl font-bold sm:text-3xl">#{order._id.slice(-8).toUpperCase()}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`badge ${order.isPaid ? "badge-success" : "badge-warning"}`}>{order.isPaid ? "Paid" : "Unpaid"}</span>
            <span className={`badge ${statusBadgeClass(order.status)}`}>{statusLabel(order.status)}</span>
            <Link to={`/orders/${order._id}/invoice`} className="btn btn-outline btn-sm" target="_blank">Invoice</Link>
          </div>
        </div>
      </header>

      <div className="grid items-start gap-5 lg:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          <div className="card p-5">
            <h3 className="mb-2 text-2xs font-bold uppercase tracking-wider text-ink-400">Customer</h3>
            <p className="font-medium text-ink-900">{order.user?.name} · {order.user?.email}</p>
            <p className="mt-1 text-sm text-ink-500">Payment: {paymentMethodLabel(order.paymentMethod)}</p>
          </div>

          <div className="card">
            <div className="border-b border-ink-100 px-5 py-3.5">
              <h3 className="text-2xs font-bold uppercase tracking-wider text-ink-400">Items</h3>
            </div>
            <div className="divide-y divide-ink-100">
              {order.items.map((it) => (
                <div key={it.product} className="flex items-center justify-between gap-4 px-5 py-3.5">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink-900">{it.name}</p>
                    <p className="text-xs text-ink-400">Qty {it.quantity}</p>
                  </div>
                  <span className="price shrink-0">{formatINR(it.price * it.quantity)}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="card p-5">
            <h3 className="mb-4 text-2xs font-bold uppercase tracking-wider text-ink-400">Timeline</h3>
            <TrackingHistory history={order.trackingHistory || []} />
          </div>

          {order.adminNotes?.length > 0 && (
            <div className="card p-5">
              <h3 className="mb-3 text-2xs font-bold uppercase tracking-wider text-ink-400">Admin Notes</h3>
              <div className="space-y-3">
                {order.adminNotes.map((n) => (
                  <div key={n._id} className="border-l-2 border-ink-100 pl-3">
                    <p className="text-xs"><strong className="text-ink-900">{n.author?.name || "Admin"}</strong> <span className="text-ink-400">{formatDateTime(n.createdAt)}</span></p>
                    <p className="mt-0.5 text-sm text-ink-600">{n.note}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="card p-5">
            <h3 className="mb-3 text-2xs font-bold uppercase tracking-wider text-ink-400">Summary</h3>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-ink-500">Items</dt><dd className="price">{formatINR(order.itemsPrice)}</dd></div>
              {order.discountPrice > 0 && (
                <div className="flex justify-between"><dt className="text-ink-500">Discount ({order.couponCode})</dt><dd className="font-semibold text-success">−{formatINR(order.discountPrice)}</dd></div>
              )}
              <div className="flex justify-between">
                <dt className="text-ink-500">Shipping</dt>
                <dd className={order.shippingPrice === 0 ? "font-semibold text-success" : "price"}>{order.shippingPrice === 0 ? "Free" : formatINR(order.shippingPrice)}</dd>
              </div>
              <div className="flex justify-between"><dt className="text-ink-500">Tax</dt><dd className="price">{formatINR(order.taxPrice)}</dd></div>
              <div className="flex justify-between border-t border-dashed border-ink-200 pt-2.5">
                <dt className="text-base font-bold text-ink-900">Total</dt>
                <dd className="price text-lg">{formatINR(order.totalPrice)}</dd>
              </div>
            </dl>
            <button className="btn btn-outline mt-4 w-full" onClick={() => run(() => api.put(`/admin/orders/${order._id}/payment`, { isPaid: !order.isPaid }), "Payment status updated")}>
              {order.isPaid ? "Mark as Unpaid" : "Mark as Paid"}
            </button>
          </div>

          <div className="card space-y-3 p-5">
            <h3 className="text-2xs font-bold uppercase tracking-wider text-ink-400">Update Status</h3>
            <select className="select" value={newStatus} onChange={(e) => setNewStatus(e.target.value)}>
              <option value="">Select next status...</option>
              {ADMIN_FORWARD_STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
              {order.status === "return_approved" && <option value="returned">Returned</option>}
            </select>
            <input className="input" placeholder="Note (optional)" value={statusNote} onChange={(e) => setStatusNote(e.target.value)} />
            <button className="btn w-full" onClick={updateStatus} disabled={!newStatus}>Update status</button>
          </div>

          <div className="card space-y-3 p-5">
            <h3 className="text-2xs font-bold uppercase tracking-wider text-ink-400">Courier Tracking</h3>
            <div><label className="label">Courier Partner</label><input className="input" placeholder="e.g. Delhivery, BlueDart" value={ship.courierName} onChange={(e) => setShip((s) => ({ ...s, courierName: e.target.value }))} /></div>
            <div><label className="label">Tracking Number / AWB</label><input className="input" placeholder="AWB123456789" value={ship.trackingNumber} onChange={(e) => setShip((s) => ({ ...s, trackingNumber: e.target.value }))} /></div>
            <div><label className="label">Tracking URL (optional)</label><input className="input" type="url" placeholder="https://track.courier.com/..." value={ship.trackingUrl} onChange={(e) => setShip((s) => ({ ...s, trackingUrl: e.target.value }))} /></div>
            <div><label className="label">Estimated Delivery (optional)</label><input className="input" type="date" value={ship.estimatedDelivery} onChange={(e) => setShip((s) => ({ ...s, estimatedDelivery: e.target.value }))} /></div>
            <button className="btn btn-outline w-full" onClick={saveShip} disabled={savingShip}>{savingShip ? "Saving..." : "Save tracking details"}</button>
          </div>

          <div className="card space-y-3 p-5">
            <h3 className="text-2xs font-bold uppercase tracking-wider text-ink-400">Add Note</h3>
            <textarea className="textarea" value={adminNote} onChange={(e) => setAdminNote(e.target.value)} placeholder="Internal note..." />
            <button className="btn w-full" onClick={() => adminNote.trim() && run(() => api.post(`/admin/orders/${order._id}/notes`, { note: adminNote }), "Note added", () => setAdminNote(""))}>Add note</button>
          </div>

          <div className="card p-5">
            <h3 className="mb-2 text-2xs font-bold uppercase tracking-wider text-ink-400">Ship to</h3>
            <address className="text-sm not-italic leading-relaxed text-ink-600">
              <strong className="text-ink-900">{a.fullName}</strong><br />
              {a.line1}{a.line2 ? `, ${a.line2}` : ""}<br />
              {a.city}, {a.state} {a.postalCode}<br />
              {a.country} · {a.phone}
            </address>
          </div>
        </div>
      </div>
    </div>
  );
}
