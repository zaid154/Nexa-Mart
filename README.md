# NexaMart

Full-stack MERN electronics e-commerce storefront and admin panel built with React, Vite, Tailwind CSS, Express, MongoDB Atlas, Razorpay, and Cloudinary.

## Live Links

- **Frontend (Vercel):** [nexamart-pro.vercel.app](https://nexamart-pro.vercel.app/)
- **Backend API (Render):** [nexa-mart.onrender.com/api](https://nexa-mart.onrender.com/api)
- **Repository:** [github.com/zaid154/Nexa-Mart](https://github.com/zaid154/Nexa-Mart)
- **Author:** Mohd Zaid ([GitHub](https://github.com/zaid154) | [LinkedIn](https://www.linkedin.com/in/mohd-zaid-794090231/) | `zaidm1323@gmail.com`)

---

## Features

### Storefront
- **Catalog & Search:** Debounced live search autocomplete, dynamic category/brand filters, price range & rating filters, sorting, and pagination.
- **Product Pages:** Image gallery with color swatches, stock status, specs table, wishlist toggle, share link, related products, and verified-delivery reviews.
- **Cart & Wishlist:** Persistent cart and wishlist, quantity controls, coupon apply/remove preview, dynamic free-shipping threshold calculation.
- **3-Step Checkout:** Multi-address book (up to 10 saved addresses), order summary, coupon discount, and payment selection (**Razorpay** test mode or **Cash on Delivery**).
- **Order Tracking & Invoices:** Order history, 7-step tracking timeline, courier metadata (partner, AWB, tracking URL, ETA) with optional Shiprocket live AWB tracking (`SHIPROCKET_EMAIL` / `SHIPROCKET_PASSWORD`), order cancellation, return requests with proof image uploads, and printable GST tax invoices.
- **Auth & Security:** Email OTP verification & password reset (Brevo HTTPS API / SMTP), JWT access tokens in memory, HttpOnly refresh cookie with atomic rotation, Zod v4 request validation, Helmet, CORS, rate limiting, and `express-mongo-sanitize`.
- **Reliability:** Atomic `$gte` stock reservation with rollback, atomic coupon usage caps, `idempotencyKey` duplicate-order guard, constant-time Razorpay HMAC-SHA256 verification bound to the stored order ID, and idempotent webhooks (`WebhookEvent` TTL dedupe).

### Admin Panel (`/admin`)
Role-protected (`role: "admin"`) management views:
- **Dashboard (`/admin`):** KPI counts, revenue, low-stock count, 30-day sales chart (Recharts), order status breakdown, and recent activity.
- **Products (`/admin/products`, `/new`, `/:id/edit`):** Search, status filter, create/edit with Cloudinary/buffer image upload, specs/attributes/benefits editor, soft delete, and CSV export.
- **Orders (`/admin/orders`, `/:id`):** Search, status/payment/date filters, pagination, bulk status transitions, courier tracking updates, internal notes, manual & Razorpay refunds, and CSV export.
- **Returns (`/admin/returns`):** Review return requests and proof images, approve/reject, mark returned (auto-restores stock).
- **Coupons (`/admin/coupons`):** Percentage/fixed coupons with min order, max discount, total & per-user limits, start/expiry dates, and active toggle.
- **Users (`/admin/users`):** List users, update roles/status, soft-delete (with self-action guards).
- **Pages (`/admin/pages`):** Manage CMS pages (`about`, `contact`, `faq`, `privacy`, `terms`, `shipping`, `returns`).
- **Settings (`/admin/settings`):** Configure SMTP, email templates, site info, company/GST/invoice signature, security limits, Razorpay keys, social links, and storefront content.
- **Logs (`/admin/logs`):** Paginated audit trail and error logs.

---

## Tech Stack

- **Frontend:** React 18, Vite 5, React Router v6, Tailwind CSS 3, Axios, DOMPurify, Recharts
- **Backend:** Node.js (20+), Express 4, MongoDB Atlas (Mongoose 8), Zod 4, JWT, Bcrypt, Multer, Helmet, Nodemailer, Cloudinary, Razorpay SDK
- **Hosting:** Vercel (frontend + `/api/*` rewrite) and Render (backend)

---

## Project Structure

```text
Nexa-Mart/
├── client/
│   ├── public/                  # Favicons, logo, 4 banners, placeholder, 6 home tile images
│   ├── src/
│   │   ├── api/client.js        # Axios instance, in-memory token, shared refreshSession()
│   │   ├── context/             # auth.jsx, cart.jsx, confirm.jsx, settings.jsx, toast.jsx
│   │   ├── utils/               # address.js, format.js, payment.js, productImage.js
│   │   ├── styles/index.css     # Tailwind entry & shared @layer components classes
│   │   ├── Component/
│   │   │   ├── Home.jsx, Catalog.jsx, ProductDetail.jsx, Cart.jsx, Checkout.jsx
│   │   │   ├── Orders.jsx, OrderDetails.jsx, Invoice.jsx, Wishlist.jsx, Profile.jsx
│   │   │   ├── Login.jsx, Register.jsx, VerifyOtp.jsx, ForgotPassword.jsx, ResetPassword.jsx
│   │   │   ├── navbar.jsx, footer.jsx, searchBar.jsx, productCard.jsx, icons.jsx, ...
│   │   │   └── admin/           # Layout, Dashboard, Products, ProductForm, Orders,
│   │   │                        # OrderDetail, Returns, Users, Coupons, Pages, Settings, Logs
│   │   ├── App.jsx
│   │   └── main.jsx
│   └── vercel.json
├── server/
│   ├── config/                  # cloudinary.js, db.js, env.js, razorpay.js, storefrontDefaults.js
│   ├── controllers/             # admin, auth, cart, coupon, order, page, payment, product, review, settings, wishlist
│   ├── middleware/              # auth.js, error.js, optionalAuth.js, upload.js, validate.js
│   ├── models/                  # activityLog, coupon, order, otp, page, product, review, settings, user, webhookEvent
│   ├── routes/                  # One route file per controller
│   ├── services/                # email.js, emailTemplates.js, order.js, token.js
│   ├── utils/                   # coupon.js, logger.js, productView.js, sku.js
│   ├── validators/              # api.js, auth.js, order.js
│   ├── seed/                    # catalogue.js, cloudinaryMap.js, seedData.js
│   ├── seedData.js              # CLI entrypoint for npm run seed
│   └── server.js
├── dev.js                       # Runs server + client dev servers together
├── package.json
├── render.yaml
├── vercel.json
└── .env.example
```

---

## Local Setup

```bash
git clone https://github.com/zaid154/Nexa-Mart.git
cd Nexa-Mart
npm run install:all
```

Create `server/.env` based on `.env.example`:

```env
PORT=5000
NODE_ENV=development
MONGO_URI=mongodb+srv://<user>:<password>@cluster.mongodb.net/nexamart
JWT_SECRET=<random-secret>
JWT_REFRESH_SECRET=<random-secret>
CLIENT_URL=http://localhost:5173
COOKIE_SECURE=false
RAZORPAY_KEY_ID=rzp_test_...
RAZORPAY_KEY_SECRET=...
CLOUDINARY_CLOUD_NAME=...
CLOUDINARY_API_KEY=...
CLOUDINARY_API_SECRET=...
CLOUDINARY_FOLDER="Nexa Mart"
BREVO_API_KEY=...
```

Optional: seed sample data (uses Cloudinary URLs from `server/seed/cloudinaryMap.js`):

```bash
npm run seed
```

Run both frontend (`http://localhost:5173`) and backend (`http://localhost:5000`):

```bash
npm run dev
```

Production frontend build:

```bash
npm run build
```

---

## API Overview

| Group | Endpoints |
|---|---|
| **Health** | `GET /api/health` |
| **Auth** | `POST /api/auth/{register,verify-otp,resend-otp,login,forgot-password,reset-password,refresh,logout}`, `GET/PUT /api/auth/profile` |
| **Products** | `GET /api/products`, `/collections`, `/filters`, `/category-attributes`, `/:id`, `/:id/image/:imageId`, `/:id/review-eligibility`, `POST /:id/reviews`, `GET /api/products/admin/list`, `POST/PUT/DELETE /api/products` |
| **Reviews** | `GET /api/reviews/product/:productId`, `GET /eligibility`, `POST /product/:productId`, `DELETE /api/reviews/:id` |
| **Cart** | `GET/POST/DELETE /api/cart`, `PUT/DELETE /api/cart/:productId` |
| **Wishlist** | `GET/POST /api/wishlist`, `DELETE /api/wishlist/:productId` |
| **Coupons** | `POST /api/coupons/validate`, `GET/POST /api/coupons`, `PUT/DELETE /api/coupons/:id` |
| **Orders** | `GET /api/orders/return-reasons`, `POST /api/orders`, `GET /api/orders/my`, `GET /api/orders/:id`, `GET /api/orders/:id/tracking`, `PUT /api/orders/:id/cancel`, `POST /api/orders/:id/return`, `GET /api/orders/:id/return-image/:imageId` |
| **Payments** | `POST /api/payment/razorpay/:orderId`, `POST /api/payment/verify`, `POST /api/payment/webhook` |
| **Pages** | `GET /api/pages`, `GET /api/pages/:slug`, `GET/POST /api/admin/pages`, `PUT/DELETE /api/admin/pages/:slug` |
| **Settings** | `GET /api/admin/settings/{public,invoice}`, `GET/PUT /api/admin/settings`, `POST /api/admin/settings/test-email` |
| **Admin** | `GET /api/admin/{stats,logs,returns,users,orders,orders/:id}`, `GET /api/admin/export/{orders,products}`, `POST /api/admin/orders/{bulk,:id/notes,:id/refund/razorpay}`, `PUT /api/admin/orders/:id/{status,shipment,payment,return/approve,return/reject,refund}`, `PUT /api/admin/users/:id/{role,status}`, `DELETE /api/admin/users/:id` |

---

## License

[MIT](LICENSE)
