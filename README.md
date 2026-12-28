<p align="center"><img src="themes/chiostro.svg" width="220" alt="Chiostro"></p>

# Chiostro

Meeting tools with end-to-end encryption and no accounts. Live at [chiost.ro](https://chiost.ro).

[![tests](https://github.com/lsd-cat/chiostro/actions/workflows/test.yml/badge.svg)](https://github.com/lsd-cat/chiostro/actions/workflows/test.yml)
[![release](https://img.shields.io/github/v/tag/lsd-cat/chiostro?label=release)](https://github.com/lsd-cat/chiostro/tags)
[![chiost.ro](https://img.shields.io/website?url=https%3A%2F%2Fchiost.ro&label=chiost.ro)](https://chiost.ro)

<p align="center"><img src="docs/pad.png" width="900" alt="A pad with two editors, a comment thread and a live cursor"></p>

## Tools

One link opens a meeting with all five tools. Each tool also has a link of its own, and pads and
files have a read-only link on top.

- **Call**: video calls with chat, screen and PDF sharing, drawing on the shared document, polls, a hand to raise.
- **Plan**: a grid where everyone marks when they are free, to pick a time.
- **Pad**: a shared markdown document with slides, comments, attachments, history and PDF export.
- **Files**: upload files for the others, or collect them.
- **Form**: a questionnaire whose answers only the author can read, or everyone, as the author decides.

## How it is built

The frontend is a static bundle: TypeScript compiled to plain modules, no runtime dependencies, a
Content Security Policy without inline script or style. Every deployment serves the same bundle,
so it can be signed for [WEBCAT](https://github.com/freedomofpress/webcat); what differs per site is a `config.json`.

The backend is nginx with its Lua module and about 450 lines of Lua. It does two things per room:
a WebSocket relay that forwards sealed messages between the people present, and a write-once store
of sealed blobs with an index. Blobs go to the server's disk or to an S3-compatible bucket. In bucket
mode the host keeps only the upload spool, so losing the host loses nothing and a restore is a new
machine plus a run of the Ansible role. Rooms expire after a configured number of days without a
write. There is no database and no admin interface.

## Encryption

The secret is 256 random bits in the link, after the `#`, so the browser never sends it to the server. Each tool of
a meeting derives its own key from it with HKDF, and a read-only link holds a further derivation
that can read but not write. The room id the server sees is a SHA-256 hash of the secret.

Everything the server stores or forwards is AES-256-GCM, sealed in the browser. Relay messages
carry the sender's id and a counter as authenticated data, so the relay cannot replay a message or
attribute it to someone else. In a call each participant encrypts their own audio and video with a
key of their own, handed to the others over ECDH (P-521) and replaced whenever someone joins or
leaves. Stored blobs are sealed with their slot name as authenticated data, so a blob cannot be
moved to another slot or another room. Pad checkpoints and file manifests are signed with ECDSA
(P-521) under a key only editors hold, so a reader with the view link can verify them and forge
nothing. Form answers are sealed to the author's public key.

The server learns room ids, blob sizes, timing and client addresses. Anyone who holds a link is a
full member of that room.

## Host your own

Every release is a signed archive of the web root, built and signed by this repository's GitHub
workflow and verifiable with [WEBCAT](https://github.com/freedomofpress/webcat). Your instance
serves that archive unchanged: the Ansible role downloads it, adds your `config.json` (name,
tagline, logo, links, colours, STUN server, which tools) and your logo, and sends the header that
tells WEBCAT your site runs chiost.ro's release. `deploy/site.example.yml` is the whole recipe.
Then enroll your domain with the enrollment the archive carries.

Everything else, from running it locally to the deploy role, the key schedule and the limits, is in
[docs/design.md](docs/design.md). The planner's grid logic is ported from [crab.fit](https://github.com/GRA0007/crab.fit) (GPL-3.0).
