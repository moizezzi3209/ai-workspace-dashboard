# AI Workspace Dashboard

[Open the GitHub Pages dashboard](https://moizezzi3209.github.io/ai-workspace-dashboard/)

# AI Workspace Dashboard

A local Windows dashboard for finding your AI conversations and coding projects across personal and work workspaces. It runs in your browser using Python 3 and stores its own data in `data/workspace.sqlite3`. No additional Python packages are required.

## Start

1. Double-click **Start Dashboard.cmd**.
2. The dashboard opens in your default browser. Keep the command window open while using it.
3. Press Ctrl+C in that window to stop the dashboard.

Python 3 is required. This PC already has Python 3.12 available in the terminal.

## Automatic local indexing

The Windows app indexes visible messages from local Codex and Claude Code session logs, and Markdown notes from Antigravity's local project artifacts. Compressed Codex logs require Node 24 or newer. It checks for changes every five minutes while running. Indexed entries start in **Local inbox** so you can move them to Work or Personal. Use **Sync local history** for an immediate check.

To refresh snapshots without keeping the dashboard window open, double-click **Start Sync.cmd**. Double-click **Stop Sync.cmd** to stop the background indexer. It does not restart automatically after Windows restarts.

Search covers titles, message text, project paths and notes. Search across all workspaces is enabled by default. Native web chatbot histories and full Antigravity conversations require exports or manual entry.

## Link the GitHub Pages dashboard

1. Start the Windows app and let it index. It writes one JSON snapshot per workspace under `data/snapshots`.
2. Open the GitHub Pages dashboard in Chrome or Edge and select **Link local snapshot**.
3. Choose `data/snapshots/inbox.json` to link the Local inbox. Link `work.json` and `personal.json` separately if needed.
4. Keep the page open and run the Windows app or **Start Sync.cmd** for periodic refresh. Reconnect file access if the browser asks.

Linked snapshots are read in the browser and are not uploaded by the dashboard. Browsers without file linking can use **Import workspace** for a one-time copy. Each browser profile keeps its own links and storage.

## Set up your profiles

Personal and Work are created automatically. Select each workspace and open **Workspace settings**.

Choose your browser and enter its executable path and existing profile identifier. For Firefox, the identifier is the profile name shown in `about:profiles`. For Chrome or Edge, it is usually `Default` or `Profile 1`, as displayed in the browser's profile directory path on its version page. Enter the executable path for that browser. Leaving it blank opens the system default browser, which may use a different profile.

The ChatGPT, Claude and Gemini buttons open their websites. Existing accounts and conversations stay in the provider's app. Browser profiles do not set the account used by coding agents.

## Coding projects

Use **Find projects** to scan a folder up to three levels deep for Git repositories, then choose which to add. Use **Add project** for any other folder. Set the agent for each project and add notes or next steps.

**Open agent** starts the corresponding CLI when its command is on PATH. It opens a fresh terminal session in that folder. It does not resume an existing native desktop conversation or choose a different account. If a CLI is unavailable, use **Folder** and open the folder in your existing coding desktop app. VS Code can also be launched if its `code` command is available.

## Conversation library

Use **Import export** for common ChatGPT and Claude conversation JSON exports, or a text/Markdown file. Gemini export formats vary. For an unsupported format, use **Add chat** to paste a conversation and optionally save its original link. Choose the correct workspace and source before importing. Reimporting a file adds another copy.

Search covers saved conversation text, project names, paths and notes. Turn off **Search across all workspaces** to restrict results to the selected workspace. Imported content remains on this PC. The workspace switcher separates the displayed records, but it does not provide separate Windows accounts or access controls. Follow your employer's rules before importing work data.

## Data and backup

The dashboard creates its database in the `data` folder beside the app. Stop the dashboard before copying this folder for backup. Removing an entry from the dashboard leaves the original chat or project folder untouched.
