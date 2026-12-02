# Session Booking + UPI Receipts

Customer website (GitHub Pages) + admin panel + Google Sheet backend. Sab kuch free.

```
Customer → index.html → service, duration (price), topic, slot choose karta hai
        → "Request this slot"
Tumhe email → [Confirm] / [Reject]
Confirm → customer ko email: receipt + UPI QR (exact amount ke saath)
Payment aaya → admin panel → "Mark paid" (+ UTR) → transaction record ho gaya
```

## Files

| File | Kya hai |
|---|---|
| `index.html`, `booking.js` | Customer booking website |
| `receipt.html` | Receipt page — QR, status, PAID stamp, Print / PDF |
| `admin.html`, `admin.js` | Admin panel (sirf admin key se khulta hai) |
| `core.js` | Saari booking logic — browser **aur** Apps Script dono use karte hain |
| `api.js`, `config.js`, `style.css` | Connection + styling |
| `apps-script/Code.gs` | Google Apps Script backend (Sheet + Gmail) |

## Abhi try karo (demo mode)

`config.js` mein `API_URL` khaali hai → **demo mode**: data sirf tumhare browser mein, emails admin ke **Outbox** tab mein dikhte hain. Admin key: `admin`.

## Live karna (≈15 min)

### 1. Backend — Google Sheet + Apps Script
1. Naya Google Sheet banao (naam: `Bookings DB`).
2. **Extensions → Apps Script**.
3. `Code.gs` ka sara content hata ke `apps-script/Code.gs` paste karo.
4. **+ (Add file) → Script** → naam `Core` → poora `core.js` paste karo.
5. ⚙ **Project Settings** → "Show appsscript.json" tick karo → `appsscript.json` mein `apps-script/appsscript.json` paste karo (timezone India).
6. **Project Settings → Script properties** mein add karo:
   - `ADMIN_KEY` = apna banaya hua lamba random secret, kam se kam 16 characters. Password manager se generate karo. **Kisi example key ko copy mat karna, kisi ko mat batana.**
   - `OWNER_EMAIL` = jis email pe booking requests aani chahiye (optional).
7. Editor mein function `setup` select karke **Run** → Google permission maangega → Allow.
8. **Deploy → New deployment → Web app** → Execute as **Me**, Who has access **Anyone** → Deploy → URL copy karo.

### 2. Website — GitHub Pages
1. `config.js` mein `API_URL: "https://script.google.com/macros/s/....../exec"` paste karo.
2. Saari files (apps-script folder ke bina bhi chalega) ek GitHub repo mein push karo.
3. Repo → **Settings → Pages** → Branch `main` / root → Save. Site 1–2 min mein live: `https://<username>.github.io/<repo>/`.
4. `.../admin.html` kholo → admin key daalo → **Settings** tab → UPI ID, naam, email, **Website URL** (upar wala GitHub Pages link), slots set karo → Save.
5. **Services & prices** tab mein apni services, durations, price aur "What's included" set karo.

> `core.js` badlo to Apps Script ke `Core` file mein dobara paste karo aur **Deploy → Manage deployments → Edit → New version**.

## Security (abhi kya hai)

- Admin ka har action **server pe** `ADMIN_KEY` se check hota hai. admin.html ka page koi khol bhi le, bina key ke kuch nahi dikhega / badlega.
- **5 galat key → admin 15 min ke liye lock** + tumhe alert email.
- `ADMIN_KEY` 12 characters se chhoti ho to admin band rehta hai.
- Key sirf browser tab ke session mein rehti hai; tab band = logout. 30 min idle = auto logout.
- Customer ke receipt link mein random 16-char token hai — doosre ka receipt ID guess karke nahi khul sakta.
- Email ke Confirm / Reject link sirf ek button wala page kholte hain (email scanner auto-approve nahi kar sakte).
- Public site pe admin ka link nahi hai; `robots.txt` + `noindex` se search engines admin/receipt pages index nahi karte.
- Price hamesha server pe Sheet se aata hai — customer browser mein price badal ke kam nahi kar sakta.

**Baad mein (next version):** Google login se admin, payment gateway (Razorpay) se auto "paid", per-IP rate limit.

## Limits
- Gmail (free account) ~100 emails/day via Apps Script.
- Email mein QR image `api.qrserver.com` se banti hai (UPI ID + amount usko jaata hai). Receipt page pe QR browser mein hi banta hai.
- "Paid" abhi manual hai — UPI app mein payment dekh ke "Mark paid" karo.
