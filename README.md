# LM Studio Cloud Drive

A self-hosted cloud drive for sharing LM Studio models over the internet.  
Appears as a **real drive letter in Windows Explorer** (like OneDrive) — no third-party software required on Windows.  
Everyone with an account accesses the same shared pool of models.

```
Server (Linux/Mac/VPS)          Windows clients
┌─────────────────────┐         ┌─────────────────────────┐
│  Node.js WebDAV     │  HTTPS  │  Windows Explorer        │
│  server + SQLite    │◄───────►│  Drive L: (LM Studio    │
│  auth + bcrypt      │         │  Cloud Drive)            │
│  ~100 MB RAM        │         └─────────────────────────┘
└─────────────────────┘         LM Studio reads models from L:\models\
```

---

## Server Setup

### Option A — Docker (recommended)

**Requirements:** Docker + Docker Compose, a server with a public IP or domain name.

```bash
git clone <this-repo> && cd LM-studio-shared-network

# 1. Generate self-signed TLS cert and create the first admin user
cd server && npm install && node setup.js
cd ..

# 2. Start the server
docker compose up -d

# 3. Add more users
docker exec -it lm-cloud-drive node manage-users.js add alice
```

### Option B — Run directly with Node.js

**Requirements:** Node.js 18+, a server reachable over the internet.

```bash
cd server
npm install
node setup.js        # generates certs + creates first admin user
npm start            # starts on https://0.0.0.0:8443
```

### Ports

| Port | Purpose |
|------|---------|
| `8443` | HTTPS WebDAV — this is what Windows mounts |
| `8080` | HTTP redirect to HTTPS (optional) |

Open both ports in your firewall / cloud security group.

---

## User Management

```bash
# All commands run from the server/ directory (or via docker exec)
node manage-users.js add alice             # add user (prompts for password)
node manage-users.js add bob --admin       # add admin user
node manage-users.js list                  # list all users
node manage-users.js passwd alice          # change password
node manage-users.js remove alice          # deactivate account
```

---

## Windows Client Setup

> Run PowerShell as **Administrator** for the first-time setup.

### Quick install (recommended)

```
client\install.bat
```

This interactive wizard asks for the server URL, maps the drive, and optionally configures LM Studio.

---

### Manual steps

**1. Map the drive**

```powershell
# In an Administrator PowerShell:
.\client\mount-drive.ps1 -ServerUrl https://your-server.com:8443

# Custom drive letter:
.\client\mount-drive.ps1 -ServerUrl https://your-server.com:8443 -DriveLetter M
```

The drive now appears in Windows Explorer as **L:** (or whatever letter you chose).

**2. Point LM Studio at the drive**

```powershell
# Show path to paste into LM Studio settings:
.\client\setup-lm-studio.ps1 -DriveLetter L

# OR — auto-link (replaces local models folder with the cloud drive, no LM Studio config needed):
.\client\setup-lm-studio.ps1 -DriveLetter L -SymlinkMode
```

**3. Unmount**

```powershell
.\client\unmount-drive.ps1
```

### Auto-mount on login

The drive is mapped with `/persistent:yes`, so Windows will reconnect it automatically on reboot — provided the credentials are saved in Windows Credential Manager (Windows will ask to save them on first mount).

---

## Using with LM Studio

Once the drive is mapped and LM Studio is pointed at `L:\models\`:

- **Browse models** — any model uploaded to the server appears immediately in LM Studio's model list across all connected machines.
- **Download a model once, use everywhere** — one person downloads a model to the drive; everyone else can use it instantly.
- **Upload from LM Studio** — when LM Studio downloads a model, it saves directly to the cloud drive (available to everyone).

---

## TLS / HTTPS

### Self-signed certificate (default, setup.js generates this)

Windows will show an untrusted certificate warning the first time.  
To silence it, install the server's `data/certs/cert.pem` as a **Trusted Root CA** on each Windows client:

```powershell
# Copy cert.pem from your server, then on each Windows machine:
Import-Certificate -FilePath cert.pem -CertStoreLocation Cert:\LocalMachine\Root
```

### Let's Encrypt (production, recommended)

If your server has a domain name, use [Certbot](https://certbot.eff.org/) to get a free trusted certificate:

```bash
certbot certonly --standalone -d your-domain.com
# Then in .env:
SSL_CERT=/etc/letsencrypt/live/your-domain.com/fullchain.pem
SSL_KEY=/etc/letsencrypt/live/your-domain.com/privkey.pem
```

---

## File Size Limits

Windows WebDAV has a default **50 MB** per-file limit.  
The `mount-drive.ps1` script automatically raises this to **4 GB** via registry.

For models larger than 4 GB (e.g. full-precision LLaMA 70B):
- Upload them directly to the server via `scp`, `rsync`, or SFTP.
- Or use [rclone](https://rclone.org/) (`rclone copy local:model.gguf lm-drive:/models/`) which has no file size restrictions.
- Most quantised GGUF models (Q4, Q5, Q8) are under 4 GB and transfer fine through the drive.

---

## Security Notes

- Passwords are hashed with **bcrypt** (cost factor 12) — not stored in plaintext.
- All traffic is encrypted via **HTTPS/TLS**.
- The drive is a **shared** space — all authenticated users can read and write all files. Don't add untrusted users.
- Rotate credentials via `manage-users.js passwd <username>` if a machine is compromised.

---

## Architecture

```
server/
  server.js        — WebDAV server with custom SQLite-backed auth
  users.js         — User management (bcrypt, SQLite via better-sqlite3)
  setup.js         — First-run wizard: TLS certs + first admin user
  manage-users.js  — CLI: add / remove / list users
  package.json

client/
  install.bat           — One-click Windows setup wizard
  mount-drive.ps1       — Map the WebDAV drive as a drive letter
  unmount-drive.ps1     — Unmap the drive
  setup-lm-studio.ps1   — Configure LM Studio to use the drive

Dockerfile
docker-compose.yml
.env.example
```

Protocol: **WebDAV over HTTPS** — the same protocol Windows uses for SharePoint and IIS WebDAV shares.  
No client software to install: Windows' built-in **WebClient** service handles everything.
