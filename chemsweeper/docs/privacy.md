# Privacy

ChemSweeper is used by teenagers, so it never collects personal information and sets no cookies.

## What ChemSweeper does not do
No accounts. No names, emails, birthdates or school identifiers. No analytics scripts, tracking pixels,
fingerprinting, advertising, cookies, social features, chat, public profiles or leaderboards.
No AI service ever sees a student's answers — all answer checking happens in the browser.

## What is stored, and where
One entry in the browser's local storage, `chemsweeper.save`, on the student's own device:
settings, the current game, question history and review schedule, mastery estimates, energy,
specimens, achievements and simple win/loss counts. It never leaves the device unless the student
exports it. If a saved file is unreadable, a copy is kept under `chemsweeper.save.corrupt` so it is
not silently lost.

Students can **export** (a readable JSON file), **import** (validated before use; anything
unrecognised is dropped) and **delete everything** (Settings → Delete all progress). Clearing
browser data also erases progress.

## Network requests
The game loads only its own files from the same site (HTML, CSS, JavaScript, images and one
content file). A Content Security Policy blocks requests to any other site. Links to GitHub,
Creative Commons and OpenStax open only when clicked.

## Hosting
Like any website, the pages are delivered by a hosting provider (Cloudflare), which processes
basic connection information such as IP addresses to serve the files. ChemSweeper does not access
or use that information. The only thing the owner looks at is how many times pages are visited,
from Cloudflare's own request counts (no script runs on the page for this). The page's Content
Security Policy blocks any script the host might inject, such as an analytics beacon. No
server-side code or database exists.

## Share links
Teacher links contain only public settings (topics, difficulty, frequency, board). Unknown
parameters are ignored and removed from the address bar; nothing personal is read or stored.

## A note on law
Collecting no personal information is the strongest privacy position we can take, but the absence of accounts does
not by itself establish compliance with every children's privacy law in every jurisdiction.
Schools with specific requirements should review this page with their own policies.

## Problem reports
The *Report a problem* tool builds text containing only the question id, content version and app
version, plus whatever the student types. Nothing is sent automatically.
