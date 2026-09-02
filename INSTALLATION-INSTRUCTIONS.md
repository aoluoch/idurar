## Getting started (Appwrite Cloud)

This is a single-folder app. The UI lives in `src/`. Appwrite Cloud is the backend.

#### Step 1: Clone the repository

```bash
git clone https://github.com/idurar/idurar-erp-crm.git
cd idurar-erp-crm
```

#### Step 2: Create an Appwrite Cloud project

1. Sign in at [https://cloud.appwrite.io](https://cloud.appwrite.io) and create a project.
2. Add a **Web** platform with hostname `localhost` (Vite runs on port 3000).
3. Copy the **Project ID** and the regional API endpoint (`https://<REGION>.cloud.appwrite.io/v1`).
4. Create an API key with these scopes: Databases, Storage, Users, Functions.

Keep that API key in `appwrite/.env` only. Do not put it in the root `.env` or give it a `VITE_` prefix — Vite would expose it in the browser.

#### Step 3: Configure credentials

```bash
cp appwrite/.env.example appwrite/.env
cp .env.example .env
```

Edit `appwrite/.env` with endpoint, project ID, and API key. `npm run setup` will also write the public Vite values into `.env`.

```
APPWRITE_ENDPOINT=https://<REGION>.cloud.appwrite.io/v1
APPWRITE_PROJECT_ID=your-project-id
APPWRITE_API_KEY=your-api-key
OWNER_EMAIL=admin@admin.com
OWNER_PASSWORD=admin123
OWNER_NAME=Admin
```

#### Step 4: Install, provision Appwrite, run the app

```bash
npm install
npm run setup
npm run dev
```

Wait until the function deployment shows **active** in the Appwrite Console (Functions → ERP).

Open [http://localhost:3000](http://localhost:3000) and sign in with the owner email and password from `appwrite/.env`.
