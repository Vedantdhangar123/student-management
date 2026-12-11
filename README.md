# Student Management System — GitHub Pages + Google Sheets

This project keeps the original HTML/CSS interface and uses Google Apps Script as a small API for Google Sheets.

## Files
- `index.html` — website
- `style.css` — styles
- `script.js` — website logic; paste the deployed Apps Script URL into `API_URL`
- `Code.gs` — backend code to paste into Google Apps Script

## Google Sheet setup
1. Create a Google spreadsheet.
2. Rename its sheet tab to `Students`.
3. Put these headings in row 1, in this exact order:
   `docId | sid | name | email | course | phone | createdAt`
4. Copy the spreadsheet ID from its URL (the text between `/d/` and `/edit`).
5. In Apps Script, paste `Code.gs` and replace `PASTE_YOUR_SPREADSHEET_ID_HERE`.
6. Save, then Deploy > New deployment > Web app. Execute as: Me. Set access to the intended audience. Authorize and deploy.
7. Copy the web app URL ending in `/exec`.
8. In `script.js`, replace `PASTE_YOUR_APPS_SCRIPT_WEB_APP_URL_HERE` with that URL.

## GitHub Pages
Upload `index.html`, `style.css`, and `script.js` to the root of your GitHub repository. Enable Settings > Pages > Deploy from a branch > `main` > `/ (root)`.

## Important security limitation
This is a learning/demo integration, not a secure production database. The deployed endpoint is callable by anyone who can access it; this version has no user login or authorization. Do not store real student personal information until authentication and authorization are added. The browser uses JSONP for reads and a `no-cors` POST for writes; write responses cannot be inspected by browser JavaScript. For a production system, use an authenticated backend and verify every operation server-side.
