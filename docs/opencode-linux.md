# OpenCode Go in Capri Dev Deck on Linux

Build the Linux packages with `npm ci` and `npm run dist:linux`. If npm blocks dependency install scripts, approve Electron and esbuild before running the build.

Install the generated `.deb` with `sudo apt install ./<package>.deb` from its directory, or extract the `.tar.gz` with `tar -xzf <archive>.tar.gz` and launch `capridesktop` from the extracted program directory.

1. Install [OpenCode v2](https://opencode.ai/v2/docs/cli). Capri looks for `opencode` on PATH and in `~/.opencode/bin`.
2. In OpenCode, run `/connect` and choose **OpenCode Go**. Use `/models` to find a model available to you. OpenCode holds the credential; do not paste it into Capri's chat or cloud API settings.
3. In Capri's AI settings, set **Dev Deck coding model** to `opencode-go/<model-id>`, click **Test connection**, then **Save coding model**.
4. In Dev Deck, open a trusted project folder and send a coding request. Capri uses the same OpenCode session for the same project and model across restarts. Use version control to review edits. This integration requests project read and edit permissions, not shell or web tools. OpenCode configuration and plugins are trusted local code, not an OS sandbox.

Go is intended for coding-agent traffic; companion chat, background memory, and voice keep their existing settings. Clear the Dev Deck coding model and save to go back to Capri's previous editor backend.

See [Go usage limits and privacy](https://opencode.ai/v2/docs/go) before sending project content.
