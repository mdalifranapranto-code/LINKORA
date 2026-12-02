# LINKORA — Direct Google Sheets Architecture

**Stack:** Static PWA + IndexedDB + Google Identity Services OAuth 2.0 + Google Sheets API + GitHub Pages.

- Apps Script / Firebase / paid backend নেই।
- Local-first: লিংক আগে browser IndexedDB-তে save হয়।
- Online হলে Connect Google করে Sync চাপলে Google Sheet-এ sync হয়।
- একই Spreadsheet ID আগে থেকেই `config.js`-এ দেওয়া আছে।

## 1. Google Cloud setup (একবারই করতে হবে)

1. https://console.cloud.google.com/ খুলে একটি project তৈরি/নির্বাচন করুন।
2. **APIs & Services → Library** থেকে **Google Sheets API** Enable করুন।
3. **Google Auth Platform** / OAuth consent screen-এ app configure করুন। External হলে Testing mode-এ নিজের Google account-কে Test user হিসেবে যোগ করুন।
4. **Clients → Create client → Web application** নির্বাচন করুন।
5. Authorized JavaScript origins-এ আপনার GitHub Pages origin দিন, যেমন `https://YOUR-USERNAME.github.io`। Custom domain হলে সেটিও যোগ করুন। Path যোগ করবেন না।
6. OAuth Client ID কপি করে `config.js`-এর `GOOGLE_CLIENT_ID`-তে বসান। Client secret কখনো frontend-এ রাখবেন না; এই flow-তে client secret লাগে না।
7. Spreadsheet-টি যে Google account দিয়ে connect করবেন, সেই account-এর access থাকতে হবে।

## 2. GitHub deployment

1. GitHub-এ নতুন public বা private repository তৈরি করুন, নাম দিন `linkora` (যেকোনো নাম চলবে)।
2. এই project-এর সব ফাইল repository root-এ upload/push করুন; `.github/workflows/deploy.yml`-সহ।
3. `config.js`-এ OAuth Client ID বসিয়ে commit/push করুন। Spreadsheet ID ইতিমধ্যে সেট করা।
4. Repository → **Settings → Pages** → **Build and deployment → Source: GitHub Actions** নির্বাচন করুন।
5. Actions tab-এ deployment workflow সফল হলে URL হবে `https://YOUR-USERNAME.github.io/REPOSITORY-NAME/`।
6. HTTPS URL খুলে **Connect Google** চাপুন, Google permission দিন, তারপর Sync চাপুন।

## 3. Google Sheet format

প্রথম Sync-এ অ্যাপ `Links` নামে tab তৈরি করবে (না থাকলে) এবং প্রথম row-তে এই header বসাবে:

`id | url | title | domain | category | note | favorite | createdAt | updatedAt | deleted`

Existing sheet-এর অন্য tab/data মুছে ফেলা হবে না।

## 4. Local run

Service worker/Google OAuth ঠিকভাবে পরীক্ষা করতে localhost ব্যবহার করুন। Python থাকলে project folder-এ:

```bash
python -m http.server 8080
```

তারপর `http://localhost:8080` খুলুন। OAuth origin-এ `http://localhost:8080` যোগ করুন। `file://` দিয়ে খুলবেন না।

## গুরুত্বপূর্ণ সীমাবদ্ধতা ও নোট

- Browser security অনুযায়ী Google OAuth consent এবং online access ছাড়া Google Sheet sync সম্ভব নয়।
- Offline অবস্থায় local save/search/edit/delete কাজ করে; Google sync পরে করতে হবে।
- এই starter version-এ conflict rule হলো: `updatedAt` যেটি নতুন, সেটি অগ্রাধিকার পাবে। একই সময়ে দুই ডিভাইসে একই record edit করলে last-updated record জিতবে।
- URL থেকে metadata এখন domain-ভিত্তিক title নেয়। Browser-only app থেকে arbitrary website-এর title/description সরাসরি fetch করা CORS-এর কারণে নির্ভরযোগ্য নয়; তাই এই সংস্করণে external scraping বা AI summary দাবি করা হচ্ছে না। Title নিজে edit করা যায়।
- Delete soft-delete; Sheet-এ `deleted=TRUE` থাকে, যাতে অন্য ডিভাইসে sync হলে delete state বজায় থাকে।
- OAuth access token memory-তে থাকে; reload-এর পর আবার Connect Google করতে হতে পারে। কোনো token বা client secret source code-এ সংরক্ষণ করা হয় না।
- GitHub Pages static hosting করে; এটি নিজে backend নয়। এই design-এ browser সরাসরি Google API-তে OAuth token দিয়ে কথা বলে।

## Security checklist

- OAuth client-এর Authorized JavaScript origins-এ কেবল নিজের GitHub Pages/custom domain এবং প্রয়োজন হলে localhost রাখুন।
- Client secret কখনো `config.js` বা repository-তে দেবেন না।
- Sheet-এ শুধু সেই Google account-কে access দিন যাকে আপনি বিশ্বাস করেন।
- Public repository-তে কোনো private data, token বা credentials commit করবেন না।
