# Store setup

Run `npm ci`, `node --test test/store.test.js` and `npm run build`. Run `npm run dev` or `npm start` with ADMIN_KEY in the shell. Local servers use a single-process file at ~/.gemtide/store.json. Only the initial products come from db.json.

## Before enabling production checkout

1. Provision a private Upstash Redis database with eviction disabled. Use a separate database for previews. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN as server environment variables. Never prefix these with VITE_.
2. Set ADMIN_KEY to a new random secret of at least 24 characters. Use HTTPS. The portal uses one key held in memory until reload. There is no simulated OTP. Remove unneeded GitHub write credentials from the deployment.
3. Back up existing data privately. Only products seed an empty store. Existing orders must be reconciled manually and imported privately if needed. Never commit customer records. Review prior repository history separately for any customer data.
4. Test a preview with synthetic records. Verify saving and reloading, duplicate checkout retries, stale editor warnings and unavailable storage before promoting. Without storage the catalog can display bundled products but writes and private reads return 503.

This small-store implementation uses one Redis hash with a revision and a JSON snapshot limited to 4 MB. Archive orders privately or migrate to separate records before reaching that limit. Back up the store regularly. Use platform rate limits for public write endpoints.

## Publishing inventory

Open /admin and sign in with ADMIN_KEY. Edit a product and click Save Changes. Other tabs receive a revision notification only after the server confirms the write. Visible storefronts on other devices check the revision every five seconds and on focus. The public feed omits hidden products and all order data. Each visible storefront can use up to 12 scheduled storage checks per minute, plus reads on changes and focus. Check your plan before enabling traffic.

To verify, open the shop in a second browser, change a test price in the admin panel and confirm the new price appears without refreshing. Reload both pages to check persistence. For a stale edit warning, copy your unsaved changes before reloading and reapplying them.

## Product photos

In Merchant Inventory, select Add product or edit an existing row. Upload a JPEG, PNG or WebP, then wait for the photo preview. Set the product to Active and select Save Changes. Confirm that the panel shows “Verified on the public catalog”. View storefront opens the catalog. The All tab includes every active category. Hidden products are omitted from the public feed. Keep sensitive images out of the public repository.

A draft only exists in the editor until saved. If the previous website kept photos only in the browser, keep the original files and re-upload them after deployment. Never upload the test catalog in place of the shop database.
