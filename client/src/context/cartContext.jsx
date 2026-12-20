import { createContext, useContext, useEffect, useState, useCallback, useMemo } from "react";
import api from "../api/apiClient.js";
import { useAuth } from "./authContext.jsx";

const CartContext = createContext(null);
export const useCart = () => useContext(CartContext);
export const useCartDrawer = () => {
  const { openDrawer, closeDrawer } = useCart() || {};
  return { open: openDrawer || (() => {}), close: closeDrawer || (() => {}) };
};
export const useCartDrawerOpen = () => Boolean(useCart()?.isDrawerOpen);

const storeCoupon = (key, value) => {
  if (!key) return;
  try {
    value ? sessionStorage.setItem(key, JSON.stringify(value)) : sessionStorage.removeItem(key);
  } catch {}
};

export const CartProvider = ({ children }) => {
  const { user } = useAuth();
  const [cart, setCart] = useState({ items: [], subtotal: 0, count: 0 });
  const [wishlist, setWishlist] = useState([]);
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [loading, setLoading] = useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const couponKey = user?._id ? `nexamart_coupon_${user._id}` : null;
  const openDrawer = useCallback(() => setIsDrawerOpen(true), []);
  const closeDrawer = useCallback(() => setIsDrawerOpen(false), []);

  useEffect(() => {
    if (!couponKey) return setAppliedCoupon(null);
    try { setAppliedCoupon(JSON.parse(sessionStorage.getItem(couponKey) || "null")); } catch { setAppliedCoupon(null); }
  }, [couponKey]);

  const removeCoupon = useCallback(() => {
    setAppliedCoupon(null);
    storeCoupon(couponKey, null);
  }, [couponKey]);

  const applyCoupon = useCallback(async (rawCode) => {
    const code = String(rawCode || "").trim().toUpperCase();
    if (!code) throw new Error("Please enter a coupon code");
    const { data } = await api.post("/coupons/validate", { code });
    const next = { code: data.code, type: data.type, value: data.value, discount: Number(data.discount) || 0, message: data.message };
    setAppliedCoupon(next);
    storeCoupon(couponKey, next);
    return next;
  }, [couponKey]);

  const refresh = useCallback(async () => {
    if (!user) { setCart({ items: [], subtotal: 0, count: 0 }); setWishlist([]); return; }
    setLoading(true);
    try {
      const [c, w] = await Promise.all([api.get("/cart"), api.get("/wishlist")]);
      setCart(c.data);
      setWishlist(w.data?.wishlist || []);
    } catch {} finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { refresh(); }, [refresh]);

  useEffect(() => {
    if (!user || !appliedCoupon?.code) return;
    if ((cart?.subtotal || 0) <= 0) return removeCoupon();
    let cancelled = false;
    api
      .post("/coupons/validate", { code: appliedCoupon.code })
      .then(({ data }) => {
        if (cancelled) return;
        const discount = Number(data.discount) || 0;
        if (discount !== appliedCoupon.discount) {
          const next = { ...appliedCoupon, discount, message: data.message };
          setAppliedCoupon(next);
          storeCoupon(couponKey, next);
        }
      })
      .catch(() => { if (!cancelled) removeCoupon(); });
    return () => { cancelled = true; };
  }, [user, cart?.subtotal, appliedCoupon?.code, appliedCoupon?.discount, couponKey, removeCoupon]);

  const addToCart = async (productId, quantity = 1) => setCart((await api.post("/cart", { productId, quantity })).data);
  const updateCartItem = async (productId, quantity) => setCart((await api.put(`/cart/${productId}`, { quantity })).data);
  const removeFromCart = async (productId) => setCart((await api.delete(`/cart/${productId}`)).data);
  const clearCart = async () => { setCart((await api.delete("/cart")).data); removeCoupon(); };
  const addToWishlist = async (productId) => setWishlist((await api.post("/wishlist", { productId })).data?.wishlist || []);
  const removeFromWishlist = async (productId) => setWishlist((await api.delete(`/wishlist/${productId}`)).data?.wishlist || []);
  const inWishlist = useCallback((id) => wishlist.some((i) => (i._id || i) === id), [wishlist]);

  const value = useMemo(
    () => ({ cart, wishlist, appliedCoupon, applyCoupon, removeCoupon, loading, refresh, addToCart, updateCartItem, removeFromCart, clearCart, addToWishlist, removeFromWishlist, inWishlist, isDrawerOpen, openDrawer, closeDrawer }),
    [cart, wishlist, appliedCoupon, applyCoupon, removeCoupon, loading, refresh, inWishlist, isDrawerOpen, openDrawer, closeDrawer]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
};
