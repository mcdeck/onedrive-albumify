# OneDrive Albumify

OneDrive Albumify is a beautiful, modern web application that allows you to connect to your Microsoft OneDrive account, browse your `Pictures` folder, and instantly convert any of your photo folders into official OneDrive **Photo Albums** (bundles) with a single click.

## Features
- **Modern Glassmorphic UI:** A dark-themed web interface with ambient glows and subtle animations.
- **Easy Azure AD Setup:** Step-by-step guided configuration form directly inside the app to save credentials.
- **Dynamic File Browser:** Navigate through your OneDrive Pictures folder, preview photos, and double-click to browse subfolders.
- **Lightbox Previewer:** Click on any photo to open a high-resolution full-screen lightbox preview.
- **One-Click Album Conversion:** Converts any directory of photos into a virtual photo album bundle in OneDrive using the official Microsoft Graph API.
- **Album Viewer:** Browse existing photo albums, view their contents, and open them directly in OneDrive with external links.

---

## How to Run

1. **Install Dependencies** (if you haven't already):
   ```bash
   npm install
   ```

2. **Start the Server**:
   ```bash
   npm start
   ```
   *For development with auto-reloads (requires `nodemon` installed globally or locally):*
   ```bash
   npm run dev
   ```

3. **Open the Application**:
   Go to [http://localhost:3000](http://localhost:3000) in your web browser.

---

## Step-by-Step OneDrive Setup Guide

To connect the application to OneDrive, you must register a free application in the **Microsoft Entra ID** portal:

1. Open the [Azure Portal - App registrations](https://portal.azure.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade).
2. Click **New registration** at the top left.
3. Fill out the registration form:
   - **Name**: `OneDrive Albumify` (or any name you prefer)
   - **Supported account types**: Select **Accounts in any organizational directory (Any Microsoft Entra ID tenant - Multitenant) and personal Microsoft accounts (e.g. Skype, Xbox)**. *This is critical to allow personal OneDrive logins.*
   - **Redirect URI**: Select **Web** in the dropdown, and enter: `http://localhost:3000/auth/callback`
4. Click **Register**.
5. Once registered, copy the **Application (client) ID** from the overview page.
6. Under the left menu, select **Certificates & secrets**.
7. Click **New client secret**, write a description, select an expiry period, and click **Add**.
8. **CRITICAL:** Copy the secret **Value** (do NOT copy the secret ID). Once you navigate away, the value is hidden forever.
9. Paste both the **Client ID** and **Client Secret** into the setup screen of OneDrive Albumify and save. You're ready to connect!

---

## Technical Details

- **Backend:** Node.js, Express, Axios (handles token lifecycle, API requests, and authentication).
- **Frontend:** Pure HTML5, CSS3 (Custom Variables, Flexbox, Grid, Glassmorphism, animations), and vanilla JavaScript (state management and dynamic DOM generation).
- **OAuth Flow:** Authorization Code Flow with Microsoft Identity Platform (v2.0).
- **APIs Used:**
  - `GET /me` - Retrieve user profile.
  - `GET /me/drive/special/photos/children` - Retrieve Pictures folder root.
  - `GET /me/drive/items/{folder-id}/children` - Retrieve subfolder contents.
  - `POST /me/drive/bundles` - Create photo album bundle with target items.
  - `GET /me/drive/bundles` - Retrieve all albums.
  - `GET /me/drive/items/{album-id}/children` - Retrieve photos inside an album.
