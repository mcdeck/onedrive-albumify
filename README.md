# OneDrive Albumify

OneDrive Albumify is a beautiful, modern web application that allows you to connect to your Microsoft OneDrive account, browse your `Pictures` folder, and instantly convert any of your photo folders into official OneDrive **Photo Albums** (bundles) with a single click.

## Features
- **Modern Glassmorphic UI:** A dark-themed web interface with ambient glows and subtle animations.
- **Easy Azure AD Setup:** Step-by-step guided configuration form directly inside the app to save credentials.
- **Client Credentials Validator:** Real-time checking of Client ID and Secret correctness against Microsoft Identity Platform before saving.
- **Conflict Resolver:** If an album with the chosen name already exists, the app prompts you to either merge the photos into the existing album or rename it, instead of failing.
- **EXIF & Date Folder Sorting:** Automatically sort images and videos in any folder (or Camera Roll) into date-based subfolder structures (e.g. `<year>/<month>` like `2024/08`, `2024/08 - August`, `YYYY`, etc.) based on EXIF camera metadata, video timestamps, creation date, or filename dates.
- **Subfolder Safety Guarantee:** Pre-existing subfolders in target directories are left 100% untouched while organizing loose media files.
- **Real-time Animated Progress & Live Logs:** Interactive progress modal featuring a candy-striped percentage bar, active item indicator (`Processing: IMG_20240830.jpg → 2024/08`), live Success/Warning/Error counter badges, and real-time folder view reloads.
- **Camera Roll Quick Access:** Dedicated Camera Roll navigation with automatic `<year>/<month>` date folder sorting.
- **Dynamic File Browser:** Navigate through your OneDrive Pictures folder, preview photos, and double-click to browse subfolders.
- **Lightbox Previewer:** Click on any photo to open a high-resolution full-screen lightbox preview.
- **One-Click Album Conversion:** Converts any directory of photos into a virtual photo album bundle in OneDrive using the official Microsoft Graph API, sequentially chunking requests to bypass API batch size limitations.
- **Album Viewer:** Browse existing photo albums, view their contents, and open them directly in OneDrive with external links.

---

## How to Run

1. **Install Dependencies**:
   ```bash
   npm install
   ```

2. **Start the Server**:
   ```bash
   npm start
   ```

3. **Open the Application**:
   Go to [http://localhost:3000](http://localhost:3000) in your web browser.

---

## Step-by-Step App Registration & Common Mistakes

To connect the application to OneDrive, you must register a free application in the **Microsoft Entra ID (Azure Portal)**:

1. Open the [Azure Portal - App registrations](https://portal.azure.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade).
2. Click **New registration** at the top left.
3. Fill out the registration form:
   - **Name**: `OneDrive Albumify` (or any name you prefer)
   - **Supported account types**: Select **Accounts in any organizational directory (Any Microsoft Entra ID tenant - Multitenant) and personal Microsoft accounts (e.g. Skype, Xbox)**. 
   - **Redirect URI**: Select **Web** in the dropdown, and enter: `http://localhost:3000/auth/callback`
4. Click **Register**.
5. Once registered, copy the **Application (client) ID** from the overview page.
6. Under the left menu, select **Certificates & secrets**.
7. Click **New client secret**, write a description, select an expiry, and click **Add**.
8. Copy the client secret **Value** and paste it into the app.

### ⚠️ Common Setup Mistakes to Avoid:

- **Mistake 1: Choosing the wrong Supported Account Type**
  If you are logging in with a personal Microsoft account (e.g. `@outlook.com` or `@hotmail.com`), you **must** choose the third option: *"Accounts in any organizational directory and personal Microsoft accounts"*. If you select a single-tenant or organizations-only option, you will encounter the error: `unauthorized_client: The client does not exist or is not enabled for consumers`.
  
- **Mistake 2: Providing the Secret ID instead of the Secret Value**
  When you create a client secret, Microsoft displays two strings:
  1. **Value**: A long string of random characters (e.g., `qY87Q~...`). **This is what you must copy.**
  2. **Secret ID**: A standard UUID format (e.g., `4a8b7c9d-...`). **Do NOT copy this.** The secret ID is just an identifier and cannot be used to authenticate.
  
- **Mistake 3: Forgetting the Redirect URI**
  Ensure the redirect URI in Azure matches exactly `http://localhost:3000/auth/callback`. If it does not match, Microsoft will refuse to redirect the user back to the application.
