# Tegron Learnify – Run & Deploy

## Local development

```bash
# Backend (http://localhost:5000)
cd backend
npm install
npm run dev

# Frontend (http://localhost:5173) – in a second terminal
cd frontend
npm install
npm run dev
```

- `backend/.env` – see `backend/.env.example`.
- `frontend/.env.development.local` – `VITE_API_URL=http://localhost:5000/api`
  (without it the local frontend talks to the production API).
- Local development uses the same MongoDB database as production unless you point
  `MONGO_URI` at a separate database. Anything you create locally is real data.

## Tests and checks

```bash
cd backend  && npm test          # API tests (in-memory MongoDB, no real data touched)
cd frontend && npm test          # page/flow tests
cd frontend && npm run build     # production build
cd backend  && npm run check:env # fails if a production variable is missing or unsafe
```

## Production

### Backend (Render)
Set these environment variables (names only shown here):

`NODE_ENV=production`, `PORT`, `CLIENT_URL`, `MONGO_URI`, `JWT_SECRET`, `JWT_EXPIRE`,
`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`,
`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`,
`SUPABASE_URL`, `SUPABASE_ANON_KEY`

- `CLIENT_URL` = your Vercel URL(s), comma-separated, primary first.
- Build command `npm install`, start command `npm start`, health check path `/api/health`.
- Optional pre-deploy check: `npm run check:env`.

### Frontend (Vercel)
- Root directory `frontend`, build `npm run build`, output `dist`.
- `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (same Supabase project as the backend).
- `VITE_API_URL` only if the API is not `https://tegronlearnify-2.onrender.com/api`.

### Supabase Auth (sign-up, sign-in, Google, password reset)
Customers, orders, purchases and admin roles stay in MongoDB. Supabase only proves
who someone is; the backend links that to the MongoDB account with the same email.

1. **Authentication > Sign In / Providers > Email**: enabled, **Confirm email ON**
   (required: it stops someone signing up with another person's email).
   Minimum password length 8.
2. **Authentication > URL Configuration**
   - Site URL: your Vercel URL (`http://localhost:5173` while developing).
   - Redirect URLs: `http://localhost:5173/**` and `https://<your-vercel-domain>/**`.
3. **Google provider** (Authentication > Sign In / Providers > Google): enable, paste the
   Google Client ID and Client Secret.
   In Google Cloud Console, on that OAuth client:
   - Authorized JavaScript origins: `http://localhost:5173`, `https://<your-vercel-domain>`
   - Authorized redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`
     (the exact value is shown on Supabase's Google provider page).
4. **Emails (Authentication > Emails > SMTP Settings)**: Supabase's built-in email
   service only sends to your project's team members and a few emails per hour, so set
   up custom SMTP for real customers. Resend works: host `smtp.resend.com`, port 465,
   user `resend`, password = a Resend API key, sender on a domain verified in Resend.

#### Move existing customers into Supabase (one time)
Copies every existing account into Supabase with the password it already has (as its
bcrypt hash; no plaintext is involved) and links it to the MongoDB account. Orders,
purchases, carts and roles are not touched. Do this before announcing the new sign-in.

1. Add `SUPABASE_SERVICE_ROLE_KEY=` (Supabase > Project Settings > API, service_role /
   secret key) to `backend/.env`. It can create users: never deploy it, never put it in
   the frontend, and remove it again afterwards.
2. From `backend`:
   ```bash
   npm run migrate:supabase                                  # preview, changes nothing
   npm run migrate:supabase -- --email you@example.com --apply   # try your own account
   npm run migrate:supabase -- --apply                       # everyone
   ```
3. It is safe to run again: linked accounts are skipped, failures are retried, and an
   interrupted run is picked up. Customers who already made their own Supabase account
   are left alone; they are linked the first time they sign in.

Accounts not migrated can still continue with Google, or sign up again with the same
email; after confirming it they get their old account and books.

### Razorpay
- Use `rzp_test_...` keys to test end to end, `rzp_live_...` in production.
- Webhook (recommended): Razorpay Dashboard > Webhooks > URL
  `https://tegronlearnify-2.onrender.com/api/payments/webhook`, events `payment.captured`
  and `order.paid`, set a secret and put it in `RAZORPAY_WEBHOOK_SECRET`. This completes
  orders even if the customer closes the browser right after paying.
