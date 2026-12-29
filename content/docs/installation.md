## Before you start

Use a computer with Git, Docker and the Compose plugin, Python 3.12 or newer, and enough space for container images. A native frontend needs Node.js 20.9 or newer (the Next.js minimum, also declared in `package.json`) and npm. The Docker image uses Node.js 22. Windows also needs Git Bash. The Windows launcher can run the frontend in Docker.

Choose one language model. For a local setup, start Ollama and download a model that fits your machine. A hosted provider requires its own account and may receive prompts and tool results. A camera, microphone, GPU and smart home hub are optional for this walkthrough.

## Start from source

Open a terminal in the folder where you keep projects. Skip each clone if that checkout already exists. Keep the repositories side by side so the launcher can find the frontend.

```sh
git clone https://github.com/knivore/open-agency.git
git clone https://github.com/knivore/open-agency-fe.git
cd open-agency
docker compose version
```

On **Windows**, use PowerShell.

```powershell
.\run-windows.cmd start --local
.\run-windows.cmd status
```

On **macOS or Linux**, use the launcher from the same backend folder.

```sh
./agency start --local
./agency status
```

The first start may take several minutes while images and dependencies download. The local flag skips the public tunnel. Check your firewall and network bindings before working on a shared network.

> Already using custom Compose files? Keep the same files and order on every recreation. Starting the base project alone can remove voice or sensor mounts. For reproducible installs, follow the [pinned release instructions](https://github.com/knivore/open-agency#quick-start).

## Create the first admin

1. Check [backend health](http://localhost:8000/health). A successful response means the API can answer requests.
2. Open [Setup](/setup). Choose **Create local admin** and save the credentials in your password manager. If setup is complete, [sign in](/login) instead.
3. Select a provider and enter an available model name. In **Agent name**, enter the name you want to see in Assistant. You can keep **Main Agent** or choose a name of your own.
4. Choose **Finish Open Agency setup** and open [Assistant](/assistant).

## Verify and stop

Send a short question. If you see the model reply, continue to [First conversation](/docs/first-conversation). If setup cannot connect, check [the model endpoint](/docs/models) before reinstalling.

To stop a launcher-managed installation, run `./agency stop` on macOS or Linux or `.\run-windows.cmd stop` on Windows. Keep the Docker volumes and both checkouts for the next session.
