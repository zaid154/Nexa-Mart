import { lazy, Suspense } from "react";
import { Routes, Route, useLocation } from "react-router-dom";
import Navbar from "./Component/navbar.jsx";
import Footer from "./Component/footer.jsx";
import Loader from "./Component/loader.jsx";
import { ProtectedRoute, AdminRoute } from "./Component/protectedRoute.jsx";
import MobileBottomNav from "./Component/mobileBottomNav.jsx";

const AUTH_PATHS = new Set(["/login", "/register", "/verify-otp", "/forgot-password", "/reset-password"]);

// Lazy-loaded pages
const HomePage = lazy(() => import("./Component/Home.jsx"));
const CatalogPage = lazy(() => import("./Component/Catalog.jsx"));
const ProductDetailPage = lazy(() => import("./Component/ProductDetail.jsx"));
const CartPage = lazy(() => import("./Component/Cart.jsx"));
const WishlistPage = lazy(() => import("./Component/Wishlist.jsx"));
const LoginPage = lazy(() => import("./Component/Login.jsx"));
const RegisterPage = lazy(() => import("./Component/Register.jsx"));
const VerifyOtpPage = lazy(() => import("./Component/VerifyOtp.jsx"));
const ForgotPasswordPage = lazy(() => import("./Component/ForgotPassword.jsx"));
const ResetPasswordPage = lazy(() => import("./Component/ResetPassword.jsx"));
const ProfilePage = lazy(() => import("./Component/Profile.jsx"));
const CheckoutPage = lazy(() => import("./Component/Checkout.jsx"));
const OrdersPage = lazy(() => import("./Component/Orders.jsx"));
const OrderDetailsPage = lazy(() => import("./Component/OrderDetails.jsx"));
const InvoicePage = lazy(() => import("./Component/Invoice.jsx"));
const NotFoundPage = lazy(() => import("./Component/NotFound.jsx"));
const StaticPage = lazy(() => import("./Component/staticPage.jsx"));

// Lazy-loaded admin pages
const AdminLayout = lazy(() => import("./Component/admin/Layout.jsx"));
const AdminDashboardPage = lazy(() => import("./Component/admin/Dashboard.jsx"));
const AdminProductsPage = lazy(() => import("./Component/admin/Products.jsx"));
const AdminProductFormPage = lazy(() => import("./Component/admin/ProductForm.jsx"));
const AdminOrdersPage = lazy(() => import("./Component/admin/Orders.jsx"));
const AdminOrderDetailPage = lazy(() => import("./Component/admin/OrderDetail.jsx"));
const AdminReturnsPage = lazy(() => import("./Component/admin/Returns.jsx"));
const AdminUsersPage = lazy(() => import("./Component/admin/Users.jsx"));
const AdminCouponsPage = lazy(() => import("./Component/admin/Coupons.jsx"));
const AdminSettingsPage = lazy(() => import("./Component/admin/Settings.jsx"));
const AdminLogsPage = lazy(() => import("./Component/admin/Logs.jsx"));
const AdminPagesPage = lazy(() => import("./Component/admin/Pages.jsx"));

function PageLoader() {
  return <Loader full />;
}

export default function App() {
  const { pathname } = useLocation();
  const isAdmin = pathname.startsWith("/admin");
  const isAuth = AUTH_PATHS.has(pathname);
  const content = (
    <Suspense fallback={<PageLoader />}>
            <Routes>
              {/* Public storefront routes */}
              <Route path="/" element={<HomePage />} />
              <Route path="/products" element={<CatalogPage />} />
              <Route path="/products/:id" element={<ProductDetailPage />} />
              <Route path="/cart" element={<CartPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/verify-otp" element={<VerifyOtpPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/page/:slug" element={<StaticPage />} />

              {/* Protected user routes */}
              <Route
                path="/wishlist"
                element={
                  <ProtectedRoute>
                    <WishlistPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/profile"
                element={
                  <ProtectedRoute>
                    <ProfilePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/checkout"
                element={
                  <ProtectedRoute>
                    <CheckoutPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/orders"
                element={
                  <ProtectedRoute>
                    <OrdersPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/orders/:id"
                element={
                  <ProtectedRoute>
                    <OrderDetailsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/orders/:id/invoice"
                element={
                  <ProtectedRoute>
                    <InvoicePage />
                  </ProtectedRoute>
                }
              />

              {/* Protected admin routes */}
              <Route
                path="/admin"
                element={
                  <AdminRoute>
                    <AdminLayout />
                  </AdminRoute>
                }
              >
                <Route index element={<AdminDashboardPage />} />
                <Route path="products" element={<AdminProductsPage />} />
                <Route path="products/new" element={<AdminProductFormPage />} />
                <Route path="products/:id/edit" element={<AdminProductFormPage />} />
                <Route path="orders" element={<AdminOrdersPage />} />
                <Route path="orders/:id" element={<AdminOrderDetailPage />} />
                <Route path="returns" element={<AdminReturnsPage />} />
                <Route path="users" element={<AdminUsersPage />} />
                <Route path="pages" element={<AdminPagesPage />} />
                <Route path="coupons" element={<AdminCouponsPage />} />
                <Route path="settings" element={<AdminSettingsPage />} />
                <Route path="logs" element={<AdminLogsPage />} />
              </Route>

              <Route path="*" element={<NotFoundPage />} />
            </Routes>
    </Suspense>
  );

  return (
    <div className="flex min-h-screen flex-col bg-[#f1f3f6]">
      {!isAdmin && <Navbar />}
      {!isAdmin && <MobileBottomNav />}
      <main className="flex flex-1 flex-col bg-[#f1f3f6]">
        {isAdmin ? (
          content
        ) : (
          <div
            className={
              isAuth
                ? "flex w-full flex-1 flex-col items-center justify-center px-4 py-10"
                : "mx-auto w-full max-w-[1280px] flex-1 px-3 pb-16 pt-2 sm:px-6 sm:pb-12 sm:pt-3"
            }
          >
            {content}
          </div>
        )}
      </main>
      {!isAdmin && <Footer />}
    </div>
  );
}
