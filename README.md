# Clocktower Helper

Companion for running a physical game of Blood on the Clocktower: the storyteller runs the game from a tablet, players get their role and night info on their phones.

Unofficial fan tool. Not affiliated with The Pandemonium Institute. Character text is loaded at runtime from their public release data and is not stored in this repo.

## Use

1. Storyteller opens the page, picks a room password, taps **Create room**. Share the 6-digit key and password.
2. Players open the same page and join with key, password and name.
3. Storyteller: load a script JSON (ids and/or full homebrew role objects), deal or assign roles, **Send roles**.
4. **Start night**: work down the night order. **Wake** buzzes that player's phone; tap their name to send text, characters, players, or ask them to choose.
5. Tap a player card any time to mark dead, ghost vote, reminders, change role, or set what the player *sees* (Drunk, Lunatic, Marionette).

## Limits

- The tablet is the server. Keep its tab open; a reload recovers the game from local storage.
- Vibration works on Android only. iPhones cannot vibrate from a web page; they only get a screen flash.
- Phones must stay on the page with the screen on. After a phone reloads the page, tap it once so the browser allows vibration again.
- Random deal ignores setup-changing characters (e.g. +1 Outsider); the storyteller is warned and adjusts by hand.
- Room password keeps strangers out; it is not strong security.

## Dev

No build. Serve the folder (`python -m http.server`) and run `node test.js` for the logic check.
