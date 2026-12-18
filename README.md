# CaterPro Server — Catering Service Management Platform API

Express.js + TypeScript + MongoDB REST API powering **CaterPro**, featuring BetterAuth JWT verification, Role-Based Access Control (Admin, Catering Manager, Customer), MongoDB aggregation analytics, Stripe Pay-After-Completion payments, and the Gemini-powered **CaterPro Assistant**.

- **Live API URL**: _Pending deployment — deploy this service on Render and replace this value_

## Key Features

- **JWT Verification & RBAC**: Verifies BetterAuth-issued JWTs via `jose` against MongoDB `jwks` (with remote JWKS fallback) and enforces `admin`, `manager`, and `customer` role middleware.
- **Advanced Package Search & Filtering**: Server-side regex search, category filtering, price range filtering, sorting (`price_asc`, `price_desc`, `newest`), and pagination.
- **Authoritative Booking Workflow**: Server-calculated `totalAmount = pricePerPerson × guestCount`, minimum guest validation, and strict event status progression (`Pending -> Confirmed -> Preparation -> In Progress -> Completed`).
- **Pay-After-Service-Completion (Stripe)**: Payments are unlocked only after `Completed` status, verified server-side via Stripe Checkout Sessions & Webhooks, with atomic duplicate-payment guards.
- **MongoDB Aggregation Analytics**: Backend aggregation pipelines for total bookings per manager, monthly revenue, booking status distribution, popular packages, and awaiting-payment tracking.
- **CaterPro AI Assistant**: Gemini API endpoint grounded strictly on live active packages from MongoDB.

## Tech Stack & NPM Packages

- `express`, `cors`, `helmet`, `morgan`, `dotenv`
- `mongodb` — Official MongoDB Node.js driver & aggregation pipelines
- `jose` — BetterAuth JWT / JWKS cryptographic verification
- `zod` — Request payload validation
- `stripe` — Stripe Checkout Sessions & Webhook verification
- `@google/genai` — Google Gemini API client
- `typescript`, `tsx` — TypeScript build & dev runtime

## Environment Variables

Copy `.env.example` to `.env` and fill in your values:

```env
PORT=5000
NODE_ENV=development
MONGODB_URI=mongodb+srv://...
MONGODB_DB_NAME=caterpro
CLIENT_URL=http://localhost:3000
BETTER_AUTH_URL=http://localhost:3000
JWT_ISSUER=http://localhost:3000
JWT_AUDIENCE=http://localhost:3000
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
GEMINI_API_KEY=...
GEMINI_MODEL=gemini-2.5-flash
```

## Scripts

- `npm run dev` — Start development server with hot reload
- `npm run build` — Compile TypeScript to `dist/`
- `npm start` — Run compiled production server
- `npm run seed` — Seed initial catering categories, demo packages, and reviews
