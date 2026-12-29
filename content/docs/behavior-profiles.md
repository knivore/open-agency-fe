## What this page manages

[Behavior Profiles](/behavior-profiles) opens the same workspace as [Models](/models), titled **Models**. In this page a behavior profile is a **model preset**: a saved choice of provider connection and model, plus the generation settings, capability flags and fallback rules that agents and workflows use when they select it. It does not edit an agent's instructions or a persona, and it does not run the Persona Factory. For connections and first setup, read [Models](/docs/models) first.

The page has two tabs. **Model presets** lists the profiles. **Connections** lists the provider endpoints and credentials that presets share. Each tab shows a count, and the search box filters both. The capability filter (tool calling, vision, structured output, streaming) applies to presets only.

## Create a preset

1. Select **Add Model**. Choose **Existing connection** to reuse a provider, or **New connection** to create the provider and the first preset together.
2. Under **Model preset**, enter a **Preset name**, a **Description** that says when agents should choose it, and the model. The model list comes from the provider when it can be read. Otherwise the form falls back to a built-in list for that provider family, and you can type a custom name.
3. Open **Runtime and fallback** only if the defaults are not enough. Pick a runtime preset (Provider default, Precise, Balanced or Creative) or enter values yourself. Temperature accepts 0 to 2, max tokens a whole number from 1 to 1,000,000, and top p 0 to 1. A blank field leaves the choice to the provider.
4. Tick the capabilities the model really supports: tools, structured output, vision, streaming.
5. Select **Add model**. For an OAuth-backed provider the button reads **Authorize & Add** and walks you through authorization before the preset is created. The page confirms with a **Model added** message.

## Review a preset

Each row shows the provider badge, the model, temperature, max tokens and top p badges when set, the capability badges, and a backup summary: **Auto backups**, **No backups** or a count such as **2 backups**. A row with no capabilities shows **No optional capabilities**.

Select **Refresh** after changing anything outside this page. A connection row shows **API key set**, **No API key**, **OAuth required** or **No base URL**, and how many presets are linked to it.

## Change a preset

Select **Edit preset**. Only one preset can be edited at a time. You can change the name, description, provider, model, tuning, capabilities and the OAuth account. Select **Save** to apply it, or cancel to discard. Unsaved edits trigger a discard prompt.

Fallback settings live under **Fallback models**: **Auto**, **Manual** or **Disabled**. Manual accepts up to five ordered backups, which you can reorder or remove. Each backup shows a status such as **Needs API key**, **Needs OAuth**, **Provider missing**, **Model unverified**, **Listed model** or **Custom model**. Policy checkboxes choose the failures that trigger a switch (rate limit, timeout, service unavailable, network, auth), **Same provider only** and **Match capabilities**.

## Apply and retire

Saving a preset does not assign it. To apply one, select it on the agent or workflow that should use it, for example from [Agents](/agents), and run a small test. Editing a preset changes what every agent and workflow that references it will use on its next run.

To retire a preset, select **Delete preset**, then **Confirm delete**. Before deleting, move any agent or workflow that uses it to another preset. This page does not show which agents reference a preset. Deleting a connection is not offered here, and editing a connection updates its linked presets.

## Check that it works

Ask [Assistant](/assistant) for a one-sentence answer using an agent bound to the preset. Then try a tool call if you ticked **Tools**. Compare the output with the preset's temperature and token limit. Failures that depend on the provider show up in [Diagnostics](/operations/diagnostics).

## When it does not take effect

- **The preset is saved but behavior is unchanged.** The agent or workflow may select a different preset. Check its model assignment in [Agents](/agents).
- **Save is disabled.** The name, provider and model are required, and the tuning values must be in range. The message reads "Fix the runtime tuning values before saving this model preset."
- **The page shows "Failed to load models" or "Failed to load LLM connections".** The backend did not answer. Use the retry button and check [Diagnostics](/operations/diagnostics).
- **The model is not in the list.** The provider list may be unreachable. Type the exact name, and confirm the connection with its endpoint and key.
- **Tools or vision are ignored.** The capability flags describe the model but do not grant it. Confirm the model supports them, then review [permissions](/docs/permissions).
- **A fallback never fires.** It switches only for the selected failure reasons, and **Match capabilities** can exclude a backup that lacks a capability the primary has.
