# RaktoLink — Blood Donation Management System

A full-stack web application that connects blood donors with patients/hospitals in need, using automated blood-group compatibility matching and eligibility tracking.

## Tech stack
- **Backend:** Node.js, Express, SQLite (`better-sqlite3`), JWT auth, bcrypt password hashing
- **Frontend:** HTML5, CSS3 (custom, responsive, no framework), vanilla JavaScript
- **Database:** SQLite (file-based, zero setup — `backend/data/blood_donation.db`)

## How to run

```bash
cd backend
npm install
npm start
```

Then open **http://localhost:3000** in your browser.

The database auto-creates and seeds itself on first run with:
- **Admin login:** `admin@blooddonation.bd` / `admin123`
- **Sample donor login:** `rafiq@example.com` / `donor123` (or any of the 6 seeded donors, all use password `donor123`)

To start completely fresh, delete `backend/data/blood_donation.db*` and restart the server.

## Problem it solves
Finding a compatible, currently-eligible blood donor quickly during an emergency is hard — people rely on ad-hoc Facebook posts and phone chains. RaktoLink centralizes donor registration, search, and hospital blood requests, and automatically applies real medical compatibility rules and the standard 90-day donation rest period, so patients see only donors who can *actually* help right now.

## Functional requirements implemented (10)
1. **Donor registration & authentication** — JWT-based signup/login with hashed passwords.
2. **Donor profile management** — donors can update blood group, district, and availability.
3. **Public donor search** — filter by blood group, district, and eligibility.
4. **Blood request submission** — hospitals/patients log a request with no account needed.
5. **Automated compatibility matching engine** — maps each blood group to its medically compatible donor groups (e.g. O− → universal donor) and returns only eligible matches, ranked by district proximity.
6. **90-day eligibility rule engine** — a donor is automatically hidden from matches until 90 days have passed since their last donation; countdown is shown to the donor.
7. **Donation recording** — completing a donation updates the donor's last-donation date, increments their donation count, and marks the linked request fulfilled — all in one transaction-like flow.
8. **Donation history tracking** — each donor can see every past donation and which request it fulfilled.
9. **Admin panel** — manage all requests (change status: pending/matched/fulfilled/cancelled) and all donors (remove from network), protected by role-based access control.
10. **Statistics dashboard** — live counts of total donors, eligible donors, requests, fulfilled requests, and a blood-group distribution chart.

## Database schema
- `users` — id, name, email, password (hashed), phone, role (donor/admin)
- `donors` — linked to users; blood_group, district, age, weight, last_donation_date, is_available, total_donations
- `requests` — requester_name, contact_phone, blood_group, district, hospital, units_needed, urgency, status
- `donations` — donor_id, request_id, donation_date, units, status

## API overview
| Method | Route | Purpose |
|---|---|---|
| POST | `/api/auth/register` | Create donor account |
| POST | `/api/auth/login` | Log in, get JWT |
| GET/PUT | `/api/donors/me` | View/update own donor profile |
| GET | `/api/donors` | Search donors (public) |
| POST | `/api/requests` | Submit a blood request (public) |
| GET | `/api/requests` | List requests |
| GET | `/api/requests/:id/matches` | Compatibility-matched eligible donors |
| POST | `/api/donations` | Record a completed donation |
| GET | `/api/donations/history/:donor_id` | Donor's donation history |
| PATCH | `/api/admin/requests/:id/status` | Admin: update request status |
| DELETE | `/api/admin/donors/:id` | Admin: remove a donor |
| GET | `/api/admin/donors` | Admin: list all donors |
| GET | `/api/stats` | Dashboard statistics |

## Presentation tips
- Show the **home page** stats first (they update live from the database).
- Submit a **blood request** for a hard group like `AB+` in the `Request Blood` page — it will instantly show which sample donors are compatible.
- Log in as **admin** to show the request-status workflow and the donor removal/eligibility view.
- Log in as a **donor** (`rafiq@example.com` / `donor123`) to show profile update and donation history.
- Mention the **90-day rule** and the **O−/AB+ compatibility logic** in `server.js` (`RECIPIENT_COMPATIBILITY`) — this is the "meaningful backend data manipulation" the assignment asks for.
