# FoodLoop — Smart Food Waste Reduction & Expiry Management Platform

**Your Food Deserves a Second Chance.**  
Track expiry dates, scan product labels & barcodes, discover recipes using expiring ingredients, and share surplus food safely with your community.

---

## 1. Project Architecture


```text
FoodLoop/
├── frontend/                  # Next.js (App Router), React, TypeScript, Tailwind CSS
│   ├── app/                   # Pages: /, /login, /dashboard, /inventory, /scan, /alerts, /recipes, /donations, /reports
│   ├── components/            # AppShell, FoodIllustrations, FoodItemModal, GoogleSignInButton, ExpiryBadge, AnimatedCounter
│   ├── hooks/                 # AuthProvider (useAuth), ThemeProvider (useTheme)
│   ├── lib/                   # Typed REST API client (api.ts) and TypeScript interfaces (types.ts)
│   ├── .env.example
│   └── package.json
│
├── backend/                   # Python Flask REST API + SQLite + SQLAlchemy
│   ├── app/                   # Flask app factory & CORS / Blueprint registration
│   ├── models/                # User, FoodItem, Donation, DonationRequest, ActivityLog
│   ├── routes/                # auth, items, alerts, recipes, donations, stats, scan
│   ├── services/              # expiry_service, inventory_service, scan_service, recipe_service, donation_service, stats_service
│   ├── utils/                 # JWT HTTP-only session auth & input/file validators
│   ├── uploads/               # Uploaded product/food images
│   ├── tests/                 # Pytest suite covering expiry, OCR, GS1 barcode, CRUD, recipes, donations, stats
│   ├── config.py
│   ├── requirements.txt
│   ├── .env.example
│   └── run.py
│
├── README.md
└── .gitignore
```

---

## 2. Backend Setup (Python Flask + SQLite)

1. Navigate to the backend folder:
   ```bash
   cd backend
   ```
2. Create and activate a virtual environment:
   ```bash
   python -m venv .venv
   # Windows PowerShell:
   .\.venv\Scripts\Activate.ps1
   # macOS/Linux:
   source .venv/bin/activate
   ```
   *(Or using `uv`: `uv venv .venv --python 3.12`)*
3. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```
4. Configure environment variables:
   ```bash
   cp .env.example .env
   ```
   Edit `backend/.env` and set `SECRET_KEY` and `GOOGLE_CLIENT_ID`.
5. Run the backend server (SQLite database `backend/instance/foodloop.db` is created automatically on startup):
   ```bash
   python run.py
   ```
   The API will run at `http://localhost:5000`.

---

## 3. Frontend Setup (Next.js + Tailwind CSS)

1. Navigate to the frontend folder:
   ```bash
   cd frontend
   ```
2. Install Node.js dependencies:
   ```bash
   npm install
   ```
   Included scanning & visualization libraries:
   - `tesseract.js` — Client-side OCR for packaged food label text extraction
   - `@zxing/browser` & `@zxing/library` — Camera-based EAN-13, UPC-A, GS1, and QR barcode scanning
   - `framer-motion` — Smooth animations & `prefers-reduced-motion` support
   - `recharts` — Interactive analytics charts
   - `lucide-react` — Crisp UI icons
3. Configure environment variables:
   ```bash
   cp .env.example .env.local
   ```
   Edit `frontend/.env.local` and set `NEXT_PUBLIC_API_URL=http://localhost:5000` and `NEXT_PUBLIC_GOOGLE_CLIENT_ID`.
4. Run the development server:
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`.

---

## 4. Google OAuth 2.0 Configuration

FoodLoop verifies Google ID tokens on the Flask backend (`POST /api/auth/google`) and issues HTTP-only session cookies.

1. Go to the [Google Cloud Console](https://console.cloud.google.com/).
2. Create or select a project → **APIs & Services** → **Credentials**.
3. Click **Create Credentials** → **OAuth client ID** → **Web application**.
4. Under **Authorized JavaScript origins**, add:
   - `http://localhost:3000`
5. Copy the **Client ID** (ending in `.apps.googleusercontent.com`) and set it in:
   - `backend/.env` → `GOOGLE_CLIENT_ID=<your-client-id>`
   - `frontend/.env.local` → `NEXT_PUBLIC_GOOGLE_CLIENT_ID=<your-client-id>`

> Note: FoodLoop never fakes authentication when Google OAuth credentials are missing; the UI will display a setup notice until valid credentials are configured.

---

## 5. Gmail Expiry Alerts (Optional)

FoodLoop can send your urgent expiry alerts directly to your signed-in Gmail address from the **Expiry Alerts** page (`/alerts`).

1. Enable **2-Step Verification** on your Google Account.
2. Create an **App Password** under Google Account → **Security** → **App passwords**.
3. Set these in `backend/.env`:
   ```env
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_USER=your-gmail@gmail.com
   SMTP_PASSWORD=your-16-char-app-password
   SMTP_FROM_NAME=FoodLoop Alerts
   ```
4. Restart the backend (`npm run dev` in `backend/`) and click **Send Alerts to Gmail** on `/alerts`.

---

## 6. Testing

### Backend Unit & Integration Tests
```bash
cd backend
pytest -v
```

### Frontend Lint & Production Build
```bash
cd frontend
npm run lint
npm run build
```
