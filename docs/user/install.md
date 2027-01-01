# Install MI Code

Download the desktop app from [MI Code Releases](https://github.com/MiCat-S/MiCode/releases), or install the CLI below, on the computer with your code. On the Welcome page choose **Set up** for one [provider](#providers), install it if needed and sign in. Choose **Start**, open a folder and select [New thread](./thread-sidebar.md#start-a-thread).

## Command line

The CLI keeps the `t3` command. The [shell installer](../../scripts/install.sh) and [PowerShell installer](../../scripts/install.ps1) download CLI archives from [MI Code Releases](https://github.com/MiCat-S/MiCode/releases) when a release includes them. Run a local source checkout with `vp run dev`.

Run `t3` to open the web app, `t3 serve` for a headless server or [`t3 up`](./remote-access.md) for remote access. If a server already owns this data directory, use `t3 pair` to connect. See the [CLI reference](./cli.md).

### Intel Macs

[MI Code Releases](https://github.com/MiCat-S/MiCode/releases) have no Intel Mac package. To run a server from source, [set up Node and Vite+](../operations/00_development.md#first-checkout), then run:

```sh
git clone https://github.com/MiCat-S/MiCode
cd MiCode && vp i && vp run build:desktop
node apps/server/dist/bin.mjs
```

## Desktop app

[MI Code Releases](https://github.com/MiCat-S/MiCode/releases) include a macOS Apple Silicon package and, starting with 0.1.22, a Windows x64 installer. The macOS package is signed with a self-signed certificate and is not notarized by Apple: if macOS blocks the first launch, open **System Settings → Privacy & Security** and choose **Open Anyway**. The Windows installer is not code-signed, so on first launch Windows may show "Windows protected your PC"; choose **More info → Run anyway**. For Linux, build a package with the [desktop packaging commands](../operations/00_development.md#desktop-artifacts). Desktop builds check MI Code Releases for updates; see [Updating MI Code](./updating.md).

### The `t3` command

The desktop app bundles `t3` and sets it up on first launch (manage anytime under **Settings → About → t3 command**). Use **Add to PATH** if needed, then open a new terminal. It replaces a `t3` launcher written by T3 Code; a file with that name from anything else is left alone.

- **Open a folder in the running desktop app**: Run `t3 app` (or `t3 app ../my-project`) from a terminal, or drag folders from your file manager onto the desktop sidebar.

### Windows Subsystem for Linux

Select a WSL distro in **Settings → Sharing & access** to run agents and projects inside WSL (install provider CLIs inside that distro). MI Code manages its own server runtime inside WSL automatically. With **WSL only** on, the `t3` command installs inside that distro, where it uses the same server and data as the app.

## Mobile app

Releases include an Android ARM64 APK and an unsigned iOS IPA, which you must sign with your own Apple certificate and provisioning profile before installing. To build a client yourself, follow the [mobile guide](../../apps/mobile/README.md) with your own signing identity; an Xcode Personal Team can build and install a local iOS client. The mobile app connects to a server on another machine via [remote access](./remote-access.md): pair it with a code from **Settings → Sharing & access**.

## Providers

In **Settings → Providers**, select the machine running your agents. Choose **Add provider** for another account. If the service can't find a working CLI, set **Command** to its absolute path on that machine.

| Provider           | Install and authenticate                                                                                                                | Guide                                     |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| **Codex**          | **Set up** on the Welcome page installs [Codex CLI](https://developers.openai.com/codex/cli) and signs in, or run `codex login`.        | [Codex](./providers-codex.md)             |
| **Claude**         | **Set up** on the Welcome page installs [Claude Code](https://claude.com/product/claude-code) and signs in, or run `claude auth login`. | [Claude](./providers-claude.md)           |
| **Grok Build**     | Enable Grok Build and sign in in Settings, or set `CURSOR_API_KEY`.                                                                     | [Grok Build](./providers-grok.md)         |
| **Antigravity**    | **Set up** on the Welcome page installs Google's CLI (or the managed runtime) and signs in with Google.                                 | [Antigravity](./providers-antigravity.md) |
| **OpenCode**       | Install [OpenCode](https://opencode.ai) and run `opencode auth login`.                                                                  | [OpenCode](./providers-opencode.md)       |
| **Kiro**           | Install [Kiro CLI](https://kiro.dev/docs/cli/) and run `kiro-cli login`.                                                                | [Kiro](./providers-kiro.md)               |
| **Pi**             | Install [Pi](./providers-pi.md) (Node.js 22.19+) and run `pi` → `/login`.                                                               | [Pi](./providers-pi.md)                   |
| **Muse Code**      | Install [Muse Code](https://dev.meta.ai/docs/muse-code) and run `muse login`.                                                           | [Muse Code](./providers-muse.md)          |
| **fx**             | Install [fx](https://fx.sh) and run `fx login`.                                                                                         | [fx](./providers-fx.md)                   |
| **GitHub Copilot** | Install the [Copilot CLI](./providers-copilot.md) (`npm install -g @github/copilot`), then sign in from the Welcome page or Settings.   | [GitHub Copilot](./providers-copilot.md)  |
| **ACP Registry**   | Add other agents in **Settings → Providers → Add provider → More agents**.                                                              | [ACP](./providers-acp.md)                 |

### Provider check timeouts

If a working CLI times out, set `T3CODE_CODEX_PROBE_TIMEOUT_MS=60000` on the server or in [`service.env`](./background-service.md#configure-the-service-environment) and restart. Replace `CODEX` with `CLAUDE`, `CURSOR` (Grok Build), `ANTIGRAVITY`, `KIRO`, `FX`, `PI`, `MUSE`, `OPENCODE`, `COPILOT` or `ACP_REGISTRY`.

## Import projects and conversations

Open **Settings → Projects → Import projects and their threads** on the right environment, or **Settings → About → Welcome page → Open**. Choose **Review all** for Claude Code, Codex and Pi sessions active in the last 30 days. Enable Pi under **Add more agents** first. For your home, Downloads or temp directory, add the folder as a project first.

Repeat for more than 100 conversations or 4 GiB per project. Import skips duplicates and inactive sessions older than 30 days. It also skips sessions over 4 GiB, 100,000 records or 32 MiB of retained history. Imported threads keep the first prompt and recent messages (200 total), omitting attachments and tool activity. For an old T3 database, see [V1 recovery](./updating.md#recover-v1-threads).
