# Ping setup (about 3 minutes)

Ping uses the **same Firebase project as Cast** (`pulse-d6322`), so you don't need a new account. You just need to do one thing: **update the security rules.**

## Step 1: Paste the new rules

1. Open **https://console.firebase.google.com** and pick your **pulse** project.
2. Go to **Firestore Database → Rules**.
3. Open `cast/firestore.rules` from this repo, copy **all** of it, and paste it over everything in the box.
   (It's the same file as before with a new Ping part added. Cast and Ping keep working together.)
4. Click **Publish**.

## Step 2: Make sure sign-in works on your site

1. In Firebase, go to **Authentication → Settings → Authorized domains**.
2. Make sure **thedailybark.dog** is in the list (it should be already, from Cast). If you use the `github.io` address, add that too.

## Step 3: Try it

Go to **https://thedailybark.dog/ping/** and sign in with Google.
To test calls, sign in on two devices (like a phone and a computer) with **two different Google accounts**, find each other by Ping number (it's in Settings), then tap the phone or video button.

## Good to know

- **Calls** work like FaceTime-in-a-browser. Both people need Ping open, and the browser will ask for microphone (and camera) permission. On some school or work Wi-Fi networks calls can't connect. Phone data or home Wi-Fi usually works.
- **Texts** go to other Ping users, not to regular phone numbers. Your phone number is only used so friends can find you.
- **Notifications** show while Ping is open in a tab. Turn them on in your profile.
- People can't send messages with blocked words. It uses the same word filter as Cast.

---

## Step 4 (optional): Calls and messages pop up even when Ping is closed

Your phone can only get a pop-up when Ping is closed if a small server sends it. Ping uses the free server that's already in this repo (`push-server/`, the same one SkyCast's weather alerts use). It just needs to be turned on once with a free Cloudflare account:

1. Make a free account at **https://dash.cloudflare.com/sign-up**.
2. In Cloudflare, click **Workers & Pages** once. It asks you to pick a `workers.dev` name, so pick anything.
3. Copy your **Account ID**. It's on the right side of the Workers & Pages page.
4. Click your profile icon, then **My Profile → API Tokens → Create Token**. Pick the **"Edit Cloudflare Workers"** template, then click **Continue → Create Token**, and copy the token.
5. On GitHub, open this repo and go to **Settings → Secrets and variables → Actions → New repository secret**. Add two secrets:
   - `CLOUDFLARE_API_TOKEN`: the token from step 4
   - `CLOUDFLARE_ACCOUNT_ID`: the ID from step 3
6. Go to the **Actions** tab, pick **"Deploy SkyCast alert server"**, and click **Run workflow**. When it turns green, the server is on. (This also turns on SkyCast's weather alerts.)
7. In Ping, go to **Settings** and turn on **Pop-up notifications**.

**iPhone:** pop-ups only work after you add Ping to your home screen. In Safari, tap **Share → Add to Home Screen**, then open Ping from the home screen and turn on notifications.

---

## Step 5: Make calls connect on any network (free relay)

If a call rings but won't connect, your networks block a direct connection and Ping needs a **relay**. Use Metered's free **Open Relay**: it includes 20 GB a month, which is plenty of calls.

1. Sign up at **https://dashboard.metered.ca/signup?tool=turnserver**. If it ever asks for a card or payment, stop.
2. Create an app. Its name is the first part of your address, like `pingcalls` in `pingcalls.metered.live`.
3. Open the **TURN Server** page in the dashboard and copy your **API key**.
4. On GitHub, open this repo and go to **Settings → Secrets and variables → Actions → New repository secret**. Add:
   - `METERED_APP_NAME`: your app name (only the `pingcalls` part)
   - `METERED_API_KEY`: the API key
5. Go to **Actions → Deploy SkyCast alert server → Run workflow**, or ask Claude to run it.

(Cloudflare's relay works too, through the secrets `CLOUDFLARE_TURN_KEY_ID` and `CLOUDFLARE_TURN_KEY_TOKEN`, but Cloudflare asks for a payment method first.)
