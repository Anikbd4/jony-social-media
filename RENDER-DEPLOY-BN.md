# Anik Social — Render Free Deploy (LowDB)

## Render settings
- Runtime: Node
- Branch: main
- Root Directory: blank
- Build Command: `npm install`
- Start Command: `npm start`
- Plan: Free
- Health check: `/api/health`

## Required environment variable
- `JWT_SECRET`: set a long random secret (Render Blueprint can generate one).

## Optional email variables (needed for real email OTP)
- `EMAIL_USER`: Gmail address
- `EMAIL_PASS`: Gmail App Password (not the normal Gmail password)
- `EMAIL_FROM`: sender address, usually the same Gmail address

If email is not configured, OTP is printed in Render logs in development fallback mode. This is not suitable for a public production launch because users cannot reliably retrieve it.

## Database and Free plan limitations
- This version uses LowDB JSON storage at `data/db.json`; MongoDB is no longer required.
- Render Free services do not provide persistent local disk. Data stored in `data/db.json` and uploaded files in `uploads/` can be lost when the service restarts, redeploys, or its instance is replaced. Do not use this for important real user accounts or public launch without persistent storage and backups.
- Free services can sleep when idle. Sleep does not itself delete data, but a later restart/redeploy can expose the ephemeral-disk limitation.
- This is a lightweight single-instance database, not a multi-instance production database. Do not scale the service to multiple instances with LowDB.
