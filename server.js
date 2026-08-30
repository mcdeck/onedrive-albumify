const express = require('express');
const session = require('express-session');
const cookieParser = require('cookie-parser');
const axios = require('axios');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const CONFIG_FILE = path.join(__dirname, 'config.json');

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Use sessions to store OAuth tokens
app.use(session({
  secret: 'onedrive-album-converter-secret-key-12345',
  resave: false,
  saveUninitialized: true,
  cookie: { secure: false } // Set to true if running on HTTPS
}));

// Load config from file
let config = {};
if (fs.existsSync(CONFIG_FILE)) {
  try {
    config = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  } catch (err) {
    console.error('Error reading config.json:', err);
  }
}

// Serve static frontend files
app.use(express.static(path.join(__dirname, 'public')));

// Helper to check if config is complete
function isConfigured() {
  return !!(config.clientId && config.clientSecret && config.redirectUri);
}

// Middleware to check authentication and automatically refresh token if needed
async function checkAuth(req, res, next) {
  if (!req.session.tokens) {
    return res.status(401).json({ error: 'Unauthorized. Please login with OneDrive.' });
  }

  const { expires_at, refresh_token } = req.session.tokens;
  
  // If token is expired or expiring in next 5 minutes, refresh it
  if (Date.now() + 5 * 60 * 1000 >= expires_at) {
    try {
      console.log('Access token expiring soon. Refreshing...');
      const response = await axios.post(
        'https://login.microsoftonline.com/common/oauth2/v2.0/token',
        new URLSearchParams({
          client_id: config.clientId,
          client_secret: config.clientSecret,
          refresh_token: refresh_token,
          grant_type: 'refresh_token',
          scope: 'offline_access Files.ReadWrite Files.ReadWrite.All User.Read',
          redirect_uri: config.redirectUri
        }),
        {
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
        }
      );

      const tokens = response.data;
      req.session.tokens = {
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token || refresh_token, // might not return new refresh token if it hasn't changed
        expires_at: Date.now() + tokens.expires_in * 1000
      };
      console.log('Access token refreshed successfully.');
    } catch (err) {
      console.error('Error refreshing access token:', err.response?.data || err.message);
      // Clear tokens on failure so user has to re-authenticate
      req.session.tokens = null;
      return res.status(401).json({ error: 'Session expired. Please reconnect to OneDrive.' });
    }
  }

  next();
}

// Helper to make Microsoft Graph API calls
async function graphCall(req, method, url, data = null) {
  const token = req.session.tokens.access_token;
  const config = {
    method: method,
    url: `https://graph.microsoft.com/v1.0${url}`,
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    }
  };
  if (data) {
    config.data = data;
  }
  const response = await axios(config);
  return response.data;
}

// Helper to extract clean error message from Microsoft Graph API response
function extractGraphError(err) {
  if (err.response?.data?.error) {
    const graphError = err.response.data.error;
    let msg = graphError.message || '';
    if (graphError.innerError?.message) {
      msg += ` (${graphError.innerError.message})`;
    } else if (graphError.innerError?.code) {
      msg += ` [Code: ${graphError.innerError.code}]`;
    }
    return msg || JSON.stringify(graphError);
  }
  return err.message;
}

// --- API ROUTES ---

// 1. Get configuration status
app.get('/api/config/status', (req, res) => {
  res.json({
    configured: isConfigured(),
    clientId: config.clientId || '',
    redirectUri: config.redirectUri || `http://localhost:${PORT}/auth/callback`
  });
});

// 2. Save configuration
app.post('/api/config', async (req, res) => {
  const { clientId, clientSecret, redirectUri } = req.body;
  if (!clientId || !clientSecret || !redirectUri) {
    return res.status(400).json({ error: 'All fields are required.' });
  }

  // Verify credentials against Microsoft Entra ID before saving
  try {
    console.log('Validating credentials with Microsoft Identity Platform...');
    await axios.post(
      'https://login.microsoftonline.com/organizations/oauth2/v2.0/token',
      new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'client_credentials',
        scope: 'https://graph.microsoft.com/.default'
      }),
      {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
      }
    );
    console.log('Credentials validation completed successfully.');
  } catch (err) {
    const errMsg = err.response?.data?.error_description || err.message || '';
    
    // Check for common Entra ID error codes
    if (errMsg.includes('AADSTS7000215') || errMsg.toLowerCase().includes('invalid client secret')) {
      return res.status(400).json({ 
        error: 'Validation failed: Invalid Client Secret.', 
        details: 'Ensure you provided the client secret VALUE, not the ID. The value should be a long string of random characters, not a UUID (dashed numbers).'
      });
    }
    if (errMsg.includes('AADSTS700016') || errMsg.toLowerCase().includes('not found')) {
      return res.status(400).json({ 
        error: 'Validation failed: Application (client) ID not found.', 
        details: 'Please double-check your Client ID. Make sure it is copied exactly from your App Registration Overview page.'
      });
    }
    // Any other error (like tenant not found, consent required, or scopes invalid) means the Client ID and Secret themselves are CORRECT, 
    // because Microsoft authenticated the client before throwing the tenant/consent error.
    console.log('Credentials validation received expected consent/tenant response, credentials accepted:', errMsg);
  }

  config = { clientId, clientSecret, redirectUri };
  try {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), 'utf8');
    res.json({ success: true, message: 'Configuration saved successfully.' });
  } catch (err) {
    console.error('Error saving config.json:', err);
    res.status(500).json({ error: 'Failed to write configuration file.' });
  }
});

// 3. Initiate OneDrive Login
app.get('/auth/login', (req, res) => {
  if (!isConfigured()) {
    return res.status(400).send('Application is not configured yet. Please configure it first.');
  }

  const state = Math.random().toString(36).substring(2, 15);
  req.session.oauthState = state;

  const scopes = 'offline_access Files.ReadWrite Files.ReadWrite.All User.Read';
  const authUrl = `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?client_id=${config.clientId}&response_type=code&redirect_uri=${encodeURIComponent(config.redirectUri)}&response_mode=query&scope=${encodeURIComponent(scopes)}&state=${state}&prompt=select_account`;
  
  res.redirect(authUrl);
});

// 4. OAuth Callback
app.get('/auth/callback', async (req, res) => {
  const { code, state, error, error_description } = req.query;

  if (error) {
    return res.status(400).send(`OAuth Error: ${error_description || error}`);
  }

  if (!state || state !== req.session.oauthState) {
    return res.status(400).send('OAuth State mismatch. Possible CSRF attack.');
  }

  try {
    const response = await axios.post(
      'https://login.microsoftonline.com/common/oauth2/v2.0/token',
      new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        code: code,
        redirect_uri: config.redirectUri,
        grant_type: 'authorization_code'
      }),
      {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
      }
    );

    const tokens = response.data;
    req.session.tokens = {
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      expires_at: Date.now() + tokens.expires_in * 1000
    };

    // Get user details to confirm login
    const userProfile = await graphCall(req, 'GET', '/me');
    req.session.user = {
      displayName: userProfile.displayName,
      mail: userProfile.mail || userProfile.userPrincipalName
    };

    res.redirect('/');
  } catch (err) {
    console.error('Error during token exchange:', err.response?.data || err.message);
    res.status(500).send(`Authentication failed: ${JSON.stringify(err.response?.data || err.message)}`);
  }
});

// 5. Get current user profile
app.get('/api/user', (req, res) => {
  if (req.session.tokens && req.session.user) {
    res.json({ authenticated: true, user: req.session.user });
  } else {
    res.json({ authenticated: false });
  }
});

// 6. Logout
app.get('/auth/logout', (req, res) => {
  req.session.destroy();
  res.redirect('/');
});

// Helper to resolve special or standard folder items
async function resolveFolderItem(req, folderId) {
  if (!folderId || folderId === 'photos') {
    try {
      return await graphCall(req, 'GET', '/me/drive/special/photos');
    } catch (e) {
      return await graphCall(req, 'GET', '/me/drive/root:/Pictures');
    }
  }
  if (folderId === 'cameraroll') {
    try {
      return await graphCall(req, 'GET', '/me/drive/special/cameraroll');
    } catch (e) {
      try {
        const photosChildren = await graphCall(req, 'GET', '/me/drive/special/photos/children');
        const found = photosChildren.value?.find(item => item.folder && item.name.toLowerCase() === 'camera roll');
        if (found) return found;
      } catch (err2) {}
      return await graphCall(req, 'GET', '/me/drive/root:/Pictures/Camera Roll');
    }
  }
  return await graphCall(req, 'GET', `/me/drive/items/${folderId}`);
}

// Helper to fetch all children of a folder with pagination
async function getAllFolderChildren(req, folderId) {
  let endpoint = `/me/drive/items/${folderId}/children`;
  if (folderId === 'photos') {
    endpoint = '/me/drive/special/photos/children';
  } else if (folderId === 'cameraroll') {
    try {
      const crItem = await resolveFolderItem(req, 'cameraroll');
      endpoint = `/me/drive/items/${crItem.id}/children`;
    } catch (e) {
      endpoint = '/me/drive/special/cameraroll/children';
    }
  }

  let allItems = [];
  let nextUrl = `https://graph.microsoft.com/v1.0${endpoint}`;

  while (nextUrl) {
    let data;
    if (nextUrl.startsWith('https://graph.microsoft.com/v1.0')) {
      const relUrl = nextUrl.substring('https://graph.microsoft.com/v1.0'.length);
      data = await graphCall(req, 'GET', relUrl);
    } else {
      const token = req.session.tokens.access_token;
      const response = await axios.get(nextUrl, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });
      data = response.data;
    }

    if (data.value && Array.isArray(data.value)) {
      allItems.push(...data.value);
    }
    nextUrl = data['@odata.nextLink'] || null;
  }

  return allItems;
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

// Helper to extract date taken from EXIF, video, file system, or filename
function extractDateTaken(item) {
  if (item.photo && item.photo.takenDateTime) {
    const d = new Date(item.photo.takenDateTime);
    if (!isNaN(d.getTime())) return d;
  }
  if (item.video && item.video.takenDateTime) {
    const d = new Date(item.video.takenDateTime);
    if (!isNaN(d.getTime())) return d;
  }
  if (item.fileSystemInfo && item.fileSystemInfo.createdDateTime) {
    const d = new Date(item.fileSystemInfo.createdDateTime);
    if (!isNaN(d.getTime())) return d;
  }
  if (item.createdDateTime) {
    const d = new Date(item.createdDateTime);
    if (!isNaN(d.getTime())) return d;
  }
  if (item.name) {
    const match = item.name.match(/(19\d\d|20\d\d)[-_]?(0[1-9]|1[0-2])[-_]?(0[1-9]|[12]\d|3[01])/);
    if (match) {
      const year = parseInt(match[1], 10);
      const month = parseInt(match[2], 10) - 1;
      const day = parseInt(match[3], 10);
      return new Date(Date.UTC(year, month, day));
    }
  }
  return null;
}

// 7. Browse Pictures folder, Camera Roll, or specific subfolder
app.get('/api/photos/browse', checkAuth, async (req, res) => {
  const folderId = req.query.folderId || 'photos';
  try {
    let endpoint = '/me/drive/special/photos/children?$expand=thumbnails';
    let folderInfo = { id: 'photos', name: 'Pictures' };

    if (folderId === 'cameraroll') {
      try {
        const crItem = await resolveFolderItem(req, 'cameraroll');
        endpoint = `/me/drive/items/${crItem.id}/children?$expand=thumbnails`;
        folderInfo = { id: 'cameraroll', realId: crItem.id, name: crItem.name || 'Camera Roll', parentId: crItem.parentReference?.id };
      } catch (crErr) {
        endpoint = '/me/drive/special/cameraroll/children?$expand=thumbnails';
        folderInfo = { id: 'cameraroll', name: 'Camera Roll' };
      }
    } else if (folderId !== 'photos') {
      endpoint = `/me/drive/items/${folderId}/children?$expand=thumbnails`;
      const folderData = await graphCall(req, 'GET', `/me/drive/items/${folderId}`);
      folderInfo = { id: folderData.id, name: folderData.name, parentId: folderData.parentReference?.id };
    }

    const data = await graphCall(req, 'GET', endpoint);
    
    // Sort directories first, then files
    const items = data.value.map(item => ({
      id: item.id,
      name: item.name,
      folder: item.folder ? { childCount: item.folder.childCount } : null,
      file: item.file ? { mimeType: item.file.mimeType } : null,
      photo: item.photo || null,
      video: item.video || null,
      image: item.image || null,
      size: item.size,
      webUrl: item.webUrl,
      downloadUrl: item['@microsoft.graph.downloadUrl'] || null,
      thumbnail: item.thumbnails?.[0]?.medium?.url || item.thumbnails?.[0]?.large?.url || null
    }));

    res.json({ folder: folderInfo, items });
  } catch (err) {
    const errorDetails = extractGraphError(err);
    console.error('Error browsing photos:', errorDetails);
    res.status(500).json({ error: 'Failed to retrieve files from OneDrive.', details: errorDetails });
  }
});

// 7b. Analyze folder files for sorting by EXIF/Date taken into subfolders
app.post('/api/organize/analyze', checkAuth, async (req, res) => {
  const { folderId, structure = 'YYYY/MM', scope = 'all' } = req.body;

  try {
    const folderItem = await resolveFolderItem(req, folderId || 'photos');
    const realFolderId = folderItem.id;
    const folderName = folderItem.name || (folderId === 'cameraroll' ? 'Camera Roll' : 'Pictures');

    // Fetch all children via pagination
    const allChildren = await getAllFolderChildren(req, folderId || 'photos');

    // Filter out directories (only organize loose files)
    const mediaFiles = allChildren.filter(item => {
      if (item.folder) return false;
      
      const isImg = !!(item.image || item.photo || (item.file?.mimeType?.startsWith('image/')) ||
        (item.name && item.name.match(/\.(jpg|jpeg|png|heic|gif|webp|tiff|bmp|raw|arw|cr2|nef)$/i)));
      const isVid = !!(item.video || (item.file?.mimeType?.startsWith('video/')) ||
        (item.name && item.name.match(/\.(mp4|mov|avi|mkv|m4v|3gp|wmv|mts|m2ts)$/i)));

      if (scope === 'images') return isImg;
      if (scope === 'videos') return isVid;
      return isImg || isVid;
    });

    let imageCount = 0;
    let videoCount = 0;
    const groupsMap = {};

    mediaFiles.forEach(item => {
      const isVid = !!(item.video || (item.file?.mimeType?.startsWith('video/')) ||
        (item.name && item.name.match(/\.(mp4|mov|avi|mkv|m4v|3gp|wmv|mts|m2ts)$/i)));
      
      if (isVid) videoCount++;
      else imageCount++;

      const dateTaken = extractDateTaken(item);
      let year = 'Unknown';
      let month2Digit = '00';
      let monthName = 'Unknown';
      let relativePath = ['Unsorted'];
      let displayPath = 'Unsorted';

      if (dateTaken) {
        year = dateTaken.getUTCFullYear().toString();
        const m = dateTaken.getUTCMonth();
        month2Digit = (m + 1).toString().padStart(2, '0');
        monthName = MONTH_NAMES[m] || 'Unknown';

        if (structure === 'YYYY/MM') {
          relativePath = [year, month2Digit];
          displayPath = `${year}/${month2Digit}`;
        } else if (structure === 'YYYY/MM-Name') {
          relativePath = [year, `${month2Digit} - ${monthName}`];
          displayPath = `${year}/${month2Digit} - ${monthName}`;
        } else if (structure === 'YYYY/YYYY-MM') {
          relativePath = [year, `${year}-${month2Digit}`];
          displayPath = `${year}/${year}-${month2Digit}`;
        } else if (structure === 'YYYY') {
          relativePath = [year];
          displayPath = year;
        } else {
          relativePath = [year, month2Digit];
          displayPath = `${year}/${month2Digit}`;
        }
      }

      if (!groupsMap[displayPath]) {
        groupsMap[displayPath] = {
          displayPath,
          relativePath,
          items: []
        };
      }

      groupsMap[displayPath].items.push({
        id: item.id,
        name: item.name,
        size: item.size,
        dateTaken: dateTaken ? dateTaken.toISOString() : null,
        type: isVid ? 'video' : 'image'
      });
    });

    const groups = Object.values(groupsMap).sort((a, b) => a.displayPath.localeCompare(b.displayPath));

    res.json({
      folder: {
        id: realFolderId,
        name: folderName,
        originalFolderId: folderId
      },
      totalFiles: mediaFiles.length,
      imageCount,
      videoCount,
      groups
    });
  } catch (err) {
    const errorDetails = extractGraphError(err);
    console.error('Error analyzing folder for organization:', errorDetails);
    res.status(500).json({ error: 'Failed to analyze folder.', details: errorDetails });
  }
});

// 7c. Ensure a subfolder exists inside parentId
app.post('/api/organize/ensure-folder', checkAuth, async (req, res) => {
  const { parentId, folderName } = req.body;
  if (!parentId || !folderName) {
    return res.status(400).json({ error: 'parentId and folderName are required.' });
  }

  try {
    const childrenData = await graphCall(req, 'GET', `/me/drive/items/${parentId}/children`);
    const existing = childrenData.value?.find(
      item => item.folder && item.name.toLowerCase() === folderName.toLowerCase()
    );

    if (existing) {
      return res.json({ folderId: existing.id, name: existing.name, created: false });
    }

    const createdFolder = await graphCall(req, 'POST', `/me/drive/items/${parentId}/children`, {
      name: folderName,
      folder: {},
      '@microsoft.graph.conflictBehavior': 'rename'
    });

    res.json({ folderId: createdFolder.id, name: createdFolder.name, created: true });
  } catch (err) {
    try {
      const childrenData = await graphCall(req, 'GET', `/me/drive/items/${parentId}/children`);
      const existing = childrenData.value?.find(
        item => item.folder && item.name.toLowerCase() === folderName.toLowerCase()
      );
      if (existing) {
        return res.json({ folderId: existing.id, name: existing.name, created: false });
      }
    } catch (e2) {}

    const errorDetails = extractGraphError(err);
    console.error(`Error ensuring folder "${folderName}":`, errorDetails);
    res.status(500).json({ error: `Failed to create/find subfolder "${folderName}".`, details: errorDetails });
  }
});

// 7d. Move an item into targetFolderId
app.post('/api/organize/move-item', checkAuth, async (req, res) => {
  const { itemId, targetFolderId } = req.body;
  if (!itemId || !targetFolderId) {
    return res.status(400).json({ error: 'itemId and targetFolderId are required.' });
  }

  try {
    const updatedItem = await graphCall(req, 'PATCH', `/me/drive/items/${itemId}`, {
      parentReference: { id: targetFolderId }
    });

    res.json({ success: true, item: { id: updatedItem.id, name: updatedItem.name } });
  } catch (err) {
    const errorDetails = extractGraphError(err);
    
    if (err.response?.status === 409 || errorDetails.includes('nameAlreadyExists')) {
      try {
        const itemInfo = await graphCall(req, 'GET', `/me/drive/items/${itemId}`);
        const extMatch = itemInfo.name.match(/(\.[^.]+)$/);
        const ext = extMatch ? extMatch[1] : '';
        const baseName = extMatch ? itemInfo.name.substring(0, itemInfo.name.length - ext.length) : itemInfo.name;
        const newName = `${baseName}_${Date.now().toString().slice(-4)}${ext}`;

        const retriedItem = await graphCall(req, 'PATCH', `/me/drive/items/${itemId}`, {
          name: newName,
          parentReference: { id: targetFolderId }
        });
        return res.json({ success: true, item: { id: retriedItem.id, name: retriedItem.name }, renamed: true });
      } catch (retryErr) {
        console.error(`Failed retry move for item ${itemId}:`, extractGraphError(retryErr));
      }
    }

    console.error(`Error moving item ${itemId}:`, errorDetails);
    res.status(500).json({ error: 'Failed to move file into subfolder.', details: errorDetails });
  }
});

// 8. Convert selected folder to album
app.post('/api/albums/create', checkAuth, async (req, res) => {
  const { folderId, albumName } = req.body;
  if (!folderId || !albumName) {
    return res.status(400).json({ error: 'folderId and albumName are required.' });
  }

  try {
    // 1. Fetch all children of the selected folder
    const folderData = await graphCall(req, 'GET', `/me/drive/items/${folderId}/children`);
    
    // 2. Filter for items that are images/photos
    const imageItems = folderData.value.filter(item => {
      return item.image || item.photo || (item.file && item.file.mimeType && item.file.mimeType.startsWith('image/'));
    });

    if (imageItems.length === 0) {
      return res.status(400).json({ error: 'No images found in the selected folder to create an album.' });
    }

    const children = imageItems.map(item => ({ id: item.id, name: item.name }));
    console.log(`Creating album bundle '${albumName}' initially with first item: ${children[0].name}`);

    // Create the album bundle with only the first item
    const newBundle = await graphCall(req, 'POST', '/me/drive/bundles', {
      name: albumName,
      bundle: {
        album: {}
      },
      children: [{ id: children[0].id }]
    });

    res.json({
      success: true,
      album: {
        id: newBundle.id,
        name: newBundle.name,
        childCount: children.length,
        webUrl: newBundle.webUrl
      },
      items: children // Return all items (including the first one) so frontend can loop
    });
  } catch (err) {
    const graphError = err.response?.data?.error;
    const isSameName = graphError?.innerError?.code === 'albumSameNameExists';
    
    if (isSameName) {
      console.log(`Album named "${albumName}" already exists. Looking up details...`);
      try {
        const albumsData = await graphCall(req, 'GET', '/me/drive/bundles');
        const existingAlbum = albumsData.value?.find(a => a.name.toLowerCase() === albumName.toLowerCase());
        
        if (existingAlbum) {
          return res.status(409).json({
            error: 'Album already exists',
            code: 'albumSameNameExists',
            details: `An album named "${albumName}" already exists. You can merge items into it or rename yours.`,
            existingAlbum: {
              id: existingAlbum.id,
              name: existingAlbum.name,
              webUrl: existingAlbum.webUrl
            }
          });
        }
      } catch (listErr) {
        console.error('Failed to look up existing album details:', listErr);
      }
      
      return res.status(409).json({
        error: 'Album already exists',
        code: 'albumSameNameExists',
        details: `An album named "${albumName}" already exists.`
      });
    }

    const errorDetails = extractGraphError(err);
    console.error('Error creating album:', errorDetails);
    res.status(500).json({ error: 'Failed to create album in OneDrive.', details: errorDetails });
  }
});

// 8b. Add a single item to an existing album bundle
app.post('/api/albums/:id/items', checkAuth, async (req, res) => {
  const albumId = req.params.id;
  const { itemId } = req.body;
  if (!itemId) {
    return res.status(400).json({ error: 'itemId is required.' });
  }

  try {
    await graphCall(req, 'POST', `/me/drive/bundles/${albumId}/children`, {
      id: itemId
    });
    res.json({ success: true });
  } catch (err) {
    const errorDetails = extractGraphError(err);
    console.error(`Failed to add item ${itemId} to bundle ${albumId}:`, errorDetails);
    res.status(500).json({ error: 'Failed to add item to album.', details: errorDetails });
  }
});

// 9. List existing albums (bundles)
app.get('/api/albums', checkAuth, async (req, res) => {
  try {
    const data = await graphCall(req, 'GET', '/me/drive/bundles');
    const albums = data.value.map(item => ({
      id: item.id,
      name: item.name,
      childCount: item.bundle?.childCount || 0,
      webUrl: item.webUrl,
      coverImageItemId: item.bundle?.album?.coverImageItemId || null,
      createdDateTime: item.createdDateTime
    }));
    res.json({ albums });
  } catch (err) {
    const errorDetails = extractGraphError(err);
    console.error('Error listing albums:', errorDetails);
    res.status(500).json({ error: 'Failed to retrieve albums from OneDrive.', details: errorDetails });
  }
});

// 10. List items in a specific album (bundle)
app.get('/api/albums/:id/items', checkAuth, async (req, res) => {
  const albumId = req.params.id;
  try {
    // List children in the album bundle
    const data = await graphCall(req, 'GET', `/me/drive/items/${albumId}/children?$expand=thumbnails`);
    const items = data.value.map(item => ({
      id: item.id,
      name: item.name,
      file: item.file ? { mimeType: item.file.mimeType } : null,
      photo: item.photo || null,
      image: item.image || null,
      size: item.size,
      webUrl: item.webUrl,
      downloadUrl: item['@microsoft.graph.downloadUrl'] || null,
      thumbnail: item.thumbnails?.[0]?.medium?.url || item.thumbnails?.[0]?.large?.url || null
    }));
    res.json({ items });
  } catch (err) {
    const errorDetails = extractGraphError(err);
    console.error('Error fetching album items:', errorDetails);
    res.status(500).json({ error: 'Failed to retrieve album items from OneDrive.', details: errorDetails });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
