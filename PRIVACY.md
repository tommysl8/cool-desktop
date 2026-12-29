# Privacy

PixelClock Desktop is a new tab page, with a matching look for Canvas if you turn it on. It's free, with no accounts,
no ads and no analytics, and nothing it sees ever comes back to me. This is everything it touches.

## What leaves your computer

- **The weather, from Open-Meteo.** When you set a city, its name goes to Open-Meteo to find it, and then its
  coordinates, for the weather and the day's sunrise and sunset. With no city set, or with both the weather and the
  real sunrise and sunset turned off, it asks Open-Meteo nothing. Open-Meteo's own
  [terms and privacy policy](https://open-meteo.com/en/terms) cover those requests.
- **The searches you type.** Plain text in the terminal is searched with your default search engine, through Chrome,
  the same as typing it in the address bar. `g`, `yt` and `gh` open Google's, YouTube's or GitHub's search with your
  words.
- **Your PixelClock, if you have one.** The new tab asks the clock at `http://pixelclock.local` for its next
  alarm. That request stays on your home network and sends the clock nothing. Without a clock it finds nothing and
  only tries again now and then. "show my clock's alarms" in the settings turns it off.

## Canvas, only if you turn it on

The look for Canvas is off until you turn it on: tick it in the settings, type your school's Canvas address and allow
that one site when Chrome asks. (If you build the extension yourself, naming the site in `config/user.json` does the
same.) It's for that one site, and it runs nowhere else.

- On that site it reads the colours of the page, to repaint them, and the course numbers in the page's links, to
  give each course its scene.
- On the dashboard it asks your own Canvas for your upcoming work, the way the page itself does, and shows the next
  three things due. The titles stay on that page: they aren't saved, and they aren't sent anywhere.
- Which scene belongs to which course number, whether you switched the look off, and whether the lamp in the room is on,
  is kept in this browser.
- It stays out of the sign-in page, a quiz you're taking and the gradebook.

Untick it in the settings and it's gone from Canvas the next time a page loads.

## What stays in your browser

- Your settings (city, units, clock, theme, links and your Canvas address) are kept in Chrome's extension storage.
  With Chrome sync on, Chrome carries them to your other computers, the way it does for any extension.
- The last forecast, the clock's last answer and the terminal's recent lines are kept in this browser, so the next
  tab can show them straight away.
- If you pick "top sites" for the links, the new tab reads your most visited sites from Chrome to show them there.
  Chrome asks you for that permission first, and the list never leaves the page.

## What I get

Nothing. There's no server of mine anywhere in this, and nothing about you or your browsing is collected, sold or
passed on.

## Questions

Open an issue at [github.com/tommysl8/cool-desktop](https://github.com/tommysl8/cool-desktop/issues).

Last updated December 28, 2026.
