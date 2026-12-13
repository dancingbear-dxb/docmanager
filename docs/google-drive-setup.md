# Setting up Google Drive backup

DocManager can upload its **encrypted** backup to your own Google Drive once a day while it is open.
To do that it needs a "client ID": a public label that tells Google which app is asking. You make your own, once, in Google Cloud Console. It is free, and it takes about ten minutes.

## What gets uploaded, and what doesn't

- Only the encrypted backup file (`.dmbak`), exactly the same as **Settings > Back up now** saves. Nobody can read it without your DocManager password or recovery code, Google included.
- The app refuses to upload anything that isn't encrypted.
- Files go in a folder called **DocManager Backups**. The newest 14 are kept and older ones are deleted.
- DocManager asks Google for the narrowest access there is (`drive.file`). It can only see files that DocManager created itself. It cannot see anything else in your Drive.
- The Google sign-in lasts about an hour and is kept in memory only. Nothing about your Google account is saved in DocManager.

Encrypted patient data in a personal Google Drive may still fall under your clinic's data rules. It's worth checking with IT or your data protection lead before turning this on.

## 1. Make a Google Cloud project

1. In Chrome, go to `https://console.cloud.google.com/` and sign in with the Google account whose Drive should hold the backups.
2. Accept the terms if asked.
3. At the top, click the project picker, then **New project**. Name it `DocManager` and click **Create**. Make sure it is selected afterwards.

## 2. Turn on the Google Drive API

1. Menu (☰) > **APIs & Services** > **Library**.
2. Search for **Google Drive API**, open it and click **Enable**.

## 3. Set up the sign-in screen

Google calls this the **OAuth consent screen**, or **Google Auth Platform** in newer versions of the console.

1. Menu (☰) > **APIs & Services** > **OAuth consent screen** (or **Google Auth Platform**). Click **Get started** if it shows.
2. **App name:** `DocManager`. **User support email:** your own address.
3. **Audience:** choose **External**.
4. **Contact information:** your own address. Agree to the policy and click **Create**.
5. Open **Audience** (or **Test users**). Leave the app in **Testing**, and under **Test users** click **Add users** and add your own Google address. This is what lets you sign in. You don't need to publish or verify the app for your own use.
6. Optional: open **Data Access** (or **Scopes**), click **Add or remove scopes**, tick `.../auth/drive.file` and save. DocManager asks for this access itself, so you can skip this step.

## 4. Create the client ID

1. Open **Clients** (or **APIs & Services > Credentials > Create credentials > OAuth client ID**).
2. **Application type:** **Web application**. **Name:** `DocManager`.
3. Under **Authorised JavaScript origins**, click **Add URI** and enter exactly:

   ```
   https://dancingbear-dxb.github.io
   ```

   Type it with no path and no `/` at the end. Leave **Authorised redirect URIs** empty.
4. Click **Create**. Copy the **Client ID**, which ends in `.apps.googleusercontent.com`. You don't need the client secret.

It's worth keeping a copy of the client ID with your recovery code. It isn't secret, but you need it to restore from Drive after Chrome's data has been cleared.

## 5. Turn it on in DocManager

1. Open DocManager > **Settings** > **Google Drive backup**.
2. Paste the client ID, tick **Back up to Google Drive once a day**, and click **Save settings**.
3. Open Settings again and click **Back up to Drive now**. A Google window opens:
   - choose your account
   - if Google says **"Google hasn't verified this app"**, click **Continue** (it's your own app in testing)
   - allow access to "the specific Google Drive files you use with this app".
4. The settings show **Last Drive backup** with the time. In Google Drive there is now a **DocManager Backups** folder.

## Every day after that

The first time DocManager is open each day, it tries the backup quietly. Chrome usually blocks Google's window unless it comes from a click, so you may see a banner: **"Today's Google Drive backup needs one click"**. Click **Back up to Drive now** and it's done for the day. Any problem shows in Settings under **Google Drive backup**.

A Drive backup also counts for the weekly backup reminder.

## Restoring from Drive

- **From inside DocManager:** Settings > Google Drive backup > **Restore from Drive…**. Pick a backup, newest first, then type the password, or the recovery code, that was in use when it was made. A copy of the current data is kept in Chrome first.
- **After Chrome's data was cleared**, or on a new PC: on the welcome screen, click **Restore from a backup file or from Google Drive**, paste your client ID, sign in to Google, pick the backup and type its password or recovery code.

## If something goes wrong

- **"Google refused the client ID" / "redirect_uri_mismatch" / "origin" errors:** the JavaScript origin in step 4.3 must be exactly `https://dancingbear-dxb.github.io`.
- **"Access blocked: DocManager has not completed the Google verification process":** add your Google address as a test user (step 3.5).
- **"The Google sign-in window was closed or blocked":** click the button again. If Chrome shows a blocked pop-up icon in the address bar, allow pop-ups from `accounts.google.com`.
- **No connection to Google:** the work network may block Google sign-in. The backup tries again the next day. The weekly reminder still offers a backup file.
- **Using a different Google account:** use the client ID made in that account, and add that account as a test user.
