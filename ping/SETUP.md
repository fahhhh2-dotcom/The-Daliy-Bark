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
To test calls, sign in on two devices (like a phone and a computer) with **two different Google accounts**, find each other by email, then tap the phone or video button.

## Good to know

- **Calls** work like FaceTime-in-a-browser. Both people need Ping open, and the browser will ask for microphone (and camera) permission. On some school or work Wi-Fi networks calls can't connect. Phone data or home Wi-Fi usually works.
- **Texts** go to other Ping users, not to regular phone numbers. Your phone number is only used so friends can find you.
- **Notifications** show while Ping is open in a tab. Turn them on in your profile.
- People can't send messages with blocked words. It uses the same word filter as Cast.
